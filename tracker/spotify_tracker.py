"""Talks to Spotify and keeps every play in a SQLite database. The commands are in app.py.

Files in the data folder (~/.spotify_tracker, or SPOTIFY_TRACKER_DIR):
    token.json      your Spotify login; treat it like a password
    plays.db        your plays
    settings.json   see settings.py
"""

import base64
import contextlib
import csv
import functools
import hashlib
import html
import http.server
import json
import os
import secrets
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
import zipfile
from datetime import datetime, timezone

from . import settings
from .settings import DATA_DIR

try:
    import fcntl  # Linux/macOS
except ImportError:
    fcntl = None  # Windows: only the in-process lock applies

# ---------------------------------------------------------------- config ----

REDIRECT_URI = os.environ.get("SPOTIFY_REDIRECT_URI", "http://127.0.0.1:8888/callback")
SCOPES = "user-read-recently-played user-read-currently-playing"

TOKEN_FILE = os.path.join(DATA_DIR, "token.json")
DB_FILE = os.path.join(DATA_DIR, "plays.db")

AUTH_URL = "https://accounts.spotify.com/authorize"
TOKEN_URL = "https://accounts.spotify.com/api/token"
API = "https://api.spotify.com/v1"

# Plays from the export and the API for the same song within this many
# seconds of each other are treated as the same play.
DEDUP_WINDOW_S = 90


def log(msg):
    print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}", flush=True)


def die(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------- HTTP ------

def http_json(method, url, data=None, headers=None):
    """Small urllib wrapper. Returns (status, parsed_json_or_None, headers)."""
    body = None
    headers = dict(headers or {})
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None), r.headers
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            parsed = json.loads(raw) if raw else None
        except ValueError:
            parsed = {"raw": raw.decode(errors="replace")}
        return e.code, parsed, e.headers


# ---------------------------------------------------------------- tokens ----

_token_lock = threading.Lock()


def need_client_id():
    return settings.client_id() or die("no Spotify API key yet. Run:  python app.py setup")


@contextlib.contextmanager
def token_lock():
    """Only one thread/process may refresh at a time. The timer and the
    dashboard share token.json, and Spotify can rotate the refresh token, so two
    refreshes at once could leave a dead token behind."""
    with _token_lock:
        os.makedirs(DATA_DIR, mode=0o700, exist_ok=True)
        with open(os.path.join(DATA_DIR, "token.lock"), "w") as f:
            if fcntl:
                fcntl.flock(f, fcntl.LOCK_EX)  # released when the file closes
            yield


def save_token(tok):
    tok["obtained_at"] = int(time.time())
    settings.private_write(TOKEN_FILE, tok)


def load_token():
    if not os.path.exists(TOKEN_FILE):
        die("not logged in. Run:  python app.py login")
    with open(TOKEN_FILE) as f:
        return json.load(f)


def get_access_token():
    """Return a valid access token, refreshing it if it has expired."""
    client = need_client_id()
    with token_lock():
        tok = load_token()
        if time.time() < tok["obtained_at"] + tok.get("expires_in", 3600) - 60:
            return tok["access_token"]
        status, data, _ = http_json("POST", TOKEN_URL, {
            "grant_type": "refresh_token",
            "refresh_token": tok["refresh_token"],
            "client_id": client,
        })
        if status != 200:
            die(f"token refresh failed ({status}): {data}. Run:  python app.py login")
        # Spotify may rotate the refresh token; keep the old one if it doesn't.
        data.setdefault("refresh_token", tok["refresh_token"])
        save_token(data)
        return data["access_token"]


def headless():
    return sys.platform.startswith("linux") and not os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY")


def read_answer(address, state):
    """What Spotify put in the address it sends you back to: {"code"} or {"error"}."""
    q = urllib.parse.parse_qs(urllib.parse.urlparse(address).query)
    if q.get("state", [""])[0] != state:
        return {"error": "that answer belongs to another login. Try again."}
    if "code" in q:
        return {"code": q["code"][0]}
    return {"error": "Spotify said: " + q.get("error", ["nothing"])[0]}


def wait_for_answer(url, state):
    """Open the browser and catch the address Spotify sends it back to."""
    parsed, result = urllib.parse.urlparse(REDIRECT_URI), {}

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if urllib.parse.urlparse(self.path).path != parsed.path:
                return self.send_error(404)
            result.update(read_answer(self.path, state))
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            msg = "Login failed: " + result["error"] if "error" in result else "Logged in. You can close this tab."
            self.wfile.write(f"<h3>{html.escape(msg)}</h3>".encode())

        def log_message(self, *a):
            pass

    try:
        server = http.server.HTTPServer((parsed.hostname, parsed.port or 80), Handler)
    except OSError as e:
        die(f"port {parsed.port} is in use ({e.strerror}). Close the program that uses it, or run:  python app.py login --paste")
    print("Opening your browser to log in to Spotify. If nothing opens, visit:\n\n" + url + "\n")
    webbrowser.open(url)
    server.timeout, end = 1, time.time() + 300
    while not result and time.time() < end:
        server.handle_request()
    server.server_close()
    return result or {"error": "timed out waiting for the login"}


def paste_answer(url, state):
    """For servers: the browser is on another computer, so the address is copied by hand."""
    print("1. Open this address in the browser on your own computer and log in:\n\n" + url + "\n")
    print(f"2. You end up on a page that can't load, at {REDIRECT_URI}?code=...\n   That's expected. Copy its whole address.\n")
    try:
        return read_answer(input("3. Paste the address here: ").strip(), state)
    except EOFError:
        die("this command asks questions, so run it in a terminal")


def cmd_auth(args):
    """One-time login using Authorization Code + PKCE (no client secret)."""
    client = need_client_id()
    verifier = secrets.token_urlsafe(64)[:128]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(16)  # protects the callback against CSRF

    url = AUTH_URL + "?" + urllib.parse.urlencode({
        "client_id": client,
        "response_type": "code",
        "redirect_uri": REDIRECT_URI,
        "scope": SCOPES,
        "state": state,
        "code_challenge_method": "S256",
        "code_challenge": challenge,
    })

    result = paste_answer(url, state) if args.paste or headless() else wait_for_answer(url, state)
    if "code" not in result:
        die(result["error"])

    status, data, _ = http_json("POST", TOKEN_URL, {
        "grant_type": "authorization_code",
        "code": result["code"],
        "redirect_uri": REDIRECT_URI,
        "client_id": client,
        "code_verifier": verifier,
    })
    if status != 200:
        die(f"token exchange failed ({status}): {data}")
    save_token(data)
    log("logged in to Spotify")


def api_get(path, params=None):
    url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
    for attempt in range(4):
        status, data, headers = http_json("GET", url, headers={"Authorization": "Bearer " + get_access_token()})
        if status == 429:  # rate limited: wait as long as Spotify asks
            wait = int(headers.get("Retry-After", "5")) + 1
            log(f"rate limited, waiting {wait}s")
            time.sleep(wait)
            continue
        if status >= 500:
            time.sleep(2 ** attempt)
            continue
        return status, data
    return status, data


# ---------------------------------------------------------------- database --

SCHEMA = """
CREATE TABLE IF NOT EXISTS plays (
    id            INTEGER PRIMARY KEY,
    ts            TEXT NOT NULL,      -- UTC, ISO 8601, when the play ended
    source        TEXT NOT NULL,      -- 'export' or 'api'
    kind          TEXT NOT NULL,      -- 'track', 'episode', 'audiobook', 'other'
    uri           TEXT,
    name          TEXT,
    artist        TEXT,               -- artist, or show name for podcasts
    album         TEXT,
    ms_played     INTEGER,            -- export only (API doesn't give it)
    duration_ms   INTEGER,            -- API only
    context_uri   TEXT,               -- API only: playlist/album it came from
    platform      TEXT,
    conn_country  TEXT,
    ip_addr       TEXT,               -- always empty: your IP addresses are not kept
    reason_start  TEXT,
    reason_end    TEXT,
    shuffle       INTEGER,
    skipped       INTEGER,
    offline       INTEGER,
    incognito     INTEGER,
    raw           TEXT,               -- API only: original JSON record
    UNIQUE (ts, uri)
);
CREATE INDEX IF NOT EXISTS idx_plays_ts  ON plays(ts);
CREATE INDEX IF NOT EXISTS idx_plays_uri ON plays(uri, ts);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
"""


def db():
    os.makedirs(DATA_DIR, mode=0o700, exist_ok=True)
    con = sqlite3.connect(DB_FILE, timeout=30)
    con.executescript(SCHEMA)
    return con


def with_db(fn):
    """Hand fn an open database and always close it. Without a commit nothing is saved."""
    @functools.wraps(fn)
    def run(arg=None):
        with contextlib.closing(db()) as con:
            return fn(con, arg)
    return run


def norm_ts(s):
    """Normalise any ISO timestamp to 'YYYY-MM-DDTHH:MM:SSZ' in UTC."""
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def is_duplicate(con, ts, uri, source):
    """A play from the *other* source for the same song within DEDUP_WINDOW_S
    seconds is the same play (export and API timestamps differ slightly).
    Plays from the same source are only matched exactly, so real repeats stay."""
    if not uri:
        return False
    row = con.execute(
        "SELECT 1 FROM plays WHERE uri = ? AND source != ? "
        "AND abs(strftime('%s', ts) - strftime('%s', ?)) <= ? LIMIT 1",
        (uri, source, ts, DEDUP_WINDOW_S),
    ).fetchone()
    return row is not None


def insert(con, rec):
    if rec["source"] == "export" and rec["uri"]:
        # The export has more detail (ms_played, skips, device), so it replaces
        # any API copy of the same play saved earlier.
        con.execute(
            "DELETE FROM plays WHERE source = 'api' AND uri = ? "
            "AND abs(strftime('%s', ts) - strftime('%s', ?)) <= ?",
            (rec["uri"], rec["ts"], DEDUP_WINDOW_S),
        )
    elif is_duplicate(con, rec["ts"], rec["uri"], rec["source"]):
        return
    cols = ",".join(rec)
    con.execute(f"INSERT OR IGNORE INTO plays ({cols}) VALUES ({','.join('?' * len(rec))})", list(rec.values()))


# ---------------------------------------------------------------- commands --

@with_db
def cmd_fetch(con, _args):
    row = con.execute("SELECT value FROM meta WHERE key = 'last_played_at_ms'").fetchone()
    params = {"limit": 50}
    if row:
        params["after"] = row[0]  # only plays newer than the last one we saved

    status, data = api_get("/me/player/recently-played", params)
    if status != 200:
        die(f"recently-played failed ({status}): {data}")

    items = data.get("items", [])
    added, newest = 0, int(row[0]) if row else 0
    before = con.total_changes
    for it in items:
        t = it["track"]
        ts = norm_ts(it["played_at"])
        rec = {
            "ts": ts,
            "source": "api",
            "kind": "track" if t.get("type") == "track" else (t.get("type") or "other"),
            "uri": t.get("uri"),
            "name": t.get("name"),
            "artist": ", ".join(a["name"] for a in t.get("artists", [])),
            "album": (t.get("album") or {}).get("name"),
            "duration_ms": t.get("duration_ms"),
            "context_uri": (it.get("context") or {}).get("uri"),
            "raw": json.dumps(it, separators=(",", ":")),
        }
        insert(con, rec)
        played_ms = int(datetime.fromisoformat(it["played_at"].replace("Z", "+00:00")).timestamp() * 1000)
        newest = max(newest, played_ms)
    added = con.total_changes - before
    if newest:
        con.execute("INSERT OR REPLACE INTO meta VALUES ('last_played_at_ms', ?)", (str(newest),))
    con.commit()

    if len(items) == 50 and row:
        log("warning: got the maximum 50 plays - some may have been missed. Fetch more often.")
    log(f"fetched {len(items)} plays, {added} new. Total stored: {con.execute('SELECT count(*) FROM plays').fetchone()[0]}")


def history_files(path):
    """(name, bytes) of every history file in a ZIP, a folder (and its subfolders) or one JSON file."""
    wanted = lambda name: os.path.basename(name).startswith(("Streaming_History_", "endsong_")) and name.endswith(".json")
    short = False
    if os.path.isdir(path):
        for folder, _, names in sorted(os.walk(path)):
            for name in sorted(names):
                short |= name.startswith("StreamingHistory")
                if wanted(name):
                    with open(os.path.join(folder, name), "rb") as f:
                        yield name, f.read()
    elif zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            for name in sorted(z.namelist()):
                short |= os.path.basename(name).startswith("StreamingHistory")
                if wanted(name):
                    yield os.path.basename(name), z.read(name)
    elif os.path.isfile(path) and wanted(path):
        with open(path, "rb") as f:
            yield os.path.basename(path), f.read()
    elif not os.path.exists(path):
        die(f"there is no file or folder {path}")
    if short:
        log('note: StreamingHistory files are from the short "Account data" download and can\'t be used. '
            'Ask Spotify for the "Extended streaming history".')


@with_db
def import_history(con, path):
    total = files = 0
    count = lambda: con.execute("SELECT count(*) FROM plays WHERE source = 'export'").fetchone()[0]
    before = count()
    for name, raw in history_files(path):
        try:
            records = json.loads(raw.decode("utf-8-sig"))
            for r in records:
                add_export(con, r)
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            die(f"{name} isn't a Spotify history file ({e!r}). Nothing was imported.")
        files, total = files + 1, total + len(records)
        log(f"read {name}")
    if not files:
        die(f"found no Streaming_History_*.json files in {path}")
    con.commit()
    log(f"imported {count() - before:,} new plays out of {total:,}")


def add_export(con, r):
    if r.get("spotify_track_uri"):
        kind, uri = "track", r["spotify_track_uri"]
        name, artist, album = r.get("master_metadata_track_name"), r.get("master_metadata_album_artist_name"), r.get("master_metadata_album_album_name")
    elif r.get("spotify_episode_uri"):
        kind, uri = "episode", r["spotify_episode_uri"]
        name, artist, album = r.get("episode_name"), r.get("episode_show_name"), None
    elif r.get("audiobook_uri"):
        kind, uri = "audiobook", r.get("audiobook_chapter_uri") or r["audiobook_uri"]
        name, artist, album = r.get("audiobook_chapter_title"), r.get("audiobook_title"), None
    else:
        return  # Spotify doesn't say what it was
    flag = lambda v: None if v is None else int(bool(v))
    insert(con, {
        "ts": norm_ts(r["ts"]), "source": "export", "kind": kind, "uri": uri, "name": name, "artist": artist, "album": album,
        "ms_played": r.get("ms_played"), "platform": r.get("platform"), "conn_country": r.get("conn_country"),
        "reason_start": r.get("reason_start"), "reason_end": r.get("reason_end"), "shuffle": flag(r.get("shuffle")),
        "skipped": flag(r.get("skipped")), "offline": flag(r.get("offline")), "incognito": flag(r.get("incognito_mode")),
    })


def cmd_now(_args):
    status, data = api_get("/me/player/currently-playing")
    if status == 204 or not data or not data.get("item"):
        print("Nothing playing right now.")
        return
    if status != 200:
        die(f"currently-playing failed ({status}): {data}")
    it = data["item"]
    who = ", ".join(a["name"] for a in it.get("artists", [])) or (it.get("show") or {}).get("name", "")
    pos, dur = data.get("progress_ms", 0) // 1000, it.get("duration_ms", 0) // 1000
    state = "playing" if data.get("is_playing") else "paused"
    print(f"{it['name']} - {who}  [{pos // 60}:{pos % 60:02d} / {dur // 60}:{dur % 60:02d}, {state}]")


@with_db
def cmd_stats(con, _args):
    n, first, last = con.execute("SELECT count(*), min(ts), max(ts) FROM plays").fetchone()
    if not n:
        print("No plays stored yet.")
        return
    print(f"Plays stored: {n:,}   ({first}  ->  {last})")
    for src, c in con.execute("SELECT source, count(*) FROM plays GROUP BY source"):
        print(f"  from {src}: {c:,}")
    # API rows have no ms_played; use track duration as an estimate for them.
    hours = con.execute("SELECT sum(coalesce(ms_played, duration_ms, 0)) / 3600000.0 FROM plays").fetchone()[0]
    print(f"Approx. hours: {hours:,.1f}")
    print("\nTop artists (plays):")
    for a, c in con.execute("SELECT artist, count(*) c FROM plays WHERE kind='track' GROUP BY artist ORDER BY c DESC LIMIT 10"):
        print(f"  {c:5}  {a}")
    print("\nLast 5 plays:")
    for ts, name, artist in con.execute("SELECT ts, name, artist FROM plays ORDER BY ts DESC LIMIT 5"):
        print(f"  {ts}  {name} - {artist}")


@with_db
def cmd_export(con, args):
    cur = con.execute("SELECT * FROM plays ORDER BY ts")
    cols = [d[0] for d in cur.description if d[0] != "raw"]
    with open(args.out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for row in cur:
            w.writerow(row[:-1])  # drop raw JSON (last column)
    log(f"wrote {args.out}")
