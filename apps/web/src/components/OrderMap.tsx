import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";

interface Point {
  lat: number;
  lng: number;
}

interface OrderMapProps {
  shop: (Point & { name: string }) | null;
  customer: Point | null;
  rider: (Point & { name?: string }) | null;
}

const DEFAULT_CENTER: L.LatLngExpression = [13.0418, 80.2341]; // T. Nagar

function markerIcon(glyph: string, className: string): L.DivIcon {
  return L.divIcon({
    html: `<span class="map-marker ${className}">${glyph}</span>`,
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

/** Live OpenStreetMap view of the shop, delivery address, and rider. */
export function OrderMap({ shop, customer, rider }: OrderMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!host.current || mapRef.current) return;
    const map = L.map(host.current, { zoomControl: true });
    map.setView(DEFAULT_CENTER, 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    window.setTimeout(() => map.invalidateSize(), 0);

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markers = markersRef.current;
    if (!map || !markers) return;
    markers.clearLayers();
    const points: L.LatLngExpression[] = [];

    if (shop) {
      const point: L.LatLngExpression = [Number(shop.lat), Number(shop.lng)];
      L.marker(point, { icon: markerIcon("🏪", "shop") }).bindPopup(shop.name).addTo(markers);
      points.push(point);
    }
    if (customer) {
      const point: L.LatLngExpression = [Number(customer.lat), Number(customer.lng)];
      L.marker(point, { icon: markerIcon("🏠", "customer") }).bindPopup("Delivery address").addTo(markers);
      points.push(point);
    }
    if (rider && Number.isFinite(rider.lat) && Number.isFinite(rider.lng)) {
      const point: L.LatLngExpression = [Number(rider.lat), Number(rider.lng)];
      L.marker(point, { icon: markerIcon("🛵", "rider") })
        .bindPopup(rider.name ?? "Rider")
        .addTo(markers);
      points.push(point);
    }

    if (points.length > 1) map.fitBounds(L.latLngBounds(points).pad(0.35));
    else if (points.length === 1) map.setView(points[0]!, 15);
    else map.setView(DEFAULT_CENTER, 14);
  }, [shop, customer, rider]);

  return <div ref={host} className="order-map" aria-label="Order tracking map" />;
}
