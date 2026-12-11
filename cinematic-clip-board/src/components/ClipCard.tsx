import { Check, Play, RotateCw, X } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { mediaUrl } from "@/lib/api";
import type { Clip } from "@/lib/types";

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
  return (
    <div
      className={`group card-hover relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card ${
        changed ? "pulse-once" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(clip)}
        className="relative block aspect-video w-full overflow-hidden bg-surface-2"
      >
        {clip.thumbnail || clip.filename ? (
          <img
            src={clip.thumbnail || mediaUrl("thumbnail", clip.filename)}
            alt={clip.caption || clip.id}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground text-xs">
            No thumbnail
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/30" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <div className="rounded-full bg-primary/90 p-3 shadow-lg shadow-black/40">
            <Play className="h-5 w-5 fill-primary-foreground text-primary-foreground" />
          </div>
        </div>
      </button>

      <div
        className="absolute left-3 top-3 z-10"
        onClick={(e) => e.stopPropagation()}
      >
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

      <div className="absolute right-3 top-3 z-10">
        <StatusBadge status={clip.status} className="backdrop-blur-sm" />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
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

        <p className="line-clamp-2 text-sm leading-snug text-foreground/90">
          {clip.caption || <span className="italic text-muted-foreground">No caption</span>}
        </p>

        <div className="mt-auto flex items-center gap-2 pt-1">
          <button
            onClick={() => onAccept(clip.id)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-status-approved/15 px-3 py-1.5 text-xs font-medium text-status-approved ring-1 ring-inset ring-status-approved/30 transition hover:bg-status-approved/25"
          >
            <Check className="h-3.5 w-3.5" /> Accept
          </button>
          <button
            onClick={() => onReject(clip.id)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-status-failed ring-1 ring-inset ring-status-failed/30 transition hover:bg-status-failed/15"
          >
            <X className="h-3.5 w-3.5" /> Reject
          </button>
          {clip.status === "failed" && (
            <button
              onClick={() => onRetry(clip.id)}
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
