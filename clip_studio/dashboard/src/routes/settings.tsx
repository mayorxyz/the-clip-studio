import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Clock, ExternalLink, Image, Database, X, Loader2 } from "lucide-react";
import { api } from "@/lib/api";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Clip Studio" },
      { name: "description", content: "Connection status, config paths, and maintenance tools." },
    ],
  }),
  component: SettingsPage,
});

type Tik = { status: "valid" | "expired" | "missing"; expires_at?: string | null; username?: string };

const ASPECT_RATIOS = ["9:16", "16:9", "1:1", "4:3", "3:4", "5.8in", "2:1", "2.35:1", "1.85:1"];

function SettingsPage() {
  const [tik, setTik] = useState<Tik | null>(null);
  const [tikLoading, setTikLoading] = useState(true);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [thumbBusy, setThumbBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [outputFolderBusy, setOutputFolderBusy] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);

  // === NEW STATE: Default Aspect Ratio ===
  const [defaultRatio, setDefaultRatio] = useState<string>("9:16");
  const [ratioBusy, setRatioBusy] = useState(false);

  const loadTik = async () => {
    setTikLoading(true);
    try {
      setTik(await api.tiktokStatus());
    } catch (e: any) {
      setTik({ status: "missing" });
    } finally {
      setTikLoading(false);
    }
  };

  useEffect(() => {
    loadTik();
    api.getConfig().then((c) => {
      setConfig(c);
      if (c.default_aspect_ratio) {
        setDefaultRatio(c.default_aspect_ratio as string);
      }
    }).catch(() => setConfig({}));
  }, []);

  const regenThumbs = async () => {
    setThumbBusy(true);
    try {
      const r = await api.generateThumbnails();
      toast.success(`Generated ${r.generated} thumbnail${r.generated === 1 ? "" : "s"}${r.skipped ? ` · skipped ${r.skipped}` : ""}${r.failed ? ` · failed ${r.failed}` : ""}`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setThumbBusy(false);
    }
  };

  const backup = async () => {
    setBackupBusy(true);
    try {
      const r = await api.backupDb();
      setLastBackup(r.last_backup || new Date().toISOString());
      toast.success(`Backup saved${r.path ? ` → ${r.path}` : ""}`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBackupBusy(false);
    }
  };

  const changeOutputFolder = async () => {
    setOutputFolderBusy(true);
    try {
      const res = await api.browseFolder();
      if (res.path === null) return; // user cancelled
      await api.setOutputFolder(res.path);
      setConfig((prev) => (prev ? { ...prev, video_output_dir: res.path } : null));
      toast.success("Output folder updated");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setOutputFolderBusy(false);
    }
  };

  // === NEW HANDLER: Change Default Ratio ===
  const changeDefaultRatio = async (ratio: string) => {
    setRatioBusy(true);
    try {
      await api.setAspectRatio(ratio);
      setDefaultRatio(ratio);
      toast.success(`Default ratio set to ${ratio}`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setRatioBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1000px] px-6 pb-16 pt-8">
      <div className="mb-8">
        <h1 className="font-display text-4xl leading-none">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Connections, paths, and maintenance</p>
      </div>

      {/* TikTok */}
      <section className="mb-6 rounded-2xl border border-border bg-card p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl">TikTok connection</h2>
            <p className="mt-1 text-xs text-muted-foreground">OAuth token used by the uploader</p>
          </div>
          <TikStatusPill tik={tik} loading={tikLoading} />
        </div>

        <div className="grid gap-3 rounded-lg border border-border bg-surface p-4 text-sm sm:grid-cols-2">
          <Row label="Account" value={tik?.username ? `@${tik.username}` : "—"} />
          <Row
            label="Expires"
            value={tik?.expires_at ? new Date(tik.expires_at).toLocaleString() : "—"}
            mono
          />
        </div>

        {tik && tik.status !== "valid" && (
          <div className="mt-4 rounded-lg border border-status-failed/30 bg-status-failed/10 p-4 text-sm text-status-failed">
            <div className="mb-2 font-medium">Re-authentication required</div>
            <p className="text-xs opacity-90">
              Run <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">python tiktok_auth.py</code> in
              your terminal, follow the browser flow, then click Refresh below.
            </p>
            <button
              onClick={loadTik}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-status-failed/20 px-3 py-1.5 text-xs font-medium hover:bg-status-failed/30"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Refresh status
            </button>
          </div>
        )}
      </section>

      {/* Config paths */}
      <section className="mb-6 rounded-2xl border border-border bg-card p-6">
        <h2 className="font-display text-xl">Config paths</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Manage your pipeline directories.
        </p>
        <div className="mt-4 divide-y divide-border rounded-lg border border-border bg-surface font-mono text-xs">
          {["clips_json_path", "video_output_dir", "pipeline_script"].map((k) => (
            <div key={k} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-muted-foreground">{k}</span>
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate text-right">
                  {(config?.[k] as string) || <span className="text-muted-foreground/60">not set</span>}
                </span>
                {k === "video_output_dir" && (
                  <button
                    onClick={changeOutputFolder}
                    disabled={outputFolderBusy}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:border-primary/40 disabled:opacity-60"
                  >
                    {outputFolderBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                    {outputFolderBusy ? "Browsing…" : "Browse"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* === NEW SECTION: Default aspect ratio === */}
      <section className="mb-6 rounded-2xl border border-border bg-card p-6">
        <h2 className="font-display text-xl">Default aspect ratio</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Used when a clip in a batch doesn't specify its own ratio.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {ASPECT_RATIOS.map((r) => (
            <button
              key={r}
              onClick={() => changeDefaultRatio(r)}
              disabled={ratioBusy}
              className={`rounded-md px-3 py-1.5 text-xs font-medium border transition-colors disabled:opacity-60 ${
                defaultRatio === r
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "text-muted-foreground border-border hover:bg-surface"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </section>

      {/* Maintenance */}
      <section className="mb-6 rounded-2xl border border-border bg-card p-6">
        <h2 className="font-display text-xl">Maintenance</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <MaintCard
            icon={<Image className="h-4 w-4" />}
            title="Regenerate thumbnails"
            desc="Scan the video output directory and generate any missing thumbnails."
            action="Regenerate"
            busy={thumbBusy}
            onClick={regenThumbs}
          />
          <MaintCard
            icon={<Database className="h-4 w-4" />}
            title="Backup database"
            desc={lastBackup ? `Last backup: ${new Date(lastBackup).toLocaleString()}` : "No backup taken this session."}
            action="Backup now"
            busy={backupBusy}
            onClick={backup}
          />
        </div>
      </section>

      <footer className="mt-8 text-center text-xs text-muted-foreground/60">
        Clip Studio · local dashboard · v1
      </footer>
    </div>
  );
}

function TikStatusPill({ tik, loading }: { tik: Tik | null; loading: boolean }) {
  if (loading)
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Checking…
      </span>
    );
  const map = {
    valid: { dot: "bg-status-approved shadow-[0_0_0_3px_hsl(var(--status-approved)/0.2)]", label: "Valid", cls: "text-status-approved", icon: <Check className="h-3 w-3" /> },
    expired: { dot: "bg-status-failed shadow-[0_0_0_3px_hsl(var(--status-failed)/0.2)]", label: "Expired", cls: "text-status-failed", icon: <Clock className="h-3 w-3" /> },
    missing: { dot: "bg-muted-foreground", label: "Not set", cls: "text-muted-foreground", icon: <X className="h-3 w-3" /> },
  } as const;
  const m = map[tik?.status || "missing"];
  return (
    <span className={`inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-xs font-medium ${m.cls}`}>
      <span className={`h-2 w-2 rounded-full ${m.dot}`} />
      {m.icon}
      {m.label}
    </span>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-0.5 ${mono ? "font-mono text-xs" : ""}`}>{value}</div>
    </div>
  );
}

function MaintCard({
  icon,
  title,
  desc,
  action,
  busy,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  action: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex flex-col rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-surface-2 text-primary">{icon}</span>
        {title}
      </div>
      <p className="mt-1.5 flex-1 text-xs text-muted-foreground">{desc}</p>
      <button
        onClick={onClick}
        disabled={busy}
        className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:border-primary/40 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
        {busy ? "Working…" : action}
      </button>
    </div>
  );
}