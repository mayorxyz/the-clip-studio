import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Activity, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import type { PipelineStatus } from "@/lib/types";

const NAV = [
  { to: "/", label: "Dashboard" },
  { to: "/input", label: "Input" },
  { to: "/upload-manager", label: "Upload Manager" },
  { to: "/history", label: "History" },
  { to: "/settings", label: "Settings" },
] as const;

export function Navbar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [status, setStatus] = useState<PipelineStatus | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const s = await api.pipelineStatus();
        if (alive) setStatus(s);
      } catch {
        /* ignore */
      }
    };
    tick();
    const i = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(i);
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 glass border-b border-border">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-6 px-6">
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-md bg-primary text-[10px] font-bold text-primary-foreground">
              CS
            </span>
            <span className="font-display text-lg leading-none">Clip Studio</span>
          </Link>
          <nav className="flex items-center gap-1">
            {NAV.map((n) => {
              const active = pathname === n.to || (n.to !== "/" && pathname.startsWith(n.to));
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  className={`rounded-md px-3 py-1.5 text-sm transition ${
                    active
                      ? "bg-surface-2 text-foreground"
                      : "text-muted-foreground hover:bg-surface hover:text-foreground"
                  }`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {status?.running ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span className="text-primary">Pipeline running…</span>
            </>
          ) : (
            <>
              <Activity className="h-3.5 w-3.5 text-status-approved" />
              <span>Idle</span>
              {status?.last_run && (
                <span className="hidden text-muted-foreground/60 md:inline">
                  · last run {new Date(status.last_run).toLocaleTimeString()}
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
