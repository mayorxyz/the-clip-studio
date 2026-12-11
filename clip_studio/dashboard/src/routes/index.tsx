import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { 
  FileUp, Loader2, Play, ClipboardPaste, Search, 
  ChevronDown, ChevronUp, ChevronLeft, Film, Check, UploadCloud, 
  ArrowUpDown, ArrowUp, ArrowDown, ChevronRight, FolderOpen, X
} from "lucide-react";
import { api, inputVideoUrl } from "@/lib/api";
import type { Clip, FolderVideo } from "@/lib/types";
import { ClipCard } from "@/components/ClipCard";
import { ClipDetailModal } from "@/components/ClipDetailModal";
import { MultiSelect } from "@/components/MultiSelect";
import { PasteJsonModal } from "@/components/PasteJsonModal";

export const Route = createFileRoute("/")({
  component: DashboardPage,
});

const STATUS_OPTIONS = ["pending", "approved", "drafted", "posted", "failed", "rejected", "queued", "uploading", "uploaded"];
const FOLDER_HISTORY_KEY = "dashboard_folder_history";
const FOLDER_HISTORY_IDX_KEY = "dashboard_folder_history_idx";
const SORT_KEY_STORAGE = "dashboard_sort_key";
const SORT_DIR_STORAGE = "dashboard_sort_direction";
const GROUP_KEY_STORAGE = "dashboard_group_key";

type SortKey = "name" | "date" | "status" | "series" | "bucket" | "episode" | "size" | "length";
type Direction = "asc" | "desc";

const PRIMARY: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "date", label: "Date Clipped" },
  { key: "size", label: "Size" },
  { key: "length", label: "Length" },
  { key: "status", label: "Status" },
];

const MORE: { key: SortKey; label: string }[] = [
  { key: "series", label: "Series" },
  { key: "bucket", label: "Bucket" },
  { key: "episode", label: "Episode" },
];

// --- macOS Finder-style Sort & Group Menu ---
function SortGroupMenu({
  sortKey, direction, groupKey,
  onSort, onDirection, onGroup,
}: {
  sortKey: SortKey; direction: Direction; groupKey: SortKey | null;
  onSort: (k: SortKey) => void; onDirection: (d: Direction) => void; onGroup: (k: SortKey | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupMoreOpen, setGroupMoreOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false); setMoreOpen(false); setGroupOpen(false); setGroupMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const Row = ({ k, label, active, onClick }: { k: SortKey | null; label: string; active: boolean; onClick: () => void }) => (
    <button
      onClick={onClick}
      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs text-foreground transition hover:bg-muted"
    >
      <span>{label}</span>
      {active && <Check className="h-3.5 w-3.5 text-primary" />}
    </button>
  );

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <ArrowUpDown className="h-3.5 w-3.5" />
        Sort & Group
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-56 rounded-lg border border-border bg-popover py-1 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Sort By</div>
          {PRIMARY.map((o) => (
            <Row key={o.key} k={o.key} label={o.label} active={sortKey === o.key} onClick={() => { onSort(o.key); setOpen(false); }} />
          ))}

          <div className="relative" onMouseEnter={() => setMoreOpen(true)} onMouseLeave={() => setMoreOpen(false)}>
            <button
              onClick={() => setMoreOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs text-foreground transition hover:bg-muted"
            >
              More <ChevronRight className="h-3.5 w-3.5" />
            </button>
            {moreOpen && (
              <div className="absolute left-full top-0 ml-1 w-48 rounded-lg border border-border bg-popover py-1 shadow-xl">
                {MORE.map((o) => (
                  <Row key={o.key} k={o.key} label={o.label} active={sortKey === o.key} onClick={() => { onSort(o.key); setOpen(false); }} />
                ))}
              </div>
            )}
          </div>

          <div className="my-1 border-t border-border" />

          <button
            onClick={() => { onDirection("asc"); setOpen(false); }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition hover:bg-muted"
          >
            <span className="flex items-center gap-2"><ArrowUp className="h-3.5 w-3.5" /> Ascending</span>
            {direction === "asc" && <Check className="h-3.5 w-3.5 text-primary" />}
          </button>
          <button
            onClick={() => { onDirection("desc"); setOpen(false); }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition hover:bg-muted"
          >
            <span className="flex items-center gap-2"><ArrowDown className="h-3.5 w-3.5" /> Descending</span>
            {direction === "desc" && <Check className="h-3.5 w-3.5 text-primary" />}
          </button>

          <div className="my-1 border-t border-border" />

          <div
            className="relative"
            onMouseEnter={() => setGroupOpen(true)}
            onMouseLeave={() => { setGroupOpen(false); setGroupMoreOpen(false); }}
          >
            <button
              onClick={() => setGroupOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs font-medium text-foreground transition hover:bg-muted"
            >
              Group By <ChevronRight className="h-3.5 w-3.5" />
            </button>
            {groupOpen && (
              <div className="absolute left-full top-0 ml-1 w-52 rounded-lg border border-border bg-popover py-1 shadow-xl">
                <Row k={null} label="None" active={groupKey === null} onClick={() => { onGroup(null); setOpen(false); }} />
                {PRIMARY.map((o) => (
                  <Row key={o.key} k={o.key} label={o.label} active={groupKey === o.key} onClick={() => { onGroup(o.key); setOpen(false); }} />
                ))}
                <div
                  className="relative"
                  onMouseEnter={() => setGroupMoreOpen(true)}
                  onMouseLeave={() => setGroupMoreOpen(false)}
                >
                  <button className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition hover:bg-muted">
                    More <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  {groupMoreOpen && (
                    <div className="absolute left-full top-0 ml-1 w-48 rounded-lg border border-border bg-popover py-1 shadow-xl">
                      {MORE.map((o) => (
                        <Row key={o.key} k={o.key} label={o.label} active={groupKey === o.key} onClick={() => { onGroup(o.key); setOpen(false); }} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function folderVideoToClip(video: FolderVideo): Clip {
  return {
    id: video.path,
    output_file: video.filename,
    status: video.status || "pending",
    caption: video.caption || "",
    description: video.description || "",
    hashtags: video.hashtags || [],
    series: "",
    bucket: "",
    episode: "",
    date_clipped: video.modified || null,
    file_size: video.size ?? null,
    duration: video.duration ?? null,
    video_url: inputVideoUrl(video.filename),
  } as Clip;
}

function DashboardPage() {
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [folderVideos, setFolderVideos] = useState<FolderVideo[]>([]);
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
  
  // Initialize sort preferences from localStorage, defaulting to "date" and "desc"
  const [sortKey, setSortKey] = useState<SortKey>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem(SORT_KEY_STORAGE) as SortKey) || "date";
    }
    return "date";
  });

  const [direction, setDirection] = useState<Direction>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem(SORT_DIR_STORAGE) as Direction) || "desc";
    }
    return "desc";
  });

  const [groupKey, setGroupKey] = useState<SortKey | null>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(GROUP_KEY_STORAGE);
      return saved ? (saved as SortKey) : null;
    }
    return null;
  });

  const [approvedClips, setApprovedClips] = useState<Clip[]>([]);
  const [rejectedClips, setRejectedClips] = useState<Clip[]>([]);

  // Folder visit history (stack of every distinct folder the user has opened) + pointer for prev/next nav
  const [folderHistory, setFolderHistory] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem(FOLDER_HISTORY_KEY) || "[]");
    } catch {
      return [];
    }
  });
  const [historyIdx, setHistoryIdx] = useState<number>(() => {
    if (typeof window === "undefined") return -1;
    const v = localStorage.getItem(FOLDER_HISTORY_IDX_KEY);
    return v ? parseInt(v, 10) : -1;
  });

  // Initialize from localStorage to persist across refreshes
  const [currentFolder, setCurrentFolder] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("dashboard_last_folder") || "";
    }
    return "";
  });

  const persistHistory = (hist: string[], idx: number) => {
    setFolderHistory(hist);
    setHistoryIdx(idx);
    localStorage.setItem(FOLDER_HISTORY_KEY, JSON.stringify(hist));
    localStorage.setItem(FOLDER_HISTORY_IDX_KEY, String(idx));
  };

  const pushFolderToHistory = (path: string) => {
    setFolderHistory((prevHist) => {
      const idx = historyIdx;
      const truncated = idx >= 0 ? prevHist.slice(0, idx + 1) : prevHist;
      if (truncated[truncated.length - 1] === path) {
        localStorage.setItem(FOLDER_HISTORY_KEY, JSON.stringify(truncated));
        localStorage.setItem(FOLDER_HISTORY_IDX_KEY, String(truncated.length - 1));
        setHistoryIdx(truncated.length - 1);
        return truncated;
      }
      const next = [...truncated, path];
      localStorage.setItem(FOLDER_HISTORY_KEY, JSON.stringify(next));
      localStorage.setItem(FOLDER_HISTORY_IDX_KEY, String(next.length - 1));
      setHistoryIdx(next.length - 1);
      return next;
    });
  };

  const switchToFolder = async (path: string) => {
    try {
      await api.setInputFolder(path);
      localStorage.setItem("dashboard_last_folder", path);
      setCurrentFolder(path);
      const folderRes = await api.listFolderVideos(path);
      setFolderVideos(folderRes?.videos || []);
      await load();
      loadReviewed();
    } catch (e: any) {
      toast.error(`Failed to switch folder: ${e.message || "Unknown error"}`);
    }
  };

  const goPrevFolder = () => {
    if (historyIdx <= 0) return;
    const newIdx = historyIdx - 1;
    setHistoryIdx(newIdx);
    localStorage.setItem(FOLDER_HISTORY_IDX_KEY, String(newIdx));
    switchToFolder(folderHistory[newIdx]);
  };

  const goNextFolder = () => {
    if (historyIdx >= folderHistory.length - 1) return;
    const newIdx = historyIdx + 1;
    setHistoryIdx(newIdx);
    localStorage.setItem(FOLDER_HISTORY_IDX_KEY, String(newIdx));
    switchToFolder(folderHistory[newIdx]);
  };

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

  const loadReviewed = async () => {
    try {
      const [approved, rejected] = await Promise.all([
        api.listClips({ status: ["approved"] } as any),
        api.listClips({ status: ["rejected"] } as any),
      ]);
      setApprovedClips(approved);
      setRejectedClips(rejected);
    } catch {
      // Silent fail
    }
  };

  // Prioritize localStorage folder on initial load, fallback to config.json default
  useEffect(() => {
    (async () => {
      try {
        const cfg = await api.getConfig();
        const inputDir = cfg.video_input_dir as string;
        
        const savedFolder = typeof window !== "undefined" ? localStorage.getItem("dashboard_last_folder") : null;
        const targetFolder = savedFolder || inputDir || "";
        
        if (targetFolder) {
          setCurrentFolder(targetFolder);
          const r = await api.listFolderVideos(targetFolder);
          setFolderVideos(r.videos || []);
          if (folderHistory.length === 0) {
            persistHistory([targetFolder], 0);
          }
        } else {
          setCurrentFolder("");
          setFolderVideos([]);
        }
      } catch (e) {
        console.error("Failed to load initial folder config", e);
      }
      load();
      loadReviewed();
    })();
    const i = setInterval(() => { 
      load(true); 
      loadReviewed(); 
    }, 10000);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // NOTE: Removed the useEffect that was forcing sortKey to "name" and direction to "asc" 
  // when folderVideos loaded, as it prevented the default/preferred sort from sticking.

  const seriesOpts = useMemo(
    () => Array.from(new Set((clips || []).map((c) => c.series).filter(Boolean) as string[])).sort(),
    [clips]
  );
  const bucketOpts = useMemo(
    () => Array.from(new Set((clips || []).map((c) => c.bucket).filter(Boolean) as string[])).sort(),
    [clips]
  );

  const getValue = (clip: Clip, key: SortKey): string | number => {
    switch (key) {
      case "name": 
        return String(clip.output_file || clip.caption || clip.id || "").toLowerCase();
      case "date": {
        const dateStr = clip.date_clipped || (clip as any).created_at || (clip as any).date_added;
        return dateStr ? new Date(dateStr).getTime() : 0;
      }
      case "size": 
        return clip.file_size ?? 0;
      case "length": 
        return clip.duration ?? 0;
      case "status": 
        return (clip.status || "pending").toLowerCase();
      case "series": 
        return (clip.series || "").toLowerCase();
      case "bucket": 
        return (clip.bucket || "").toLowerCase();
      case "episode": 
        return (clip.episode || "").toLowerCase();
      default: 
        return "";
    }
  };

  const sortedFolderVideos = useMemo(() => {
    if (!folderVideos || folderVideos.length === 0) return [];
    const clips = folderVideos.map(folderVideoToClip);
    return [...clips].sort((a, b) => {
      const valA = getValue(a, sortKey);
      const valB = getValue(b, sortKey);
      
      if (typeof valA === "number" && typeof valB === "number") {
        return direction === "asc" ? valA - valB : valB - valA;
      }
      
      const strA = String(valA);
      const strB = String(valB);
      return direction === "asc" ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [folderVideos, sortKey, direction]);

  const { sorted, grouped } = useMemo(() => {
    let result = (clips || []).filter((c) => {
      if (seriesFilter.length && (!c.series || !seriesFilter.includes(c.series))) return false;
      if (bucketFilter.length && (!c.bucket || !bucketFilter.includes(c.bucket))) return false;
      if (statusFilter.length && !statusFilter.includes(c.status)) return false;

      if (query.trim()) {
        const q = query.toLowerCase();
        if (
          !(c.caption || "").toLowerCase().includes(q) &&
          !(c.description || "").toLowerCase().includes(q) &&
          !(c.output_file || "").toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });

    result.sort((a, b) => {
      const valA = getValue(a, sortKey);
      const valB = getValue(b, sortKey);
      
      if (typeof valA === "number" && typeof valB === "number") {
        return direction === "asc" ? valA - valB : valB - valA;
      }
      
      const strA = String(valA);
      const strB = String(valB);
      return direction === "asc" ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });

    let groupedResult: Record<string, Clip[]> = {};
    if (groupKey) {
      groupedResult = result.reduce((acc, clip) => {
        let groupVal = "Unknown";
        switch (groupKey) {
          case "name": groupVal = String(clip.output_file || clip.caption || "Unknown"); break;
          case "date": 
            groupVal = clip.date_clipped ? new Date(clip.date_clipped).toLocaleDateString() : "Unknown"; 
            break;
          case "status": groupVal = clip.status || "Unknown"; break;
          case "series": groupVal = clip.series || "Unknown"; break;
          case "bucket": groupVal = clip.bucket || "Unknown"; break;
          case "episode": groupVal = clip.episode || "Unknown"; break;
        }
        if (!acc[groupVal]) acc[groupVal] = [];
        acc[groupVal].push(clip);
        return acc;
      }, {} as Record<string, Clip[]>);
    }

    return { sorted: result, grouped: groupedResult };
  }, [clips, seriesFilter, bucketFilter, statusFilter, query, sortKey, direction, groupKey]);

  const isInCurrentFolder = (c: Clip) => {
    if (!currentFolder) return true;
    const path = (c as any).input_file || c.output_file || "";
    return path.startsWith(currentFolder) || path.includes(currentFolder);
  };

  const scopedApproved = useMemo(() => {
    if (!currentFolder) return approvedClips;
    return approvedClips.filter(isInCurrentFolder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvedClips, currentFolder]);

  const scopedRejected = useMemo(() => {
    if (!currentFolder) return rejectedClips;
    return rejectedClips.filter(isInCurrentFolder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejectedClips, currentFolder]);

  const stats = useMemo(() => {
    if (folderVideos.length > 0) {
      const total = folderVideos.length;
      const pending = folderVideos.filter((v) => (v.status || "pending") === "pending").length;
      const approved = folderVideos.filter((v) => v.status === "approved").length;
      return { total, pending, approved };
    }
    const scoped = (clips || []).filter(isInCurrentFolder);
    return {
      total: scoped.length,
      pending: scoped.filter((c) => c.status === "pending").length,
      approved: scoped.filter((c) => c.status === "approved").length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips, folderVideos, currentFolder]);

  const allSelected = folderVideos.length > 0
    ? folderVideos.every((v) => selected.has(v.path))
    : sorted.length > 0 && sorted.every((c) => selected.has(c.id));

  const toggleSelect = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const toggleAll = () => {
    setSelected((s) => {
      const n = new Set(s);
      if (folderVideos.length > 0) {
        if (allSelected) {
          folderVideos.forEach((v) => n.delete(v.path));
        } else {
          folderVideos.forEach((v) => n.add(v.path));
        }
      } else {
        if (allSelected) {
          sorted.forEach((c) => n.delete(c.id));
        } else {
          sorted.forEach((c) => n.add(c.id));
        }
      }
      return n;
    });
  };

  const applyLocal = (updated: Clip) => {
    setClips((prev) => (prev ? prev.map((c) => (c.id === updated.id ? updated : c)) : prev));
    setFolderVideos((prev) =>
      prev.map((v) =>
        v.path === updated.id
          ? { ...v, caption: updated.caption, description: updated.description, hashtags: updated.hashtags, status: updated.status }
          : v
      )
    );
  };

  const doStatus = async (id: string, status: string) => {
    try {
      const u = await api.setStatus(id, status);
      applyLocal(u);
      load(true);
      loadReviewed();
      toast.success(`Clip ${status === "approved" ? "accepted" : "rejected"}`);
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
        loadReviewed();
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
            loadReviewed();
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

  const selectFolder = async () => {
    try {
      const res = await api.browseFolder();
      const path = typeof res === 'string' ? res : res?.path;
      
      if (!path) {
        toast.info("Folder selection cancelled");
        return;
      }
      
      await switchToFolder(path);
      pushFolderToHistory(path);
      toast.success(`Now showing videos from ${path}`);
    } catch (e: any) {
      console.error("Select folder error:", e);
      toast.error(`Failed to select folder: ${e.message || "Unknown error"}`);
    }
  };

  const importFile = async () => {
    try {
      const r = await api.importFile();
      toast.success(`Imported ${r.imported} · Skipped ${r.skipped} · Failed ${r.failed}`);
      load(true);
      loadReviewed();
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
        loadReviewed();
        const ok = rs.filter((r) => r.status !== "failed").length;
        return `${ok} uploaded · ${rs.length - ok} failed`;
      },
      error: (e: any) => {
        const errMsg = String(e?.message || e || "Unknown error");
        return `Upload failed: ${errMsg}`;
      },
    });
  };

  // Handlers to update state AND persist to localStorage
  const handleSort = (k: SortKey) => {
    setSortKey(k);
    if (typeof window !== "undefined") {
      localStorage.setItem(SORT_KEY_STORAGE, k);
    }
  };

  const handleDirection = (d: Direction) => {
    setDirection(d);
    if (typeof window !== "undefined") {
      localStorage.setItem(SORT_DIR_STORAGE, d);
    }
  };

  const handleGroup = (k: SortKey | null) => {
    setGroupKey(k);
    if (typeof window !== "undefined") {
      if (k) {
        localStorage.setItem(GROUP_KEY_STORAGE, k);
      } else {
        localStorage.removeItem(GROUP_KEY_STORAGE);
      }
    }
  };

  const folderName = currentFolder ? currentFolder.split(/[\\/]/).filter(Boolean).pop() : "";

  return (
    <div className="mx-auto max-w-[1600px] px-6 pb-16 pt-6">
      {/* Compact Header: title + stats + folder nav all in one row */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>
          <div className="flex gap-2">
            <StatPill label="Total" value={stats.total} />
            <StatPill label="Pending" value={stats.pending} color="text-amber-600 bg-amber-500/10 ring-amber-500/20 dark:text-amber-400" />
            <StatPill label="Approved" value={stats.approved} color="text-emerald-600 bg-emerald-500/10 ring-emerald-500/20 dark:text-emerald-400" />
          </div>
        </div>

        {currentFolder && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={goPrevFolder}
              disabled={historyIdx <= 0}
              title="Previous folder"
              className="rounded-md border border-border bg-background p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-background"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={goNextFolder}
              disabled={historyIdx >= folderHistory.length - 1}
              title="Next folder"
              className="rounded-md border border-border bg-background p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-background"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <div
              className="inline-flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary"
              title={currentFolder}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate max-w-[220px] sm:max-w-xs font-mono">{folderName}</span>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Toolbar */}
      <div className="sticky top-14 z-30 -mx-6 mb-6 border-b border-border bg-background/80 px-6 py-4 backdrop-blur-md transition-all">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search caption, description, or filename..."
                className="w-full rounded-lg border border-border bg-muted/50 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-primary/50 focus:bg-background focus:ring-2 focus:ring-primary/10"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <MultiSelect label="Series" options={seriesOpts} value={seriesFilter} onChange={setSeriesFilter} />
              <MultiSelect label="Bucket" options={bucketOpts} value={bucketFilter} onChange={setBucketFilter} />
              <MultiSelect label="Status" options={STATUS_OPTIONS} value={statusFilter} onChange={setStatusFilter} />
              <SortGroupMenu 
                sortKey={sortKey} 
                direction={direction} 
                groupKey={groupKey}
                onSort={handleSort} 
                onDirection={handleDirection} 
                onGroup={handleGroup} 
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selected.size > 0 ? (
              <div className="flex items-center gap-3 rounded-lg bg-primary/10 px-3 py-1.5 ring-1 ring-primary/20 animate-in fade-in slide-in-from-top-2 duration-200">
                <span className="text-xs font-semibold text-primary">{selected.size} selected</span>
                <div className="h-4 w-px bg-primary/20" />
                <button onClick={() => bulk("approved")} className="text-xs font-medium text-emerald-600 transition hover:underline dark:text-emerald-400">
                  Accept
                </button>
                <button onClick={() => bulk("rejected")} className="text-xs font-medium text-red-600 transition hover:underline dark:text-red-400">
                  Reject
                </button>
                <button onClick={() => setSelected(new Set())} className="ml-1 text-xs text-muted-foreground transition hover:text-foreground">
                  Clear
                </button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground transition hover:text-foreground">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} className="peer sr-only" />
                <span className="flex h-4 w-4 items-center justify-center rounded border border-border bg-background transition peer-checked:border-primary peer-checked:bg-primary">
                  {allSelected && <Check className="h-3 w-3 text-primary-foreground" strokeWidth={3} />}
                </span>
                Select all
              </label>
            )}

            <div className="ml-2 flex items-center gap-2 pl-2 border-l border-border">
              <button onClick={selectFolder} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition hover:bg-muted">
                <FolderOpen className="h-3.5 w-3.5" /> Change Folder
              </button>

              <button onClick={importFile} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition hover:bg-muted">
                <FileUp className="h-3.5 w-3.5" /> Import
              </button>
              <button onClick={() => setPasteOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition hover:bg-muted">
                <ClipboardPaste className="h-3.5 w-3.5" /> Paste
              </button>
              <button onClick={uploadApproved} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition hover:bg-muted">
                <UploadCloud className="h-3.5 w-3.5" /> Upload
              </button>
              <button
                onClick={runPipeline}
                disabled={running}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:opacity-50"
              >
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {running ? "Running…" : "Run Pipeline"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Pipeline Log */}
      {logVisible && (
        <div className="mb-6 overflow-hidden rounded-xl border border-border bg-zinc-950 shadow-2xl shadow-black/20 dark:bg-zinc-950">
          <div className="flex items-center justify-between border-b border-white/10 bg-zinc-900/80 px-4 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-2.5 text-xs font-medium">
              <div className="flex h-2.5 w-2.5 items-center justify-center">
                {running ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
                )}
              </div>
              <span className={running ? "text-emerald-400" : "text-zinc-300"}>
                {running ? "Pipeline running" : "Pipeline finished"}
              </span>
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-500">{log.length} lines</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => setLogOpen((v) => !v)} className="rounded p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200">
                {logOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {!running && (
                <button onClick={() => setLogVisible(false)} className="rounded p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          {logOpen && (
            <div ref={logRef} className="max-h-64 overflow-auto bg-zinc-950 px-4 py-3 font-mono text-[11px] leading-relaxed text-zinc-400">
              {log.length === 0 ? (
                <div className="text-zinc-600 italic">Waiting for output…</div>
              ) : (
                log.map((line, i) => (
                  <div key={i} className="whitespace-pre-wrap break-all">
                    <span className="mr-2 text-zinc-600 select-none">{(i + 1).toString().padStart(2, "0")}</span>
                    {line}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
              <div className="aspect-video w-full animate-pulse bg-muted" />
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex gap-2">
                  <div className="h-4 w-16 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-16 animate-pulse rounded bg-muted" />
                </div>
                <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
                <div className="h-3 w-full animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Raw Videos */}
          {sortedFolderVideos.length > 0 && (
            <div className="mb-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b border-border pb-2">
                <FolderOpen className="h-4 w-4" /> Raw Videos
                <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">
                  {sortedFolderVideos.length}
                </span>
              </h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
                {sortedFolderVideos.map((clip) => (
                  <ClipCard
                    key={clip.id}
                    clip={clip}
                    selected={selected.has(clip.id)}
                    changed={false}
                    onToggleSelect={toggleSelect}
                    onOpen={setOpenClip}
                    onAccept={(id) => api.setFileStatus(id, "approved")
                      .then(() => { toast.success("Accepted"); loadReviewed(); })
                      .catch((e) => toast.error(e.message))}
                    onReject={(id) => api.setFileStatus(id, "rejected")
                      .then(() => { toast.success("Rejected"); loadReviewed(); })
                      .catch((e) => toast.error(e.message))}
                    onRetry={() => {}}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Processed Clips */}
          {folderVideos.length === 0 && (
            sorted.length === 0 ? (
              <EmptyState onImport={importFile} onPaste={() => setPasteOpen(true)} />
            ) : groupKey ? (
              <div className="space-y-8">
                {Object.entries(grouped).map(([groupName, groupClips]) => (
                  <div key={groupName} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b border-border pb-2">
                      {groupName}
                      <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground/60 bg-muted px-2 py-0.5 rounded-full">
                        {groupClips.length}
                      </span>
                    </h3>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
                      {groupClips.map((c) => (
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
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
                {sorted.map((c) => (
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
            )
          )}

          {/* Collapsed Reviewed Sections */}
          {scopedApproved.length > 0 && (
            <details className="mt-10 border-t border-border pt-6 group">
              <summary className="cursor-pointer flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-500 hover:text-emerald-400 transition list-none">
                <span>✓ Approved in this folder</span>
                <span className="text-xs bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full font-mono">
                  {scopedApproved.length}
                </span>
                <ChevronDown className="w-4 h-4 transition group-open:rotate-180" />
              </summary>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5 mt-4">
                {scopedApproved.map((c) => (
                  <ClipCard
                    key={c.id}
                    clip={c}
                    selected={false}
                    changed={false}
                    onToggleSelect={() => {}}
                    onOpen={setOpenClip}
                    onAccept={() => {}}
                    onReject={(id) => doStatus(id, "rejected")}
                    onRetry={doRetry}
                  />
                ))}
              </div>
            </details>
          )}

          {scopedRejected.length > 0 && (
            <details className="mt-6 border-t border-border pt-6 group">
              <summary className="cursor-pointer flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-500 hover:text-red-400 transition list-none">
                <span>✕ Rejected in this folder</span>
                <span className="text-xs bg-red-500/10 text-red-500 px-2 py-0.5 rounded-full font-mono">
                  {scopedRejected.length}
                </span>
                <ChevronDown className="w-4 h-4 transition group-open:rotate-180" />
              </summary>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5 mt-4">
                {scopedRejected.map((c) => (
                  <ClipCard
                    key={c.id}
                    clip={c}
                    selected={false}
                    changed={false}
                    onToggleSelect={() => {}}
                    onOpen={setOpenClip}
                    onAccept={(id) => doStatus(id, "approved")}
                    onReject={() => {}}
                    onRetry={doRetry}
                  />
                ))}
              </div>
            </details>
          )}
        </>
      )}

      <ClipDetailModal clip={openClip} onClose={() => setOpenClip(null)} onUpdated={(u) => { applyLocal(u); setOpenClip(u); }} />
      <PasteJsonModal open={pasteOpen} onClose={() => setPasteOpen(false)} onDone={() => load(true)} />
    </div>
  );
}

function StatPill({ label, value, color = "text-foreground bg-muted/50 ring-border" }: { label: string; value: number; color?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-lg px-3 py-1.5 ring-1 ${color}`}>
      <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{label}</span>
      <span className="text-lg font-bold leading-none">{value}</span>
    </div>
  );
}

function EmptyState({ onImport, onPaste }: { onImport: () => void; onPaste: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 rounded-3xl border border-dashed border-border bg-muted/30 p-16 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Film className="h-10 w-10" />
      </div>
      <div className="space-y-2">
        <h2 className="font-display text-3xl font-bold">No clips to review</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Your studio is empty. Feed it a batch of clips to start reviewing, editing, and shipping.
        </p>
      </div>
      <div className="flex gap-3">
        <button onClick={onImport} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90">
          <FileUp className="h-4 w-4" /> Import batch
        </button>
        <button onClick={onPaste} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium transition hover:bg-muted">
          <ClipboardPaste className="h-4 w-4" /> Paste JSON
        </button>
      </div>
    </div>
  );
}