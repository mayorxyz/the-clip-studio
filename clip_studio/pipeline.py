import os, json, re, random, subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from config_loader import CFG, CLIPS_JSON_PATH
from faster_whisper import WhisperModel
from config_loader import CFG, CLIPS_JSON_PATH, get_dimensions

# ====================== NEW FONT / STYLE SYSTEM ======================
WINDOWS_FONTS = [
    "Arial", "Arial Black", "Bahnschrift", "Calibri", "Calibri Light", "Cambria",
    "Candara", "Cascadia Code", "Cascadia Mono", "Comic Sans MS", "Consolas",
    "Constantia", "Corbel", "Courier New", "Franklin Gothic Medium", "Gabriola",
    "Georgia", "Impact", "Ink Free", "Leelawadee UI", "Lucida Console",
    "Lucida Sans Unicode", "Palatino Linotype", "Segoe Print", "Segoe Script",
    "Segoe UI", "Segoe UI Black", "Segoe UI Semibold", "Sitka Text", "Tahoma",
    "Times New Roman", "Trebuchet MS", "Verdana",
]

COLOR_STYLES = {
    "bold_yellow":    "PrimaryColour=&H0000FFFF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "clean_white":    "PrimaryColour=&H00FFFFFF&,Outline=0,Bold=0",
    "impact_meme":    "PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "comic_chaos":    "PrimaryColour=&H0000A5FF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "elegant_serif":  "PrimaryColour=&H00FFFFFF&,Outline=1,Bold=0",
    "condensed_bold": "PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "typewriter":     "PrimaryColour=&H0000FFFF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "modern_ui":      "PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "horror_red":     "PrimaryColour=&H000000FF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "neon_green":     "PrimaryColour=&H0000FF00&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "hot_pink":       "PrimaryColour=&H00B469FF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "electric_blue":  "PrimaryColour=&H00FF9900&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "gold_luxury":    "PrimaryColour=&H0000D7FF&,OutlineColour=&H00000000&,Outline=1,Bold=1,Shadow=1",
    "black_box":      "PrimaryColour=&H00FFFFFF&,BackColour=&H00000000&,BorderStyle=3,Outline=0",
    "yellow_box":     "PrimaryColour=&H00000000&,BackColour=&H0000FFFF&,BorderStyle=3,Outline=0",
    "soft_shadow":    "PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,Outline=0,Shadow=1,Bold=0",
    "pastel_purple":  "PrimaryColour=&H00FF66CC&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "orange_pop":     "PrimaryColour=&H000099FF&,OutlineColour=&H00000000&,Outline=1,Bold=1",
    "grayscale_mono": "PrimaryColour=&H00CCCCCC&,OutlineColour=&H00000000&,Outline=1,Bold=0",
}

def build_style(font_name, color_key, fontsize=5):
    font_name = font_name if font_name in WINDOWS_FONTS else "Arial"
    color_block = COLOR_STYLES.get(color_key, COLOR_STYLES["clean_white"])
    return f"FontName={font_name},Fontsize={fontsize},{color_block}"
# =========================================================================#

def update_db_metadata(output_file, caption, description, hashtags):
    try:
        from db import get_conn, make_hash
        from datetime import datetime
        conn = get_conn()
        cur = conn.execute(
            """UPDATE clips 
               SET caption = ?, description = ?, hashtags = ?, status = 'pending' 
               WHERE output_file = ?""",
            (caption, description, json.dumps(hashtags), output_file)
        )
        if cur.rowcount == 0:
            conn.execute(
                """INSERT INTO clips
                   (series, episode, input_file, start_time, end_time, output_file,
                    srt, bucket, caption, description, hashtags, status,
                    source_hash, date_clipped)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    "unknown", "", "", "", "", output_file,
                    "", "", caption, description, json.dumps(hashtags),
                    "pending", f"pipeline:{output_file}", datetime.now().isoformat(),
                ),
            )
        conn.commit()
        conn.close()
    except Exception as e:
        import traceback
        print(f"[DB ERROR] {output_file}: {e}")
        traceback.print_exc()

# Initialize model globally
model = WhisperModel("base")

def format_time(seconds):
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    ms = int((seconds - int(seconds)) * 1000)
    return f"{hrs:02}:{mins:02}:{secs:02},{ms:03}"

def split_text(text, max_words=3):
    words = text.strip().split()
    return [" ".join(words[i:i+max_words]) for i in range(0, len(words), max_words)]

def generate_tiktok_subs(video_path, srt_path):
    segments, _ = model.transcribe(video_path)
    with open(srt_path, "w", encoding="utf-8") as f:
        index = 1
        for segment in segments:
            chunks = split_text(segment.text, max_words=3)
            chunk_duration = (segment.end - segment.start) / max(len(chunks), 1)
            for i, chunk in enumerate(chunks):
                start = segment.start + i * chunk_duration
                end = start + chunk_duration
                f.write(f"{index}\n")
                f.write(f"{format_time(start)} --> {format_time(end)}\n")
                f.write(chunk.upper() + "\n\n")
                index += 1

def burn_subs(input_video, srt_file, output_video):
    style = "Fontsize=28,PrimaryColour=&H00FFFFFF&,OutlineColour=&H000000&,BorderStyle=1,Outline=3,Alignment=2"
    cmd = f'ffmpeg -y -i "{input_video}" -vf "subtitles={srt_file}:force_style=\'{style}\'" "{output_video}"'
    run(cmd)

# --- Adaptive Caption Positioning Helpers ---
def get_video_dimensions(video_path):
    cmd = f'ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "{video_path}"'
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if result.returncode == 0 and 'x' in result.stdout:
        w_str, h_str = result.stdout.strip().split('x')
        return int(w_str), int(h_str)
    return 1920, 1080

def calculate_caption_marginv(video_path, method="blur-pad", canvas_height=1920, target_width=1080, padding_below=20, min_margin=40, split_screen=False, split_ratio_top=None):
    if split_screen:
        ratio = split_ratio_top if split_ratio_top is not None else SPLIT_RATIO_TOP
        top_h = int(canvas_height * ratio)
        margin_v = canvas_height - top_h + padding_below
        return max(min_margin, margin_v)
    ...

    if method in ("crop", "fill"):
        return min_margin

    w, h = get_video_dimensions(video_path)
    fg_h = int(h * (target_width / w))
    y_bottom = (canvas_height + fg_h) / 2
    y_caption = y_bottom + padding_below
    margin_v = int(canvas_height - y_caption)
    return max(min_margin, margin_v)
# --------------------------------------------

SRT_DIR = "C:/Users/USER/Videos/american dad/subtitles"
PAD_START = 0.0
PAD_END = 0.4

VIDEO_DIR = Path(CFG["source_video_dir"])
OUTPUT_DIR = CFG["video_output_dir"]
TEMP_DIR = "C:/Users/USER/Desktop/ffmpeg_temp/"
MAX_WORKERS = 2

BRAINROT_DIR = Path(r"C:/Users/USER/Videos/brainrot")
SPLIT_SCREEN_ENABLED = True
SPLIT_RATIO_TOP = 0.6
VIDEO_EXT_FILLER = (".mp4", ".mkv", ".mov")

AUDIO_DISGUISE_FILTER = "asetrate=44100*1.03,atempo=0.971"

# 🎯 UPDATED: Added OutlineColour and Shadow to guarantee visibility on ANY background
CAPTION_STYLE = {
    "character-only": "FontName=Arial,Bold=1,Fontsize=28,PrimaryColour=&H0000FFFF&,OutlineColour=&H000000&,Outline=2,Shadow=1",
    "out-of-context": "FontName=Arial,Fontsize=28,PrimaryColour=&H00FFFFFF&,OutlineColour=&H000000&,Outline=2,Shadow=1",
    "recurring-bit": "FontName=Arial,Bold=1,Fontsize=28,PrimaryColour=&H0000FFFF&,OutlineColour=&H000000&,Outline=2,Shadow=1",
    "escalation-arc": "FontName=Arial,Bold=1,Fontsize=28,PrimaryColour=&H00FFFFFF&,OutlineColour=&H000000&,Outline=3,Shadow=1",
    "pov-relatable": "FontName=Arial,Bold=1,Fontsize=28,PrimaryColour=&H0000FFFF&,OutlineColour=&H000000&,Outline=2,Shadow=1",
}

def run(cmd):
    subprocess.run(cmd, shell=True, check=True)

def cut_clip(src, start, end, out):
    run(f'ffmpeg -y -ss {start} -to {end} -i "{src}" -c copy "{out}"')

# -------------------------
# FILE RESOLVER
# -------------------------
EP_PATTERNS = [
    re.compile(r"S(\d{2})[._]?E?P?(\d{2})(?:E?P?(\d{2}))?", re.IGNORECASE),
    re.compile(r"(\d{1,2})x(\d{2})", re.IGNORECASE),
    re.compile(r"S(\d{1,2})[-._]?E(?:P)?(\d{1,2})", re.IGNORECASE),
]

TITLE_CODE_MAP = {
    "ultimate spider-man": {
        "great power": "S01E01",
        "great responsibility": "S01E02",
    },
}

def extract_ep_code(name):
    m = EP_PATTERNS[0].search(name)
    if m:
        codes = [f"S{m.group(1)}E{m.group(2)}".upper()]
        if m.group(3):
            codes.append(f"S{m.group(1)}E{m.group(3)}".upper())
        return codes
    m = EP_PATTERNS[1].search(name)
    if m:
        return [f"S{int(m.group(1)):02d}E{m.group(2)}".upper()]
    m = EP_PATTERNS[2].search(name)
    if m:
        return [f"S{int(m.group(1)):02d}E{int(m.group(2)):02d}".upper()]

    norm = lambda s: re.sub(r"[._-]+", " ", s).lower()
    n = norm(name)
    for show, titles in TITLE_CODE_MAP.items():
        if norm(show).replace(" ", "") in n.replace(" ", ""):
            for title, code in titles.items():
                if title in n:
                    return [code]
    return []

VIDEO_EXT = (".mp4", ".mkv", ".avi", ".mov")
JUNK_MARKERS = ("sample", "trailer", "extras")

def build_episode_index(video_dir=VIDEO_DIR):
    index = {}
    for f in video_dir.rglob("*"):
        if f.suffix.lower() not in VIDEO_EXT:
            continue
        if any(j in f.name.lower() for j in JUNK_MARKERS):
            continue
        for code in extract_ep_code(f.name):
            index.setdefault(code, []).append(str(f))
    return index

def resolve_input_file(clip, episode_index):
    val = clip.get("input", "")
    direct = VIDEO_DIR / val
    if direct.exists():
        return str(direct)
    if os.path.isabs(val) and os.path.exists(val):
        return val

    matches = [str(f) for f in VIDEO_DIR.rglob(val)]
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        raise ValueError(f"Multiple files named '{val}' found: {matches}")

    codes = extract_ep_code(val)
    if not codes:
        raise FileNotFoundError(f"No episode code found in input '{val}'")

    code = codes[0]
    candidates = episode_index.get(code, [])
    if not candidates:
        raise FileNotFoundError(f"No video found for episode code {code}")

    show_hint = clip.get("show")
    if len(candidates) > 1 and show_hint:
        norm = lambda s: s.lower().replace(" ", "").replace(".", "").replace("_", "")
        filtered = [c for c in candidates if norm(show_hint) in norm(c)]
        if filtered:
            candidates = filtered

    if len(candidates) > 1:
        raise ValueError(f"Ambiguous match for {code}: {candidates}")

    return candidates[0]

# -------------------------
# SPLIT-SCREEN FILLER
# -------------------------
def pick_random_filler():
    if not BRAINROT_DIR.exists():
        return None
    candidates = [f for f in BRAINROT_DIR.rglob("*") if f.suffix.lower() in VIDEO_EXT_FILLER]
    if not candidates:
        return None
    return str(random.choice(candidates))

def get_duration(path):
    r = subprocess.run(
        f'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "{path}"',
        shell=True, capture_output=True, text=True
    )
    return float(r.stdout.strip())

def apply_split_screen(src, out):
    filler = pick_random_filler()
    if not filler:
        if src != out:
            os.replace(src, out)
        return

    dur = get_duration(src)
    top_h = int(1920 * SPLIT_RATIO_TOP)
    bot_h = 1920 - top_h

    filter_complex = (
        f"[0:v]scale=1080:{top_h}:force_original_aspect_ratio=increase,"
        f"crop=1080:{top_h}[top];"
        f"[1:v]scale=1080:{bot_h}:force_original_aspect_ratio=increase,"
        f"crop=1080:{bot_h}[bot];"
        f"[top][bot]vstack=inputs=2[v]"
    )
    run(
        f'ffmpeg -y -i "{src}" -stream_loop -1 -i "{filler}" -t {dur:.3f} '
        f'-filter_complex "{filter_complex}" -map "[v]" -map "0:a" '
        f'-shortest "{out}"'
    )

# -------------------------
# SRT-BASED TIMESTAMP SNAPPING
# -------------------------
def _ts_to_sec(ts):
    h, m, s_ms = ts.split(":")
    s, ms = s_ms.split(",")
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000

def _sec_to_ts(sec):
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = sec % 60
    return f"{h:02d}:{m:02d}:{s:06.3f}"

def parse_srt(path):
    blocks = open(path, encoding="utf-8-sig").read().strip().split("\n\n")
    entries = []
    for b in blocks:
        lines = b.strip().splitlines()
        ts_line = next((l for l in lines if "-->" in l), None)
        if not ts_line:
            continue
        m = re.search(r"(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})", ts_line)
        if not m:
            continue
        start, end = _ts_to_sec(m.group(1)), _ts_to_sec(m.group(2))
        text = " ".join(l for l in lines if "-->" not in l and not l.strip().isdigit())
        entries.append((start, end, text))
    return entries

def snap_to_lines(srt_entries, rough_start_sec, rough_end_sec):
    if not srt_entries:
        return rough_start_sec, rough_end_sec
    start_line = min(srt_entries, key=lambda e: abs(e[0] - rough_start_sec))
    end_line = min(srt_entries, key=lambda e: abs(e[1] - rough_end_sec))
    return start_line[0] + PAD_START, end_line[1] + PAD_END

def write_sliced_srt(srt_entries, start_sec, end_sec, out_path):
    def fmt(sec):
        sec = max(0, sec)
        h = int(sec // 3600); m = int((sec % 3600) // 60); s = sec % 60
        return f"{h:02d}:{m:02d}:{int(s):02d},{int((s%1)*1000):03d}"

    lines = []
    idx = 1
    for s, e, text in srt_entries:
        if e <= start_sec or s >= end_sec:
            continue
        rs, re_ = max(s, start_sec) - start_sec, min(e, end_sec) - start_sec
        lines.append(f"{idx}\n{fmt(rs)} --> {fmt(re_)}\n{text}\n")
        idx += 1

    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

def resolve_timestamps(clip):
    start_raw, end_raw = clip["start"], clip["end"]
    srt_path = clip.get("srt")
    if not srt_path:
        return start_raw, end_raw, None, None, None

    if not os.path.isabs(srt_path):
        srt_path = os.path.join(SRT_DIR, srt_path)
    if not os.path.exists(srt_path):
        return start_raw, end_raw, None, None, None

    entries = parse_srt(srt_path)
    def to_sec(ts):
        return _ts_to_sec(ts if "," in ts else ts + ",000")

    rough_start, rough_end = to_sec(start_raw), to_sec(end_raw)
    snapped_start, snapped_end = snap_to_lines(entries, rough_start, rough_end)
    return _sec_to_ts(snapped_start), _sec_to_ts(snapped_end), snapped_start, snapped_end, entries

def blur_pad(src, out, ratio_key=None):
    w, h = get_dimensions(ratio_key)
    vf = (f"split[o][c];"
          f"[c]scale={w}:{h},boxblur=20:5[bg];"
          f"[o]scale={w}:-2[fg];"
          f"[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1")
    run(f'ffmpeg -y -i "{src}" -vf "{vf}" "{out}"')

def crop_vertical(src, out, ratio_key=None):
    w, h = get_dimensions(ratio_key)
    run(f'ffmpeg -y -i "{src}" -vf "crop={w//2}:{h//2}:{w//4}:0,scale={w}:{h}" "{out}"')

def fill_vertical(src, out, ratio_key=None):
    w, h = get_dimensions(ratio_key)
    vf = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"
    run(f'ffmpeg -y -i "{src}" -vf "{vf}" "{out}"')

# 🎯 UPDATED: Bulletproof Windows path escaping and debug logging
def burn_captions(src, srt, font_name, color_key, fontsize, out, margin_v=60, disguise_audio=True):
    style = f"{build_style(font_name, color_key, fontsize)},Alignment=2,MarginV={margin_v}"
    af = f"{AUDIO_DISGUISE_FILTER},loudnorm" if disguise_audio else "loudnorm"
    srt_escaped = srt.replace("\\", "/").replace(":", "\\:")
    cmd = (
        f'ffmpeg -y -i "{src}" '
        f'-vf "subtitles=\'{srt_escaped}\':force_style=\'{style}\'" '
        f'-af "{af}" '
        f'"{out}"'
    )
    run(cmd)

def finalize_audio(src, out, disguise_audio=True):
    af = f"{AUDIO_DISGUISE_FILTER},loudnorm" if disguise_audio else "loudnorm"
    run(f'ffmpeg -y -i "{src}" -af "{af}" "{out}"')

def add_loop_hook(src, out, preview_sec=1.0):
    dur = get_duration(src)
    start = max(0, dur - preview_sec)
    vf = f"[0:v]trim=start={start:.3f},setpts=PTS-STARTPTS[pv];[0:a]atrim=start={start:.3f},asetpts=PTS-STARTPTS[pa]"
    filter_complex = f"{vf};[pv][pa][0:v][0:a]concat=n=2:v=1:a=1[v][a]"
    run(f'ffmpeg -y -i "{src}" -filter_complex "{filter_complex}" -map "[v]" -map "[a]" "{out}"')

def write_sidecar(clip, out_path):
    meta = {
        "bucket": clip.get("bucket", ""),
        "caption": clip.get("caption", ""),
        "description": clip.get("description", ""),
        "hashtags": clip.get("hashtags", []),
    }
    with open(out_path.replace(".mp4", ".json"), "w") as f:
        json.dump(meta, f, indent=2)
# -------------------------
# STORYLINE-ISOLATED CLIPS
# -------------------------
def concat_segments(src, segments, srt_path, i):
    seg_files = []
    merged_entries = []
    offset = 0.0
    for j, seg in enumerate(segments):
        seg_clip = {"start": seg["start"], "end": seg["end"], "srt": srt_path}
        start_ts, end_ts, start_sec, end_sec, srt_entries = resolve_timestamps(seg_clip)
        seg_out = os.path.join(TEMP_DIR, f"seg_{i}_{j}.mp4")
        cut_clip(src, start_ts, end_ts, seg_out)
        seg_files.append(seg_out)

        if srt_entries is not None and start_sec is not None:
            dur = end_sec - start_sec
            for s, e, text in srt_entries:
                if e <= start_sec or s >= end_sec:
                    continue
                rs = max(s, start_sec) - start_sec + offset
                re_ = min(e, end_sec) - start_sec + offset
                merged_entries.append((rs, re_, text))
            offset += dur
        else:
            offset += get_duration(seg_out)

    joined = os.path.join(TEMP_DIR, f"joined_{i}.mp4")
    inputs = " ".join(f'-i "{f}"' for f in seg_files)
    n = len(seg_files)
    streams = "".join(f"[{k}:v][{k}:a]" for k in range(n))
    run(
        f'ffmpeg -y {inputs} -filter_complex "{streams}concat=n={n}:v=1:a=1[v][a]" '
        f'-map "[v]" -map "[a]" -crf 22 "{joined}"'
    )
    for f in seg_files:
        os.remove(f)

    return joined, (merged_entries if merged_entries else None), 0.0, offset

# -------------------------
# MAIN PROCESSING
# -------------------------
def process_clip(i, clip, episode_index):
    try:
        src = resolve_input_file(clip, episode_index)
        vert = os.path.join(TEMP_DIR, f"vert_{i}.mp4")
        split = os.path.join(TEMP_DIR, f"split_{i}.mp4")
        capt = os.path.join(TEMP_DIR, f"capt_{i}.mp4")
        sliced_srt = os.path.join(TEMP_DIR, f"slice_{i}.srt")
        out = os.path.join(OUTPUT_DIR, clip["output"])

        add_captions = clip.get("add_captions", False)

        # === NEW CAPTION OPTIONS ===
        font_name = clip.get("caption_font", "Arial")
        color_key = clip.get("caption_style", "clean_white")
        fontsize = clip.get("caption_size", 5)

        if clip.get("segments"):
            cut, srt_entries, start_sec, end_sec = concat_segments(
                src, clip["segments"], clip.get("srt"), i
            )
        else:
            cut = os.path.join(TEMP_DIR, f"cut_{i}.mp4")
            start_ts, end_ts, start_sec, end_sec, srt_entries = resolve_timestamps(clip)
            cut_clip(src, start_ts, end_ts, cut)

        whisper_srt_path = None
        if add_captions and srt_entries is None:
            whisper_srt_path = os.path.join(TEMP_DIR, f"whisper_{i}.srt")
            generate_tiktok_subs(cut, whisper_srt_path)
            srt_entries = parse_srt(whisper_srt_path)
            start_sec = 0.0
            end_sec = get_duration(cut)

        method = clip.get("frame_method", "blur-pad")
        use_split = clip.get("split_screen", SPLIT_SCREEN_ENABLED)
        margin_v = 60
        ratio_key = clip.get("aspect_ratio", "9:16")

        # === VERTICAL CONVERSION (Fixed: removed duplicate call and passed ratio_key) ===
        if method == "crop":
            crop_vertical(cut, vert, ratio_key)
        elif method == "fill":
            fill_vertical(cut, vert, ratio_key)
        else:
            blur_pad(cut, vert, ratio_key)

        disguise_audio = clip.get("audio_disguise", True)

        if add_captions and srt_entries is not None:
            write_sliced_srt(srt_entries, start_sec, end_sec, sliced_srt)

            # Fixed: Added os.path.exists check to prevent FileNotFoundError
            if not os.path.exists(sliced_srt) or os.path.getsize(sliced_srt) == 0:
                if whisper_srt_path and os.path.exists(whisper_srt_path):
                    sliced_srt = whisper_srt_path
                else:
                    add_captions = False

            if add_captions:
                burn_captions(vert, sliced_srt, font_name, color_key, fontsize, 
                             capt, margin_v=margin_v, disguise_audio=disguise_audio)
            else:
                finalize_audio(vert, capt, disguise_audio)
        else:
            finalize_audio(vert, capt, disguise_audio)

        if use_split:
            apply_split_screen(capt, split)
            stage_input = split if os.path.exists(split) else capt
        else:
            stage_input = capt

        if clip.get("loop_hook"):
            add_loop_hook(stage_input, out)
        else:
            os.replace(stage_input, out)

        write_sidecar(clip, out)
        update_db_metadata(
            clip["output"],
            clip.get("caption", ""),
            clip.get("description", ""),
            clip.get("hashtags", [])
        )

        # === CLEANUP ===
        # Fixed: Added whisper_srt_path to cleanup and added safety check for None values
        temp_files = [cut, vert, split, capt, sliced_srt]
        if whisper_srt_path:
            temp_files.append(whisper_srt_path)
            
        for f in temp_files:
            if f and os.path.exists(f):
                os.remove(f)

        return (clip["output"], "ok", None)

    except Exception as e:
        return (clip.get("output", f"clip_{i}"), "failed", str(e))


def main():
    os.makedirs(TEMP_DIR, exist_ok=True)
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    with open(CLIPS_JSON_PATH, encoding="utf-8") as f:
        clips = json.load(f)
    print("Indexing video library...")
    episode_index = build_episode_index()
    print(f"Indexed {len(episode_index)} episode codes across {VIDEO_DIR}")

    if SPLIT_SCREEN_ENABLED and not BRAINROT_DIR.exists():
        print(f"[WARN] BRAINROT_DIR not found ({BRAINROT_DIR}) — split-screen will be skipped.")

    print(f"Processing {len(clips)} clips with {MAX_WORKERS} workers...")

    results = []
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futures = {ex.submit(process_clip, i, c, episode_index): c["output"] for i, c in enumerate(clips)}
        for fut in as_completed(futures):
            name, status, err = fut.result()
            results.append((name, status, err))
            tag = "OK" if status == "ok" else "FAIL"
            print(f"[{tag}] {name}" + (f" — {err}" if err else ""))

    failed = [r for r in results if r[1] == "failed"]
    print(f"\nDone. {len(results) - len(failed)}/{len(results)} succeeded.")
    if failed:
        print("Failed clips:")
        for name, _, err in failed:
            print(f"  - {name}: {err}")

if __name__ == "__main__":
    main()