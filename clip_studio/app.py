from flask import Flask, send_from_directory
from db import init_db
from routes import api
from config_loader import VIDEO_OUTPUT_DIR
from flask_cors import CORS
import os

DIST_DIR = os.path.join(os.path.dirname(__file__), "dashboard", "dist", "client")

app = Flask(__name__)
CORS(app)
app.register_blueprint(api)

# Ensure DB exists on process start
init_db()


@app.route("/")
def index():
    return send_from_directory(DIST_DIR, "index.html")


@app.route("/<path:path>")
def static_proxy(path):
    # Serve static files (JS/CSS) if they exist, otherwise fallback to index.html for React Router
    if path and os.path.exists(os.path.join(DIST_DIR, path)):
        return send_from_directory(DIST_DIR, path)
    return send_from_directory(DIST_DIR, "index.html")


@app.route("/video/<path:filename>")
def serve_video(filename):
    return send_from_directory(VIDEO_OUTPUT_DIR, filename)


@app.route("/input-video/<path:filename>")
def serve_input_video(filename):
    from config_loader import load_config
    cfg = load_config()
    return send_from_directory(cfg["video_input_dir"], filename)


@app.route("/thumbnail/<path:filename>")
def serve_thumbnail(filename):
    return send_from_directory(os.path.join(os.path.dirname(__file__), "static", "thumbnails"), filename)


if __name__ == "__main__":
    # Import here to ensure it only runs when the script is executed directly
    from folder_watcher import start_watching
    
    # Start the folder watcher in a background thread
    start_watching()
    
    # use_reloader=False prevents the background watcher from spawning twice during development
    app.run(debug=True, port=5000, use_reloader=False)