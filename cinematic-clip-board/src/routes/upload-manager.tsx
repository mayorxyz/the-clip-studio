import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { RotateCw, UploadCloud } from "lucide-react";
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

function UploadPage() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [localStatus, setLocalStatus] = useState<Record<string, UploadStatus>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await api.listClips();
      setClips(list.filter((c) => ["approved", "drafted", "uploaded", "failed", "queued", "uploading"].includes(c.status)));
    } catch (e: any) {
      if (!silent) toast.error(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const i = setInterval(() => load(true), 8000);
    return () => clearInterval(i);
  }, []);

  const rows = useMemo(
    () =>
      clips.map((c) => ({
        ...c,
        _status: (localStatus[c.id] || c.status) as UploadStatus,
        _error: errors[c.id] || c.error || "",
      })),
    [clips, localStatus, errors]
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    rows.forEach((r) => (c[r._status] = (c[r._status] || 0) + 1));
    return c;
  }, [rows]);

  const uploadAll = async () => {
    const approved = clips.filter((c) => c.status === "approved");
    if (!approved.length) {
      toast.info("No approved clips to upload");
      return;
    }
    setUploading(true);
    setLocalStatus((s) => {
      const n = { ...s };
      approved.forEach((c) => (n[c.id] = "queued"));
      return n;
    });
    // Optimistic sequential animation while API runs
    for (const c of approved) {
      setLocalStatus((s) => ({ ...s, [c.id]: "uploading" }));
      await new Promise((r) => setTimeout(r, 400));
    }
    try {
      const { results } = await api.uploadApproved();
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
      load(true);
    } catch (e: any) {
      toast.error(`Upload failed: ${e.message}`);
    } finally {
      setUploading(false);
    }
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
        <button
          onClick={uploadAll}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary-glow disabled:opacity-50"
        >
          <UploadCloud className="h-4 w-4" />
          {uploading ? "Uploading…" : "Upload all approved"}
        </button>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-3 text-xs">
        {["queued", "uploading", "uploaded", "drafted", "approved", "failed"].map((k) => (
          <div key={k} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1">
            <StatusBadge status={k} className="!bg-transparent !ring-0 !px-0" />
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
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-glow"
            >
              Go to Dashboard
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-4 p-3">
                <div className="h-12 w-20 shrink-0 overflow-hidden rounded bg-surface-2">
                  {(r.thumbnail || r.filename) && (
                    <img
                      src={r.thumbnail || mediaUrl("thumbnail", r.filename)}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    {r.caption || <span className="italic text-muted-foreground">No caption</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {[r.series, r.bucket].filter(Boolean).join(" · ") || "—"}
                  </p>
                  {r._error && r._status === "failed" && (
                    <p className="mt-1 text-xs text-status-failed">{r._error}</p>
                  )}
                </div>
                <StatusBadge status={r._status} />
                {r._status === "failed" && (
                  <button
                    onClick={() => retry(r.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary ring-1 ring-inset ring-primary/30 hover:bg-primary/25"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> Retry
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
