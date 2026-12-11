import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useRef, useState, type ChangeEvent, useEffect } from "react";
import { toast } from "sonner";
import { 
  ClipboardPaste, FileUp, Check, X, AlertTriangle, Loader2, 
  Trash2, Film, Type, ChevronDown, PanelRightClose, PanelRightOpen, Settings2
} from "lucide-react";
import CodeEditor from "@uiw/react-textarea-code-editor";
import { api } from "@/lib/api";
import {
  usePipelineStore,
  setState,
  startPolling,
  clearRun,
} from "@/lib/pipelineStore";

export const Route = createFileRoute("/input")({
  head: () => ({
    meta: [
      { title: "Input — Clip Studio" },
      { name: "description", content: "Ingest new clip batches and run the pipeline." },
    ],
  }),
  component: InputPage,
});

const ASPECT_RATIOS: Record<string, { w: number; h: number; label: string }> = {
  "9:16":   { w: 1080, h: 1920, label: "TikTok" },
  "16:9":   { w: 1920, h: 1080, label: "YouTube" },
  "1:1":    { w: 1080, h: 1080, label: "Instagram" },
  "4:3":    { w: 1440, h: 1080, label: "YouTube Alt" },
  "3:4":    { w: 1080, h: 1440, label: "Vertical Alt" },
  "5.8in":  { w: 1170, h: 2532, label: "Phone" },
  "2:1":    { w: 2160, h: 1080, label: "Wide" },
  "2.35:1": { w: 2160, h: 919,  label: "Cinemascope" },
  "1.85:1": { w: 2000, h: 1080, label: "Widescreen" },
};

function InputPage() {
  const [text, setText] = useState("");
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ==================== CAPTION SETTINGS ====================
  const [burnCaptions, setBurnCaptions] = useState<boolean>(() => {
    const saved = localStorage.getItem("burnCaptions");
    return saved === null ? true : saved === "true";
  });

  const [captionFont, setCaptionFont] = useState<string>(() => {
    return localStorage.getItem("captionFont") || "Impact";
  });

  const [captionStyle, setCaptionStyle] = useState<string>(() => {
    return localStorage.getItem("captionStyle") || "bold_yellow";
  });

  const [captionSize, setCaptionSize] = useState<number>(() => {
    const saved = localStorage.getItem("captionSize");
    return saved ? Number(saved) : 32;
  });

  // ==================== ASPECT RATIO SETTINGS ====================
  const [aspectRatio, setAspectRatio] = useState<string>(() => {
    return localStorage.getItem("aspectRatio") || "9:16";
  });

  const [blurPad, setBlurPad] = useState<boolean>(() => {
    const saved = localStorage.getItem("blurPad");
    return saved === null ? true : saved === "true";
  });

  // Persist to localStorage
  useEffect(() => {
    localStorage.setItem("burnCaptions", String(burnCaptions));
  }, [burnCaptions]);

  useEffect(() => {
    localStorage.setItem("captionFont", captionFont);
  }, [captionFont]);

  useEffect(() => {
    localStorage.setItem("captionStyle", captionStyle);
  }, [captionStyle]);

  useEffect(() => {
    localStorage.setItem("captionSize", String(captionSize));
  }, [captionSize]);

  useEffect(() => {
    localStorage.setItem("aspectRatio", aspectRatio);
  }, [aspectRatio]);

  useEffect(() => {
    localStorage.setItem("blurPad", String(blurPad));
  }, [blurPad]);

  const toggleCaptions = () => {
    setBurnCaptions((prev) => !prev);
  };

  // ====================== FONT & STYLE DATA ======================
  const WINDOWS_FONTS = [
    "Arial", "Arial Black", "Bahnschrift", "Calibri", "Calibri Light", "Cambria",
    "Candara", "Cascadia Code", "Cascadia Mono", "Comic Sans MS", "Consolas",
    "Constantia", "Corbel", "Courier New", "Franklin Gothic Medium", "Gabriola",
    "Georgia", "Impact", "Ink Free", "Leelawadee UI", "Lucida Console",
    "Lucida Sans Unicode", "Palatino Linotype", "Segoe Print", "Segoe Script",
    "Segoe UI", "Segoe UI Black", "Segoe UI Semibold", "Sitka Text", "Tahoma",
    "Times New Roman", "Trebuchet MS", "Verdana",
  ];

  const COLOR_STYLE_KEYS = [
    "bold_yellow", "clean_white", "impact_meme", "comic_chaos", "elegant_serif",
    "condensed_bold", "typewriter", "modern_ui", "horror_red", "neon_green",
    "hot_pink", "electric_blue", "gold_luxury", "black_box", "yellow_box",
    "soft_shadow", "pastel_purple", "orange_pop", "grayscale_mono",
  ];

  const PREVIEW_COLOR_MAP: Record<string, { fg: string; outline: boolean; bg?: string }> = {
    bold_yellow: { fg: "#FFD700", outline: true },
    clean_white: { fg: "#FFFFFF", outline: true },
    impact_meme: { fg: "#FFFFFF", outline: true },
    comic_chaos: { fg: "#FF00FF", outline: true },
    elegant_serif: { fg: "#F5F5DC", outline: false },
    condensed_bold: { fg: "#FFFFFF", outline: true },
    typewriter: { fg: "#E0E0E0", outline: false },
    modern_ui: { fg: "#00FFFF", outline: false },
    horror_red: { fg: "#FF0000", outline: true },
    neon_green: { fg: "#39FF14", outline: true },
    hot_pink: { fg: "#FF69B4", outline: true },
    electric_blue: { fg: "#00BFFF", outline: true },
    gold_luxury: { fg: "#D4AF37", outline: true },
    black_box: { fg: "#FFFFFF", outline: false, bg: "#000000" },
    yellow_box: { fg: "#000000", outline: false, bg: "#FFD700" },
    soft_shadow: { fg: "#FFFFFF", outline: false },
    pastel_purple: { up: "#DDA0DD", outline: false },
    orange_pop: { fg: "#FF8C00", outline: true },
    grayscale_mono: { fg: "#CCCCCC", outline: false },
  };

  // Global store
  const { pipelineStatus, result, importedClips, history, isRunning } = usePipelineStore();
  const navigate = useNavigate();

  const parseClips = (): unknown[] | null => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unknown parsing error";
      setParseErr(`Invalid JSON: ${message}`);
      return null;
    }
    const clips = Array.isArray(parsed) ? parsed : (parsed as Record<string, unknown>)?.clips;
    if (!Array.isArray(clips)) {
      setParseErr("Expected an array or { clips: [...] }");
      return null;
    }
    return clips;
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setText(String(reader.result ?? ""));
      setParseErr(null);
      toast.success(`Loaded ${file.name}`);
    };
    reader.onerror = () => toast.error("Couldn't read that file");
    reader.readAsText(file);
    e.target.value = "";
  };

  const submit = async () => {
    setParseErr(null);
    const clips = parseClips();
    if (!clips) return;


    const clipsWithCaptions = (clips as Record<string, unknown>[]).map((c) => ({
  ...c,
  add_captions: burnCaptions,
  aspect_ratio: aspectRatio,
  frame_method: blurPad ? "blur-pad" : "fill",
  ...(burnCaptions && {
    caption_font: captionFont,
    caption_style: captionStyle,
    caption_size: captionSize,
  }),
}));

    setBusy(true);
    setState({ isRunning: true, pipelineStatus: null, result: null, importedClips: [] });

    try {
      const r = await api.importPaste(clipsWithCaptions);
      await api.runPipeline();
      startPolling();
      setState({ result: r });

      const newHistory = [{ at: new Date().toISOString(), result: r }, ...history].slice(0, 10);
      setState({ history: newHistory });

      toast.success("Pipeline started successfully");
    } catch (e) {
      const message = e instanceof Error ? e.message : "An unexpected error occurred";
      toast.error(`Import failed: ${message}`);
      setState({ isRunning: false });
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    if (isRunning) {
      toast.error("Can't clear while the pipeline is running");
      return;
    }
    clearRun();
    setText("");
    setParseErr(null);
    toast.success("Workspace cleared");
  };

  const hasAnythingToClear = !!(result || pipelineStatus || importedClips.length || text.trim());
  const currentStylePreview = PREVIEW_COLOR_MAP[captionStyle] || { fg: "#fff", outline: false };

  return (
    <div className="mx-auto max-w-7xl pb-16">
      
      {/* Sticky Glass Header */}
      <div className="sticky top-0 z-40 bg-background/80 backdrop-blur-md border-b border-border px-6 py-4 flex items-center justify-between shadow-sm">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Input Studio</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Configure layout, captions, and ingest clips.</p>
        </div>
        <div className="flex items-center gap-3">
          {hasAnythingToClear && (
            <button
              onClick={handleClear}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-surface hover:text-status-failed disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Trash2 className="h-4 w-4" /> Clear
            </button>
          )}
          <button
            onClick={() => setShowSidebar(!showSidebar)}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-all duration-200 ${
              showSidebar 
                ? "bg-surface border-border text-foreground shadow-inner" 
                : "border-transparent bg-transparent text-muted-foreground hover:bg-surface hover:text-foreground"
            }`}
          >
            {showSidebar ? <PanelRightClose className="h-4 w-4" /> : <Settings2 className="h-4 w-4" />}
            <span className="hidden sm:inline-block">{showSidebar ? "Hide Settings" : "Settings"}</span>
          </button>
        </div>
      </div>

      <div className="px-6 pt-8">
        <div 
          className="grid transition-all duration-500 ease-in-out gap-8"
          style={{ 
            gridTemplateColumns: showSidebar ? 'minmax(0, 1fr) 340px' : 'minmax(0, 1fr) 0px' 
          }}
        >
          {/* ==================== MAIN CONTENT AREA ==================== */}
          <div className="flex flex-col gap-6 min-w-0">
            
            {/* Editor Card */}
            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm flex flex-col h-full group">
              <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
                <label className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <FileUp className="h-4 w-4 text-primary" />
                  JSON Payload
                </label>
                
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-2 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    Browse local file...
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={handleFilePick}
                  />
                </div>
              </div>

              <div className="flex-1 relative">
                <CodeEditor
                  value={text}
                  language="json"
                  placeholder='[&#10;  {&#10;    "id": "clip_01",&#10;    "series": "Podcast Highlights",&#10;    "caption": "How to scale your business"&#10;  }&#10;]'
                  onChange={(evn) => { setText(evn.target.value); setParseErr(null); }}
                  padding={20}
                  style={{
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    fontSize: 13,
                    minHeight: '28rem',
                    height: '100%',
                    borderRadius: '0.75rem',
                    backgroundColor: 'hsl(var(--input))',
                    color: 'hsl(var(--foreground))',
                  }}
                  className="w-full border border-border outline-none focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10 transition-all shadow-inner custom-scrollbar"
                />
              </div>

              {parseErr && (
                <div className="mt-4 flex items-center gap-2 rounded-lg bg-status-failed/10 px-4 py-3 text-sm text-status-failed ring-1 ring-inset ring-status-failed/30 animate-in fade-in slide-in-from-top-1">
                  <X className="h-4 w-4 shrink-0" /> {parseErr}
                </div>
              )}

              <div className="mt-6 flex items-center justify-between border-t border-border/60 pt-5">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ClipboardPaste className="h-4 w-4 opacity-70" />
                  <span className="text-sm font-medium">Ready to execute</span>
                </div>
                <button
                  onClick={submit}
                  disabled={busy || isRunning || !text.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-primary to-blue-600 px-8 py-2.5 text-sm font-bold text-white shadow-lg shadow-primary/25 hover:shadow-primary/40 hover:from-primary/90 hover:to-blue-600/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
                >
                  {busy ? "Parsing..." : isRunning ? "Pipeline Running..." : "Run Pipeline"}
                </button>
              </div>
            </div>

            {/* ==================== LIVE PROGRESS & RESULTS ==================== */}
            {(isRunning || pipelineStatus) && (
              <div className="rounded-2xl border border-border bg-card p-6 shadow-sm animate-in fade-in slide-in-from-bottom-4">
                <h3 className="text-lg font-display mb-5">Live Progress</h3>
                {isRunning && (!pipelineStatus || pipelineStatus.running === undefined) && (
                  <div className="flex items-center gap-3 p-4 rounded-xl bg-surface">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <p className="text-sm font-medium text-foreground">Initializing pipeline environment...</p>
                  </div>
                )}

                {pipelineStatus?.running && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-5 w-5 animate-spin text-primary shrink-0" />
                      <div className="flex-1 flex items-center justify-between">
                        <p className="text-sm font-medium text-foreground">
                          Processing {pipelineStatus.done} of {pipelineStatus.total}
                        </p>
                        <span className="text-sm font-mono text-primary bg-primary/10 px-2 py-1 rounded-md border border-primary/20">
                          {pipelineStatus.percent}%
                        </span>
                      </div>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-surface-2 shadow-inner">
                      <div
                        className="h-full bg-gradient-to-r from-primary to-blue-500 transition-all duration-500 ease-out"
                        style={{ width: `${pipelineStatus.percent}%` }}
                      />
                    </div>
                    <div className="flex items-center gap-2 bg-surface p-3 rounded-lg border border-border">
                      <Film className="h-4 w-4 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground truncate">
                        Clipping: <span className="font-mono text-foreground font-medium">{pipelineStatus.current_clip || "..."}</span>
                      </p>
                    </div>
                  </div>
                )}

                {/* Status Messages */}
                {!isRunning && pipelineStatus && !pipelineStatus.running && pipelineStatus.returncode === 0 && (
                  <div className="flex items-center gap-3 text-status-approved bg-status-approved/10 p-4 rounded-xl border border-status-approved/20">
                    <div className="rounded-full bg-status-approved/20 p-1"><Check className="h-5 w-5" /></div>
                    <p className="text-sm font-medium">Batch complete! {pipelineStatus.total} clips successfully processed.</p>
                  </div>
                )}

                {!isRunning && pipelineStatus && !pipelineStatus.running && pipelineStatus.returncode !== 0 && pipelineStatus.returncode !== null && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 text-status-failed bg-status-failed/10 p-4 rounded-xl border border-status-failed/20">
                      <div className="rounded-full bg-status-failed/20 p-1"><X className="h-5 w-5" /></div>
                      <p className="text-sm font-medium">
                        Pipeline halted. {pipelineStatus.total - pipelineStatus.done} of {pipelineStatus.total} clips failed.
                      </p>
                    </div>

                    <details className="group rounded-xl border border-border bg-surface overflow-hidden" open>
                      <summary className="flex cursor-pointer items-center justify-between text-sm font-medium text-status-failed outline-none p-4 hover:bg-surface-2 transition-colors">
                        {pipelineStatus.clip_errors?.length
                          ? `Review ${pipelineStatus.clip_errors.length} failed clip error${pipelineStatus.clip_errors.length === 1 ? "" : "s"}`
                          : "View raw terminal logs"}
                        <AlertTriangle className="h-4 w-4" />
                      </summary>

                      <div className="p-4 border-t border-border bg-background/50">
                        {pipelineStatus.clip_errors && pipelineStatus.clip_errors.length > 0 ? (
                          <ul className="max-h-72 space-y-2 overflow-auto text-sm custom-scrollbar pr-2">
                            {pipelineStatus.clip_errors.map((e, i) => (
                              <li key={i} className="flex gap-3 rounded-lg bg-black/40 p-3 border border-border/50">
                                <X className="h-4 w-4 shrink-0 mt-0.5 text-status-failed" />
                                <div>
                                  <span className="font-mono font-medium text-red-300 block mb-1">{e.clip}</span>
                                  <span className="text-muted-foreground">{e.reason}</span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-black/80 p-4 font-mono text-[11px] leading-relaxed text-red-300 border border-border/50 custom-scrollbar">
                            {formatErrorLog(pipelineStatus.output)}
                          </pre>
                        )}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            )}

            {/* ==================== BATCH RESULTS ==================== */}
            {result && (
              <div className="rounded-2xl border border-border bg-card p-6 shadow-sm animate-in fade-in slide-in-from-bottom-4">
                <h2 className="font-display text-xl text-foreground">Import Summary</h2>
                <div className="mt-5 grid grid-cols-3 gap-4">
                  <StatCard label="Imported" value={result.imported} tone="approved" />
                  <StatCard label="Skipped" value={result.skipped} tone="primary" />
                  <StatCard label="Failed" value={result.failed} tone="failed" />
                </div>
                
                {importedClips.length > 0 && (
                  <div className="mt-8">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-sm font-semibold text-foreground">Generated Media</h3>
                      <span className="text-xs font-mono text-muted-foreground">{importedClips.length} items</span>
                    </div>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                      {importedClips.map((c) => (
                        <div key={c.id} className="group overflow-hidden rounded-xl border border-border bg-surface hover:border-primary/50 hover:shadow-md transition-all duration-300">
                          <div className="relative flex aspect-[9/16] items-center justify-center bg-surface-2 overflow-hidden">
                            {c.thumbnail ? (
                              <img src={c.thumbnail} alt={c.caption || c.output_file} className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500" />
                            ) : (
                              <Film className="h-6 w-6 text-muted-foreground/30" />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                          </div>
                          <div className="p-3">
                            <p className="truncate text-xs font-medium text-foreground" title={c.caption}>{c.caption || c.output_file}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => navigate({ to: "/" })}
                  className="mt-8 inline-flex items-center justify-center w-full sm:w-auto gap-2 rounded-lg bg-surface px-6 py-2.5 text-sm font-medium border border-border hover:bg-surface-2 transition-colors focus:ring-2 focus:ring-primary/40 focus:outline-none"
                >
                  View library in Dashboard <Check className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* ==================== RIGHT SIDEBAR (SETTINGS) ==================== */}
          <div className="w-[340px] shrink-0 overflow-hidden">
            <div className={`space-y-6 transition-opacity duration-300 ${showSidebar ? 'opacity-100' : 'opacity-0'}`}>
              
              {/* ASPECT RATIO CARD */}
              <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
                <div className="bg-surface/50 p-4 border-b border-border flex items-center justify-between">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Film className="h-4 w-4 text-primary" /> Target Layout
                  </h3>
                  <span className="text-[11px] font-mono text-muted-foreground bg-background px-2 py-1 rounded-md border border-border">
                    {aspectRatio}
                  </span>
                </div>
                <div className="p-4">
                  <div className="flex gap-2 mb-4">
                    {[
                      { key: "9:16", icon: "TikTok" },
                      { key: "16:9", icon: "YouTube" },
                      { key: "1:1", icon: "Instagram" },
                    ].map((p) => (
                      <button
                        key={p.key}
                        onClick={() => setAspectRatio(p.key)}
                        className={`flex-1 rounded-lg py-2 text-xs font-medium border transition-all ${
                          aspectRatio === p.key
                            ? "bg-primary text-primary-foreground border-primary shadow-sm"
                            : "text-muted-foreground border-border bg-surface hover:bg-surface-2"
                        }`}
                      >
                        {p.icon}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between mb-4 border-b border-border/50 pb-4">
                    <span className="text-xs font-semibold text-foreground">Background</span>
                    <button
                      onClick={() => setBlurPad((p) => !p)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium border transition-colors ${
                        blurPad
                          ? "bg-primary/10 text-primary border-primary/30"
                          : "text-muted-foreground border-border hover:bg-surface"
                      }`}
                    >
                      Blur-Pad: {blurPad ? "ON" : "OFF"}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {Object.entries(ASPECT_RATIOS).map(([key, r]) => {
                      const selected = aspectRatio === key;
                      const cardW = 44;
                      const cardH = Math.round(cardW * (r.h / r.w));
                      const clampedH = Math.min(Math.max(cardH, 16), 56);
                      return (
                        <button
                          key={key}
                          onClick={() => setAspectRatio(key)}
                          className={`group flex flex-col items-center justify-end gap-2 rounded-xl border p-2 transition-all ${
                            selected
                              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                              : "border-border hover:border-primary/40 hover:bg-surface"
                          }`}
                          style={{ height: '84px' }}
                        >
                          <div
                            className={`rounded-sm transition-all duration-300 ${selected ? "bg-primary border-primary shadow-sm scale-110" : "bg-surface-2 border-border group-hover:scale-105"} border`}
                            style={{ width: cardW, height: clampedH }}
                          />
                          <span className={`text-[10px] font-mono ${selected ? 'text-primary font-bold' : 'text-muted-foreground'}`}>{key}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* CAPTIONS CARD */}
              <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
                <div className="bg-surface/50 p-4 border-b border-border flex items-center justify-between">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <Type className="h-4 w-4 text-primary" /> Burn Captions
                  </h3>
                  <button
                    onClick={toggleCaptions}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                      burnCaptions ? "bg-primary" : "bg-surface-2 border border-border"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        burnCaptions ? "translate-x-2" : "-translate-x-2"
                      }`}
                    />
                  </button>
                </div>

                {burnCaptions ? (
                  <div className="p-4 space-y-5 flex flex-col animate-in fade-in slide-in-from-top-2 duration-300">
                    
                    {/* Live Preview Bar */}
                    <div className="flex items-center justify-center rounded-xl bg-neutral-950 py-8 overflow-hidden border border-border shadow-inner relative">
                      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent" />
                      <span
                        className="relative z-10 text-center px-4"
                        style={{
                          fontFamily: captionFont,
                          fontSize: `${Math.min(captionSize, 40)}px`, 
                          fontWeight: captionStyle.includes("bold") || captionStyle.includes("impact") ? 700 : 400,
                          color: currentStylePreview.fg,
                          backgroundColor: currentStylePreview.bg ?? "transparent",
                          padding: currentStylePreview.bg ? "4px 12px" : "0",
                          borderRadius: currentStylePreview.bg ? "4px" : "0",
                          textShadow: currentStylePreview.outline
                            ? "-1px -1px 0 rgba(0,0,0,0.8), 1px -1px 0 rgba(0,0,0,0.8), -1px 1px 0 rgba(0,0,0,0.8), 1px 1px 0 rgba(0,0,0,0.8), 2px 2px 4px rgba(0,0,0,0.5)"
                            : "none",
                          letterSpacing: captionStyle.includes("condensed") ? "-0.05em" : "normal",
                        }}
                      >
                        SAMPLE TEXT
                      </span>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-foreground mb-2">Font Family</label>
                        <div className="relative">
                          <select
                            value={captionFont}
                            onChange={(e) => setCaptionFont(e.target.value)}
                            className="w-full appearance-none rounded-lg border border-border bg-surface px-3 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors cursor-pointer pr-8 shadow-sm"
                            style={{ fontFamily: captionFont }}
                          >
                            {WINDOWS_FONTS.map((f) => (
                              <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-foreground mb-2">Style Preset</label>
                        <div className="relative">
                          <select
                            value={captionStyle}
                            onChange={(e) => setCaptionStyle(e.target.value)}
                            className="w-full appearance-none rounded-lg border border-border bg-surface px-3 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors cursor-pointer pr-8 shadow-sm"
                          >
                            {COLOR_STYLE_KEYS.map((s) => (
                              <option key={s} value={s}>
                                {s.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <label className="block text-xs font-semibold text-foreground">Font Size</label>
                          <span className="font-mono text-xs text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded-md">{captionSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={12}
                          max={80}
                          step={1}
                          value={captionSize}
                          onChange={(e) => setCaptionSize(Number(e.target.value))}
                          className="w-full h-2 bg-surface-2 rounded-lg appearance-none cursor-pointer accent-primary focus:outline-none focus:ring-2 focus:ring-primary/40 focus:ring-offset-2 focus:ring-offset-background"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-3 bg-surface/30">
                    <div className="p-3 rounded-full bg-surface-2 border border-border">
                      <Type className="h-6 w-6 text-muted-foreground/50" />
                    </div>
                    <p>Captions are disabled.<br/>Videos will render without text.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// HELPERS & SUB-COMPONENTS
// ==========================================
function formatErrorLog(output: string) {
  if (!output) return "No error output captured.";
  return output.split('\n').map((line) => {
    if (/error|failed|traceback|exception/i.test(line)) {
      return `\n❌ ${line}`;
    }
    return line;
  }).join('\n');
}

function StatCard({ label, value, tone }: { label: string; value: number; tone: "approved" | "primary" | "failed" }) {
  const map = {
    approved: "text-status-approved bg-status-approved/10 ring-status-approved/30",
    primary: "text-primary bg-primary/10 ring-primary/30",
    failed: "text-status-failed bg-status-failed/10 ring-status-failed/30",
  } as const;

  return (
    <div className={`rounded-2xl p-5 ring-1 ring-inset shadow-sm ${map[tone]}`}>
      <div className="font-display text-4xl font-bold leading-none">{value}</div>
      <div className="mt-2 text-[11px] font-bold uppercase tracking-widest opacity-80">{label}</div>
    </div>
  );
}