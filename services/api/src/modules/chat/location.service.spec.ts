import { beforeEach, describe, expect, it, vi } from "vitest";
import { isPublicIp, LocationService, pinnedLookup } from "./location.service";

describe("LocationService", () => {
  let service: LocationService;

  beforeEach(() => {
    service = new LocationService();
  });

  it("parses direct query coordinates without network access", async () => {
    const result = await service.resolveMapUrl(
      "https://www.google.com/maps/search/?api=1&query=13.0418,80.2341&title=Home",
    );
    expect(result).toMatchObject({ lat: 13.0418, lng: 80.2341, label: "Home", requiresPin: false });
  });

  it("parses path and embedded Google coordinates", async () => {
    const at = await service.resolveMapUrl("https://maps.google.com/maps/@13.042,80.235,18z");
    expect(at).toMatchObject({ lat: 13.042, lng: 80.235, requiresPin: false });
    const embedded = await service.resolveMapUrl("https://www.google.com/maps/place/Fake+Place/data=!3d13.043!4d80.236");
    expect(embedded).toMatchObject({ lat: 13.043, lng: 80.236, requiresPin: false });
  });

  it("prefers an exact embedded place pin over the viewport centre", async () => {
    const result = await service.resolveMapUrl(
      "https://www.google.com/maps/place/Foo/@13.0500,80.2500,17z/data=!3d13.0418!4d80.2341",
    );
    expect(result).toMatchObject({ lat: 13.0418, lng: 80.2341, label: "Foo", requiresPin: false });
    const queryViewport = await service.resolveMapUrl(
      "https://www.google.com/maps/place/Foo/data=!3d13.0418!4d80.2341?ll=13.0500,80.2500&center=13.0600,80.2600",
    );
    expect(queryViewport).toMatchObject({ lat: 13.0418, lng: 80.2341, requiresPin: false });
  });

  it("preserves percent-containing labels without decoding twice or throwing", async () => {
    const coverage = await service.resolveMapUrl(
      "https://www.google.com/maps/search/?api=1&query=13.0418,80.2341&title=100%25%20Coverage",
    );
    expect(coverage.label).toBe("100% Coverage");
    const literal = await service.resolveMapUrl(
      "https://www.google.com/maps/search/?api=1&query=13.0418,80.2341&title=100%2520Coverage",
    );
    expect(literal.label).toBe("100%20Coverage");
    const malformed = await service.resolveMapUrl(
      "https://www.google.com/maps/place/Bad%Pin/data=!3d13.0418!4d80.2341",
    );
    expect(malformed).toMatchObject({ lat: 13.0418, label: "Bad%Pin" });
  });

  it("requests manual pin for place-only links instead of guessing", async () => {
    const result = await service.resolveMapUrl("https://www.google.com/maps/place/T.+Nagar,+Chennai");
    expect(result).toMatchObject({ lat: null, lng: null, label: "T. Nagar, Chennai", requiresPin: true });
  });

  it("follows a bounded shortened-link redirect", async () => {
    const request = vi.fn().mockResolvedValueOnce({
      status: 302,
      headers: { location: "https://www.google.com/maps/search/?api=1&query=13.0418,80.2341" },
      body: "",
    });
    (service as any).request = request;
    const result = await service.resolveMapUrl("https://maps.app.goo.gl/fake");
    expect(result).toMatchObject({ lat: 13.0418, lng: 80.2341, requiresPin: false });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("rejects private redirect targets without fetching them", async () => {
    const request = vi.fn().mockResolvedValueOnce({
      status: 302,
      headers: { location: "http://169.254.169.254/latest" },
      body: "",
    });
    (service as any).request = request;
    await expect(service.resolveMapUrl("https://maps.app.goo.gl/fake")).rejects.toMatchObject({
      code: "map_link_unsafe",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("rejects non-Google and non-HTTPS links", async () => {
    await expect(service.resolveMapUrl("http://maps.google.com/?q=13,80")).rejects.toMatchObject({ code: "map_link_unsafe" });
    await expect(service.resolveMapUrl("https://google.com.evil.test/?q=13,80")).rejects.toMatchObject({ code: "map_link_unsafe" });
    await expect(service.resolveMapUrl("https://user:pass@google.com/?q=13,80")).rejects.toMatchObject({ code: "map_link_unsafe" });
  });

  it("rejects private IP literals without any network request", async () => {
    const request = vi.fn();
    (service as any).request = request;
    await expect(service.resolveMapUrl("https://127.0.0.1/maps")).rejects.toMatchObject({ code: "map_link_unsafe" });
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects mapped and special-purpose private IPs in dotted and hexadecimal forms", () => {
    for (const address of [
      "127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.1",
      "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a00:1",
      "::7f00:1", "fe80::1", "fc00::1", "2001:db8::1", "64:ff9b::127.0.0.1",
    ]) {
      expect(isPublicIp(address), address).toBe(false);
    }
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("2607:f8b0:4005:80a::200e")).toBe(true);
  });

  it("supports Node Happy Eyeballs and legacy DNS lookup callbacks", () => {
    const lookup = pinnedLookup({ address: "8.8.8.8", family: 4 });
    const all = vi.fn();
    lookup("maps.app.goo.gl", { all: true }, all);
    expect(all).toHaveBeenCalledWith(null, [{ address: "8.8.8.8", family: 4 }]);
    const one = vi.fn();
    lookup("maps.app.goo.gl", { all: false }, one);
    expect(one).toHaveBeenCalledWith(null, "8.8.8.8", 4);
  });

  it("enforces the redirect limit", async () => {
    const request = vi.fn().mockImplementation(async () => ({
      status: 302,
      headers: { location: "https://maps.app.goo.gl/next" },
      body: "",
    }));
    (service as any).request = request;
    await expect(service.resolveMapUrl("https://maps.app.goo.gl/start")).rejects.toMatchObject({
      code: "map_link_redirect_limit",
    });
    expect(request).toHaveBeenCalledTimes(5);
  });

  it("rejects oversized responses", async () => {
    (service as any).request = vi.fn().mockRejectedValue(new Error("map_link_too_large"));
    await expect(service.resolveMapUrl("https://maps.app.goo.gl/fake")).rejects.toThrow("map_link_too_large");
  });
});
