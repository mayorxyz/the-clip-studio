import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { FileUp, ClipboardPaste } from "lucide-react";
import { api } from "@/lib/api";
import type { ImportResult } from "@/lib/types";

export const Route = createFileRoute("/input")({
  head: () => ({
    meta: [
      { title: "Input — Clip Studio" },
      { name: "description", content: "Ingest new clip batches via file or pasted JSON." },
    ],
  }),
  component: InputPage,
});

function InputPage() {
  const [tab, setTab] = useState<"file" | "paste">("paste");
  const [text, setText] = useState("");
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [history, setHistory] = useState<{ at: string; result: ImportResult }[]>([]);
  const navigate = useNavigate();

  const submit = async () => {
    setResult(null);
    setBusy(true);
    try {
      let r: ImportResult;
      if (tab === "file") {
        r = await api.importFile();
      } else {
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch (e: any) {
          setParseErr(`Invalid JSON: ${e.message}`);
          setBusy(false);
          return;
        }
        const clips = Array.isArray(parsed) ? parsed : (parsed as any)?.clips;
        if (!Array.isArray(clips)) {
          setParseErr("Expected an array or { clips: [...] }");
          setBusy(false);
          return;
        }
        r = await api.importPaste(clips);
      }
      setResult(r);
      setHistory((h) => [{ at: new Date().toISOString(), result: r }, ...h].slice(0, 10));
      toast.success("Batch processed");
    } catch (e: any) {
      toast.error(`Import failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-6 pb-16 pt-8">
      <h1 className="font-display text-4xl leading-none">Input</h1>
      <p className="mt-1 text-sm text-muted-foreground">Feed clip batches into the studio.</p>

      <div className="mt-6 inline-flex rounded-lg border border-border bg-surface p-1">
        {(["paste", "file"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition ${
              tab === t ? "bg-surface-3 text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "paste" ? <ClipboardPaste className="h-4 w-4" /> : <FileUp className="h-4 w-4" />}
            {t === "paste" ? "Paste JSON" : "Upload clips.json"}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-border bg-card p-6">
        {tab === "paste" ? (
          <>
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Clips JSON
            </label>
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setParseErr(null);
              }}
              rows={16}
              spellCheck={false}
              placeholder='[{"id":"...","series":"...","caption":"..."}] or {"clips":[...]}'
              className="mt-2 w-full rounded-lg border border-border bg-input px-3 py-2 font-mono text-xs outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
            />
            {parseErr && (
              <div className="mt-2 rounded-lg bg-status-failed/10 px-3 py-2 text-sm text-status-failed ring-1 ring-inset ring-status-failed/30">
                {parseErr}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            The Flask API will read the configured <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs">clips.json</code> file.
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            onClick={submit}
            disabled={busy || (tab === "paste" && !text.trim())}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary-glow disabled:opacity-50"
          >
            {busy ? "Processing…" : "Submit batch"}
          </button>
        </div>
      </div>

      {result && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-6">
          <h2 className="font-display text-2xl">Batch results</h2>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <Stat label="Imported" value={result.imported} tone="approved" />
            <Stat label="Skipped" value={result.skipped} tone="primary" />
            <Stat label="Failed" value={result.failed} tone="failed" />
          </div>
          {result.errors && result.errors.length > 0 && (
            <ul className="mt-4 space-y-1 rounded-lg border border-border bg-surface p-3 text-xs">
              {result.errors.map((e, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-status-failed">✗</span>
                  <span className="font-mono text-muted-foreground">{e.clip || "?"}</span>
                  <span>— {e.reason}</span>
                </li>
              ))}
            </ul>
          )}
          <button
            onClick={() => navigate({ to: "/" })}
            className="mt-4 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-primary/40"
          >
            View imported clips →
          </button>
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-8">
          <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Recent imports
          </h3>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {history.map((h, i) => (
              <li key={i} className="flex items-center justify-between px-4 py-2 text-sm">
                <span className="font-mono text-xs text-muted-foreground">
                  {new Date(h.at).toLocaleString()}
                </span>
                <span className="flex gap-4 text-xs">
                  <span className="text-status-approved">✓ {h.result.imported}</span>
                  <span className="text-primary">⚠ {h.result.skipped}</span>
                  <span className="text-status-failed">✗ {h.result.failed}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "approved" | "primary" | "failed" }) {
  const map = {
    approved: "text-status-approved bg-status-approved/10 ring-status-approved/30",
    primary: "text-primary bg-primary/10 ring-primary/30",
    failed: "text-status-failed bg-status-failed/10 ring-status-failed/30",
  } as const;
  return (
    <div className={`rounded-xl p-4 ring-1 ring-inset ${map[tone]}`}>
      <div className="font-display text-4xl leading-none">{value}</div>
      <div className="mt-1 text-xs uppercase tracking-wider opacity-80">{label}</div>
    </div>
  );
}
