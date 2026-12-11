"""
Manual workflow, no dashboard needed:
1. Paste Claude's JSON array into clip_paste/clips_paste.json
2. Run: python run_paste.py
3. Imports into DB (skips duplicates) AND runs pipeline.py, same as before
"""

import json
import os
import subprocess
from import_batch import import_clip_list
from config_loader import PIPELINE_SCRIPT

PASTE_PATH = os.path.join(os.path.dirname(__file__), "clip_paste", "clips_paste.json")


def main():
    if not os.path.exists(PASTE_PATH):
        print(f"No file at {PASTE_PATH}")
        return

    with open(PASTE_PATH, "r", encoding="utf-8") as f:
        clips = json.load(f)

    if not clips:
        print("clips_paste.json is empty — paste your clip JSON array in first.")
        return

    added, skipped = import_clip_list(clips)
    print(f"Imported to DB: {added} added, {skipped} skipped (duplicates)")

    print("Running pipeline...")
    result = subprocess.run(["python", PIPELINE_SCRIPT], capture_output=True, text=True)
    print(result.stdout)
    if result.returncode != 0:
        print("Pipeline error:", result.stderr)
    else:
        print("Pipeline done.")


if __name__ == "__main__":
    main()
