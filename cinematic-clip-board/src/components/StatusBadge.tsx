import type { ClipStatus } from "@/lib/types";

const MAP: Record<string, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-status-pending/15 text-status-pending ring-status-pending/30" },
  approved: { label: "Approved", cls: "bg-status-approved/15 text-status-approved ring-status-approved/40" },
  drafted: { label: "Drafted", cls: "bg-status-drafted/15 text-status-drafted ring-status-drafted/40" },
  posted: { label: "Posted", cls: "bg-status-posted/15 text-status-posted ring-status-posted/40" },
  failed: { label: "Failed", cls: "bg-status-failed/15 text-status-failed ring-status-failed/40" },
  rejected: { label: "Rejected", cls: "bg-status-rejected/20 text-status-rejected ring-status-rejected/40" },
  queued: { label: "Queued", cls: "bg-status-pending/15 text-status-pending ring-status-pending/30" },
  uploading: {
    label: "Uploading",
    cls: "bg-status-uploading/15 text-status-uploading ring-status-uploading/40 animate-pulse",
  },
  uploaded: { label: "Uploaded", cls: "bg-status-approved/15 text-status-approved ring-status-approved/40" },
};

export function StatusBadge({ status, className = "" }: { status: ClipStatus | string; className?: string }) {
  const s = MAP[status] ?? { label: status, cls: "bg-muted text-muted-foreground ring-border" };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${s.cls} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {s.label}
    </span>
  );
}
