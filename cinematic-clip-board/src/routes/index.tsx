import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FileUp, Loader2, Play, ClipboardPaste, Search, UploadCloud, ChevronDown, ChevronUp, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Clip } from "@/lib/types";
import { ClipCard } from "@/components/ClipCard";
import { ClipDetailModal } from "@/components/ClipDetailModal";
import { MultiSelect } from "@/components/MultiSelect";
import { PasteJsonModal } from "@/components/PasteJsonModal";
import { StatusBadge } from "@/components/StatusBadge";

export const Route = createFileRoute("/")({
  component: DashboardPage,
});

const STATUS_OPTIONS = ["pending", "approved", "drafted", "posted", "failed", "rejected"];

function DashboardPage() {
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [seriesFilter, setSeriesFilter] = useState<string[]>([]);
  const [bucketFilter, setBucketFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [openClip, setOpenClip] = useState<Clip | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [changedIds, setChangedIds] = useState<Set<string>>(new Set());
  const prevStatusRef = useRef<Map<string, string>>(new Map());
  const [log, setLog] = useState<string[]>([]);
  const [logOpen, setLogOpen] = useState(true);
  const [logVisible, setLogVisible] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await api.listClips();
      setClips((prev) => {
        const prevMap = prevStatusRef.current;
        const changed = new Set<string>();
        list.forEach((c) => {
          const prevStatus = prevMap.get(c.id);
          if (prev && prevStatus && prevStatus !== c.status) changed.add(c.id);
        });
        prevStatusRef.current = new Map(list.map((c) => [c.id, c.status]));
        if (changed.size) {
          setChangedIds(changed);
          setTimeout(() => setChangedIds(new Set()), 1400);
        }
        return list;
      });
    } catch (e: any) {
      if (!silent) toast.error(`Couldn't load clips: ${e.message}`);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const i = setInterval(() => load(true), 10000);
    return () => clearInterval(i);
  }, []);

  const seriesOpts = useMemo(
    () => Array.from(new Set((clips || []).map((c) => c.series).filter(Boolean) as string[])).sort(),
    [clips]
  );
  const bucketOpts = useMemo(
    () => Array.from(new Set((clips || []).map((c) => c.bucket).filter(Boolean) as string[])).sort(),
    [clips]
  );

  const filtered = useMemo(() => {
    return (clips || []).filter((c) => {
      if (seriesFilter.length && (!c.series || !seriesFilter.includes(c.series))) return false;
      if (bucketFilter.length && (!c.bucket || !bucketFilter.includes(c.bucket))) return false;
      if (statusFilter.length && !statusFilter.includes(c.status)) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        if (
          !(c.caption || "").toLowerCase().includes(q) &&
          !(c.description || "").toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });
  }, [clips, seriesFilter, bucketFilter, statusFilter, query]);

  const allSelected = filtered.length > 0 && filtered.every((c) => selected.has(c.id));

  const toggleSelect = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const toggleAll = () => {
    setSelected((s) => {
      if (allSelected) {
        const n = new Set(s);
        filtered.forEach((c) => n.delete(c.id));
        return n;
      }
      const n = new Set(s);
      filtered.forEach((c) => n.add(c.id));
      return n;
    });
  };

  const applyLocal = (updated: Clip) =>
    setClips((prev) => (prev ? prev.map((c) => (c.id === updated.id ? updated : c)) : prev));

  const doStatus = async (id: string, status: string) => {
    try {
      const u = await api.setStatus(id, status);
      applyLocal(u);
    } catch (e: any) {
      toast.error(`Failed: ${e.message}`);
    }
  };
  const doRetry = async (id: string) => {
    try {
      const u = await api.retryClip(id);
      applyLocal(u);
      toast.success("Retry queued");
    } catch (e: any) {
      toast.error(`Retry failed: ${e.message}`);
    }
  };

  const bulk = async (status: "approved" | "rejected") => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    const verb = status === "approved" ? "Accept" : "Reject";
    if (!window.confirm(`${verb} ${ids.length} clip${ids.length === 1 ? "" : "s"}?`)) return;
    toast.promise(
      Promise.allSettled(ids.map((id) => api.setStatus(id, status))).then(async (rs) => {
        await load(true);
        setSelected(new Set());
        const ok = rs.filter((r) => r.status === "fulfilled").length;
        const fail = rs.length - ok;
        if (fail) throw new Error(`${ok} ok · ${fail} failed`);
        return `${ok} clip${ok === 1 ? "" : "s"} ${status}`;
      }),
      {
        loading: `Updating ${ids.length}…`,
        success: (m) => m as string,
        error: (e) => e.message,
      }
    );
  };

  const runPipeline = async () => {
    setRunning(true);
    setLogVisible(true);
    setLogOpen(true);
    setLog([`▸ Starting pipeline at ${new Date().toLocaleTimeString()}`]);
    try {
      await api.runPipeline();
      toast.success("Pipeline started");
      const poll = setInterval(async () => {
        try {
          const s = await api.pipelineStatus();
          if (s.log && s.log.length) setLog(s.log);
          if (!s.running) {
            setRunning(false);
            clearInterval(poll);
            setLog((prev) => [...prev, `▸ Finished at ${new Date().toLocaleTimeString()}`]);
            toast.success("Pipeline finished");
            load(true);
          }
        } catch {
          setRunning(false);
          clearInterval(poll);
        }
      }, 2000);
    } catch (e: any) {
      setRunning(false);
      setLog((prev) => [...prev, `✖ ${e.message}`]);
      toast.error(`Pipeline failed: ${e.message}`);
    }
  };

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log, logOpen]);

  const importFile = async () => {
    try {
      const r = await api.importFile();
      toast.success(`Imported ${r.imported} · Skipped ${r.skipped} · Failed ${r.failed}`);
      load(true);
    } catch (e: any) {
      toast.error(`Import failed: ${e.message}`);
    }
  };

  const uploadApproved = async () => {
    const approvedCount = (clips || []).filter((c) => c.status === "approved").length;
    if (!approvedCount) {
      toast.error("No approved clips to upload");
      return;
    }
    if (!window.confirm(`Upload ${approvedCount} approved clip${approvedCount === 1 ? "" : "s"} to TikTok?`)) return;
    toast.promise(api.uploadApproved().then((r) => r.results), {
      loading: "Uploading approved clips…",
      success: (rs) => {
        load(true);
        const ok = rs.filter((r) => r.status !== "failed").length;
        return `${ok} uploaded · ${rs.length - ok} failed`;
      },
      error: (e) => `Upload failed: ${e.message}`,
    });
  };

  return (
    <div className="mx-auto max-w-[1600px] px-6 pb-16 pt-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl leading-none">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review, refine, and ship — {clips ? filtered.length : 0} of {clips?.length ?? 0} clips
          </p>
        </div>
      </div>

      {/* Sticky toolbar */}
      <div className="sticky top-14 z-30 -mx-6 mb-6 glass border-b border-border px-6 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <MultiSelect label="Series" options={seriesOpts} value={seriesFilter} onChange={setSeriesFilter} />
          <MultiSelect label="Bucket" options={bucketOpts} value={bucketFilter} onChange={setBucketFilter} />
          <MultiSelect
            label="Status"
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={setStatusFilter}
          />
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search caption or description…"
              className="w-64 rounded-lg border border-border bg-surface py-1.5 pl-8 pr-3 text-sm outline-none focus:border-primary/50"
            />
          </div>

          <label className="ml-2 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="peer sr-only"
            />
            <span className="flex h-4 w-4 items-center justify-center rounded border border-border peer-checked:border-primary peer-checked:bg-primary">
              {allSelected && <span className="h-2 w-2 rounded-sm bg-primary-foreground" />}
            </span>
            Select all
          </label>

          {selected.size > 0 && (
            <>
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-semibold text-primary">
                {selected.size} selected
              </span>
              <button
                onClick={() => bulk("approved")}
                className="rounded-lg bg-status-approved/15 px-3 py-1.5 text-xs font-medium text-status-approved ring-1 ring-inset ring-status-approved/30 hover:bg-status-approved/25"
              >
                Accept selected
              </button>
              <button
                onClick={() => bulk("rejected")}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-status-failed ring-1 ring-inset ring-status-failed/30 hover:bg-status-failed/15"
              >
                Reject selected
              </button>
            </>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={importFile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:border-primary/40"
            >
              <FileUp className="h-4 w-4" /> Import batch
            </button>
            <button
              onClick={() => setPasteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:border-primary/40"
            >
              <ClipboardPaste className="h-4 w-4" /> Paste JSON
            </button>
            <button
              onClick={uploadApproved}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:border-primary/40"
            >
              <UploadCloud className="h-4 w-4" /> Upload approved
            </button>
            <button
              onClick={runPipeline}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary-glow disabled:opacity-60"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {running ? "Running…" : "Run pipeline"}
            </button>
          </div>
        </div>
      </div>

      {/* Pipeline log panel */}
      {logVisible && (
        <div className="mb-6 overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-2">
            <div className="flex items-center gap-2 text-xs font-medium">
              {running ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span className="text-primary">Pipeline running</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-status-approved" />
                  <span>Pipeline finished</span>
                </>
              )}
              <span className="text-muted-foreground">· {log.length} line{log.length === 1 ? "" : "s"}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setLogOpen((v) => !v)}
                className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
                aria-label={logOpen ? "Collapse" : "Expand"}
              >
                {logOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {!running && (
                <button
                  onClick={() => setLogVisible(false)}
                  className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
                  aria-label="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          {logOpen && (
            <div
              ref={logRef}
              className="max-h-64 overflow-auto bg-[oklch(0.14_0.008_260)] px-4 py-3 font-mono text-xs leading-relaxed text-muted-foreground"
            >
              {log.length === 0 ? (
                <div className="text-muted-foreground/60">Waiting for output…</div>
              ) : (
                log.map((line, i) => (
                  <div key={i} className="whitespace-pre-wrap">
                    {line}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-72 animate-pulse rounded-2xl border border-border bg-card/50"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState onImport={importFile} onPaste={() => setPasteOpen(true)} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
          {filtered.map((c) => (
            <ClipCard
              key={c.id}
              clip={c}
              selected={selected.has(c.id)}
              changed={changedIds.has(c.id)}
              onToggleSelect={toggleSelect}
              onOpen={setOpenClip}
              onAccept={(id) => doStatus(id, "approved")}
              onReject={(id) => doStatus(id, "rejected")}
              onRetry={doRetry}
            />
          ))}
        </div>
      )}

      <ClipDetailModal clip={openClip} onClose={() => setOpenClip(null)} onUpdated={(u) => { applyLocal(u); setOpenClip(u); }} />
      <PasteJsonModal open={pasteOpen} onClose={() => setPasteOpen(false)} onDone={() => load(true)} />
    </div>
  );
}

function EmptyState({ onImport, onPaste }: { onImport: () => void; onPaste: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border bg-card/40 p-16 text-center">
      <StatusBadge status="pending" />
      <h2 className="font-display text-3xl">No clips to review</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        Feed the studio a batch of clips to start reviewing. Import a clips.json file or paste JSON.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          onClick={onImport}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-glow"
        >
          Import batch
        </button>
        <button
          onClick={onPaste}
          className="rounded-lg border border-border px-4 py-2 text-sm hover:border-primary/40"
        >
          Paste JSON
        </button>
      </div>
    </div>
  );
}
