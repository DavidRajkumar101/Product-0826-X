import { useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";
import { socketEndpoint } from "./config";

/**
 * One shared socket per signed-in session. Socket.IO loads only when a view
 * first subscribes, keeping it out of the initial route payload.
 */
let socket: Socket | null = null;
let currentToken: string | null = null;
let loading: Promise<Socket> | null = null;
let generation = 0;

export async function getSocket(token: string): Promise<Socket> {
  if (socket && currentToken === token) return socket;
  if (loading && currentToken === token) return loading;

  if (socket) {
    socket.close();
    socket = null;
  }
  const ownGeneration = ++generation;
  currentToken = token;

  const pending = (async () => {
    const { io } = await import("socket.io-client");
    if (ownGeneration !== generation || currentToken !== token) throw new Error("Socket request superseded");
    const client = io(socketEndpoint(), {
      path: "/socket.io",
      transports: ["websocket", "polling"],
      auth: { token },
      reconnection: true,
    });
    socket = client;
    return client;
  })();
  loading = pending;
  try {
    return await pending;
  } finally {
    if (loading === pending) loading = null;
  }
}

export function closeSocket(): void {
  generation += 1;
  if (socket) socket.close();
  socket = null;
  currentToken = null;
  loading = null;
}

/** Subscribes to a gateway event for as long as the component is mounted. */
export function useSocketEvent(
  token: string | null,
  event: string,
  handler: (payload: any) => void,
): void {
  const saved = useRef(handler);
  saved.current = handler;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const listener = (payload: any) => saved.current(payload);
    let client: Socket | null = null;
    void getSocket(token).then((connected) => {
      if (cancelled) return;
      client = connected;
      client.on(event, listener);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      client?.off(event, listener);
    };
  }, [token, event]);
}
