import { useEffect, useRef } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { io, type Socket } from 'socket.io-client';
import { API_ORIGIN } from './api';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_ANON_KEY = (
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
)?.trim();

/** True when the web app talks to Supabase Realtime instead of the API Socket.IO server. */
export const usesSupabaseRealtime = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const POLL_INTERVAL_MS = 20_000;
const SAFETY_POLL_INTERVAL_MS = 60_000;

let socket: Socket | null = null;
let supabase: SupabaseClient | null = null;
let channelSeq = 0;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_ORIGIN, {
      path: '/socket.io',
      autoConnect: true,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}

function getSupabase(): SupabaseClient {
  if (!supabase) {
    supabase = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return supabase;
}

type Handler = (payload: unknown) => void;
type RealtimeTable = 'matches' | 'results' | 'draws' | 'events';

/**
 * Supabase filters only support one `column=eq.value` per subscription. Event
 * rooms can therefore filter by `event_id`, while competition rooms (keyed by
 * slug instead of UUID) are left unfiltered and rely on RLS + query refreshes.
 */
function tableFilter(room: string, table: RealtimeTable): string | undefined {
  if (!room.startsWith('event:')) return undefined;
  const eventId = room.slice('event:'.length);
  return table === 'events' ? `id=eq.${eventId}` : `event_id=eq.${eventId}`;
}

/**
 * Realtime can be unavailable (Socket.IO disabled on serverless, RLS or
 * publication not configured yet). Every room keeps a slow polling fallback so
 * the admin site and live scoreboard still update without websockets.
 */
export function useRoom(room: string | null | undefined, handlers: Record<string, Handler>): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!room) return;

    let disposed = false;
    let pollTimer: number | null = null;
    let pollDelay = POLL_INTERVAL_MS;
    const poll = () => {
      if (document.visibilityState === 'hidden') return;
      for (const handler of Object.values(handlersRef.current)) {
        handler({ source: 'poll' });
      }
    };
    const startPolling = (delay = POLL_INTERVAL_MS) => {
      if (pollTimer != null && pollDelay === delay) return;
      if (pollTimer != null) window.clearInterval(pollTimer);
      pollDelay = delay;
      pollTimer = window.setInterval(poll, delay);
    };
    const stopPolling = () => {
      if (pollTimer == null) return;
      window.clearInterval(pollTimer);
      pollTimer = null;
    };

    if (usesSupabaseRealtime) {
      const client = getSupabase();
      const timers = new Map<string, number>();
      const fire = (event: string) => {
        const previous = timers.get(event);
        if (previous) window.clearTimeout(previous);
        timers.set(
          event,
          window.setTimeout(() => {
            timers.delete(event);
            handlersRef.current[event]?.({ source: 'supabase' });
          }, 120),
        );
      };
      const change = (table: RealtimeTable) => {
        const filter = tableFilter(room, table);
        return {
          event: '*' as const,
          schema: 'public',
          table,
          ...(filter ? { filter } : {}),
        };
      };

      // Poll until the channel reports SUBSCRIBED. If it later errors, polling
      // resumes automatically.
      startPolling();

      channelSeq += 1;
      const channel = client
        .channel(`tatami:${room}:${channelSeq}`)
        .on('postgres_changes', change('matches'), () => {
          fire('match:update');
          fire('match:state');
          fire('schedule:update');
        })
        .on('postgres_changes', change('results'), () => fire('results:update'))
        .on('postgres_changes', change('draws'), () => fire('draw:update'))
        .on('postgres_changes', change('events'), () => {
          fire('draw:update');
          fire('schedule:update');
        })
        .subscribe((status) => {
          if (disposed) return;
          if (status === 'SUBSCRIBED') startPolling(SAFETY_POLL_INTERVAL_MS);
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            startPolling(POLL_INTERVAL_MS);
          }
        });

      return () => {
        disposed = true;
        stopPolling();
        for (const timer of timers.values()) window.clearTimeout(timer);
        timers.clear();
        void client.removeChannel(channel);
      };
    }

    const active = getSocket();
    const listeners = Object.keys(handlersRef.current).map((event) => {
      const listener = (payload: unknown) => handlersRef.current[event]?.(payload);
      active.on(event, listener);
      return [event, listener] as const;
    });
    const join = () => {
      active.emit('join', room);
      startPolling(SAFETY_POLL_INTERVAL_MS);
    };
    const onDisconnect = () => startPolling(POLL_INTERVAL_MS);
    active.on('connect', join);
    active.on('disconnect', onDisconnect);
    if (active.connected) join();
    else {
      active.emit('join', room);
      startPolling();
    }

    return () => {
      disposed = true;
      stopPolling();
      active.off('connect', join);
      active.off('disconnect', onDisconnect);
      active.emit('leave', room);
      for (const [event, listener] of listeners) active.off(event, listener);
    };
  }, [room]);
}
