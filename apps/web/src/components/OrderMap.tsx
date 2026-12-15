import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { iconSvg, Icon } from "./Icon";
import { Pulse, Haptics } from "./motion";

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
  etaRange?: { min: number; max: number } | null;
  status?: "PICKUP_PENDING" | "AT_SHOP" | "PICKED_UP" | "OUT_FOR_DELIVERY" | "DELIVERED";
  deliveryCode?: string | null;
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
export function OrderMap({ shop, customer, rider, route, distanceM, etaMinutes, etaRange, status, deliveryCode }: OrderMapProps) {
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

  // Pulsing rider pin using Leaflet custom marker with Pulse
  const createPulsingRiderIcon = () => {
    const div = document.createElement("div");
    div.className = "tracking-marker rider pulsing";
    div.innerHTML = `
      <span class="tracking-marker-ring"></span>
      <span class="tracking-marker-core"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17" r="2"/><circle cx="18.5" cy="17" r="2"/><path d="M7.5 17h6.2l3-8h2.3M10 6h3.6l1.6 5.5M5.5 15 8 9h4"/></svg></span>
      <span class="tracking-marker-label">RIDER</span>
    `;
    
    // Add pulsing ring via CSS animation
    const style = document.createElement("style");
    style.textContent = `
      .tracking-marker.rider.pulsing::before {
        content: "";
        position: absolute;
        inset: -4px;
        border: 2px solid var(--brand);
        border-radius: 50%;
        animation: pulse-ring 2s ease-out infinite;
        pointer-events: none;
      }
      @keyframes pulse-ring {
        0% { transform: scale(1); opacity: 0.6; }
        100% { transform: scale(1.8); opacity: 0; }
      }
    `;
    div.appendChild(style);
    
    return L.divIcon({
      html: div.outerHTML,
      className: "tracking-marker-icon",
      iconSize: [58, 70],
      iconAnchor: [29, 58],
    });
  };

  // Status chip color mapping
  const getStatusColor = (status: string) => {
    switch (status) {
      case "PICKUP_PENDING": return "var(--brand)";
      case "AT_SHOP": return "var(--ok)";
      case "PICKED_UP": return "var(--brand)";
      case "OUT_FOR_DELIVERY": return "var(--accent)";
      case "DELIVERED": return "var(--ok)";
      default: return "var(--muted)";
    }
  };
  
  const getStatusLabel = (status: string) => {
    switch (status) {
      case "PICKUP_PENDING": return "Waiting for pickup";
      case "AT_SHOP": return "At shop";
      case "PICKED_UP": return "Picked up";
      case "OUT_FOR_DELIVERY": return "Out for delivery";
      case "DELIVERED": return "Delivered";
      default: return status;
    }
  };

  const [showCode, setShowCode] = useState(false);

  return (
    <div className="tracking-map-shell">
      <div ref={host} className="order-map" aria-label="Live order tracking map" />
      <div className="map-top-overlay">
        <span className={`map-live-pill ${rider ? "active" : ""}`}>
          <Pulse size={8} color={rider ? "var(--ok)" : "var(--brand)"} />
          {rider ? "Rider live" : route?.length ? "Road route" : "Order map"}
        </span>
        <button className="map-recenter" onClick={() => fitToContent(true)} aria-label="Recenter map" title="Recenter map">
          <Icon name="compass" size={16} />
        </button>
      </div>
      
      {/* Status chips */}
      {status && (
        <div className="map-status-chips">
          <motion.span
            className="status-chip"
            layout
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 340, damping: 26 }}
            style={{ background: getStatusColor(status), color: "#fff" }}
          >
            <Icon name={status === "DELIVERED" ? "checkCircle" : "bolt"} size={10} className="icon-inline" />
            {getStatusLabel(status)}
          </motion.span>
        </div>
      )}
      
      {/* ETA Range with confidence bar */}
      {(etaMinutes !== undefined || etaRange) && (
        <div className="map-eta-range">
          <div className="eta-label">ESTIMATED ARRIVAL</div>
          <div className="eta-value">
            {etaRange ? (
              <>
                <span>{etaRange.min}–{etaRange.max} min</span>
                <div className="eta-confidence-bar">
                  <motion.div
                    className="eta-confidence-fill"
                    initial={{ width: 0 }}
                    animate={{ width: "78%" }}
                    transition={{ delay: 0.3, type: "spring", stiffness: 340, damping: 26 }}
                  />
                </div>
              </>
            ) : (
              `${etaMinutes} min`
            )}
          </div>
        </div>
      )}
      
      {/* Delivery Code Reveal */}
      {deliveryCode && (
        <motion.div
          className="delivery-code-reveal"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, type: "spring", stiffness: 340, damping: 26 }}
        >
          <div className="code-label">Delivery code</div>
          <div className="code-digits" onClick={() => { setShowCode(!showCode); Haptics.codeReveal(); }}>
            {showCode ? deliveryCode.split("").map((digit, i) => (
              <motion.kbd
                key={i}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.05, type: "spring", stiffness: 420, damping: 28 }}
              >
                {digit}
              </motion.kbd>
            )) : (
              <span className="code-mask">••••</span>
            )}
          </div>
          <div className="code-hint">{showCode ? "Tap to hide" : "Tap to reveal"}</div>
        </motion.div>
      )}
      
      <div className="map-bottom-overlay">
        <div><span>DISTANCE</span><strong>{distanceM !== undefined ? `${(distanceM / 1000).toFixed(1)} km` : "—"}</strong></div>
        <i />
        <div><span>ESTIMATED ARRIVAL</span><strong>{etaMinutes !== undefined ? `${etaMinutes} min` : "Calculating"}</strong></div>
        <span className="map-provider">OSRM · OSM</span>
      </div>
    </div>
  );
}
