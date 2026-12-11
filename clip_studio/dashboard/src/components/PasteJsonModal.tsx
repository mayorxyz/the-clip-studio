import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

export function PasteJsonModal({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone?: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async () => {
    setErr(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e: any) {
      setErr(`Invalid JSON: ${e.message}`);
      return;
    }
    const clips = Array.isArray(parsed) ? parsed : (parsed as any)?.clips;
    if (!Array.isArray(clips)) {
      setErr("Expected an array of clips or { clips: [...] }");
      return;
    }
    setBusy(true);
    try {
      const r = await api.importPaste(clips);
      toast.success(`Imported ${r.imported} · Skipped ${r.skipped} · Failed ${r.failed}`);
      onDone?.();
      onClose();
      setText("");
    } catch (e: any) {
      toast.error(`Import failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative flex w-full max-w-2xl flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white/70 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
        <h2 className="font-display text-2xl">Paste clips JSON</h2>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={14}
          placeholder='[{"id":"...","series":"..."}] or {"clips":[...]}'
          className="w-full rounded-lg border border-border bg-input px-3 py-2 font-mono text-xs outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
        />
        {err && (
          <div className="rounded-lg bg-status-failed/10 px-3 py-2 text-sm text-status-failed ring-1 ring-inset ring-status-failed/30">
            {err}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            disabled={busy || !text.trim()}
            onClick={submit}
            className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary-glow disabled:opacity-50"
          >
            {busy ? "Importing…" : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
