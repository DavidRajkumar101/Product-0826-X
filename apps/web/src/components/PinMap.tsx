import { useEffect, useRef } from "react";
import type { LeafletMouseEvent, Map as LeafletMap, Marker } from "leaflet";

interface PinMapProps {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
  interactive?: boolean;
}

/** A small controlled Leaflet map; no React-Leaflet wrapper is required. */
export function PinMap({ lat, lng, onChange, interactive = true }: PinMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const coordinates = useRef({ lat, lng });
  const changeRef = useRef(onChange);
  coordinates.current = { lat, lng };
  changeRef.current = onChange;

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;

    void Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]).then(([L]) => {
      if (disposed || !host.current || mapRef.current) return;
      const initial = coordinates.current;
      const map = L.map(host.current, {
        zoomControl: true,
        scrollWheelZoom: false,
        attributionControl: true,
      }).setView([initial.lat, initial.lng], 16);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        detectRetina: true,
        className: "dark-osm-tiles",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const icon = L.divIcon({
        className: "pin-map-marker-icon",
        html: '<span class="pin-map-marker" aria-hidden="true">⌖</span>',
        iconSize: [44, 52],
        iconAnchor: [22, 46],
      });
      const marker = L.marker([initial.lat, initial.lng], {
        draggable: interactive,
        keyboard: true,
        icon,
        title: interactive ? "Delivery location. Drag to adjust." : "Location pin",
        alt: interactive ? "Delivery location pin" : "Location pin",
      }).addTo(map);
      marker.on("dragend", () => {
        const point = marker.getLatLng();
        changeRef.current(point.lat, point.lng);
      });
      if (interactive) {
        map.on("click", (event: LeafletMouseEvent) => {
          changeRef.current(event.latlng.lat, event.latlng.lng);
        });
      }
      mapRef.current = map;
      markerRef.current = marker;
      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(() => map.invalidateSize());
        resizeObserver.observe(host.current);
      }
      window.setTimeout(() => {
        if (!disposed) map.invalidateSize();
      }, 0);
    }).catch(() => undefined);

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    markerRef.current?.setLatLng([lat, lng]);
    mapRef.current?.panTo([lat, lng], { animate: false });
  }, [lat, lng]);

  return (
    <div className="pin-map-shell">
      <div
        ref={host}
        className="pin-map"
        aria-label={interactive ? "Delivery pin map. Drag the pin or select a point to adjust the location." : "Shop location map"}
      />
      {interactive ? <p className="hint">Drag the pin or tap the map to fine-tune the entrance. You can also edit the coordinates below.</p> : null}
    </div>
  );
}
