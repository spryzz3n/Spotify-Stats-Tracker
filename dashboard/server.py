"""The web server: static files from web/ and a small JSON API."""

import json
import os
import pathlib
import re
import urllib.parse
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from tracker import settings
from tracker import spotify_tracker as tracker

from .auth import COOKIE, SESSION_S, door, visitor
from .config import RANGE_IDS, WEB_DIR
from .songs import DEFAULT, SOUNDS, player, song
from .stats import Stats

TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml"}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com; img-src 'self' https: data:; connect-src 'self'; media-src 'self' https://audio-ssl.itunes.apple.com; base-uri 'none'; "
       "form-action 'none'; frame-ancestors 'none'")

# All a visitor can load before logging in. None of it holds listening data.
PUBLIC = {"/icon.svg", "/css/base.css", "/css/login.css", "/css/music.css", "/music/login", "/js/login.js", "/js/music.js", "/js/doorman.js", "/js/remarks.js",
          "/js/ui/dom.js", "/js/ui/motion.js"}


class Handler(BaseHTTPRequestHandler):
    source = stats = None
    timeout = 30

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if door.locked and url.path not in PUBLIC and not door.knows(self.token()):
            if url.path == "/":
                return self.static("/login.html")
            return self.reply(b'{"error":"log in first"}', status=401)
        q = dict(urllib.parse.parse_qsl(url.query))
        try:
            if url.path == "/api/now":
                out = {**self.source.now(), "version": self.source.version(), "login": door.locked}
                self.reply(json.dumps(out).encode())
            elif url.path in ("/api/stats", "/api/period"):
                rng = q.get("range") if q.get("range") in RANGE_IDS else "m0"
                off = q.get("offset", "0")
                off = int(off) if off.lstrip("-").isdigit() else 0
                who = (rng, q.get("tz", "")[:64], off)
                if url.path == "/api/stats":
                    return self.reply(self.stats.get(*who))
                try:
                    day = date.fromisoformat(q.get("day", ""))
                except ValueError:
                    return self.reply(b'{"error":"day must be YYYY-MM-DD"}', status=400)
                self.reply(self.stats.period(*who, day))
            elif url.path.startswith("/music/") and url.path[7:] in DEFAULT:
                self.music(url.path[7:])
            else:
                self.static(url.path)
        except (BrokenPipeError, ConnectionError, TimeoutError):  # the visitor left
            pass
        except Exception as e:
            tracker.log(f"{url.path} failed: {e!r}")
            self.reply(b'{"error":"server error"}', status=500)

    def static(self, path):
        file = (WEB_DIR / urllib.parse.unquote(path).lstrip("/")).resolve()
        if path == "/":
            file = WEB_DIR / "index.html"
        # Only known file types inside web/, whatever the URL says.
        if WEB_DIR in file.parents and file.suffix in TYPES and file.is_file():
            body = file.read_bytes()
            if file.suffix == ".html":
                page = "login" if file.name == "login.html" else "dashboard"
                body = body.replace(b"<!-- background song -->", player(page).encode())
            self.reply(body, TYPES[file.suffix])
        else:
            self.reply(b'{"error":"not found"}', status=404)

    def music(self, name):
        """Your own file if there is one (in parts, as browsers ask for it), else the preview."""
        s = song(name)
        if not s:
            return self.reply(b'{"error":"no song"}', status=404)
        if "preview" in s:
            return self.head(302, ("Location", s["preview"]), ("Cache-Control", "no-store"), ("Content-Length", "0"))
        file = pathlib.Path(settings.DATA_DIR, "music", s["file"])
        if not file.is_file():
            return self.reply(b'{"error":"the file is gone"}', status=404)
        size = file.stat().st_size
        part = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        start = int(part[1]) if part else 0
        stop = min(size, int(part[2]) + 1) if part and part[2] else size
        if part and start >= stop:
            return self.head(416, ("Content-Range", f"bytes */{size}"), ("Content-Length", "0"))
        where = [("Content-Range", f"bytes {start}-{stop - 1}/{size}")] if part else []
        self.head(206 if part else 200, *where, ("Content-Type", SOUNDS[file.suffix]), ("Content-Length", str(stop - start)),
                  ("Accept-Ranges", "bytes"), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"))
        with file.open("rb") as f:
            f.seek(start)
            left = stop - start
            while left:
                chunk = f.read(min(left, 65536))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)

    def head(self, status, *headers):
        self.send_response(status)
        for k, v in headers:
            self.send_header(k, v)
        self.end_headers()

    def do_POST(self):
        """/api/login and /api/logout. JSON only, which other websites can't send here."""
        try:
            size = self.headers.get("Content-Length", "")
            if not size.isdigit() or int(size) > 8192 or self.headers.get_content_type() != "application/json":
                self.close_connection = True
                return self.reply(b'{"error":"bad request"}', status=400)
            body = self.rfile.read(int(size))
            if door.locked and self.path == "/api/login":
                try:
                    password = json.loads(body)["password"]
                except (ValueError, KeyError, TypeError, RecursionError):
                    password = None
                if not isinstance(password, str):
                    return self.reply(b'{"error":"bad request"}', status=400)
                who = visitor(self.client_address[0], self.headers.get("X-Forwarded-For", ""))
                status, answer, token = door.knock(who, password)
                self.reply(json.dumps(answer).encode(), status=status, cookie=token and (token, SESSION_S))
            elif door.locked and self.path == "/api/logout":
                door.forget(self.token())
                self.reply(b'{"ok":true}', cookie=("", 0))
            else:
                self.reply(b'{"error":"not found"}', status=404)
        except (BrokenPipeError, ConnectionError, TimeoutError):
            pass

    def token(self):
        for part in self.headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == COOKIE:
                return value
        return ""

    def reply(self, body, ctype="application/json", status=200, cookie=None):
        self.send_response(status)
        for k, v in (("Content-Type", ctype), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"),
                     ("Content-Security-Policy", CSP), ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")):
            self.send_header(k, v)
        if cookie:  # (value, seconds to keep it)
            secure = "; Secure" if self.headers.get("X-Forwarded-Proto") == "https" else ""
            self.send_header("Set-Cookie", f"{COOKIE}={cookie[0]}; Max-Age={cookie[1]}; Path=/; HttpOnly; SameSite=Lax{secure}")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"  # on Windows it would let two copies share a port


def serve(source, host, port):
    Handler.source, Handler.stats = source, Stats(source)
    door.locked  # remember whether there is a password now
    server = Server((host, port), Handler)
    tracker.log(f"your website: http://{host}:{port}" + (" (demo data)" if source.demo else "") + "   Ctrl+C stops it")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
