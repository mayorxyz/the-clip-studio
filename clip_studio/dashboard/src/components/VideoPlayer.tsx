// src/components/VideoPlayer.tsx
import { useState, useRef, useEffect, useCallback } from "react";
import {
  Play,
  Pause,
  Volume2,
  Volume1,
  VolumeX,
  Maximize,
  Minimize,
  Loader2,
  AlertTriangle,
  PictureInPicture2,
  Repeat,
  Copy,
  Check as CheckIcon,
} from "lucide-react";

interface VideoPlayerProps {
  src: string;
  poster?: string;
  className?: string;
  fit?: "contain" | "cover";
  autoPlay?: boolean;
  /** Optional metadata badge pulled from clips.json */
  bucket?: string;
  frameMethod?: string;
  hideCenterButton?: boolean;   // ADD
}

const SPEEDS = [0.5, 1, 1.5, 2];
const FRAME_STEP = 1 / 30; // assumes 30fps source; adjust if your clips differ
const VOL_KEY = "clipreview:volume";
const SPEED_KEY = "clipreview:speed";

export function VideoPlayer({
  src,
  poster,
  className = "",
  fit = "contain",
  autoPlay = false,
  bucket,
  frameMethod,
  hideCenterButton = false,     // ADD
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const scrubVideoRef = useRef<HTMLVideoElement>(null);
  const scrubCanvasRef = useRef<HTMLCanvasElement>(null);
  const hideControlsTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem(VOL_KEY);
    return saved ? parseFloat(saved) : 1;
  });
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [showControls, setShowControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [speed, setSpeed] = useState(() => {
    const saved = localStorage.getItem(SPEED_KEY);
    return saved ? parseFloat(saved) : 1;
  });
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => setHasError(true));
    else v.pause();
  }, []);

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  }, []);

  const changeVolume = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.min(1, Math.max(0, val));
    v.volume = clamped;
    v.muted = clamped === 0;
    setVolume(clamped);
    setIsMuted(clamped === 0);
    localStorage.setItem(VOL_KEY, String(clamped));
  };

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) containerRef.current.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  }, []);

  const togglePiP = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      /* PiP unsupported — ignore */
    }
  }, []);

  const seekBy = (seconds: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + seconds));
  };

  const stepFrame = (dir: 1 | -1) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + dir * FRAME_STEP));
  };

  const seekToPercent = (percent: number) => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    v.currentTime = Math.min(v.duration, Math.max(0, percent * v.duration));
  };

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    seekToPercent((e.clientX - rect.left) / rect.width);
  };

  const handleProgressHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const percent = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverPercent(percent);
    // Draw scrub thumbnail via a hidden video+canvas seeked to that time
    const sv = scrubVideoRef.current;
    const canvas = scrubCanvasRef.current;
    if (sv && canvas) {
      sv.currentTime = percent * duration;
      const draw = () => {
        const ctx = canvas.getContext("2d");
        if (ctx) ctx.drawImage(sv, 0, 0, canvas.width, canvas.height);
        sv.removeEventListener("seeked", draw);
      };
      sv.addEventListener("seeked", draw);
    }
  };

  const setPlaybackSpeed = (s: number) => {
    if (videoRef.current) videoRef.current.playbackRate = s;
    setSpeed(s);
    localStorage.setItem(SPEED_KEY, String(s));
    setShowSpeedMenu(false);
  };

  // A/B loop markers
  const markLoopIn = () => setLoopStart(videoRef.current?.currentTime ?? null);
  const markLoopOut = () => setLoopEnd(videoRef.current?.currentTime ?? null);
  const clearLoop = () => {
    setLoopStart(null);
    setLoopEnd(null);
  };

  const copyTimestamp = async () => {
    const t = currentTime;
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    const ms = Math.round((t % 1) * 1000);
    const formatted = `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s
      .toString()
      .padStart(2, "0")}.${ms.toString().padStart(3, "0")}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unsupported — ignore */
    }
  };

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimeout.current) clearTimeout(hideControlsTimeout.current);
    hideControlsTimeout.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !isScrubbing) setShowControls(false);
    }, 2000);
  }, [isScrubbing]);

  // Fullscreen sync
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!el.matches(":hover") && document.activeElement !== el) return;
      switch (e.key) {
        case " ":
        case "k":
          e.preventDefault();
          togglePlay();
          break;
        case "m":
          toggleMute();
          break;
        case "f":
          toggleFullscreen();
          break;
        case "ArrowRight":
          seekBy(5);
          break;
        case "ArrowLeft":
          seekBy(-5);
          break;
        case ".":
          e.preventDefault();
          stepFrame(1);
          break;
        case ",":
          e.preventDefault();
          stepFrame(-1);
          break;
        case "i":
          markLoopIn();
          break;
        case "o":
          markLoopOut();
          break;
        case "l":
          clearLoop();
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, toggleMute, toggleFullscreen]);

  // Drag-to-scrub
  useEffect(() => {
    if (!isScrubbing) return;
    const onMove = (e: MouseEvent) => {
      if (!progressBarRef.current) return;
      const rect = progressBarRef.current.getBoundingClientRect();
      seekToPercent((e.clientX - rect.left) / rect.width);
    };
    const onUp = () => setIsScrubbing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isScrubbing]);

  // A/B loop enforcement
  useEffect(() => {
    const v = videoRef.current;
    if (!v || loopStart == null || loopEnd == null) return;
    const onTime = () => {
      if (v.currentTime >= loopEnd) v.currentTime = loopStart;
    };
    v.addEventListener("timeupdate", onTime);
    return () => v.removeEventListener("timeupdate", onTime);
  }, [loopStart, loopEnd]);

  // Apply saved volume/speed on mount
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.playbackRate = speed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (hideControlsTimeout.current) clearTimeout(hideControlsTimeout.current);
    };
  }, []);

  const formatTime = (seconds: number) => {
    if (!isFinite(seconds) || isNaN(seconds)) return "0:00";
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return h > 0
      ? `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
      : `${m}:${s.toString().padStart(2, "0")}`;
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;
  const loopStartPct = loopStart != null && duration ? (loopStart / duration) * 100 : null;
  const loopEndPct = loopEnd != null && duration ? (loopEnd / duration) * 100 : null;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className={`group relative overflow-hidden rounded-xl bg-black shadow-xl outline-none ring-1 ring-white/5 ${className}`}
      onMouseMove={revealControls}
      onMouseEnter={revealControls}
      onMouseLeave={() => isPlaying && !isScrubbing && setShowControls(false)}
    >
      {/* Hidden video used only to render scrub-preview frames to canvas */}
      <video ref={scrubVideoRef} src={src} muted preload="auto" className="hidden" />

      {(bucket || frameMethod) && (
        <div className="pointer-events-none absolute left-3 top-3 z-20 flex gap-1.5">
          {bucket && (
            <span className="rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/80 backdrop-blur-sm">
              {bucket}
            </span>
          )}
          {frameMethod && (
            <span className="rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/80 backdrop-blur-sm">
              {frameMethod}
            </span>
          )}
        </div>
      )}

      <video
        ref={videoRef}
        src={src}
        poster={poster}
        preload="metadata"
        autoPlay={autoPlay}
        playsInline
        className={`h-full w-full cursor-pointer ${fit === "cover" ? "object-cover" : "object-contain"}`}
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onProgress={(e) => {
          const v = e.currentTarget;
          if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1));
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration);
          setIsLoading(false);
        }}
        onWaiting={() => setIsLoading(true)}
        onPlaying={() => setIsLoading(false)}
        onCanPlay={() => setIsLoading(false)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          setIsPlaying(false);
          setShowControls(true);
          if (hideControlsTimeout.current) clearTimeout(hideControlsTimeout.current);
        }}
        onError={() => {
          setHasError(true);
          setIsLoading(false);
        }}
      />

      {isLoading && !hasError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-white/50" />
        </div>
      )}

      {hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-white/60">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-xs">Couldn't load video</span>
        </div>
      )}

      {!hasError && !hideCenterButton && (   // ADD !hideCenterButton
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-100 pointer-events-none ${
            showControls || !isPlaying ? "opacity-100" : "opacity-0"
          }`}
        >
          <button
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="pointer-events-auto flex items-center justify-center text-white/60 transition-all duration-100 hover:text-white drop-shadow-md"
          >
            {isPlaying ? <Pause className="h-12 w-12" fill="currentColor" /> : <Play className="h-12 w-12 ml-1" fill="currentColor" />}
          </button>
        </div>
      )}

      {!hasError && (
        <div
          className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 pt-10 transition-opacity duration-300 ${
            showControls || !isPlaying ? "opacity-100" : "opacity-0"
          }`}
        >
          {/* Scrub thumbnail preview */}
          {hoverPercent != null && duration > 0 && (
            <div
              className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 overflow-hidden rounded-md border border-white/20 bg-black shadow-lg"
              style={{ left: `${hoverPercent * 100}%` }}
            >
              <canvas ref={scrubCanvasRef} width={128} height={72} className="block" />
              <div className="bg-black/80 py-0.5 text-center text-[10px] text-white/80">
                {formatTime(hoverPercent * duration)}
              </div>
            </div>
          )}

          {/* Progress Bar */}
          <div
            ref={progressBarRef}
            className="group/bar relative mb-2 h-0.5 w-full cursor-pointer rounded-full bg-white/20 hover:h-1 transition-all"
            onClick={handleProgressClick}
            onMouseDown={() => setIsScrubbing(true)}
            onMouseMove={handleProgressHover}
            onMouseLeave={() => setHoverPercent(null)}
          >
            {/* Buffered range */}
            <div className="absolute h-full rounded-full bg-white/30" style={{ width: `${bufferedPct}%` }} />
            {/* Loop range highlight */}
            {loopStartPct != null && loopEndPct != null && (
              <div
                className="absolute h-full bg-amber-400/40"
                style={{ left: `${loopStartPct}%`, width: `${loopEndPct - loopStartPct}%` }}
              />
            )}
            <div className="relative h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
            <div
              className="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 -translate-x-1/2 rounded-full bg-primary opacity-0 group-hover/bar:opacity-100 transition-opacity shadow-sm"
              style={{ left: `${progress}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-white/90">
            <div className="flex items-center gap-3">
              <button onClick={togglePlay} aria-label={isPlaying ? "Pause" : "Play"} className="hover:text-primary transition-colors">
                {isPlaying ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="h-4 w-4" fill="currentColor" />}
              </button>

              <div className="flex items-center gap-1.5 group/vol">
                <button onClick={toggleMute} aria-label={isMuted ? "Unmute" : "Mute"} className="hover:text-primary transition-colors">
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : volume < 0.5 ? (
                    <Volume1 className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => changeVolume(parseFloat(e.target.value))}
                  aria-label="Volume"
                  className="h-1 w-0 accent-primary opacity-0 transition-all duration-200 group-hover/vol:w-16 group-hover/vol:opacity-100"
                />
              </div>

              <span className="text-[10px] font-mono opacity-70">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>

              <button
                onClick={copyTimestamp}
                aria-label="Copy timestamp"
                title="Copy current timestamp"
                className="hover:text-primary transition-colors"
              >
                {copied ? <CheckIcon className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => (loopStart != null && loopEnd != null ? clearLoop() : markLoopIn())}
                aria-label="Loop A/B marker"
                title="i = mark in · o = mark out · l = clear"
                className={`transition-colors ${loopStart != null && loopEnd != null ? "text-primary" : "hover:text-primary"}`}
              >
                <Repeat className="h-4 w-4" />
              </button>

              <button onClick={togglePiP} aria-label="Picture in picture" className="hover:text-primary transition-colors">
                <PictureInPicture2 className="h-4 w-4" />
              </button>

              <div className="relative">
                <button
                  onClick={() => setShowSpeedMenu((s) => !s)}
                  className="text-[10px] font-mono opacity-70 hover:text-primary hover:opacity-100 transition-colors"
                  aria-label="Playback speed"
                >
                  {speed}x
                </button>
                {showSpeedMenu && (
                  <div className="absolute bottom-full right-0 mb-2 flex flex-col overflow-hidden rounded-lg bg-black/90 ring-1 ring-white/10 backdrop-blur-sm">
                    {SPEEDS.map((s) => (
                      <button
                        key={s}
                        onClick={() => setPlaybackSpeed(s)}
                        className={`px-3 py-1.5 text-left text-xs hover:bg-white/10 ${s === speed ? "text-primary font-medium" : "text-white/70"}`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={toggleFullscreen} aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"} className="hover:text-primary transition-colors">
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}