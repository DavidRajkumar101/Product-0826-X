import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import { socketEndpoint } from "./config";

/**
 * One shared socket per signed-in session. The gateway authenticates the JWT
 * in the handshake and joins the user to their private rooms, so pages can
 * subscribe to events without passing tokens around. The gateway listens on
 * the `/rt` namespace.
 */
let socket: Socket | null = null;
let currentToken: string | null = null;

export function getSocket(token: string): Socket {
  if (socket && currentToken === token) return socket;
  if (socket) socket.close();
  currentToken = token;
  socket = io(socketEndpoint(), {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    auth: { token },
    reconnection: true,
  });
  return socket;
}

export function closeSocket(): void {
  if (socket) socket.close();
  socket = null;
  currentToken = null;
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
    const client = getSocket(token);
    const listener = (payload: any) => saved.current(payload);
    client.on(event, listener);
    return () => {
      client.off(event, listener);
    };
  }, [token, event]);
}
