import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Socket } from "socket.io-client";

const { mockIo } = vi.hoisted(() => ({ mockIo: vi.fn() }));
vi.mock("socket.io-client", () => ({ io: mockIo }));
import { closeSocket, getSocket, useSocketEvent } from "../socket";

function client() {
  return { on: vi.fn(), off: vi.fn(), close: vi.fn(), emit: vi.fn() } as unknown as Socket;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("dynamic Socket.IO loading", () => {
  beforeEach(() => {
    mockIo.mockImplementation((_url: string, options: { auth: { token: string } }) => {
      const value = client();
      Object.assign(value, { token: options.auth.token });
      return value;
    });
  });

  afterEach(() => {
    closeSocket();
    vi.clearAllMocks();
  });

  it("shares in-flight and established connections for the same token", async () => {
    const [first, second] = await Promise.all([getSocket("a"), getSocket("a")]);
    expect(first).toBe(second);
    expect(await getSocket("a")).toBe(first);
    expect(mockIo).toHaveBeenCalledTimes(1);
  });

  it("closes the old token socket when replacing it", async () => {
    const first = await getSocket("a");
    const second = await getSocket("b");
    expect(second).not.toBe(first);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(mockIo).toHaveBeenCalledTimes(2);
  });

  it("does not create a socket when closeSocket wins a pending load", async () => {
    const pending = getSocket("a");
    closeSocket();
    await expect(pending).rejects.toThrow("Socket request superseded");
    expect(mockIo).not.toHaveBeenCalled();
  });

  it("subscribes and cleans up listeners without attaching after unmount", async () => {
    const handler = vi.fn();
    const mounted = renderHook(({ token }) => useSocketEvent(token, "order.updated", handler), { initialProps: { token: "a" as string | null } });
    await flush();
    const connected = await getSocket("a");
    expect(connected.on).toHaveBeenCalledWith("order.updated", expect.any(Function));
    mounted.unmount();
    expect(connected.off).toHaveBeenCalledWith("order.updated", expect.any(Function));

    const second = renderHook(() => useSocketEvent("a", "order.updated", handler));
    second.unmount();
    await flush();
    expect(connected.on).toHaveBeenCalledTimes(1);
  });
});
