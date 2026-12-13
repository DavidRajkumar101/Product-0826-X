import { locationSourceLabel, type LocationMessageData } from "../lib/locations";
import { PinMap } from "./PinMap";

export function LocationMessage({ location }: { location: LocationMessageData }) {
  return (
    <div className="location-message">
      <PinMap lat={location.lat} lng={location.lng} onChange={() => undefined} interactive={false} />
      <div className="location-message-copy">
        <strong>{location.label ?? "Shared location"}</strong>
        <small>{locationSourceLabel(location.source)}{location.accuracyM !== null ? ` · ±${Math.round(location.accuracyM)} m` : ""}</small>
        <a href={location.googleMapsUrl} target="_blank" rel="noreferrer" className="btn secondary sm">Open in Google Maps ↗</a>
      </div>
    </div>
  );
}
