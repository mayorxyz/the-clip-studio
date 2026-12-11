"""
Folder scanner — reads every video file in your Desktop 'clip' folder
(existing + future clips) and adds any not already in the DB.
No SRT/clips.json needed for this — just picks up raw video files.

Run manually: python scan_folder.py
Or call scan_folder() from a route/button in the dashboard.
"""

import os
from datetime import datetime
from db import get_conn, init_db

VIDEO_EXTENSIONS = (".mp4", ".mov", ".mkv", ".avi")

# Set this to your actual clip folder path
CLIP_FOLDER = r"C:\Users\USER\Desktop\clip_factory\output"

def scan_folder(folder=CLIP_FOLDER):
    init_db()
    if not os.path.exists(folder):
        print(f"Folder not found: {folder}")
        return 0, 0

    conn = get_conn()
    existing = {row["output_file"] for row in conn.execute("SELECT output_file FROM clips")}

    added, skipped = 0, 0
    for fname in os.listdir(folder):
        if not fname.lower().endswith(VIDEO_EXTENSIONS):
            continue
        if fname in existing:
            skipped += 1
            continue

        conn.execute(
            """INSERT INTO clips
               (series, episode, input_file, start_time, end_time, output_file,
                srt, bucket, caption, description, hashtags, status,
                source_hash, date_clipped)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                "unknown", "", "", "", "", fname,
                "", "unsorted", "", f"Imported from folder scan: {fname}", "[]",
                "pending", f"folderscan:{fname}", datetime.now().isoformat(),
            ),
        )
        added += 1

    conn.commit()
    conn.close()
    print(f"Added: {added}, already tracked: {skipped}")
    return added, skipped


if __name__ == "__main__":
    scan_folder()