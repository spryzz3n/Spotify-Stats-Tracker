"""Your own plays, from plays.db and the Spotify API."""

import os
import pathlib
import sqlite3
import threading
import time

from tracker import settings
from tracker import spotify_tracker as tracker

from ..models import Play
from .art import ArtCache


class LiveSource:
    """Reads plays.db and asks Spotify what is playing."""
    demo = False

    # The export only names the album artist, the API names every artist. Use the
    # album artist for both, so one artist isn't counted under two names.
    SQL = """
        SELECT CAST(strftime('%s', ts) AS INTEGER), coalesce(ms_played, duration_ms, 0),
               kind, name,
               CASE WHEN source = 'api' THEN coalesce(
                   nullif(json_extract(raw, '$.track.album.artists[0].name'), 'Various Artists'),
                   json_extract(raw, '$.track.artists[0].name'), artist) ELSE artist END,
               album, uri,
               CASE WHEN source = 'api' THEN json_extract(raw, '$.track.album.images[0].url') END,
               source = 'export', skipped, shuffle, platform
        FROM plays WHERE kind != 'other' ORDER BY ts"""

    def __init__(self):
        self.lock = threading.Lock()
        self.now_cache, self.now_at, self.retry_at = None, 0, 0
        self.last_uri, self.last_fetch = None, 0
        self.fetching = threading.Lock()
        self.art = ArtCache()

    def connect(self):
        if not os.path.exists(tracker.DB_FILE):
            return None
        return sqlite3.connect(pathlib.Path(tracker.DB_FILE).resolve().as_uri() + "?mode=ro", uri=True, timeout=15)

    def version(self):
        con = self.connect()
        if not con:
            return f"empty.{settings.stamp()}"
        try:
            n, top, last = con.execute("SELECT count(*), max(id), max(ts) FROM plays").fetchone()
        finally:
            con.close()
        return f"{n}.{top}.{last}.{self.art.version}.{settings.stamp()}"

    def plays(self):
        con = self.connect()
        if not con:
            return []
        try:
            return [Play(*row) for row in con.execute(self.SQL)]
        finally:
            con.close()

    def now(self):
        """Shared by every open page: at most one Spotify call per 4 seconds."""
        with self.lock:
            if time.time() - self.now_at >= 4 and time.time() >= self.retry_at:
                self.now_cache = self.ask_spotify()
                self.now_at = time.time()
            out = dict(self.now_cache or {"state": "error", "message": "Waiting for Spotify"})
            if out["state"] == "playing":
                out["progress_ms"] += int((time.time() - self.now_at) * 1000)
            return out

    def ask_spotify(self):
        try:
            status, data, headers = tracker.http_json(
                "GET", tracker.API + "/me/player/currently-playing?additional_types=track,episode",
                headers={"Authorization": "Bearer " + tracker.get_access_token()})
        except SystemExit:  # tracker.die(): no client ID, not logged in, refresh refused
            self.retry_at = time.time() + 30
            return {"state": "error", "message": "Not connected to Spotify. Check the server log."}
        except Exception as e:
            tracker.log(f"now playing failed: {e!r}")
            self.retry_at = time.time() + 10
            return {"state": "error", "message": "Can't reach Spotify. Retrying."}
        if status == 429:
            wait = int(headers.get("Retry-After", "30")) + 1
            self.retry_at = time.time() + wait
            tracker.log(f"rate limited, pausing live updates for {wait}s")
            return {"state": "error", "message": "Spotify asked us to slow down. Live updates are paused."}
        if status not in (200, 204):
            tracker.log(f"now playing failed ({status}): {data}")
            self.retry_at = time.time() + 30
            return {"state": "error", "message": f"Spotify returned an error ({status})."}

        it = (data or {}).get("item")
        uri = it.get("uri") if it else None
        # Save plays as they finish instead of waiting for keep_fetching.
        if uri != self.last_uri or time.time() - self.last_fetch > 120:
            self.last_uri, self.last_fetch = uri, time.time()
            threading.Thread(target=self.fetch, daemon=True).start()
        if not it:
            return {"state": "idle"}
        show = it.get("show") or {}
        album = it.get("album") or show
        images = album.get("images") or it.get("images") or []
        return {
            "state": "playing" if data.get("is_playing") else "paused",
            "name": it.get("name"),
            "artist": ", ".join(a["name"] for a in it.get("artists", [])) or show.get("name", ""),
            "album": album.get("name"),
            "art": images[0]["url"] if images else None,
            "uri": uri,
            "duration_ms": it.get("duration_ms") or 0,
            "progress_ms": data.get("progress_ms") or 0,
        }

    def keep_fetching(self, minutes):
        """Save new plays in the background, also while no page is open."""
        def work():
            while True:
                if settings.client_id() and os.path.exists(tracker.TOKEN_FILE):
                    self.fetch()
                time.sleep(max(1, minutes) * 60)
        threading.Thread(target=work, daemon=True).start()

    def fetch(self):
        if not self.fetching.acquire(blocking=False):
            return
        try:
            time.sleep(3)  # Spotify needs a moment to list the finished song
            tracker.cmd_fetch(None)
        except SystemExit:
            pass
        except Exception as e:
            tracker.log(f"fetch error: {e!r}")
        finally:
            self.fetching.release()
