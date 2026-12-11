"""
One-time (or repeatable) import: reads clips.json batch(es) and inserts
into the DB, skipping duplicates via source_hash. Also usable as the
"Import New Batch" action going forward.
"""

import json
import os
from datetime import datetime
from db import get_conn, init_db, make_hash, make_clip_hash
from config_loader import CLIPS_JSON_PATH

def make_clip_hash(c):
    input_file = c.get("input", "")
    if c.get("segments"):
        seg_key = "|".join(f"{s.get('start','')}-{s.get('end','')}" for s in c["segments"])
        return make_hash(input_file, seg_key, "")
    return make_hash(input_file, c.get("start", ""), c.get("end", ""))


def import_batch(json_path=CLIPS_JSON_PATH):
    init_db()
    if not os.path.exists(json_path):
        print(f"No file at {json_path}")
        return 0, 0

    with open(json_path, "r", encoding="utf-8") as f:
        clips = json.load(f)

    conn = get_conn()
    added, skipped = 0, 0

    for c in clips:
        input_file = c.get("input", "")
        start = c.get("start", "")
        end = c.get("end", "")
        output_file = c.get("output", "")
        h = make_clip_hash(c)

        existing = conn.execute(
            "SELECT id FROM clips WHERE output_file = ? OR source_hash = ?",
            (output_file, h)
        ).fetchone()

        if existing:
            conn.execute(
                """UPDATE clips SET series=?, episode=?, input_file=?, start_time=?, end_time=?,
                   srt=?, bucket=?, caption=?, description=?, hashtags=?, source_hash=?
                   WHERE id=?""",
                (
                    input_file.split("_")[0] if input_file else "unknown",
                    c.get("episode", ""), input_file, start, end,
                    c.get("srt", ""), c.get("bucket", ""), c.get("caption", ""),
                    c.get("description", ""), json.dumps(c.get("hashtags", [])),
                    h, existing["id"],
                ),
            )
            added += 1
            continue

        series = input_file.split("_")[0] if input_file else "unknown"

        conn.execute(
            """INSERT INTO clips
               (series, episode, input_file, start_time, end_time, output_file,
                srt, bucket, caption, description, hashtags, status,
                source_hash, date_clipped)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                series,
                c.get("episode", ""),
                input_file,
                start,
                end,
                output_file,
                c.get("srt", ""),
                c.get("bucket", ""),
                c.get("caption", ""),
                c.get("description", ""),
                json.dumps(c.get("hashtags", [])),
                "pending",
                h,
                datetime.now().isoformat(),
            ),
        )
        added += 1

    conn.commit()
    conn.close()
    print(f"Imported: {added}, updated/skipped-dup: {skipped}")
    return added, skipped


if __name__ == "__main__":
    import_batch()