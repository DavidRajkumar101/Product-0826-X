import { Injectable } from "@nestjs/common";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIP } from "node:net";
import { AppError } from "../../common/errors";

export interface ResolvedMapLocation {
  lat: number | null;
  lng: number | null;
  label: string | null;
  sourceUrl: string;
  requiresPin: boolean;
}

interface HttpResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

interface SelectedAddress {
  address: string;
  family: number;
}

const MAX_REDIRECTS = 4;
const MAX_BODY_BYTES = 512 * 1024;
const REQUEST_TIMEOUT_MS = 8000;

function isGoogleMapsHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "maps.app.goo.gl" || host === "goo.gl" ||
    host === "google.com" || host.endsWith(".google.com") ||
    host === "google.co.in" || host.endsWith(".google.co.in");
}

function publicIpv4(parts: number[]): boolean {
  const [a = 0, b = 0, c = 0] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 168 || b === 0)) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function ipv6Groups(address: string): number[] | null {
  if (address.includes("%") || isIP(address) !== 6) return null;
  let normalized = address.toLowerCase();
  const tailIpv4 = normalized.match(/(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (tailIpv4) {
    const parts = tailIpv4.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => part < 0 || part > 255)) return null;
    normalized = `${normalized.slice(0, -tailIpv4.length)}${((parts[0]! << 8) | parts[1]!).toString(16)}:${((parts[2]! << 8) | parts[3]!).toString(16)}`;
  }
  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = [
    ...head,
    ...Array.from({ length: halves.length === 2 ? missing : 0 }, () => "0"),
    ...tail,
  ].map((part) => Number.parseInt(part, 16));
  return groups.length === 8 && groups.every((part) => Number.isInteger(part) && part >= 0 && part <= 0xffff)
    ? groups
    : null;
}

export function isPublicIp(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized.includes(":")) {
    const groups = ipv6Groups(normalized);
    if (!groups) return false;
    const firstFiveZero = groups.slice(0, 5).every((part) => part === 0);
    if (firstFiveZero && groups[5] === 0xffff) {
      return publicIpv4([groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff]);
    }
    // Unspecified, loopback and deprecated IPv4-compatible addresses are never
    // valid remote targets. Only currently-allocated global unicast is allowed.
    if (groups.slice(0, 6).every((part) => part === 0)) return false;
    if ((groups[0]! & 0xe000) !== 0x2000) return false;
    if ((groups[0]! & 0xffc0) === 0xfe80 || (groups[0]! & 0xfe00) === 0xfc00 || (groups[0]! & 0xff00) === 0xff00) return false;
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return false;
    if (groups[0] === 0x2001 && groups[1] === 0x0000) return false;
    if (groups[0] === 0x2002) return false;
    return true;
  }
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(normalized)) return false;
  const parts = normalized.split(".").map(Number);
  return parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) && publicIpv4(parts);
}

/** Pin TLS to the already-vetted DNS answer while retaining the original SNI/hostname. */
export function pinnedLookup(selected: SelectedAddress) {
  return (_hostname: string, options: { all?: boolean }, callback: (error: Error | null, address: string | SelectedAddress[], family?: number) => void) => {
    if (options.all) {
      callback(null, [{ address: selected.address, family: selected.family }]);
    } else {
      callback(null, selected.address, selected.family);
    }
  };
}

function coordinate(value: string | null | undefined): { lat: number; lng: number } | null {
  if (!value) return null;
  const match = value.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function decodePathComponent(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value.replace(/\+/g, " ");
  }
}

function cleanLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, 200) : null;
}

@Injectable()
export class LocationService {
  async resolveMapUrl(raw: string): Promise<ResolvedMapLocation> {
    if (typeof raw !== "string" || raw.trim().length < 8 || raw.trim().length > 2048) {
      throw AppError.badRequest("invalid_map_url", "Enter a valid Google Maps link");
    }
    const sourceUrl = raw.trim();
    let current = this.parseUrl(sourceUrl);
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
      const direct = this.parseCoordinatesAndLabel(current);
      if (direct.lat !== null && direct.lng !== null) {
        return { ...direct, sourceUrl, requiresPin: false };
      }
      // Non-shortened place-only links can be adjusted by the user without a
      // network request. Shortened links need their final destination first.
      const isShort = current.hostname === "maps.app.goo.gl" || current.hostname === "goo.gl";
      if (!isShort && redirect === 0) {
        return { lat: null, lng: null, label: direct.label, sourceUrl, requiresPin: true };
      }
      const response = await this.request(current);
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = Array.isArray(response.headers.location)
          ? response.headers.location[0]
          : response.headers.location;
        if (!location) throw AppError.badRequest("map_link_invalid_redirect", "Google Maps returned an invalid redirect");
        current = this.parseUrl(new URL(location, current).toString());
        continue;
      }
      if (response.status !== 200) {
        throw AppError.badRequest("map_link_unavailable", "Google Maps could not resolve this link");
      }
      const fromBody = this.parseCoordinatesAndLabel(current, response.body);
      if (fromBody.lat !== null && fromBody.lng !== null) {
        return { ...fromBody, sourceUrl, requiresPin: false };
      }
      return { lat: null, lng: null, label: fromBody.label ?? direct.label, sourceUrl, requiresPin: true };
    }
    throw AppError.badRequest("map_link_redirect_limit", "Too many redirects while resolving this map link");
  }

  private parseUrl(raw: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw AppError.badRequest("invalid_map_url", "Enter a valid Google Maps link");
    }
    if (parsed.protocol !== "https:" || !isGoogleMapsHost(parsed.hostname)) {
      throw AppError.badRequest("map_link_unsafe", "Only HTTPS Google Maps links are supported");
    }
    if (parsed.username || parsed.password) {
      throw AppError.badRequest("map_link_unsafe", "Map links must not contain credentials");
    }
    return parsed;
  }

  private parseCoordinatesAndLabel(url: URL, body?: string): Omit<ResolvedMapLocation, "sourceUrl" | "requiresPin"> {
    const params = url.searchParams;
    const place = url.pathname.match(/\/place\/([^/]+)/)?.[1];
    const placeLabel = place ? cleanLabel(decodePathComponent(place)) : null;
    const path = `${url.pathname}${body ?? ""}`;
    // !3d/!4d identifies the actual place pin. It must beat every viewport
    // form: @lat,lng as well as ll/sll/center query parameters.
    const embedded = path.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (embedded) {
      const point = coordinate(`${embedded[1]},${embedded[2]}`);
      if (point) return { ...point, label: cleanLabel(params.get("title") ?? params.get("q")) ?? placeLabel };
    }
    const coordinateKeys = ["q", "query", "ll", "sll", "center", "destination", "daddr"];
    for (const key of coordinateKeys) {
      const point = coordinate(params.get(key));
      if (point) {
        const label = cleanLabel(params.get("title") ?? params.get("query") ?? params.get("q"));
        return { ...point, label };
      }
    }
    const at = path.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (at) {
      const point = coordinate(`${at[1]},${at[2]}`);
      if (point) return { ...point, label: cleanLabel(params.get("title") ?? params.get("q")) ?? placeLabel };
    }
    const title = body?.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    return { lat: null, lng: null, label: cleanLabel(title ?? params.get("title")) ?? placeLabel ?? cleanLabel(params.get("q")) };
  }

  private async request(url: URL): Promise<HttpResult> {
    const addresses = await lookup(url.hostname, { all: true });
    if (!addresses.length || addresses.some((entry) => !isPublicIp(entry.address))) {
      throw AppError.badRequest("map_link_unsafe", "Map link resolves to a private or unsafe network address");
    }
    const selected = addresses[0]!;
    return new Promise<HttpResult>((resolve, reject) => {
      const request = get({
        protocol: "https:",
        hostname: url.hostname,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: { "user-agent": "nego-location-resolver/1.0", accept: "text/html" },
        lookup: pinnedLookup(selected),
        timeout: REQUEST_TIMEOUT_MS,
      }, (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            response.destroy();
            reject(AppError.badRequest("map_link_too_large", "Map link response is too large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }));
        response.on("error", reject);
      });
      request.on("timeout", () => {
        request.destroy();
        reject(AppError.badRequest("map_link_timeout", "Google Maps took too long to respond"));
      });
      request.on("error", (error) => reject(error));
    });
  }
}
