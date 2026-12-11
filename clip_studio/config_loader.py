import json
import os
import tkinter as tk
from tkinter import filedialog

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "config.json")


def load_config():
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def get_config():
    return load_config()  # reload from disk every call

def save_config(cfg):
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)


def update_config(**kwargs):
    cfg = load_config()
    cfg.update(kwargs)
    save_config(cfg)
    return cfg


def browse_folder():
    """Opens native OS folder picker, returns selected path or None."""
    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    path = filedialog.askdirectory()
    root.destroy()
    return path or None

def get_dimensions(ratio_key: str = None):
    ratio_key = ratio_key or CFG.get("default_aspect_ratio", "9:16")
    ratios = CFG.get("aspect_ratios", {})
    d = ratios.get(ratio_key, ratios.get("9:16", {"w": 1080, "h": 1920}))
    return d["w"], d["h"]

CFG = load_config()
CLIPS_JSON_PATH = CFG["clips_json_path"]
VIDEO_OUTPUT_DIR = CFG["video_output_dir"]
VIDEO_INPUT_DIR = CFG.get("video_input_dir") or CFG["source_video_dir"]
SOURCE_VIDEO_DIR = CFG["source_video_dir"]
PIPELINE_SCRIPT = CFG["pipeline_script"]
TIKTOK_TOKEN = CFG.get("tiktok_access_token", "")

