import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { iconSvg } from "./Icon";

interface Point {
  lat: number;
  lng: number;
}

interface OrderMapProps {
  shop: (Point & { name: string }) | null;
  customer: Point | null;
  rider: (Point & { name?: string }) | null;
  route?: Point[] | null;
  distanceM?: number;
  etaMinutes?: number;
}

const DEFAULT_CENTER: L.LatLngExpression = [13.0418, 80.2341];

function markerIcon(glyph: string, className: string, label: string): L.DivIcon {
  return L.divIcon({
    html: `<span class="tracking-marker ${className}"><span class="tracking-marker-ring"></span><span class="tracking-marker-core">${glyph}</span><span class="tracking-marker-label">${label}</span></span>`,
    className: "tracking-marker-icon",
    iconSize: [58, 70],
    iconAnchor: [29, 58],
  });
}

function popup(title: string, subtitle: string): HTMLElement {
  const element = document.createElement("div");
  element.className = "tracking-popup";
  const strong = document.createElement("strong");
  strong.textContent = title;
  const small = document.createElement("small");
  small.textContent = subtitle;
  element.append(strong, small);
  return element;
}

/** Premium dark live order map with real road geometry and non-disruptive rider updates. */
export function OrderMap({ shop, customer, rider, route, distanceM, etaMinutes }: OrderMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const contentRef = useRef<L.FeatureGroup | null>(null);
  const fitSignatureRef = useRef("");
  const fitTimerRef = useRef<number | null>(null);

  function fitToContent(animate = false) {
    const map = mapRef.current;
    const content = contentRef.current;
    if (!map || !content) return;
    map.stop();
    const bounds = content.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.22), { animate, duration: 0.45, maxZoom: 16 });
    } else {
      map.setView(DEFAULT_CENTER, 14, { animate: false });
    }
  }

  useEffect(() => {
    if (!host.current || mapRef.current) return;
    const map = L.map(host.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      doubleClickZoom: true,
      attributionControl: true,
      preferCanvas: false,
    });
    map.setView(DEFAULT_CENTER, 14);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      detectRetina: true,
      className: "dark-osm-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    contentRef.current = L.featureGroup().addTo(map);
    mapRef.current = map;
    window.setTimeout(() => map.invalidateSize(), 0);

    return () => {
      if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = null;
      map.stop();
      map.remove();
      mapRef.current = null;
      contentRef.current = null;
      fitSignatureRef.current = "";
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const content = contentRef.current;
    if (!map || !content) return;
    if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
    fitTimerRef.current = null;
    map.stop();
    content.clearLayers();

    const path = (route ?? [])
      .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng))
      .map((point): L.LatLngExpression => [Number(point.lat), Number(point.lng)]);

    if (path.length > 1) {
      L.polyline(path, { color: "#080b10", weight: 11, opacity: 0.75, lineCap: "round", lineJoin: "round" }).addTo(content);
      L.polyline(path, { color: "#f9105e", weight: 6, opacity: 0.20, lineCap: "round", lineJoin: "round" }).addTo(content);
      L.polyline(path, { color: "#ff4d89", weight: 3, opacity: 0.95, lineCap: "round", lineJoin: "round" }).addTo(content);
    } else if (shop && customer) {
      L.polyline(
        [[Number(shop.lat), Number(shop.lng)], [Number(customer.lat), Number(customer.lng)]],
        { color: "#f9105e", weight: 2, opacity: 0.55, dashArray: "6 9" },
      ).addTo(content);
    }

    if (shop) {
      L.marker([Number(shop.lat), Number(shop.lng)], { icon: markerIcon(iconSvg("store", 20, "#fff"), "shop", "SHOP"), keyboard: true })
        .bindPopup(popup(shop.name, "Pickup location"))
        .addTo(content);
    }
    if (customer) {
      L.marker([Number(customer.lat), Number(customer.lng)], { icon: markerIcon(iconSvg("home", 20, "#fff"), "customer", "HOME"), keyboard: true })
        .bindPopup(popup("Delivery address", "Your drop-off location"))
        .addTo(content);
    }
    if (rider && Number.isFinite(rider.lat) && Number.isFinite(rider.lng)) {
      L.marker([Number(rider.lat), Number(rider.lng)], {
        icon: markerIcon(iconSvg("scooter", 20, "#fff"), "rider", "RIDER"),
        keyboard: true,
        zIndexOffset: 1000,
      })
        .bindPopup(popup(rider.name ?? "Your rider", "Live rider position"))
        .addTo(content);
    }

    const signature = JSON.stringify({
      shop: shop ? [shop.lat, shop.lng] : null,
      customer: customer ? [customer.lat, customer.lng] : null,
      routeLength: path.length,
      first: path[0] ?? null,
      last: path[path.length - 1] ?? null,
    });
    if (signature !== fitSignatureRef.current) {
      fitSignatureRef.current = signature;
      fitTimerRef.current = window.setTimeout(() => fitToContent(false), 30);
    }
  }, [shop, customer, rider, route]);

  return (
    <div className="tracking-map-shell">
      <div ref={host} className="order-map" aria-label="Live order tracking map" />
      <div className="map-top-overlay">
        <span className={`map-live-pill ${rider ? "active" : ""}`}>
          <span className="live-dot" />{rider ? "Rider live" : route?.length ? "Road route" : "Order map"}
        </span>
        <button className="map-recenter" onClick={() => fitToContent(true)} aria-label="Recenter map" title="Recenter map">⌖</button>
      </div>
      <div className="map-bottom-overlay">
        <div><span>DISTANCE</span><strong>{distanceM !== undefined ? `${(distanceM / 1000).toFixed(1)} km` : "—"}</strong></div>
        <i />
        <div><span>ESTIMATED ARRIVAL</span><strong>{etaMinutes !== undefined ? `${etaMinutes} min` : "Calculating"}</strong></div>
        <span className="map-provider">OSRM · OSM</span>
      </div>
    </div>
  );
}
