'use client';

import { io, type Socket } from 'socket.io-client';
import { API_URL } from '@/lib/api/client';

/**
 * One Socket.IO connection to the backend's `/rt` namespace, authenticated by the session or
 * guest cookie. Rooms are joined on request; the server checks access on every join.
 */
let socket: Socket | null = null;

export function getSocket(): Socket {
  socket ??= io(`${API_URL}/rt`, { path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
  return socket;
}

/** Join a room now and after every reconnect. Returns a cleanup that stops re-joining. */
export function joinRoom(room: string): () => void {
  const s = getSocket();
  const join = () => s.emit('join', { room });
  if (s.connected) join();
  s.on('connect', join);
  return () => {
    s.off('connect', join);
  };
}
