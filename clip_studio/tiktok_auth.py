"""
TikTok OAuth Login (with PKCE) — one-time script to get an access token.
Run this locally: python oauth_login.py
Opens your browser to TikTok's login/consent screen, catches the redirect,
exchanges the code for an access token, and saves it to config.json.
"""

import http.server
import urllib.parse
import webbrowser
import requests
import json
import os
import hashlib
import base64
import secrets
from pathlib import Path

# ---- Fill these in from your TikTok app dashboard (Credentials tab) ----
CLIENT_KEY = "sbawanm3nus80afi0b"
CLIENT_SECRET = "h0mAwKrHWLF1Dbql6gsoSLVrFR8Dm9wp"
REDIRECT_URI = "http://localhost:8000/callback"
CONFIG_PATH = Path(__file__).with_name("config.json")

AUTH_URL = "https://www.tiktok.com/v2/auth/authorize/"
TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/"
SCOPES = "user.info.basic,video.upload"

auth_code = {}


def generate_pkce_pair():
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode("utf-8")
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode("utf-8")).digest()
    ).rstrip(b"=").decode("utf-8")
    return verifier, challenge


class CallbackHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        if "code" in params:
            auth_code["code"] = params["code"][0]
            self.send_response(200)
            self.send_header("Content-type", "text/html")
            self.end_headers()
            self.wfile.write(b"<h1>Login successful. You can close this tab.</h1>")
        else:
            self.send_response(400)
            self.end_headers()

    def log_message(self, format, *args):
        pass  # silence default logging


def get_auth_code(code_challenge):
    params = {
        "client_key": CLIENT_KEY,
        "response_type": "code",
        "scope": SCOPES,
        "redirect_uri": REDIRECT_URI,
        "state": "clip_studio_state",
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
    }
    url = f"{AUTH_URL}?{urllib.parse.urlencode(params)}"
    print(f"Opening browser for TikTok login:\n{url}\n")
    webbrowser.open(url)

    server = http.server.HTTPServer(("localhost", 8000), CallbackHandler)
    print("Waiting for TikTok redirect on http://localhost:8000/callback ...")
    while "code" not in auth_code:
        server.handle_request()

    return auth_code["code"]


def exchange_code_for_token(code, code_verifier):
    data = {
        "client_key": CLIENT_KEY,
        "client_secret": CLIENT_SECRET,
        "code": code,
        "grant_type": "authorization_code",
        "redirect_uri": REDIRECT_URI,
        "code_verifier": code_verifier,
    }
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    r = requests.post(TOKEN_URL, data=data, headers=headers, timeout=30)
    print("Raw token response:", r.status_code, r.text)
    r.raise_for_status()
    return r.json()


def save_token(token_data):
    config = {}
    if CONFIG_PATH.exists():
        config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))

    config["tiktok_access_token"] = token_data.get("access_token")
    config["TIKTOK_TOKEN"] = token_data.get("access_token")
    config["TIKTOK_REFRESH_TOKEN"] = token_data.get("refresh_token")
    config["TIKTOK_TOKEN_EXPIRES_IN"] = token_data.get("expires_in")

    CONFIG_PATH.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")

    print(f"\nSaved access token to {CONFIG_PATH}")
    print("Access token expires in:", token_data.get("expires_in"), "seconds (~24h)")


if __name__ == "__main__":
    verifier, challenge = generate_pkce_pair()
    code = get_auth_code(challenge)
    print("Got auth code, exchanging for token...")
    token_data = exchange_code_for_token(code, verifier)
    save_token(token_data)
