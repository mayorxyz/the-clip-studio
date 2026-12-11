import { useEffect, useState } from "react";
import { Check, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "./StatusBadge";
import { VideoPlayer } from "./VideoPlayer";
import { api, mediaUrl } from "@/lib/api";
import type { Clip } from "@/lib/types";

function formatFileSize(bytes?: number | null): string | null {
  if (bytes == null) return null;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  clip: Clip | null;
  onClose: () => void;
  onUpdated: (clip: Clip) => void;
}

export function ClipDetailModal({ clip, onClose, onUpdated }: Props) {
  const [caption, setCaption] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!clip) return;
    setCaption(clip.caption || "");
    setDescription(clip.description || "");
    setHashtags(clip.hashtags || []);
    setTagInput("");
  }, [clip]);

  useEffect(() => {
    if (!clip) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clip, onClose]);

  if (!clip) return null;

  // Helper: raw videos have file-path ids (contain a slash), real DB clips have numeric ids
  const isRawVideo = typeof clip.id === "string" && /[/\\]/.test(clip.id);

  const addTag = () => {
    const v = tagInput.trim().replace(/^#/, "");
    if (v && !hashtags.includes(v)) setHashtags([...hashtags, v]);
    setTagInput("");
  };

  const setStatus = async (status: string) => {
    try {
      if (isRawVideo) {
        await api.setFileStatus(clip.id, status);
        onUpdated({ ...clip, status } as Clip);
      } else {
        const updated = await api.setStatus(clip.id, status);
        onUpdated(updated);
      }
      toast.success(`Marked as ${status}`);
    } catch (e: any) {
      toast.error(`Failed: ${e.message}`);
    }
  };

  const save = async () => {
  setSaving(true);
  try {
    if (isRawVideo) {
      await api.editFileMetadata(clip.id, { caption, description, hashtags });
      onUpdated({ ...clip, caption, description, hashtags } as Clip);
    } else {
      const updated = await api.editClip(clip.id, { caption, description, hashtags });
      onUpdated(updated);
    }
    toast.success("Changes saved");
  } catch (e: any) {
    toast.error(`Save failed: ${e.message}`);
  } finally {
    setSaving(false);
  }
};

  const retry = async () => {
    try {
      if (isRawVideo) {
        toast.info("Retry not applicable to raw videos");
        return;
      }
      const updated = await api.retryClip(clip.id);
      onUpdated(updated);
      toast.success("Retry queued");
    } catch (e: any) {
      toast.error(`Retry failed: ${e.message}`);
    }
  };

  const videoSrc = (clip as any).video_url 
    || (clip.output_file ? mediaUrl("video", clip.output_file) : null);

  const posterSrc = clip.thumbnail || (clip.output_file ? mediaUrl("thumbnail", clip.output_file) : undefined);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-30 rounded-full bg-black/60 p-2 text-white/80 transition hover:bg-black/80 hover:text-white backdrop-blur-sm"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        {/* --- Video Area --- */}
        <div className="relative flex flex-1 items-center justify-center bg-black md:max-w-[55%]">
          {videoSrc ? (
            <VideoPlayer src={videoSrc} poster={posterSrc} className="h-full w-full" />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-8 text-muted-foreground">
              No video available
            </div>
          )}
        </div>

        {/* --- Details Area --- */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6 md:max-w-[45%]">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div>
              <h2 className="font-display text-2xl leading-tight text-foreground">
                {clip.series || "Untitled series"}
              </h2>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                {clip.episode != null && <span>Ep {clip.episode}</span>}
                {clip.bucket && <span>· {clip.bucket}</span>}
                {formatFileSize(clip.file_size) && <span>· {formatFileSize(clip.file_size)}</span>}
              </div>
            </div>
            <StatusBadge status={clip.status} />
          </div>

          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Caption
              </span>
              <input
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
                placeholder="Enter video caption..."
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Description
              </span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                className="w-full resize-y rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
                placeholder="Enter detailed description..."
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Hashtags
              </span>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-input p-2 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20 transition">
                {hashtags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-md bg-primary/15 px-2 py-0.5 text-xs text-primary ring-1 ring-inset ring-primary/30"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => setHashtags(hashtags.filter((x) => x !== t))}
                      className="opacity-60 hover:opacity-100 transition-opacity"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addTag();
                    } else if (e.key === "Backspace" && !tagInput && hashtags.length) {
                      setHashtags(hashtags.slice(0, -1));
                    }
                  }}
                  onBlur={addTag}
                  placeholder="add tag…"
                  className="flex-1 min-w-[80px] bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted-foreground/60"
                />
              </div>
            </div>

            {/* Save button is now always visible */}
            <button
              onClick={save}
              disabled={saving}
              className="self-start rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <button
              onClick={() => setStatus("approved")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm font-medium text-emerald-600 ring-1 ring-inset ring-emerald-500/30 transition hover:bg-emerald-500/25 dark:text-emerald-400"
            >
              <Check className="h-4 w-4" /> Accept
            </button>
            <button
              onClick={() => setStatus("rejected")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-500/15 px-3 py-2 text-sm font-medium text-red-600 ring-1 ring-inset ring-red-500/30 transition hover:bg-red-500/25 dark:text-red-400"
            >
              <X className="h-4 w-4" /> Reject
            </button>
            
            {!isRawVideo && (
              <button
                onClick={retry}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary ring-1 ring-inset ring-primary/30 transition hover:bg-primary/20"
                title="Retry processing"
              >
                <RotateCw className="h-4 w-4" /> Retry
              </button>
            )}
          </div>

          <dl className="grid grid-cols-3 gap-3 border-t border-border pt-4 text-xs">
            {[
              { label: "Clipped", value: clip.date_clipped },
              { label: "Drafted", value: (clip as any).date_drafted },
              { label: "Posted", value: (clip as any).date_posted },
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-col gap-0.5">
                <dt className="uppercase tracking-wider text-muted-foreground">{label}</dt>
                <dd className="font-mono text-foreground/80">
                  {value ? new Date(value).toLocaleString() : "—"}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}