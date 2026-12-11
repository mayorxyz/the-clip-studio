import { Link } from "@tanstack/react-router";
import { Loader2, CheckCircle2 } from "lucide-react";
import { usePipelineStore } from "@/lib/pipelineStore";

/**
 * Drop this into your navbar/layout, e.g.:
 *   <PipelineStatusBadge />
 * It reads the same module-scoped store as the Input page, so it stays
 * accurate regardless of which route is active.
 */
export function PipelineStatusBadge() {
  const { isRunning, pipelineStatus } = usePipelineStore();

  if (!isRunning && !(pipelineStatus && !pipelineStatus.running)) return null;

  if (isRunning) {
    return (
      <Link
        to="/input"
        className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary ring-1 ring-inset ring-primary/30 hover:bg-primary/20 transition-colors"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Pipeline running
        {pipelineStatus && pipelineStatus.total ? ` — ${pipelineStatus.done}/${pipelineStatus.total}` : "…"}
      </Link>
    );
  }

  // Finished but not yet dismissed on the Input page
  if (pipelineStatus && pipelineStatus.returncode === 0) {
    return (
      <Link
        to="/input"
        className="inline-flex items-center gap-1.5 rounded-full bg-status-approved/10 px-3 py-1 text-xs font-medium text-status-approved ring-1 ring-inset ring-status-approved/30 hover:bg-status-approved/20 transition-colors"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        Pipeline done
      </Link>
    );
  }

  return null;
}