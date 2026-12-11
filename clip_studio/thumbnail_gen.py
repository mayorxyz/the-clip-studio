import os
import subprocess
from db import get_conn
from config_loader import VIDEO_OUTPUT_DIR


THUMB_DIR = os.path.join(os.path.dirname(__file__), "static", "thumbnails")
os.makedirs(THUMB_DIR, exist_ok=True)


def _thumb_path(output_file: str) -> str:
	name = os.path.splitext(os.path.basename(output_file))[0] + ".jpg"
	return os.path.join(THUMB_DIR, name)


def _ensure_thumbnail(video_path: str, thumb_path: str) -> bool:
	if os.path.exists(thumb_path):
		return True
	if not os.path.exists(video_path):
		return False
	# extract a frame at 0.5s (or 1s if shorter)
	cmd = [
		"ffmpeg",
		"-y",
		"-ss",
		"0.5",
		"-i",
		video_path,
		"-frames:v",
		"1",
		"-q:v",
		"2",
		thumb_path,
	]
	try:
		subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
		return os.path.exists(thumb_path)
	except Exception:
		return False


def generate_missing():
	"""Generate thumbnails for clips that lack them.

	Returns (generated_count, failed_count)
	"""
	conn = get_conn()
	rows = conn.execute("SELECT id, output_file FROM clips").fetchall()
	conn.close()

	generated = 0
	failed = 0

	for r in rows:
		out = r["output_file"]
		video_path = os.path.join(VIDEO_OUTPUT_DIR, out)
		thumb = _thumb_path(out)
		ok = _ensure_thumbnail(video_path, thumb)
		if ok:
			generated += 1
		else:
			failed += 1

	return generated, failed


if __name__ == "__main__":
	g, f = generate_missing()
	print(f"generated={g}, failed={f}")
