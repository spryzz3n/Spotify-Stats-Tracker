"""Your settings: one JSON file in the data folder, changed with `python app.py ...`.

A running dashboard notices changes by itself. Environment variables win over the file:
SPOTIFY_CLIENT_ID, DASHBOARD_PASSWORD, SPOTIFY_TRACKER_DIR (the data folder)."""

import hashlib
import hmac
import json
import os
import secrets

DATA_DIR = os.path.abspath(os.path.expanduser(os.environ.get("SPOTIFY_TRACKER_DIR") or "~/.spotify_tracker"))
FILE = os.path.join(DATA_DIR, "settings.json")
ROUNDS = 200_000


def private_write(path, data):
    """Save JSON so that only you can read it, and swap it in whole."""
    os.makedirs(DATA_DIR, mode=0o700, exist_ok=True)
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


def load():
    try:
        with open(FILE, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def save(**changes):
    """Change some settings; None removes one."""
    private_write(FILE, {k: v for k, v in {**load(), **changes}.items() if v is not None})


def stamp():
    """Changes whenever the settings do."""
    try:
        return os.stat(FILE).st_mtime_ns
    except FileNotFoundError:
        return 0


def client_id():
    return os.environ.get("SPOTIFY_CLIENT_ID") or load().get("client_id", "")


def hidden_artists():
    return {name.lower() for name in load().get("hidden_artists", [])}


# ---- the website's password: only a salted hash is stored

def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    raw = password.encode("utf-8", "surrogatepass")
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", raw, bytes.fromhex(salt), ROUNDS).hex()


def password_matches(password, stored):
    return hmac.compare_digest(hash_password(password, stored.split("$")[0]), stored)


_from_env = hash_password(os.environ["DASHBOARD_PASSWORD"]) if os.environ.get("DASHBOARD_PASSWORD") else None


def password_hash():
    return _from_env or load().get("password")
