import { useState } from "react";
import { Check, RotateCw, X, Expand } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { mediaUrl } from "@/lib/api";
import type { Clip } from "@/lib/types";
import { VideoPlayer } from "./VideoPlayer";

// Add near top of file, outside component
function formatFileSize(bytes?: number | null): string | null {
  if (bytes == null) return null;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  clip: Clip;
  selected: boolean;
  changed?: boolean;
  onToggleSelect: (id: string) => void;
  onOpen: (clip: Clip) => void;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onRetry: (id: string) => void;
}

export function ClipCard({
  clip,
  selected,
  changed,
  onToggleSelect,
  onOpen,
  onAccept,
  onReject,
  onRetry,
}: Props) {
  const [thumbFailed, setThumbFailed] = useState(false);

  // FIXED: Use raw video_url if available, fall back to output_file only if it exists,
  // then fall back to input_file via /input-video route, otherwise no video
  const getVideoUrl = () => {
    if ((clip as any).video_url) return (clip as any).video_url;
    if (clip.output_exists && clip.output_file) return mediaUrl("video", clip.output_file);
    if (clip.input_file) return `/input-video/${clip.input_file.split(/[\\/]/).pop() || ""}`;
    return null;
  };
  const videoSrc = getVideoUrl();

  const useThumb = Boolean(clip.thumbnail && !thumbFailed);
  const isRaw = !clip.output_file && !!(clip as any).video_url;

  return (
    <div
      className={`group card-hover relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card ${
        changed ? "pulse-once" : ""
      }`}
    >
      {/* Media Area */}
      <div className="relative block aspect-video w-full overflow-hidden bg-surface-2">
        {useThumb ? (
          <img
            src={clip.thumbnail}
            alt={clip.caption || clip.id}
            loading="lazy"
            onError={() => setThumbFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : videoSrc ? (
          <VideoPlayer
            src={videoSrc}
            poster={clip.thumbnail || undefined}
            className="h-full w-full"
            fit="cover"
            hideCenterButton
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground text-xs">
            No preview
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />

        {/* Selection Checkbox */}
        <div className="absolute left-3 top-3 z-20" onClick={(e) => e.stopPropagation()}>
          <label className="flex cursor-pointer items-center justify-center">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggleSelect(clip.id)}
              className="peer sr-only"
            />
            <span className="flex h-5 w-5 items-center justify-center rounded-md border border-white/40 bg-black/50 backdrop-blur-sm transition peer-checked:border-primary peer-checked:bg-primary">
              {selected && <Check className="h-3.5 w-3.5 text-primary-foreground" strokeWidth={3} />}
            </span>
          </label>
        </div>

        {/* Status */}
        <div className="absolute right-3 top-3 z-20">
          <StatusBadge status={clip.status} className="backdrop-blur-sm" />
        </div>

        {/* Bottom Right Controls - File Size + Details Button */}
        <div className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1.5">
          {/* File Size Badge */}
          {formatFileSize(clip.file_size) && (
            <div className="rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-medium text-white/80 backdrop-blur-sm">
              {formatFileSize(clip.file_size)}
            </div>
          )}

          {/* View Details Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(clip);
            }}
            className="flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-medium text-white/80 opacity-0 backdrop-blur-md transition-all duration-300 group-hover:opacity-100 hover:bg-black/80 hover:text-white"
          >
            <Expand className="h-3 w-3" />
            <span>Details</span>
          </button>
        </div>
      </div>

      {/* Metadata + Action Buttons */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(clip)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(clip);
          }
        }}
        className="flex flex-1 cursor-pointer flex-col gap-3 p-4 text-left transition-colors hover:bg-surface-2/50"
      >
        <div className="flex flex-wrap gap-1.5">
          {clip.series && (
            <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground">
              {clip.series}
            </span>
          )}
          {clip.bucket && (
            <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground">
              {clip.bucket}
            </span>
          )}
        </div>

        <p className="truncate font-mono text-[11px] text-muted-foreground" title={clip.output_file || ""}>
          {clip.output_file || "Raw video"}
        </p>

        <p className="line-clamp-2 text-sm leading-snug text-foreground/90">
          {clip.caption || <span className="italic text-muted-foreground">No caption</span>}
        </p>

        <div className="mt-auto flex items-center gap-2 pt-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAccept(clip.id);
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-status-approved/15 px-3 py-1.5 text-xs font-medium text-status-approved ring-1 ring-inset ring-status-approved/30 transition hover:bg-status-approved/25"
          >
            <Check className="h-3.5 w-3.5" /> Accept
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onReject(clip.id);
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-status-failed ring-1 ring-inset ring-status-failed/30 transition hover:bg-status-failed/15"
          >
            <X className="h-3.5 w-3.5" /> Reject
          </button>

          {clip.status === "failed" && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRetry(clip.id);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary ring-1 ring-inset ring-primary/30 transition hover:bg-primary/25"
              title="Retry"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}