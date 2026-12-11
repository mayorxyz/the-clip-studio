import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import type { ImportResult, PipelineStatus, Clip } from "@/lib/types";

// ==========================================
// GLOBAL PIPELINE STORE
// Module-scoped state persists across route navigation
// (module stays loaded for the life of the SPA session).
// Import this same module from Input page AND navbar/layout
// so both read/write one shared source of truth.
// ==========================================

export type StoreState = {
  pipelineStatus: PipelineStatus | null;
  result: ImportResult | null;
  importedClips: Clip[];
  history: { at: string; result: ImportResult }[];
  isRunning: boolean;
};

let state: StoreState = {
  pipelineStatus: null,
  result: null,
  importedClips: [],
  history: [],
  isRunning: false,
};

let listeners: Array<() => void> = [];
function emitChange() {
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}
function getSnapshot() {
  return state;
}
function getServerSnapshot() {
  return state; // module's initial state — no polling has run on the server
}
export function setState(partial: Partial<StoreState>) {
  state = { ...state, ...partial };
  emitChange();
}
export function getState() {
  return state;
}

export function usePipelineStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// ==========================================
// POLLING — lives at module scope, not tied to any component's
// lifecycle, so it keeps running while the user is on another page.
// ==========================================
let pollInterval: number | null = null;

async function fetchStatus() {
  try {
    const status = await api.pipelineStatus();
    setState({ pipelineStatus: status });

    if (!status.running) {
      stopPolling();
      setState({ isRunning: false });

      // Pull the freshly imported clips once the run finishes successfully
      if (status.returncode === 0) {
        try {
          const newClips = await api.listClips({ status: "pending" });
          setState({ importedClips: newClips || [] });
        } catch (e) {
          console.error("Failed to fetch imported clips", e);
        }
      }
    }
  } catch (e) {
    console.error("Polling failed", e);
  }
}

export function startPolling() {
  if (pollInterval) return;
  setState({ isRunning: true });
  fetchStatus();
  pollInterval = window.setInterval(fetchStatus, 1500);
}

export function stopPolling() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
}

export function clearRun() {
  // Clears the current run's result/status/clips (kept separate from history,
  // and refuses to clear mid-run so an active poll can't be wiped out from under itself).
  if (state.isRunning) return;
  setState({ pipelineStatus: null, result: null, importedClips: [] });
}

export function clearHistory() {
  setState({ history: [] });
}

// Convenience wrapper: trigger backend run + start polling in one call
export async function runPipeline() {
  try {
    const res = await api.runPipeline();
    setState({ isRunning: true, pipelineStatus: null });
    startPolling();
    return res;
  } catch (e) {
    setState({ isRunning: false });
    throw e;
  }
}

// Auto-resume polling if a pipeline run is already active on page load/refresh
(async () => {
  try {
    const status = await api.pipelineStatus();
    setState({ pipelineStatus: status });
    if (status.running) startPolling();
  } catch (e) {
    // no-op — backend may not be reachable yet
  }
})();