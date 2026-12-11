"""
Per-clip structured error handling for pipeline.py (fix D).

This isn't a full pipeline.py — I don't have your actual copy (only the
blueprint doc describes it). This shows the pattern to merge in:

1. process_clip() catches its own exceptions and returns a result dict
   instead of letting one bad clip kill/blur the whole batch log.
2. The batch runner collects those into status["clip_errors"], each with
   the clip's output filename and a SPECIFIC reason string.
3. status.json (read by /api/pipeline-status) exposes clip_errors so the
   dashboard can render one line per failure instead of a raw traceback dump.
"""

import os
import subprocess
import traceback
from concurrent.futures import ProcessPoolExecutor, as_completed

STATUS = {
    "running": False,
    "done": 0,
    "total": 0,
    "percent": 0,
    "current_clip": None,
    "returncode": None,
    "output": "",
    "clip_errors": [],  # NEW: [{"clip": "...", "reason": "..."}]
}


class ClipError(Exception):
    """Raised with a short, specific, user-facing reason."""


def process_clip(clip: dict) -> dict:
    """
    Runs the full single-clip pipeline (timestamp snap, cut, vertical
    framing, caption burn-in, loudnorm). Returns a result dict; never
    raises — callers check result["ok"].
    """
    output_name = clip.get("output", clip.get("input", "unknown_clip"))
    try:
        input_path = clip["input"]
        if not os.path.isfile(input_path):
            raise ClipError(f"source file not found: {input_path}")

        srt_path = clip.get("srt")
        if srt_path and not os.path.isfile(srt_path):
            raise ClipError(f"srt file not found: {srt_path}")

        # ... resolve_timestamps(), build the ffmpeg command, etc ...
        ffmpeg_cmd = build_ffmpeg_cmd(clip)  # your existing builder

        proc = subprocess.run(
            ffmpeg_cmd, capture_output=True, text=True, timeout=300
        )
        if proc.returncode != 0:
            # keep the reason short — full stderr still goes in the sidecar log file
            stderr_tail = (proc.stderr or "").strip().splitlines()[-1:] or [""]
            raise ClipError(
                f"FFmpeg exited code {proc.returncode}: {stderr_tail[0][:180]}"
            )

        write_metadata_sidecar(clip)  # your existing sidecar writer
        return {"ok": True, "clip": output_name}

    except ClipError as e:
        return {"ok": False, "clip": output_name, "reason": str(e)}
    except subprocess.TimeoutExpired:
        return {"ok": False, "clip": output_name, "reason": "FFmpeg timed out (300s)"}
    except Exception as e:
        # last-resort catch — still specific, still one line, no raw traceback
        # in the surfaced reason (full traceback still goes to server logs)
        traceback.print_exc()
        return {"ok": False, "clip": output_name, "reason": f"unexpected error: {e}"}


def build_ffmpeg_cmd(clip: dict) -> list[str]:
    raise NotImplementedError("plug in your existing command builder")


def write_metadata_sidecar(clip: dict) -> None:
    raise NotImplementedError("plug in your existing sidecar writer")


def run_batch(clips: list[dict], max_workers: int | None = None) -> None:
    STATUS.update(
        running=True,
        done=0,
        total=len(clips),
        percent=0,
        current_clip=None,
        returncode=None,
        output="",
        clip_errors=[],
    )

    failures: list[dict] = []
    with ProcessPoolExecutor(max_workers=max_workers) as pool:
        futures = {pool.submit(process_clip, c): c for c in clips}
        for future in as_completed(futures):
            clip = futures[future]
            STATUS["current_clip"] = clip.get("output", clip.get("input"))
            result = future.result()
            if not result["ok"]:
                failures.append({"clip": result["clip"], "reason": result["reason"]})
            STATUS["done"] += 1
            STATUS["percent"] = int(STATUS["done"] / STATUS["total"] * 100)

    STATUS["running"] = False
    STATUS["clip_errors"] = failures
    STATUS["returncode"] = 1 if failures else 0
    STATUS["output"] = (
        f"{len(failures)} of {len(clips)} clips failed"
        if failures
        else "All clips processed successfully"
    )
