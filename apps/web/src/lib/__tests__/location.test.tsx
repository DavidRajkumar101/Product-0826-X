import React, { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOCATION, LocationProvider, useLocation } from "../location";

const nativeMocks = vi.hoisted(() => ({
  native: false,
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  getCurrentPosition: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => nativeMocks.native },
}));

vi.mock("@capacitor/geolocation", () => ({
  Geolocation: {
    checkPermissions: nativeMocks.checkPermissions,
    requestPermissions: nativeMocks.requestPermissions,
    getCurrentPosition: nativeMocks.getCurrentPosition,
  },
}));

const browserGetCurrentPosition = vi.fn();
const fetchMock = vi.fn();
Object.defineProperty(navigator, "geolocation", {
  configurable: true,
  value: { getCurrentPosition: browserGetCurrentPosition },
});
vi.stubGlobal("fetch", fetchMock);

function LocationProbe() {
  const { location, locating, locationError, useMyLocation } = useLocation();
  return (
    <div>
      <output data-testid="label">{location.label}</output>
      <output data-testid="coordinates">{location.lat},{location.lng}</output>
      <output data-testid="locating">{locating ? "loading" : "idle"}</output>
      <output data-testid="error">{locationError}</output>
      <button onClick={useMyLocation}>Retry location</button>
    </div>
  );
}

function renderProvider(strict = true) {
  const provider = <LocationProvider><LocationProbe /></LocationProvider>;
  return render(strict ? <StrictMode>{provider}</StrictMode> : provider);
}

describe("LocationProvider launch detection", () => {
  beforeEach(() => {
    localStorage.clear();
    nativeMocks.native = false;
    nativeMocks.checkPermissions.mockReset();
    nativeMocks.requestPermissions.mockReset();
    nativeMocks.getCurrentPosition.mockReset();
    browserGetCurrentPosition.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ display_name: "Automatically resolved address" }),
    });
    nativeMocks.checkPermissions.mockResolvedValue({ location: "granted", coarseLocation: "granted" });
    nativeMocks.requestPermissions.mockResolvedValue({ location: "granted", coarseLocation: "granted" });
    nativeMocks.getCurrentPosition.mockResolvedValue({
      coords: { latitude: 13.0827, longitude: 80.2707, accuracy: 12 },
    });
  });

  it("requests browser GPS exactly once under Strict Mode and resolves the launch address", async () => {
    browserGetCurrentPosition.mockImplementation((success) => {
      success({ coords: { latitude: 13.0827, longitude: 80.2707, accuracy: 12 } });
    });

    renderProvider();

    await waitFor(() => expect(browserGetCurrentPosition).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("label")).toHaveTextContent("Automatically resolved address"));
    expect(screen.getByTestId("coordinates")).toHaveTextContent("13.0827,80.2707");
    expect(screen.getByTestId("locating")).toHaveTextContent("idle");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem("nego.location") || "{}").label).toBe("Automatically resolved address");
  });

  it("shows the existing actionable error and preserves the fallback when launch permission is denied", async () => {
    browserGetCurrentPosition.mockImplementation((_success, failure) => {
      failure({ code: 1, message: "Permission denied" });
    });

    renderProvider();

    await waitFor(() => expect(screen.getByTestId("error")).toHaveTextContent("Location permission is off"));
    expect(screen.getByTestId("label")).toHaveTextContent(DEFAULT_LOCATION.label);
    expect(browserGetCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("uses the existing Android permission flow exactly once on launch", async () => {
    nativeMocks.native = true;
    nativeMocks.checkPermissions.mockResolvedValue({ location: "prompt", coarseLocation: "prompt" });

    renderProvider();

    await waitFor(() => expect(nativeMocks.requestPermissions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(nativeMocks.getCurrentPosition).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("label")).toHaveTextContent("Automatically resolved address"));
    expect(nativeMocks.requestPermissions).toHaveBeenCalledWith({ permissions: ["location"] });
    expect(browserGetCurrentPosition).not.toHaveBeenCalled();
  });

  it("does not duplicate an in-flight request and allows manual retry after completion", async () => {
    const pendingSuccess: Array<(position: unknown) => void> = [];
    browserGetCurrentPosition.mockImplementation((success) => pendingSuccess.push(success));

    renderProvider(false);
    const retry = screen.getByRole("button", { name: "Retry location" });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(browserGetCurrentPosition).toHaveBeenCalledTimes(1);

    pendingSuccess[0]?.({ coords: { latitude: 13.0827, longitude: 80.2707 } });
    await waitFor(() => expect(screen.getByTestId("locating")).toHaveTextContent("idle"));

    fireEvent.click(retry);
    expect(browserGetCurrentPosition).toHaveBeenCalledTimes(2);
    pendingSuccess[1]?.({ coords: { latitude: 13.083, longitude: 80.271 } });
    await waitFor(() => expect(screen.getByTestId("locating")).toHaveTextContent("idle"));
  });
});
