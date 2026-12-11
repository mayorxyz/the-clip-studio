# Clip Studio

## 1. Overview

Clip Studio is a local clip-generation and review pipeline that reads a batch of clip definitions from `data/clips.json`, resolves source videos from a configured media library, slices and re-encodes them with FFmpeg, writes finished clips to an output directory, and stores clip metadata in a local SQLite database. A Flask dashboard exposes review, approval, retry, thumbnail-generation, and TikTok draft-upload workflows, allowing the operator to inspect the generated clips and push approved ones to TikTok.

## 2. Prerequisites

- Python 3.10 or newer; Python 3.11 is the most compatible version for this repository.
- FFmpeg must be installed and available on your PATH.
  - Windows: install FFmpeg from https://www.ffmpeg.org/download.html or via winget:

    ```powershell
    winget install Gyan.Dev.FFmpeg
    ```

  - After installation, confirm the binaries are on PATH:

    ```powershell
    ffmpeg -version
    ffprobe -version
    ```

  - If they are not found, add the FFmpeg `bin` folder such as `C:\Program Files\ffmpeg\bin` to your system PATH.
- Node.js and npm are required only for the dashboard frontend build step.
- Flask, `requests`, `flask-cors`, and `watchdog` are Python dependencies listed in `requirements.txt`.
- The project expects a configured source video folder, subtitles folder, clip output folder, and optionally a brainrot/filler video folder.

## 3. Installation

Use these commands in order from the repository root.

```powershell
# 1) clone/download the repository
# git clone <repo-url>
# cd clip_studio

# 2) optional but recommended virtual environment
python -m venv .venv
.\.venv\Scripts\activate

# 3) install Python dependencies
pip install -r requirements.txt

# 4) install dashboard frontend dependencies and build the production bundle
cd dashboard
npm install
npm run build
cd ..

# 5) prepare config and folders
# Edit config.json and set the paths before running the pipeline.
# Ensure the output directories exist or the scripts can create them.
```

### Additional setup

- Copy or edit `config.json` so the following paths are correct:
  - `clips_json_path`
  - `video_output_dir`
  - `source_video_dir`
  - `pipeline_script`
  - `tiktok_access_token` if you want TikTok upload support
- Make sure `data/clips.json` exists and is populated.
- Make sure FFmpeg is on PATH before running any script that invokes `ffmpeg` or `ffprobe`.
- If you want the dashboard to serve the built frontend, it expects `dashboard/dist/client` to exist.

## 4. Project Structure

```text
clip_studio/
├── app.py                      # Flask entry point; serves the built dashboard and API on port 5000.
├── config_loader.py            # Loads config.json into runtime constants.
├── config.json                 # Runtime config with clip JSON path, output folder, source media dir, pipeline script.
├── db.py                       # SQLite DB setup and clip deduplication helpers.
├── folder_watcher.py           # File system watcher that auto-scans the clip folder for new media.
├── import_batch.py             # Imports clips.json into the SQLite database.
├── pipeline.py                 # Main video-processing pipeline entry point.
├── pipeline_runner.py          # Starts the pipeline subprocess and tracks its progress.
├── routes.py                   # Flask API endpoints for importing, reviewing, approving, and uploading clips.
├── run_paste.py                # Manual paste-based workflow that imports a pasted JSON list and then runs the pipeline.
├── scan_folder.py              # Scans a folder of finished clips and records them in the DB.
├── thumbnail_gen.py            # Generates missing thumbnails from completed output videos.
├── tiktok_auth.py              # One-time TikTok PKCE OAuth script that writes a token back to config.json.
├── upload_drafts.py            # Uploads approved clips to TikTok drafts through the API.
├── requirements.txt            # Python runtime dependencies for the backend scripts.
├── README.md                   # This project guide.
├── data/
│   ├── clips.json              # Batch/clip-definition schema used by the pipeline.
│   └── clips.db                # Local SQLite DB created by the dashboard and import logic.
├── dashboard/                  # React + TanStack dashboard frontend.
│   ├── dist/                   # Built frontend assets consumed by app.py.
│   ├── package.json            # Frontend package metadata and build/dev scripts.
│   └── src/                    # Dashboard source code and route definitions.
├── output/                     # Repository output folder placeholder; generated clips are typically written elsewhere via config.json.
├── scripts/
│   ├── pipeline.py             # Duplicate/legacy pipeline implementation; not the runtime entry point used by config.json.
│   └── run_batch.py            # Older manual batch script that processes clips.json in a simpler workflow.
├── static/
│   ├── css/                    # Static CSS assets used by the app.
│   ├── js/                     # Static JS assets used by the app.
│   └── thumbnails/             # Generated thumbnail image cache.
├── templates/                  # Flask templates for the older/static web UI.
└── backups/                    # Timestamped backups of the SQLite DB.

Notes:
- `input/` and `temp/` are not present in this checked-in workspace snapshot.
- The repo does not commit video files; media lives outside the repository.
```

## 5. Configuration

The code reads its runtime configuration from `config.json` through `config_loader.py`.

### Required config values

- `clips_json_path`: path to the clip batch file. The code expects this to point to `data/clips.json`.
- `video_output_dir`: directory where finished MP4 clips are written.
- `source_video_dir`: root folder that the pipeline recursively scans for source episodes.
- `pipeline_script`: absolute path to the Python pipeline script (`pipeline.py` in the repository root).
- `tiktok_access_token`: optional bearer token used by `upload_drafts.py`.

### Hardcoded runtime constants that may need editing

These values are currently hardcoded in the pipeline scripts and are Windows-specific in the current repo snapshot:

- `SRT_DIR` in `pipeline.py` and `scripts/pipeline.py`
- `VIDEO_DIR` in `pipeline.py` and `scripts/pipeline.py`
- `OUTPUT_DIR` in `pipeline.py` and `scripts/run_batch.py`
- `TEMP_DIR` in `pipeline.py` and `scripts/run_batch.py`
- `BRAINROT_DIR` in `pipeline.py` and `scripts/pipeline.py`

These paths should be updated before running on a different machine.

### Environment variables / secrets

- The repository does not use a `.env` loader in the Python side by default.
- `tiktok_access_token` is read from `config.json` and is used by `upload_drafts.py`.
- `tiktok_auth.py` writes TikTok OAuth values back into `config.json`.

## 6. How to Run

### `pipeline.py`

What it does:
- Reads `data/clips.json`.
- Resolves an episode source file using episode codes or a direct `input` filename.
- Cuts clips with FFmpeg, optionally adds split-screen filler, optionally burns SRT subtitles, and writes sidecar JSON metadata.
- Uses a `ProcessPoolExecutor` to process multiple clips in parallel.

Run command:

```powershell
python pipeline.py
```

Expected input:
- `data/clips.json` containing one or more clip definition objects.

Expected output:
- Finished MP4 files written to `video_output_dir` from `config.json`.
- Sidecar `.json` metadata files next to each rendered clip.
- Temporary files under `TEMP_DIR` and cleaned up during processing.

### `run_batch.py`

What it does:
- Older/manual batch script. Reads `../data/clips.json`, cuts every clip, turns the result vertical, applies audio normalization or captions, and writes metadata sidecars.
- This version is simpler than the main `pipeline.py` and is tied to hardcoded local paths.

When to use it instead of `pipeline.py`:
- Use it only if you specifically want the older batch implementation in `scripts/run_batch.py`.
- The main runtime path for the dashboard is the root `pipeline.py` and `pipeline_runner.py`.

Run command:

```powershell
cd scripts
python run_batch.py
```

### Dashboard

What it does:
- Serves the Flask backend and the built dashboard UI.
- Exposes API routes for:
  - scanning a folder to import finished clips into the DB
  - starting the pipeline
  - polling pipeline progress
  - generating missing thumbnails
  - approving/rejecting clips and changing status
  - uploading approved clips to TikTok drafts

Run command:

```powershell
python app.py
```

URL / port:
- The Flask app binds to `http://localhost:5000`.
- The frontend is served from the built `dashboard/dist/client` bundle.

Actions performed from the UI:
- Review clips and edit `caption`, `description`, and `hashtags`.
- Change clip status among `pending`, `approved`, `drafted`, `posted`, `failed`, and `rejected`.
- Run the pipeline from the dashboard.
- Import new batches from `clips.json`.
- Generate thumbnails.
- Upload approved clips to TikTok drafts.

### Other scripts found

- `scan_folder.py`: scans a clip folder and imports new videos into the database without requiring a `clips.json` entry.
  - Run with:

    ```powershell
    python scan_folder.py
    ```

- `run_paste.py`: imports pasted clip JSON from `clips_paste.json` (or the path defined in the script) and then runs the pipeline.
  - Run with:

    ```powershell
    python run_paste.py
    ```

- `tiktok_auth.py`: one-time local OAuth helper that opens a browser, performs a TikTok PKCE login, and writes the token into `config.json`.
  - Run with:

    ```powershell
    python tiktok_auth.py
    ```

- `thumbnail_gen.py`: generates missing thumbnails for clips already tracked in the DB.
  - Run with:

    ```powershell
    python thumbnail_gen.py
    ```

- `import_batch.py`: imports `data/clips.json` into the SQLite DB, skipping duplicates.
  - Run with:

    ```powershell
    python import_batch.py
    ```

- `folder_watcher.py`: background watcher that auto-syncs the clip folder into the DB when files change.
  - Started automatically when `app.py` runs.

Need clarification:
- `scripts/pipeline.py` appears to be a duplicate copy of the main pipeline implementation. The runtime config currently points at the root `pipeline.py`, so the root script is the authoritative entry point.

## 7. `clips.json` Schema

The repository’s sample `data/clips.json` is a JSON array of clip objects. Every object in the array is a clip definition.

### Common fields

- `input` (`string`, required): the source file name or episode token used by the pipeline to resolve the input video.
- `start` (`string`, required): clip start timestamp in `HH:MM:SS.mmm` format.
- `end` (`string`, required): clip end timestamp in `HH:MM:SS.mmm` format.
- `output` (`string`, required): final output filename to write into the configured video output directory.
- `srt` (`string`, optional): subtitle filename relative to `SRT_DIR`.
- `frame_method` (`string`, optional): one of `blur-pad`, `crop`, or `fill`. Default behavior is `blur-pad`.
- `bucket` (`string`, optional): classification bucket used for caption style selection.
- `caption` (`string`, optional): caption text or display metadata.
- `description` (`string`, optional): longer descriptive text used for posting metadata.
- `hashtags` (`array<string>`, optional): hashtags associated with the clip.

### Optional/advanced fields

- `episode` (`string`, optional): a human-readable episode field commonly stored in SQLite and imported by the dashboard.
- `show` (`string`, optional): show-name hint used to disambiguate multiple video candidates during input resolution.
- `segments` (`array<object>`, optional): multi-segment storyline workflow. Each segment must provide its own `start`, `end`, and optional `srt` values.
- `split_screen` (`boolean`, optional): override for whether the pipeline should blend in split-screen filler video.
- `audio_disguise` (`boolean`, optional): whether to apply audio transformation before export.
- `loop_hook` (`boolean`, optional): whether to add a short preview loop hook to the final video.

### Example shape

```json
[
  {
    "input": "American_Dad!_480P_S01_E13.mp4",
    "start": "00:06:53.875",
    "end": "00:08:11.858",
    "output": "americandad_s01e13_worst_place_in_the_world_song.mp4",
    "srt": "American_Dad!_S01_E13.srt",
    "frame_method": "blur-pad",
    "bucket": "general",
    "caption": "none",
    "description": "Clip description text",
    "hashtags": ["#tag1", "#tag2"]
  }
]
```

## 8. Troubleshooting

### FFmpeg is not on PATH

Symptoms:
- `ffmpeg: command not found`
- `ffprobe: command not found`

Fix:
- Install FFmpeg.
- Add the FFmpeg `bin` directory to your system PATH.
- Re-open the terminal and confirm with `ffmpeg -version` and `ffprobe -version`.

### Missing subtitles (`SRT_DIR` / `srt` file)

Symptoms:
- The clip still processes, but subtitle burn-in is skipped or the file is not found.

Fix:
- Ensure the subtitle file exists at the path resolved by `pipeline.py`.
- Verify that `clip["srt"]` matches an actual subtitle file present under `SRT_DIR`.

### Wrong source video resolved

Symptoms:
- `FileNotFoundError` saying the episode code cannot be resolved.
- `ValueError` about multiple matching videos.

Fix:
- Make sure `input` resolves to a filename in your source directory, or provide a more specific `show` hint.
- Confirm `source_video_dir` and the `VIDEO_DIR` path are correct.

### Dashboard cannot reach backend

Symptoms:
- The dashboard loads but API calls fail with a connection error.

Fix:
- Start the backend with `python app.py`.
- Verify that the Flask server is reachable on `http://localhost:5000`.
- Ensure `dashboard/dist/client` has been built with `npm run build`.

### TikTok upload fails

Symptoms:
- The status remains `approved` or upload returns an error.

Fix:
- Confirm `tiktok_access_token` is present in `config.json`.
- Re-run `python tiktok_auth.py` if the token is expired or missing.
- Check the TikTok API response reported by `upload_drafts.py`.

## 9. Notes

- This repository is a private/local automation project and intentionally does not commit source video files or final media output.
- The `.gitignore` file excludes generated artifacts such as `output/`, `backups/`, `static/thumbnails/`, `.env`, `.venv/`, and `node_modules/`.
- The checked-in repository keeps configuration and metadata, but the real video library and final rendered clips are expected to live on the local machine or another external media location.
- No video binaries are included in the Git repository snapshot.
