import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  fetchDevicePack,
  sendHeartbeat,
  submitLiveState,
  submitResult,
  type PairResponse,
} from './lib/api';
import { clearPackCache, loadPackCache, savePackCache } from './lib/cache';
import { startDisplayPublisher } from './lib/display';
import {
  applyOverride,
  buildMatches,
  sortMatches,
  type DevicePack,
  type MatchOverride,
} from './lib/pack';
import {
  enqueueResult,
  enqueueState,
  loadOverrides,
  loadQueue,
  removeAction,
  saveOverrides,
  saveQueue,
  type PendingAction,
} from './lib/queue';
import { loadPrefs, savePrefs, type DesktopPrefs } from './lib/prefs';
import { connectRealtime } from './lib/realtime';
import { clearSession, loadSession, saveSession, type DeviceSession } from './lib/session';
import { OperatorScreen } from './pages/OperatorScreen';
import { PairingScreen } from './pages/PairingScreen';

export function OperatorApp() {
  const [session, setSession] = useState<DeviceSession | null>(() => loadSession());
  const [pack, setPack] = useState<DevicePack | null>(() => loadPackCache());
  const [prefs, setPrefs] = useState<DesktopPrefs>(() => loadPrefs());
  const [overrides, setOverrides] = useState<Record<string, MatchOverride>>(() => loadOverrides());
  const [queue, setQueue] = useState<PendingAction[]>(() => loadQueue());
  const [online, setOnline] = useState(() => navigator.onLine);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(pack?.generatedAt ?? null);
  const sessionRef = useRef<DeviceSession | null>(session);
  const flushingRef = useRef(false);
  sessionRef.current = session;

  useEffect(() => {
    startDisplayPublisher();
  }, []);

  // Keep the document theme in sync with the saved preference. The inline
  // script in index.html applies it before first paint; this effect covers
  // live changes from the header button and the settings dialog.
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.style.colorScheme = prefs.theme;
  }, [prefs.theme]);

  const refreshPack = useCallback(async (silent = false) => {
    const current = sessionRef.current;
    if (!current) return;
    if (!silent) setRefreshing(true);
    try {
      const next = await fetchDevicePack(current.token);
      setPack(next);
      savePackCache(next);
      setOnline(true);
      setSyncError(null);
      setLastSync(next.generatedAt);
      setOverrides((previous) => {
        const terminal = new Set(
          buildMatches(next)
            .filter((match) => match.status === 'completed' || match.status === 'walkover')
            .map((match) => match.id),
        );
        let changed = false;
        const copy = { ...previous };
        for (const id of Object.keys(copy)) {
          if (terminal.has(id)) {
            delete copy[id];
            changed = true;
          }
        }
        if (changed) saveOverrides(copy);
        return changed ? copy : previous;
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          clearSession();
          clearPackCache();
          setSession(null);
          setPack(null);
          setSyncError('Sesi perangkat tidak valid. Silakan pairing ulang.');
          return;
        }
        if (error.offline) {
          setOnline(false);
          if (!silent) setSyncError('Mode offline — memakai data turnamen yang tersimpan.');
        } else if (!silent) {
          setSyncError(error.message);
        }
      } else if (!silent) {
        setSyncError('Gagal memuat data turnamen.');
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  const flushQueue = useCallback(async () => {
    const current = sessionRef.current;
    if (!current || flushingRef.current) return;
    if (!navigator.onLine) {
      setOnline(false);
      return;
    }
    const items = loadQueue();
    if (items.length === 0) {
      setQueue(items);
      return;
    }
    flushingRef.current = true;
    let changed = false;
    for (const action of items) {
      try {
        if (action.kind === 'state') {
          await submitLiveState(current.token, action.matchId, action.payload);
        } else {
          await submitResult(current.token, action.matchId, action.payload);
        }
        setQueue(removeAction(action.id));
        changed = true;
        setOnline(true);
      } catch (error) {
        if (error instanceof ApiError && error.offline) {
          setOnline(false);
          setSyncError('Koneksi terputus — hasil tetap tersimpan di perangkat ini.');
          break;
        }
        // A rejected payload must not block the rest of the queue.
        setQueue(removeAction(action.id));
        changed = true;
        setSyncError(
          error instanceof ApiError ? error.message : 'Sebagian antrean gagal dikirim.',
        );
      }
    }
    flushingRef.current = false;
    if (changed) {
      setLastSync(new Date().toISOString());
      void refreshPack(true);
    }
  }, [refreshPack]);

  useEffect(() => {
    if (!session) return;
    void refreshPack();
  }, [session, refreshPack]);

  useEffect(() => {
    if (!session) return;
    let timer: number | undefined;
    const disconnect = connectRealtime(session.competition.slug, session.device.id, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refreshPack(true), 900);
    });
    return () => {
      window.clearTimeout(timer);
      disconnect();
    };
  }, [session, refreshPack]);

  // Polling fallback for deployments without Socket.IO (Vercel serverless).
  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void refreshPack(true);
      }
    }, 20_000);
    return () => window.clearInterval(id);
  }, [session, refreshPack]);

  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => {
      void sendHeartbeat(session.token)
        .then(() => setOnline(true))
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.offline) setOnline(false);
        });
    }, 30_000);
    return () => window.clearInterval(id);
  }, [session]);

  useEffect(() => {
    if (!session) return;
    void flushQueue();
    const id = window.setInterval(() => {
      if (loadQueue().length > 0) void flushQueue();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [session, flushQueue]);

  useEffect(() => {
    const up = () => {
      setOnline(true);
      void flushQueue();
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, [flushQueue]);

  useEffect(() => {
    const onFocus = () => {
      if (sessionRef.current) void refreshPack(true);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshPack]);

  const handlePaired = useCallback((response: PairResponse) => {
    const next: DeviceSession = {
      token: response.token,
      device: response.device,
      competition: response.competition,
      pairedAt: new Date().toISOString(),
    };
    saveSession(next);
    setSession(next);
    setPack(loadPackCache());
    setOnline(true);
    setSyncError(null);
  }, []);

  const handleUnpair = useCallback(() => {
    const pending = loadQueue().length;
    const message =
      pending > 0
        ? `Masih ada ${pending} hasil yang belum tersinkron. Putuskan perangkat dan hapus antrean?`
        : 'Putuskan perangkat ini dari turnamen?';
    if (!window.confirm(message)) return;
    clearSession();
    clearPackCache();
    saveQueue([]);
    saveOverrides({});
    setSession(null);
    setPack(null);
    setOverrides({});
    setQueue([]);
    setSyncError(null);
  }, []);

  const handleQueueState = useCallback(
    (matchId: string, payload: { result?: unknown; scoreA?: number | null; scoreB?: number | null }) => {
      setQueue(enqueueState(matchId, payload));
    },
    [],
  );

  const handleRecordResult = useCallback((matchId: string, override: MatchOverride) => {
    setOverrides((previous) => {
      const next = { ...previous, [matchId]: override };
      saveOverrides(next);
      return next;
    });
  }, []);

  const handleSavePrefs = useCallback((next: DesktopPrefs) => {
    setPrefs(next);
    savePrefs(next);
  }, []);

  const handleQueueResult = useCallback(
    (
      matchId: string,
      payload: {
        winner: 'aka' | 'ao';
        scoreA?: number | null;
        scoreB?: number | null;
        result?: unknown;
      },
      override: MatchOverride,
    ) => {
      setQueue(enqueueResult(matchId, payload));
      handleRecordResult(matchId, override);
    },
    [handleRecordResult],
  );

  // Every published match (including byes and waiting slots) feeds the
  // read-only bracket, schedule, and medal views.
  const allMatches = useMemo(
    () => buildMatches(pack).map((match) => applyOverride(match, overrides[match.id])),
    [pack, overrides],
  );

  const matches = useMemo(
    () =>
      // Hide BYEs and matches whose participants are still TBD; they are not
      // actionable for the tatami operator and only add noise to the schedule.
      sortMatches(allMatches.filter((match) => match.a && match.b)),
    [allMatches],
  );

  if (!session) {
    return (
      <PairingScreen
        onPaired={handlePaired}
        theme={prefs.theme}
        onToggleTheme={() =>
          handleSavePrefs({
            ...prefs,
            theme: prefs.theme === 'dark' ? 'light' : 'dark',
          })
        }
      />
    );
  }

  return (
    <OperatorScreen
      session={session}
      pack={pack}
      matches={matches}
      allMatches={allMatches}
      online={online}
      queueCount={queue.length}
      lastSync={lastSync}
      refreshing={refreshing}
      syncError={syncError}
      onRefresh={() => void refreshPack()}
      onUnpair={handleUnpair}
      onQueueState={handleQueueState}
      onQueueResult={handleQueueResult}
      onRecordResult={handleRecordResult}
      onSavePrefs={handleSavePrefs}
      prefs={prefs}
      onSaved={() => void refreshPack(true)}
    />
  );
}
