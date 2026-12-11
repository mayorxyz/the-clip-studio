"""
Background thread that watches the clip folder for filesystem events
and auto-syncs videos to the DB instantly — no polling loop needed.
Started automatically when app.py runs.
"""

import threading
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
import scan_folder

class ClipFolderHandler(FileSystemEventHandler):
    """
    Triggers only when the OS reports a real change in the folder.
    """

    def on_created(self, event):
        if not event.is_directory:
            print(f"[folder_watcher] New file detected: {event.src_path}")
            scan_folder.scan_folder()

    def on_deleted(self, event):
        if not event.is_directory:
            print(f"[folder_watcher] File deleted: {event.src_path}")
            scan_folder.scan_folder()

    def on_modified(self, event):
        if not event.is_directory:
            # Catches file renames or metadata changes
            print(f"[folder_watcher] File modified: {event.src_path}")
            scan_folder.scan_folder()

_observer = None

def start_watching():
    global _observer
    
    # Prevent starting multiple observers if called twice
    if _observer is not None and _observer.is_alive():
        return

    # --- ADDED: one-time initial scan of existing files ---
    scan_folder.scan_folder()
    # ------------------------------------------------------

    event_handler = ClipFolderHandler()
    _observer = Observer()
    
    # Watch the folder defined in your scan_folder module
    _observer.schedule(event_handler, path=scan_folder.CLIP_FOLDER, recursive=False)
    _observer.start()
    
    print(f"[folder_watcher] Event-driven watching started on: {scan_folder.CLIP_FOLDER}")

def stop_watching():
    global _observer
    if _observer is not None:
        _observer.stop()
        _observer.join()
        _observer = None
        print("[folder_watcher] Watching stopped.")