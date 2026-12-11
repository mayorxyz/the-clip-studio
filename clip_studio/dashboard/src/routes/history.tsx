import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { toast } from "sonner";
import { api, mediaUrl } from "@/lib/api";
import type { Clip } from "@/lib/types";
import { ClipDetailModal } from "@/components/ClipDetailModal";
import { MultiSelect } from "@/components/MultiSelect";
import { StatusBadge } from "@/components/StatusBadge";

export const Route = createFileRoute("/history")({
  head: () => ({
    meta: [
      { title: "History — Clip Studio" },
      { name: "description", content: "Audit every clip ever ingested, drafted, and posted." },
    ],
  }),
  component: HistoryPage,
});

// Added "season" to the SortKey union
type SortKey = "series" | "season" | "episode" | "bucket" | "status" | "date_clipped" | "date_drafted" | "date_posted";

function HistoryPage() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [loading, setLoading] = useState(true);
  const [seriesFilter, setSeriesFilter] = useState<string[]>([]);
  const [bucketFilter, setBucketFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>("date_clipped");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [open, setOpen] = useState<Clip | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await api.listClips();
        setClips(list);
      } catch (e: any) {
        toast.error(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const seriesOpts = useMemo(() => Array.from(new Set(clips.map((c) => c.series).filter(Boolean) as string[])).sort(), [clips]);
  const bucketOpts = useMemo(() => Array.from(new Set(clips.map((c) => c.bucket).filter(Boolean) as string[])).sort(), [clips]);

  const rows = useMemo(() => {
    const filtered = clips.filter((c) => {
      if (seriesFilter.length && (!c.series || !seriesFilter.includes(c.series))) return false;
      if (bucketFilter.length && (!c.bucket || !bucketFilter.includes(c.bucket))) return false;
      if (statusFilter.length && !statusFilter.includes(c.status)) return false;
      return true;
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = (a as any)[sortKey] ?? "";
      const bv = (b as any)[sortKey] ?? "";
      if (av === bv) return 0;
      return av > bv ? dir : -dir;
    });
  }, [clips, seriesFilter, bucketFilter, statusFilter, sortKey, sortDir]);

  const sort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir("desc");
    }
  };

  const Th = ({ k, label }: { k: SortKey; label: string }) => (
    <th className="px-3 py-2 text-left font-medium">
      <button onClick={() => sort(k)} className="inline-flex items-center gap-1 hover:text-foreground">
        {label}
        <ArrowUpDown className={`h-3 w-3 ${sortKey === k ? "text-primary" : "opacity-50"}`} />
      </button>
    </th>
  );

  return (
    <div className="mx-auto max-w-[1600px] px-6 pb-16 pt-8">
      <div className="mb-6">
        <h1 className="font-display text-4xl leading-none">History</h1>
        <p className="mt-1 text-sm text-muted-foreground">Every clip, every state — {rows.length} rows</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <MultiSelect label="Series" options={seriesOpts} value={seriesFilter} onChange={setSeriesFilter} />
        <MultiSelect label="Bucket" options={bucketOpts} value={bucketFilter} onChange={setBucketFilter} />
        <MultiSelect
          label="Status"
          options={["pending", "approved", "drafted", "posted", "failed", "rejected"]}
          value={statusFilter}
          onChange={setStatusFilter}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="w-16 px-3 py-2"></th>
              <Th k="series" label="Series" />
              <Th k="season" label="Season" />
              <Th k="episode" label="Ep" />
              <Th k="bucket" label="Bucket" />
              <Th k="status" label="Status" />
              <Th k="date_clipped" label="Clipped" />
              <Th k="date_drafted" label="Drafted" />
              <Th k="date_posted" label="Posted" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-t border-border">
                  <td colSpan={9} className="p-3">
                    <div className="h-10 animate-pulse rounded bg-surface-2" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-12 text-center text-muted-foreground">
                  No clips match these filters.
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setOpen(c)}
                  className="cursor-pointer border-t border-border transition hover:bg-surface"
                >
                  <td className="px-3 py-2">
                    <div className="h-10 w-16 overflow-hidden rounded bg-surface-2">
                      <ClipThumb clip={c} className="h-full w-full object-cover" />
                    </div>
                  </td>
                  <td className="px-3 py-2">{c.series || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{(c as any).season ?? "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{c.episode ?? "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{c.bucket || "—"}</td>
                  <td className="px-3 py-2"><StatusBadge status={c.status} /></td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{fmt(c.date_clipped)}</td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{fmt(c.date_drafted)}</td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{fmt(c.date_posted)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ClipDetailModal
        clip={open}
        onClose={() => setOpen(null)}
        onUpdated={(u) => {
          setClips((prev) => prev.map((c) => (c.id === u.id ? u : c)));
          setOpen(u);
        }}
      />
    </div>
  );
}

function fmt(v?: string | null) {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" });
}

// ==========================================
// SELF-CONTAINED CLIP THUMB COMPONENT
// Handles Thumbnail -> Video First Frame -> Fallback
// ==========================================
function ClipThumb({ clip, className }: { clip: Clip; className?: string }) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const videoSrc = clip.output_file ? mediaUrl("video", clip.output_file) : null;
  const useThumb = clip.thumbnail && !thumbFailed;

  if (useThumb) {
    return (
      <img
        src={clip.thumbnail}
        alt=""
        loading="lazy"
        onError={() => setThumbFailed(true)}
        className={className}
      />
    );
  }

  if (videoSrc) {
    return (
      <video
        src={videoSrc}
        preload="metadata"
        muted
        playsInline
        onLoadedMetadata={(e) => {
          // Force a paint of the first frame — some browsers show black until seeked
          const v = e.currentTarget;
          if (v.currentTime === 0) v.currentTime = 0.1;
        }}
        className={className}
      />
    );
  }

  return (
    <div className={`flex items-center justify-center text-muted-foreground text-[10px] ${className}`}>
      —
    </div>
  );
}