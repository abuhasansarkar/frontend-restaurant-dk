'use client';

import { useSyncExternalStore } from 'react';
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
const joins = new Map<string, { users: number; join: () => void }>();
export function joinRoom(room: string): () => void {
  const s = getSocket();
  let entry = joins.get(room);
  if (!entry) {
    const join = () => {
      s.emit('join', { room });
    };
    entry = { users: 0, join };
    joins.set(room, entry);
    if (s.connected) join();
    s.on('connect', join);
  }
  entry.users++;
  const current = entry;
  return () => {
    if (--current.users === 0) {
      s.off('connect', current.join);
      if (s.connected) s.emit('leave', { room });
      joins.delete(room);
    }
  };
}

const subscribeConnection = (onChange: () => void) => {
  const s = getSocket();
  s.on('connect', onChange);
  s.on('disconnect', onChange);
  return () => {
    s.off('connect', onChange);
    s.off('disconnect', onChange);
  };
};

/** Whether the live connection is up (`null` while rendering on the server). */
export function useSocketConnected(): boolean | null {
  return useSyncExternalStore(
    subscribeConnection,
    () => getSocket().connected,
    () => null,
  );
}
