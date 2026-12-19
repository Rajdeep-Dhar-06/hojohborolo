"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { computeRemainingMs, getEffectivePhase } from "@/lib/scoring";
import type { LiveStateResponse, StagePhase } from "@/types/event";

export type ConnectionMode = "polling" | "reconnecting";

export interface UseLiveEventResult {
  state: LiveStateResponse | null;
  remainingMs: number;
  effectivePhase: StagePhase;
  connectionMode: ConnectionMode;
  loading: boolean;
  error: string | null;
  refresh: (options?: { fresh?: boolean }) => Promise<void>;
  applyState: (live: LiveStateResponse) => void;
}

const POLL_INTERVAL_MS = 1500;
const POLL_JITTER_MS = 350;

export function useLiveEvent(options?: {
  onStateUpdate?: (next: LiveStateResponse) => void;
}): UseLiveEventResult {
  const [state, setState] = useState<LiveStateResponse | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [effectivePhase, setEffectivePhase] = useState<StagePhase>("idle");
  const [connectionMode, setConnectionMode] =
    useState<ConnectionMode>("polling");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const clockOffsetRef = useRef<number>(0);
  const requestSeqRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const stateRef = useRef<LiveStateResponse | null>(null);
  const onUpdateRef = useRef(options?.onStateUpdate);
  onUpdateRef.current = options?.onStateUpdate;

  const applyState = useCallback((live: LiveStateResponse) => {
    clockOffsetRef.current = live.serverNow - Date.now();
    stateRef.current = live;
    setState(live);
    setRemainingMs(computeRemainingMs(live.stageState, live.serverNow));
    setEffectivePhase(getEffectivePhase(live.stageState));
    setConnectionMode("polling");
    setError(null);
    setLoading(false);
    onUpdateRef.current?.(live);
  }, []);

  const fetchLatest = useCallback(async (force = false, fresh = false) => {
    if (inFlightRef.current && !force) {
      return;
    }
    inFlightRef.current = true;
    const seq = ++requestSeqRef.current;
    const t0 = Date.now();
    try {
      const url = fresh ? "/api/state?fresh=1" : "/api/state";
      const res = await fetch(url, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = await res.json();
      const t1 = Date.now();

      if (seq !== requestSeqRef.current) {
        return;
      }

      if (!res.ok) {
        throw new Error(data?.error || "Unable to fetch live stage state.");
      }

      const live = data as LiveStateResponse;
      clockOffsetRef.current = live.serverNow - Math.round((t0 + t1) / 2);
      stateRef.current = live;
      setState(live);
      setRemainingMs(computeRemainingMs(live.stageState, live.serverNow));
      setEffectivePhase(getEffectivePhase(live.stageState));
      setConnectionMode("polling");
      setError(null);
      setLoading(false);
      onUpdateRef.current?.(live);
    } catch (err) {
      if (seq !== requestSeqRef.current) {
        return;
      }
      setConnectionMode("reconnecting");
      setError(
        err instanceof Error ? err.message : "Network error syncing state."
      );
      setLoading(false);
    } finally {
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
      }
    }
  }, []);

  const refresh = useCallback(
    (opts?: { fresh?: boolean }) => fetchLatest(true, Boolean(opts?.fresh)),
    [fetchLatest]
  );

  // Initial fetch, jittered periodic polling, and focus/online resync
  useEffect(() => {
    void fetchLatest(true, false);

    const intervalMs =
      POLL_INTERVAL_MS + Math.floor(Math.random() * POLL_JITTER_MS);
    const pollId = setInterval(() => {
      void fetchLatest(false, false);
    }, intervalMs);

    const handleFocusOrOnline = () => {
      void fetchLatest(true, false);
    };

    window.addEventListener("focus", handleFocusOrOnline);
    window.addEventListener("online", handleFocusOrOnline);
    return () => {
      clearInterval(pollId);
      window.removeEventListener("focus", handleFocusOrOnline);
      window.removeEventListener("online", handleFocusOrOnline);
    };
  }, [fetchLatest]);

  // Smooth server-synced countdown tick (150ms)
  useEffect(() => {
    const interval = setInterval(() => {
      const current = stateRef.current;
      if (!current) return;
      const syncedNow = Date.now() + clockOffsetRef.current;
      setRemainingMs(computeRemainingMs(current.stageState, syncedNow));
      setEffectivePhase(getEffectivePhase(current.stageState));
    }, 150);
    return () => clearInterval(interval);
  }, []);

  return {
    state,
    remainingMs,
    effectivePhase,
    connectionMode,
    loading,
    error,
    refresh,
    applyState,
  };
}
