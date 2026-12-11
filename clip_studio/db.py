"""Database layer for clip_dashboard_v2.

Uses the configured `clips.json` parent directory to store `clips.db`.
"""

import hashlib
import os
import sqlite3
from typing import Optional

from config_loader import CLIPS_JSON_PATH

# ============================================================
# FIX: Resolve to an ABSOLUTE path anchored to this file's location.
# This prevents the "phantom database" bug where different CWDs
# cause the app to read/write from different clips.db files.
# ============================================================
_PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))

# If CLIPS_JSON_PATH is relative, resolve it against the project root
if os.path.isabs(CLIPS_JSON_PATH):
    _abs_clips_json = CLIPS_JSON_PATH
else:
    _abs_clips_json = os.path.join(_PROJECT_ROOT, CLIPS_JSON_PATH)

DB_PATH = os.path.join(os.path.dirname(_abs_clips_json), "clips.db")
# ============================================================

SCHEMA = """
CREATE TABLE IF NOT EXISTS clips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series TEXT,
    episode TEXT,
    input_file TEXT,
    start_time TEXT,
    end_time TEXT,
    output_file TEXT UNIQUE,
    srt TEXT,
    bucket TEXT,
    caption TEXT,
    description TEXT,
    hashtags TEXT,
    thumbnail TEXT,
    status TEXT DEFAULT 'pending',   -- pending | approved | drafted | posted | failed
    error_message TEXT,
    source_hash TEXT,                -- hash(input_file+start+end) for dup detection
    date_clipped TEXT,
    date_drafted TEXT,
    date_posted TEXT
);
CREATE INDEX IF NOT EXISTS idx_status ON clips(status);
CREATE INDEX IF NOT EXISTS idx_series ON clips(series);
CREATE INDEX IF NOT EXISTS idx_hash ON clips(source_hash);
"""


def get_conn() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    conn.executescript(SCHEMA)
    conn.commit()
    conn.close()


def make_hash(input_file: str, start: str, end: str) -> str:
    raw = f"{input_file}|{start}|{end}"
    return hashlib.sha256(raw.encode()).hexdigest()

def make_clip_hash(c):
    input_file = c.get("input", "")
    if c.get("segments"):
        seg_key = "|".join(f"{s.get('start','')}-{s.get('end','')}" for s in c["segments"])
        return make_hash(input_file, seg_key, "")
    return make_hash(input_file, c.get("start", ""), c.get("end", ""))


def clip_exists(input_file: str, start: str, end: str) -> bool:
    h = make_hash(input_file, start, end)
    conn = get_conn()
    row = conn.execute("SELECT id FROM clips WHERE source_hash = ?", (h,)).fetchone()
    conn.close()
    return row is not None


if __name__ == "__main__":
    init_db()
    print(f"DB initialized at {DB_PATH}")