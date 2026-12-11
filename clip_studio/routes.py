from flask import Blueprint, jsonify, request
from datetime import datetime
from db import get_conn
import import_batch
import pipeline_runner
import thumbnail_gen
import upload_drafts
import json
import os
import shutil
import scan_folder
import upload_state
from db import make_clip_hash
from config_loader import CFG, TIKTOK_TOKEN, CLIPS_JSON_PATH, VIDEO_OUTPUT_DIR, browse_folder, update_config 

api = Blueprint("api", __name__, url_prefix="/api")


@api.route("/scan-folder", methods=["POST"])
def scan_folder_endpoint():
    added, skipped = scan_folder.scan_folder()
    return jsonify({"added": added, "skipped": skipped})


@api.route("/upload-approved", methods=["POST"])
def upload_approved():
    data = request.get_json(silent=True) or {}
    ids = data.get("ids")  # list of clip ids, or None = all approved
    results = upload_drafts.upload_all_approved(ids=ids)
    return jsonify({"results": results})


@api.route("/upload-approved/cancel", methods=["POST"])
def cancel_upload():
    # Updated to match the upload_state.py module we created
    upload_state.set_cancelled(True)
    return jsonify({"ok": True})


@api.route("/run-pipeline", methods=["POST"])
def run_pipeline():
    ok, msg = pipeline_runner.start_pipeline()
    return jsonify({"ok": ok, "msg": msg})


@api.route("/pipeline-status", methods=["GET"])
def pipeline_status():
    return jsonify(pipeline_runner.get_status())


@api.route("/thumbnails/generate", methods=["POST"])
def gen_thumbnails():
    done, failed = thumbnail_gen.generate_missing()
    return jsonify({"generated": done, "failed": failed})


# ==================== NEW: Raw File Status ====================
@api.route("/files/status", methods=["POST"])
def set_file_status():
    data = request.get_json(silent=True) or {}
    path = data.get("path")
    status = data.get("status")

    valid = {"pending", "approved", "rejected"}
    if not path or status not in valid:
        return jsonify({"error": "invalid input"}), 400

    conn = get_conn()
    row = conn.execute(
        "SELECT id FROM clips WHERE input_file = ? OR output_file = ?", 
        (path, path)
    ).fetchone()

    if row:
        conn.execute("UPDATE clips SET status=? WHERE id=?", (status, row["id"]))
    else:
        filename = os.path.basename(path)
        series = filename.split("_")[0] if "_" in filename else "raw"
        conn.execute(
            """INSERT INTO clips (series, input_file, status, date_clipped)
               VALUES (?,?,?,?)""",
            (series, path, status, datetime.now().isoformat())
        )

    conn.commit()
    conn.close()
    return jsonify({"ok": True})
# ============================================================


@api.route("/clips", methods=["GET"])
def list_clips():
    series = request.args.get("series")
    bucket = request.args.get("bucket")
    statuses = request.args.getlist("status")   # Supports multiple ?status= params

    q = "SELECT * FROM clips WHERE 1=1"
    params = []

    if series:
        q += " AND series = ?"
        params.append(series)
    if bucket:
        q += " AND bucket = ?"
        params.append(bucket)
    if statuses:
        placeholders = ",".join("?" for _ in statuses)
        q += f" AND status IN ({placeholders})"
        params.extend(statuses)
    else:
        q += " AND status NOT IN ('rejected', 'approved')"

    q += " ORDER BY id DESC"

    conn = get_conn()
    rows = conn.execute(q, params).fetchall()
    conn.close()

    out = []
    for r in rows:
        d = dict(r)

        if d.get("hashtags"):
            try:
                d["hashtags"] = json.loads(d["hashtags"])
            except Exception:
                d["hashtags"] = []
        else:
            d["hashtags"] = []

        # Thumbnail
        if d.get("output_file"):
            base = os.path.splitext(os.path.basename(d["output_file"]))[0]
            thumb_file = f"{base}.jpg"
            thumb_disk_path = os.path.join(os.path.dirname(__file__), "static", "thumbnails", thumb_file)
            d["thumbnail"] = f"/static/thumbnails/{thumb_file}" if os.path.exists(thumb_disk_path) else None
        else:
            d["thumbnail"] = None

        # File size
        if d.get("output_file"):
            out_path = os.path.join(VIDEO_OUTPUT_DIR, d["output_file"])
            d["file_size"] = os.path.getsize(out_path) if os.path.exists(out_path) else None
            d["output_exists"] = os.path.exists(out_path)
        else:
            d["file_size"] = None
            d["output_exists"] = False

        out.append(d)

    return jsonify(out)

@api.route("/clips/find", methods=["GET"])
def find_clip_by_filename():
    name = request.args.get("filename", "").strip()
    if not name:
        return jsonify({"error": "filename required"}), 400
    conn = get_conn()
    row = conn.execute(
        "SELECT * FROM clips WHERE output_file = ? OR output_file LIKE ?",
        (name, f"%{name}%")
    ).fetchone()
    conn.close()
    if not row:
        return jsonify({"error": "not found"}), 404
    d = dict(row)
    if d.get("hashtags"):
        try:
            d["hashtags"] = json.loads(d["hashtags"])
        except Exception:
            d["hashtags"] = []
    else:
        d["hashtags"] = []
    return jsonify(d)


@api.route("/clips/<int:clip_id>/status", methods=["POST"])
def update_status(clip_id):
    data = request.get_json(silent=True) or {}
    status = data.get("status")
    valid = {"pending", "approved", "drafted", "posted", "failed", "rejected"}
    if status not in valid:
        return jsonify({"error": "invalid status"}), 400

    conn = get_conn()
    row = conn.execute("SELECT id FROM clips WHERE id = ?", (clip_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "clip not found"}), 404

    now = datetime.now().isoformat()
    if status == "drafted":
        conn.execute("UPDATE clips SET status=?, date_drafted=? WHERE id=?", (status, now, clip_id))
    elif status == "posted":
        conn.execute("UPDATE clips SET status=?, date_posted=? WHERE id=?", (status, now, clip_id))
    else:
        conn.execute("UPDATE clips SET status=? WHERE id=?", (status, clip_id))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@api.route("/clips/<int:clip_id>/edit", methods=["POST"])
def edit_clip(clip_id):
    data = request.get_json(silent=True) or {}
    conn = get_conn()
    row = conn.execute("SELECT id FROM clips WHERE id = ?", (clip_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "clip not found"}), 404

    fields, params = [], []
    for key in ("caption", "description"):
        if key in data:
            fields.append(f"{key} = ?")
            params.append(data[key]) # This correctly saves empty strings ""
    if "hashtags" in data:
        fields.append("hashtags = ?")
        params.append(json.dumps(data["hashtags"]))

    if not fields:
        conn.close()
        return jsonify({"error": "no fields to update"}), 400

    params.append(clip_id)
    conn.execute(f"UPDATE clips SET {', '.join(fields)} WHERE id = ?", params)
    conn.commit()
    
    # 👉 CRITICAL FIX: Fetch and return the updated clip so the frontend UI updates instantly
    updated = conn.execute("SELECT * FROM clips WHERE id = ?", (clip_id,)).fetchone()
    conn.close()
    
    d = dict(updated)
    if d.get("hashtags"):
        try:
            d["hashtags"] = json.loads(d["hashtags"])
        except Exception:
            d["hashtags"] = []
    else:
        d["hashtags"] = []
        
    return jsonify(d)


@api.route("/clips/<int:clip_id>/retry", methods=["POST"])
def retry_clip(clip_id):
    conn = get_conn()
    row = conn.execute("SELECT id FROM clips WHERE id = ?", (clip_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "clip not found"}), 404
    conn.execute("UPDATE clips SET status='pending', error_message=NULL WHERE id=?", (clip_id,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})

@api.route("/files/edit", methods=["POST"])
def edit_file_metadata():
    data = request.get_json(silent=True) or {}
    path = data.get("path")
    if not path:
        return jsonify({"error": "path required"}), 400

    conn = get_conn()
    row = conn.execute(
        "SELECT id FROM clips WHERE input_file = ? OR output_file = ?",
        (path, path)
    ).fetchone()

    caption = data.get("caption", "")
    description = data.get("description", "")
    hashtags = json.dumps(data.get("hashtags", []))

    if row:
        clip_id = row["id"]
        conn.execute(
            "UPDATE clips SET caption=?, description=?, hashtags=? WHERE id=?",
            (caption, description, hashtags, clip_id)
        )
    else:
        # Auto-import on first edit: create a new DB row
        filename = os.path.basename(path)
        series = filename.split("_")[0] if "_" in filename else "raw"
        cursor = conn.execute(
            """INSERT INTO clips (series, input_file, caption, description, hashtags, status, date_clipped)
               VALUES (?,?,?,?,?,?,?)""",
            (series, path, caption, description, hashtags, "pending", datetime.now().isoformat())
        )
        clip_id = cursor.lastrowid

    conn.commit()
    
    # Fetch the newly created/updated clip to return to the frontend
    clip_row = conn.execute("SELECT * FROM clips WHERE id = ?", (clip_id,)).fetchone()
    conn.close()
    
    if not clip_row:
        return jsonify({"error": "Failed to retrieve clip"}), 500
        
    d = dict(clip_row)
    
    # Parse hashtags to match frontend expectations
    if d.get("hashtags"):
        try:
            d["hashtags"] = json.loads(d["hashtags"])
        except Exception:
            d["hashtags"] = []
    else:
        d["hashtags"] = []

    # Thumbnail resolution (matching your existing /clips endpoint logic)
    if d.get("output_file"):
        base = os.path.splitext(os.path.basename(d["output_file"]))[0]
        thumb_file = f"{base}.jpg"
        thumb_disk_path = os.path.join(os.path.dirname(__file__), "static", "thumbnails", thumb_file)
        d["thumbnail"] = f"/static/thumbnails/{thumb_file}" if os.path.exists(thumb_disk_path) else None
    else:
        d["thumbnail"] = None

    # File size resolution (matching your existing /clips endpoint logic)
    if d.get("output_file"):
        out_path = os.path.join(VIDEO_OUTPUT_DIR, d["output_file"])
        d["file_size"] = os.path.getsize(out_path) if os.path.exists(out_path) else None
    else:
        d["file_size"] = None

    return jsonify(d)

@api.route("/import", methods=["POST"])
def import_new_batch():
    added, skipped = import_batch.import_batch()
    return jsonify({"added": added, "skipped": skipped})


@api.route("/import-paste", methods=["POST"])
def import_paste():
    data = request.get_json(silent=True) or {}
    clips = data.get("clips") or []
    if not isinstance(clips, list):
        return jsonify({"error": "clips must be a list"}), 400

    os.makedirs(os.path.dirname(CLIPS_JSON_PATH), exist_ok=True)
    with open(CLIPS_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(clips, f, indent=2, ensure_ascii=False)

    from db import make_hash

    conn = get_conn()
    added = 0
    skipped = 0

    for c in clips:
        input_file = c.get("input", "")
        start = c.get("start", "")
        end = c.get("end", "")
        output_file = c.get("output", "")
        h = make_hash(input_file, start, end)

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
                series, c.get("episode", ""), input_file, start, end, output_file,
                c.get("srt", ""), c.get("bucket", ""), c.get("caption", ""),
                c.get("description", ""), json.dumps(c.get("hashtags", [])),
                "pending", h, datetime.now().isoformat(),
            ),
        )
        added += 1

    conn.commit()
    conn.close()

    return jsonify({
        "imported": added,
        "skipped": skipped,
        "failed": 0
    })


@api.route("/tiktok/status", methods=["GET"])
def tiktok_status():
    if not TIKTOK_TOKEN:
        return jsonify({"status": "missing"})
    return jsonify({"status": "valid"})


@api.route("/config", methods=["GET"])
def get_config():
    cfg = {k: v for k, v in CFG.items() if k != "tiktok_access_token"}
    cfg["tiktok_token_present"] = bool(CFG.get("tiktok_access_token"))
    return jsonify(cfg)


@api.route("/backup", methods=["POST"])
def backup_db():
    db_dir = os.path.dirname(CLIPS_JSON_PATH)
    db_path = os.path.join(db_dir, "clips.db")
    if not os.path.exists(db_path):
        return jsonify({"ok": False, "error": "DB not found"}), 404
    backups_dir = os.path.join(os.path.dirname(__file__), "backups")
    os.makedirs(backups_dir, exist_ok=True)
    dest = os.path.join(backups_dir, f"clips_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.db")
    shutil.copy(db_path, dest)
    return jsonify({"ok": True, "path": dest, "last_backup": datetime.now().isoformat()})


@api.route("/browse-folder", methods=["POST"])
def api_browse_folder():
    path = browse_folder()
    return jsonify({"path": path})


@api.route("/config/input-folder", methods=["POST"])
def api_set_input_folder():
    path = request.json.get("path")
    cfg = update_config(video_input_dir=path)
    return jsonify({"ok": True, "video_input_dir": cfg["video_input_dir"]})


@api.route("/config/output-folder", methods=["POST"])
def api_set_output_folder():
    path = request.json.get("path")
    cfg = update_config(video_output_dir=path)
    return jsonify({"ok": True, "video_output_dir": cfg["video_output_dir"]})


@api.route("/folder-videos", methods=["GET"])
def folder_videos():
    """List video files from the configured input folder with saved metadata."""
    try:
        from config_loader import load_config
        cfg = load_config()
        folder = cfg.get("video_input_dir") or cfg.get("source_video_dir")
        
        if not folder or not os.path.isdir(folder):
            return jsonify({"videos": [], "folder": folder})
        
        video_extensions = {".mp4", ".mkv", ".mov", ".avi", ".m4v", ".webm", ".flv"}
        videos = []
        
        conn = get_conn()
        saved_rows = conn.execute(
            "SELECT input_file, output_file, caption, description, hashtags, status FROM clips"
        ).fetchall()
        conn.close()
        saved_by_path = {}
        for r in saved_rows:
            d = dict(r)
            key = d.get("input_file") or d.get("output_file")
            if key:
                saved_by_path[key] = d
        
        try:
            for filename in os.listdir(folder):
                if os.path.splitext(filename)[1].lower() in video_extensions:
                    full_path = os.path.join(folder, filename)
                    try:
                        file_size = os.path.getsize(full_path)
                    except OSError:
                        file_size = None
                    
                    try:
                        mtime = os.path.getmtime(full_path)
                        modified = datetime.fromtimestamp(mtime).isoformat()
                    except OSError:
                        modified = None
                    
                    saved = saved_by_path.get(full_path) or saved_by_path.get(filename)
                    hashtags = []
                    if saved and saved.get("hashtags"):
                        try:
                            hashtags = json.loads(saved["hashtags"])
                        except Exception:
                            hashtags = []
                    
                    videos.append({
                        "filename": filename,
                        "path": full_path,
                        "size": file_size,
                        "file_size": file_size,
                        "modified": modified,
                        "caption": saved.get("caption") if saved else None,
                        "description": saved.get("description") if saved else None,
                        "hashtags": hashtags,
                        "status": saved.get("status") if saved else "pending",
                    })
        except Exception as e:
            return jsonify({"error": str(e)}), 400
        
        videos.sort(key=lambda x: x["filename"].lower())
        return jsonify({"videos": videos, "folder": folder})
    except Exception as e:
        return jsonify({"error": str(e)}), 500