"""
Runs pipeline.py as a subprocess, tracks per-clip progress by watching
the output folder fill up against expected clips.json entries.
Exposes start_pipeline() and get_status() for the Flask API.
"""

import subprocess
import sys
import threading
import time
import os
import json
from config_loader import PIPELINE_SCRIPT, CLIPS_JSON_PATH, VIDEO_OUTPUT_DIR

_lock = threading.Lock()
_state = {
    "running": False,
    "total": 0,
    "done": 0,
    "percent": 0,
    "current_clip": "",
    "output": "",
    "returncode": None,
}


def _expected_files():
    if not os.path.exists(CLIPS_JSON_PATH):
        return []
    with open(CLIPS_JSON_PATH, "r", encoding="utf-8") as f:
        clips = json.load(f)
    return [c.get("output", "") for c in clips if c.get("output")]


def _watch_progress(expected, stop_flag):
    total = len(expected)
    _state["total"] = total
    seen = set()
    while not stop_flag["stop"]:
        for fname in expected:
            if fname in seen:
                continue
            if os.path.exists(os.path.join(VIDEO_OUTPUT_DIR, fname)):
                seen.add(fname)
                _state["current_clip"] = fname
        _state["done"] = len(seen)
        _state["percent"] = int((len(seen) / total) * 100) if total else 0
        time.sleep(1)


def _run_and_wait(proc, stop_flag):
    stdout, stderr = proc.communicate()
    stop_flag["stop"] = True
    _state["output"] = (stdout.decode(errors="ignore") if stdout else "") + \
                        (stderr.decode(errors="ignore") if stderr else "")
    _state["returncode"] = proc.returncode
    _state["running"] = False
    if _state["returncode"] == 0:
        _state["percent"] = 100


def start_pipeline():
    with _lock:
        if _state["running"]:
            return False, "pipeline already running"

        _state.update({
            "running": True, "output": "", "returncode": None,
            "done": 0, "percent": 0, "current_clip": "",
        })

        expected = _expected_files()
        stop_flag = {"stop": False}

        try:
            proc = subprocess.Popen(
                [sys.executable, PIPELINE_SCRIPT],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                cwd=os.path.dirname(PIPELINE_SCRIPT),
            )
        except Exception as e:
            _state["running"] = False
            _state["returncode"] = -1
            _state["output"] = str(e)
            return False, str(e)

        threading.Thread(target=_watch_progress, args=(expected, stop_flag), daemon=True).start()
        threading.Thread(target=_run_and_wait, args=(proc, stop_flag), daemon=True).start()

        return True, "started"


def get_status():
    return dict(_state)