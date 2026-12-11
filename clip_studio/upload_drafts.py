"""
TikTok Draft Upload — only runs when /api/upload-approved is called
(dashboard button). Never automatic. Reads approved clips from DB,
uploads to TikTok drafts/inbox, flips status to 'drafted' on success.
"""

import os
import json
import requests
from datetime import datetime
from db import get_conn
import upload_state
from config_loader import TIKTOK_TOKEN, VIDEO_OUTPUT_DIR

INIT_URL = "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/"


def build_caption(row):
    # Safely extract fields, handling both dict and sqlite3.Row objects
    def get_field(name):
        if isinstance(row, dict):
            return row.get(name, "") or ""
        try:
            return row[name] or ""
        except (KeyError, IndexError):
            return ""

    # 1. Get raw values cleanly (no labels)
    context = get_field("context").strip()
    desc = get_field("description").strip()
    
    # 2. Safely parse hashtags
    try:
        tags = json.loads(get_field("hashtags") or "[]")
    except Exception:
        tags = []
    
    tag_str = " ".join(tags) if isinstance(tags, list) else ""
    
    # 3. Join all non-empty parts with a single space
    caption = " ".join(filter(None, [context, desc, tag_str])).strip()
    
    # TikTok caption limit is technically 4000, but 2200 is a safe conservative limit
    return caption[:2200]


def upload_one(row):
    if not TIKTOK_TOKEN:
        return False, "TikTok token not set in config.json"

    video_path = os.path.join(VIDEO_OUTPUT_DIR, row["output_file"])
    if not os.path.exists(video_path):
        return False, f"video missing: {video_path}"

    caption = build_caption(row)
    file_size = os.path.getsize(video_path)

    headers = {
        "Authorization": f"Bearer {TIKTOK_TOKEN}",
        "Content-Type": "application/json; charset=UTF-8",
    }
    
    init_body = {
        "post_info": {
            "title": caption,
            # Optional: Add privacy_level if needed, e.g., "privacy_level": "MUTUAL_FOLLOW_FRIENDS"
        },
        "source_info": {
            "source": "FILE_UPLOAD",
            "video_size": file_size,
            "chunk_size": file_size,
            "total_chunk_count": 1,
        },
    }

    try:
        # Step 1: Initialize upload
        r = requests.post(INIT_URL, headers=headers, json=init_body, timeout=30)
        r.raise_for_status()
        upload_url = r.json()["data"]["upload_url"]

        # Step 2: Upload the actual video bytes
        with open(video_path, "rb") as f:
            video_bytes = f.read()

        put_headers = {
            "Content-Type": "video/mp4",
            "Content-Range": f"bytes 0-{file_size - 1}/{file_size}",
        }
        put_resp = requests.put(upload_url, headers=put_headers, data=video_bytes, timeout=120)
        put_resp.raise_for_status()
        
        return True, "uploaded to drafts"
        
    except requests.exceptions.HTTPError as e:
        # Return the actual TikTok API error message for easier debugging
        err_text = e.response.text if hasattr(e, 'response') else str(e)
        return False, f"HTTP error: {err_text}"
    except Exception as e:
        return False, str(e)


def upload_all_approved(ids=None):
    # Reset the cancellation flag at the start of a new batch
    upload_state.set_cancelled(False)
    
    conn = get_conn()
    q = "SELECT * FROM clips WHERE status = 'approved'"
    params = []
    
    if ids:
        placeholders = ",".join("?" for _ in ids)
        q += f" AND id IN ({placeholders})"
        params.extend(ids)
        
    rows = conn.execute(q, params).fetchall()

    results = []
    for row in rows:
        # Check cancellation flag before processing each clip
        if upload_state.is_cancelled():
            results.append({"id": row["id"], "status": "cancelled"})
            continue

        ok, msg = upload_one(row)
        results.append({
            "id": row["id"],
            "output_file": row["output_file"],
            "status": "uploaded" if ok else "failed",
            "error": None if ok else msg,
        })

        if ok:
            conn.execute(
                "UPDATE clips SET status='drafted', date_drafted=? WHERE id=?",
                (datetime.now().isoformat(), row["id"]),
            )
            conn.commit()

    conn.close()
    return results