import type { Clip, ImportResult, PipelineStatus, FolderVideo } from "./types";

const API_BASE = "http://localhost:5000";

type OnlineListener = (online: boolean) => void;
const listeners = new Set<OnlineListener>();
let isOnline = true;

export const backendStatus = {
  get online() {
    return isOnline;
  },
  subscribe(l: OnlineListener) {
    listeners.add(l);
    l(isOnline);
    return () => listeners.delete(l);
  },
};

function setOnline(v: boolean) {
  if (v === isOnline) return;
  isOnline = v;
  listeners.forEach((l) => l(v));
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });
  } catch (e: any) {
    setOnline(false);
    throw new Error("Can't reach local server");
  }
  setOnline(true);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${text ? `: ${text}` : ""}`);
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json() as Promise<T>;
  return (await res.text()) as unknown as T;
}

export const api = {
  listClips: (params: { series?: string[]; bucket?: string[]; status?: string[] } = {}) => {
    const qs = new URLSearchParams();
    params.series?.forEach((v) => qs.append("series", v));
    params.bucket?.forEach((v) => qs.append("bucket", v));
    params.status?.forEach((v) => qs.append("status", v));
    const q = qs.toString();
    return req<Clip[]>(`/api/clips${q ? `?${q}` : ""}`);
  },

  setStatus: (id: string, status: string) =>
    req<Clip>(`/api/clips/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),

  setFileStatus: (path: string, status: string) =>
    req<{ ok: boolean }>(`/api/files/status`, { 
      method: "POST", 
      body: JSON.stringify({ path, status }) 
    }),

  editClip: (id: string, body: { caption?: string; description?: string; hashtags?: string[] }) =>
    req<Clip>(`/api/clips/${id}/edit`, { method: "POST", body: JSON.stringify(body) }),

  editFileMetadata: (path: string, body: { caption?: string; description?: string; hashtags?: string[] }) =>
    req<Clip>(`/api/files/edit`, {
      method: "POST",
      body: JSON.stringify({ path, ...body }),
    }),

  retryClip: (id: string) => req<Clip>(`/api/clips/${id}/retry`, { method: "POST" }),

  importFile: () => req<ImportResult>(`/api/import`, { method: "POST" }),

  importPaste: (clips: unknown[]) =>
    req<ImportResult>(`/api/import-paste`, { method: "POST", body: JSON.stringify({ clips }) }),

  runPipeline: () => req<{ ok: boolean }>(`/api/run-pipeline`, { method: "POST" }),

  pipelineStatus: () => req<PipelineStatus>(`/api/pipeline-status`),

  cancelUpload: () =>
    req<{ ok: boolean }>(`/api/upload-approved/cancel`, {
      method: "POST",
    }),
   
  uploadApproved: (ids?: string[], signal?: AbortSignal) =>
    req<{ results: { id: string; status: string; error?: string }[] }>(`/api/upload-approved`, {
      method: "POST",
      body: JSON.stringify({ ids }),
      signal,
    }),

  tiktokStatus: () =>
    req<{ status: "valid" | "expired" | "missing"; expires_at?: string | null; username?: string }>(
      `/api/tiktok/status`,
    ),

  getConfig: () => req<Record<string, unknown>>(`/api/config`),

  generateThumbnails: () =>
    req<{ generated: number; skipped?: number; failed?: number }>(`/api/thumbnails/generate`, {
      method: "POST",
    }),

  backupDb: () =>
    req<{ ok: boolean; path?: string; last_backup?: string }>(`/api/backup`, { method: "POST" }),

  browseFolder: () => req<{ path: string | null }>(`/api/browse-folder`, { method: "POST" }),

  setInputFolder: (path: string) =>
    req<{ ok: boolean; video_input_dir: string }>(`/api/config/input-folder`, {
      method: "POST",
      body: JSON.stringify({ path }),
    }),

  setOutputFolder: (path: string) =>
    req<{ ok: boolean; video_output_dir: string }>(`/api/config/output-folder`, {
      method: "POST",
      body: JSON.stringify({ path }),
    }),

  // === NEW: Set default aspect ratio ===
  setAspectRatio: (ratio: string) =>
    req<{ ok: boolean; default_aspect_ratio: string }>(`/api/config/aspect-ratio`, {
      method: "POST",
      body: JSON.stringify({ ratio }),
    }),

  findClipByFilename: (filename: string) =>
    req<Clip>(`/api/clips/find?filename=${encodeURIComponent(filename)}`),

  listFolderVideos: (path?: string) =>
    req<{ videos: FolderVideo[]; folder: string }>(
      `/api/folder-videos${path ? `?path=${encodeURIComponent(path)}` : ""}`,
    ),
};

export const inputVideoUrl = (filename?: string) =>
  filename ? `${API_BASE}/input-video/${encodeURIComponent(filename)}` : "";

export const mediaUrl = (kind: "video" | "thumbnail", filename?: string) =>
  filename ? `${API_BASE}/${kind}/${encodeURIComponent(filename)}` : "";