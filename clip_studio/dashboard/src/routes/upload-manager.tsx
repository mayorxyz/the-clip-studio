import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useRef } from "react";
import { toast } from "sonner";
import { RotateCw, UploadCloud, Check, X } from "lucide-react";
import { api, mediaUrl } from "@/lib/api";
import type { Clip, ClipStatus } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";

export const Route = createFileRoute("/upload-manager")({
  head: () => ({
    meta: [
      { title: "Upload Manager — Clip Studio" },
      { name: "description", content: "Track approved clips as they upload to TikTok drafts." },
    ],
  }),
  component: UploadPage,
});

type UploadStatus = ClipStatus | "uploaded";

function RowThumb({ r }: { r: Clip & { _status: UploadStatus } }) {
  const [imgFailed, setImgFailed] = useState(false);
  const thumbSrc = r.thumbnail || (r.output_file ? mediaUrl("thumbnail", r.output_file) : null);
  const videoSrc = r.output_file ? mediaUrl("video", r.output_file) : null;

  if (thumbSrc && !imgFailed) {
    return (
      <img
        src={thumbSrc}
        alt=""
        className="h-full w-full object-cover"
        loading="lazy"
        onError={() => setImgFailed(true)}
      />
    );
  }
  if (videoSrc) {
    return (
      <video
        src={videoSrc}
        className="h-full w-full object-cover"
        muted
        playsInline
        preload="metadata"
      />
    );
  }
  return <div className="h-full w-full bg-surface-2" />;
}

function UploadPage() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [localStatus, setLocalStatus] = useState<Record<string, UploadStatus>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const [selected, setSelected] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem("upload-manager-selected");
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    localStorage.setItem("upload-manager-selected", JSON.stringify(Array.from(selected)));
  }, [selected]);

  const uploadAbortRef = useRef<AbortController | null>(null);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await api.listClips({
        status: ["approved", "drafted", "uploaded", "failed", "queued", "uploading"],
      } as any);
      setClips(list);
    } catch (e: any) {
      if (!silent) toast.error(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // ✅ FIX #3: Poll ONLY while uploading to prevent terminal spam
  useEffect(() => {
    load(); // Initial load
  }, []);

  useEffect(() => {
    if (!uploading) return;
    const i = setInterval(() => load(true), 3000);
    return () => clearInterval(i);
  }, [uploading]);

  const rows = useMemo(
    () =>
      clips.map((c) => ({
        ...c,
        _status: (localStatus[c.id] || c.status) as UploadStatus,
        _error: errors[c.id] || (c as any).error || "",
      })),
    [clips, localStatus, errors]
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    rows.forEach((r) => (c[r._status] = (c[r._status] || 0) + 1));
    return c;
  }, [rows]);

  const toggleSelect = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const selectableIds = rows.filter((r) => r._status === "approved").map((r) => r.id);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));
  const toggleAll = () => {
    setSelected((s) => {
      const n = new Set(s);
      if (allSelected) selectableIds.forEach((id) => n.delete(id));
      else selectableIds.forEach((id) => n.add(id));
      return n;
    });
  };

  const uploadAll = async () => {
    const targets = selected.size > 0
      ? clips.filter((c) => c.status === "approved" && selected.has(c.id))
      : clips.filter((c) => c.status === "approved");

    if (!targets.length) {
      toast.info("No approved clips to upload");
      return;
    }
    
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploading(true);
    
    setLocalStatus((s) => {
      const n = { ...s };
      targets.forEach((c) => (n[c.id] = "queued"));
      return n;
    });
    
    for (const c of targets) {
      setLocalStatus((s) => ({ ...s, [c.id]: "uploading" }));
      await new Promise((r) => setTimeout(r, 400));
    }
    
    try {
      // ✅ FIX #1: Signal is now properly typed and passed
      const { results } = await api.uploadApproved(targets.map((t) => t.id), controller.signal);
      
      const newLocal: Record<string, UploadStatus> = {};
      const newErr: Record<string, string> = {};
      results.forEach((r) => {
        newLocal[r.id] = r.status === "failed" ? "failed" : (r.status as UploadStatus);
        if (r.error) newErr[r.id] = r.error;
      });

      setLocalStatus((s) => ({ ...s, ...newLocal }));
      setErrors((e) => ({ ...e, ...newErr }));
      
      const ok = results.filter((r) => r.status !== "failed").length;
      toast.success(`${ok} uploaded · ${results.length - ok} failed`);
      setSelected(new Set());
      load(true);
    } catch (e: any) {
      if (e.name === "AbortError" || e.message?.toLowerCase().includes("abort")) {
        toast.info("Upload cancelled");
      } else {
        toast.error(`Upload failed: ${e.message}`);
      }
    } finally {
      setUploading(false);
      uploadAbortRef.current = null;
    }
  };

  // ✅ FIX #2: Real server-side cancellation
  const cancelUpload = async () => {
    uploadAbortRef.current?.abort(); // Stop frontend from waiting
    
    try {
      // Tell the Flask backend to break its loop
      await api.cancelUpload();
    } catch (e) {
      console.error("Failed to cancel on server", e);
    }
    
    // Revert UI state
    setLocalStatus((s) => {
      const n = { ...s };
      Object.keys(n).forEach((id) => {
        if (n[id] === "queued" || n[id] === "uploading") {
          n[id] = "approved";
        }
      });
      return n;
    });
    toast.info("Upload cancelled");
  };

  const cancelClipUpload = (id: string) => {
    // Note: This is client-side only. It stops the frontend from tracking this clip, 
    // but if the backend loop has already picked it up, it will finish. 
    // The next poll will simply update its status to "drafted"/"uploaded" naturally.
    setLocalStatus((s) => {
      const n = { ...s };
      if (n[id] === "queued" || n[id] === "uploading") {
        n[id] = "approved";
      }
      return n;
    });
    toast.info("Removed from upload queue");
  };

  const retry = async (id: string) => {
    setLocalStatus((s) => ({ ...s, [id]: "uploading" }));
    try {
      await api.retryClip(id);
      setLocalStatus((s) => ({ ...s, [id]: "drafted" }));
      setErrors((e) => {
        const n = { ...e };
        delete n[id];
        return n;
      });
      toast.success("Retry queued");
      load(true);
    } catch (e: any) {
      setLocalStatus((s) => ({ ...s, [id]: "failed" }));
      setErrors((e2) => ({ ...e2, [id]: (e as Error).message }));
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 pb-16 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl leading-none">Upload Manager</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Approved clips heading to TikTok drafts.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {selected.size > 0 && !uploading && (
            <span className="text-xs font-semibold text-primary">{selected.size} selected</span>
          )}
          
          {uploading ? (
            <button
              onClick={cancelUpload}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition"
            >
              <X className="h-4 w-4" /> Cancel All Uploads
            </button>
          ) : (
            <button
              onClick={uploadAll}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90 disabled:opacity-50 transition"
            >
              <UploadCloud className="h-4 w-4" />
              {selected.size > 0 ? `Upload ${selected.size} selected` : "Upload all approved"}
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-3 text-xs">
        {["queued", "uploading", "uploaded", "drafted", "approved", "failed"].map((k) => (
          <div key={k} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1">
            <StatusBadge status={k as any} className="!bg-transparent !ring-0 !px-0" />
            <span className="font-mono text-foreground">{counts[k] || 0}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card">
        {loading ? (
          <div className="space-y-1 p-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded bg-surface-2" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-16 text-center">
            <p className="font-display text-2xl">No clips approved yet</p>
            <p className="text-sm text-muted-foreground">
              Head to the dashboard and approve clips to queue them for upload.
            </p>
            <Link
              to="/"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition"
            >
              Go to Dashboard
            </Link>
          </div>
        ) : (
          <>
            {selectableIds.length > 0 && (
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} className="peer sr-only" />
                  <span className="flex h-4 w-4 items-center justify-center rounded border border-border bg-background transition peer-checked:border-primary peer-checked:bg-primary">
                    {allSelected && <Check className="h-3 w-3 text-primary-foreground" strokeWidth={3} />}
                  </span>
                  Select all approved
                </label>
              </div>
            )}
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id} className="flex items-center gap-4 p-3">
                  {r._status === "approved" && (
                    <input
                      type="checkbox"
                      checked={selected.has(r.id)}
                      onChange={() => toggleSelect(r.id)}
                      className="h-4 w-4 shrink-0 rounded border-border accent-primary"
                    />
                  )}
                  <div className="h-12 w-20 shrink-0 overflow-hidden rounded bg-surface-2">
                    <RowThumb r={r} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {r.caption || <span className="italic text-muted-foreground">No caption</span>}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground/70">
                      {r.output_file || "—"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[r.series, r.bucket].filter(Boolean).join(" · ") || "—"}
                    </p>
                    {r._error && r._status === "failed" && (
                      <p className="mt-1 text-xs text-red-500">{r._error}</p>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r._status as any} />
                    
                    {(r._status === "uploading" || r._status === "queued") && (
                      <button
                        onClick={() => cancelClipUpload(r.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-600 ring-1 ring-inset ring-red-500/30 hover:bg-red-500/20 transition"
                        title="Remove from frontend queue"
                      >
                        <X className="h-3.5 w-3.5" /> Cancel
                      </button>
                    )}
                    
                    {r._status === "failed" && (
                      <button
                        onClick={() => retry(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary ring-1 ring-inset ring-primary/30 hover:bg-primary/25 transition"
                      >
                        <RotateCw className="h-3.5 w-3.5" /> Retry
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}