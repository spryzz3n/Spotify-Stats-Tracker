"""Run with:  python -m unittest discover tests      (no internet, no Spotify account, own data folder)"""

import contextlib
import io
import json
import os
import pathlib
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from unittest import mock

TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True) if sys.version_info >= (3, 10) else tempfile.TemporaryDirectory()
os.environ["SPOTIFY_TRACKER_DIR"] = os.path.join(TMP.name, "data")
for name in ("SPOTIFY_CLIENT_ID", "DASHBOARD_PASSWORD"):
    os.environ.pop(name, None)
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

import app
from dashboard import songs
from dashboard.auth import door
from dashboard.server import Handler, Server
from dashboard.sources import LiveSource
from dashboard.stats import Stats
from tracker import settings
from tracker import spotify_tracker as tracker

KEY = "0123456789abcdef0123456789abcdef"
NOW = datetime.now(timezone.utc)


def run(*args, answers=()):
    """Run a command the way a terminal would: (exit code, everything it printed)."""
    out = io.StringIO()
    with mock.patch.object(sys, "argv", ["app.py", *args]), mock.patch("builtins.input", side_effect=[*answers, EOFError]), \
            contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            app.main()
            code = 0
        except SystemExit as e:
            code = e.code
    return code, out.getvalue()


def record(minutes_ago, n, artist="Main", ms=200_000):
    return {"ts": (NOW - timedelta(days=3, minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ"), "spotify_track_uri": f"spotify:track:{n}",
            "master_metadata_track_name": f"Song {n}", "master_metadata_album_artist_name": artist,
            "master_metadata_album_album_name": "Album", "ms_played": ms, "platform": "android", "skipped": False,
            "shuffle": True, "ip_addr": "203.0.113.9"}


def track(n):
    return {"type": "track", "uri": f"spotify:track:{n}", "name": f"Song {n}", "duration_ms": 200_000, "artists": [{"name": "Main"}],
            "album": {"name": "Album", "artists": [{"name": "Main"}], "images": [{"url": "https://i.scdn.co/x"}]}}


class Base(unittest.TestCase):
    def setUp(self):
        for file in pathlib.Path(settings.DATA_DIR).glob("*.*"):
            file.unlink()
        door.__init__()


class Commands(Base):
    def test_key(self):
        self.assertEqual(run("key", "nonsense")[0], 1)
        self.assertEqual(run("key", KEY)[0], 0)
        self.assertEqual(settings.client_id(), KEY)
        self.assertEqual(run("key", answers=["wrong", f' "{KEY[::-1]}" '])[0], 0)
        self.assertEqual(settings.client_id(), KEY[::-1])

    def test_start_needs_setup_and_password(self):
        run("status")  # must not count as being set up
        self.assertIn("nothing is set up", run("start")[1])
        tracker.save_token({})
        self.assertIn("password", run("start", "--host", "0.0.0.0")[1])
        self.assertIn("password", run("start", "--require-password")[1])

    def test_import_zip_and_folder(self):
        pack = os.path.join(TMP.name, "my_spotify_data.zip")
        with zipfile.ZipFile(pack, "w") as z:
            z.writestr("Spotify Extended Streaming History/Streaming_History_Audio_2024_1.json",
                       json.dumps([record(0, 1), record(5, 2), {"ts": "2024-01-01T00:00:00Z"}]))
            z.writestr("Spotify Extended Streaming History/ReadMeFirst.pdf", "x")
        self.assertIn("imported 2 new plays out of 3", run("import", pack)[1])
        self.assertIn("imported 0 new plays", run("import", f'"{pack}"')[1])  # twice is harmless
        folder = os.path.join(TMP.name, "unpacked")
        with zipfile.ZipFile(pack) as z:
            z.extractall(folder)
        self.assertIn("imported 0 new plays", run("import", folder)[1])
        self.assertNotIn(b"203.0.113.9", pathlib.Path(tracker.DB_FILE).read_bytes())  # no IP addresses

    def test_import_mistakes(self):
        self.assertIn("there is no file", run("import", os.path.join(TMP.name, "missing"))[1])
        short = os.path.join(TMP.name, "short")
        os.makedirs(short, exist_ok=True)
        pathlib.Path(short, "StreamingHistory_music_0.json").write_text("[]")
        code, text = run("import", short)
        self.assertEqual(code, 1)
        self.assertIn("Extended streaming history", text)
        bad = os.path.join(TMP.name, "bad")
        os.makedirs(bad, exist_ok=True)
        pathlib.Path(bad, "Streaming_History_Audio_1.json").write_text(json.dumps([record(0, 1)]))
        pathlib.Path(bad, "Streaming_History_Audio_2.json").write_text("{oops")
        self.assertIn("Nothing was imported", run("import", bad)[1])
        self.assertIn("No plays", run("status")[1])

    def test_login_by_pasting(self):
        run("key", KEY)
        sent = {}

        def paste(_):
            return f"http://127.0.0.1:8888/callback?code=abc&state={sent['state']}"

        def spotify(method, url, data=None, headers=None):
            sent.update(data)
            return 200, {"access_token": "a", "refresh_token": "r", "expires_in": 3600}, {}

        real = tracker.read_answer
        with mock.patch.object(tracker.secrets, "token_urlsafe", side_effect=lambda n: sent.setdefault("state", "s" * n)), \
                mock.patch.object(tracker, "http_json", spotify), mock.patch("builtins.input", paste), \
                contextlib.redirect_stdout(io.StringIO()):
            tracker.cmd_auth(mock.Mock(paste=True))
        self.assertEqual((sent["code"], sent["client_id"]), ("abc", KEY))
        self.assertEqual(tracker.load_token()["refresh_token"], "r")
        self.assertIn("error", real("http://127.0.0.1:8888/callback?code=abc&state=other", "mine"))

    def test_songs(self):
        found = [{"trackName": "A <b>", "artistName": "B", "trackViewUrl": "https://music.apple.com/x", "previewUrl": songs.PREVIEW_HOST + "y"},
                 {"trackName": "C", "artistName": "D", "previewUrl": "https://elsewhere.example/z"}]
        with mock.patch.object(songs.urllib.request, "urlopen", return_value=io.BytesIO(json.dumps({"results": found}).encode())):
            self.assertEqual(run("song", "login", "some", "words", answers=["1"])[0], 0)
        self.assertEqual(songs.song("login")["preview"], songs.PREVIEW_HOST + "y")
        self.assertIn("A &lt;b&gt;", songs.player("login"))
        run("song", "login", "off")
        self.assertIsNone(songs.song("login"))
        self.assertIn("hidden", songs.player("login"))
        run("song", "login", "default")
        self.assertEqual(songs.song("login"), songs.DEFAULT["login"])


class Months(unittest.TestCase):
    def test_windows(self):
        from datetime import date
        from types import SimpleNamespace
        from dashboard.stats import window
        heard = [SimpleNamespace(day=date(2024, 1, 15).toordinal())]

        def days(rng, today):
            start, end, prev, name = window(heard, rng, today)
            iso = lambda o: date.fromordinal(o).isoformat()
            return iso(start), iso(end), prev and (iso(prev[0]), iso(prev[1])), name

        self.assertEqual(days("m0", date(2026, 3, 31)),  # so far, against the same days of a shorter month
                         ("2026-03-01", "2026-03-31", ("2026-02-01", "2026-02-28"), "the same days last month"))
        self.assertEqual(days("m1", date(2027, 1, 1)),  # across the new year
                         ("2026-12-01", "2026-12-31", ("2026-11-01", "2026-11-30"), "the month before"))
        self.assertEqual(days("m6", date(2026, 3, 30))[:2], ("2025-09-01", "2025-09-30"))
        heard[0].day = date(2026, 11, 10).toordinal()  # history starts mid-month
        self.assertEqual(days("m1", date(2026, 12, 26))[:3], ("2026-11-10", "2026-11-30", None))


class Website(Base):
    def setUp(self):
        super().setUp()
        self.source = LiveSource()
        self.source.art.want = list  # no internet
        Handler.source, Handler.stats = self.source, Stats(self.source)
        self.server = Server(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def get(self, path, cookie="", body=None, **headers):
        req = urllib.request.Request(self.url + path, body and json.dumps(body).encode(),
                                     {"Cookie": cookie, "Content-Type": "application/json", **headers})
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, r.read(), r.headers
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read(), e.headers

    def stats(self):
        return json.loads(self.get("/api/stats?range=all")[1])

    def test_hide_works_at_once(self):
        folder = os.path.join(TMP.name, "noise")
        os.makedirs(folder, exist_ok=True)
        pathlib.Path(folder, "Streaming_History_Audio_1.json").write_text(
            json.dumps([record(10 * i, i, "Rain Sounds") for i in range(5)] + [record(100, 9, "Main")]))
        self.assertTrue(self.stats()["empty"])
        run("import", folder)
        self.assertEqual(self.stats()["top_five"][0]["name"], "Rain Sounds")
        run("hide", "rain", "sounds")
        s = self.stats()
        self.assertEqual([a["name"] for a in s["top_five"]], ["Main"])
        self.assertEqual([a["name"] for a in s["artists"]], ["Main", "Rain Sounds"])
        self.assertEqual(s["totals"]["plays"], 6)
        run("unhide", "Rain Sounds")
        self.assertEqual(self.stats()["top_five"][0]["name"], "Rain Sounds")

    def test_password(self):
        self.assertEqual(self.get("/api/stats")[0], 200)
        settings.save(password=settings.hash_password("correct horse"))
        self.assertNotIn("correct horse", pathlib.Path(settings.FILE).read_text())
        for path in ("/api/stats", "/api/now", "/api/period?day=2024-01-01", "/js/main.js", "/index.html", "/music/dashboard"):
            self.assertEqual(self.get(path)[0], 401, path)
        self.assertIn(b"Log in", self.get("/")[1])
        self.assertEqual(self.get("/api/login", body={"password": "wrong"})[0], 401)
        status, _, headers = self.get("/api/login", body={"password": "correct horse"})
        self.assertEqual(status, 200)
        cookie = headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.get("/api/stats", cookie)[0], 200)
        settings.save(password=settings.hash_password("another one!"))
        self.assertEqual(self.get("/api/stats", cookie)[0], 401)  # a new password ends old sessions
        settings.save(password=None)
        self.assertEqual(self.get("/api/stats")[0], 401)  # removing it doesn't open a running site
        for _ in range(5):
            status = self.get("/api/login", body={"password": "wrong"})[0]
        self.assertEqual(self.get("/api/login", body={"password": "wrong"})[0], 429)

    def test_own_song_in_parts(self):
        mine = os.path.join(TMP.name, "My song.mp3")
        pathlib.Path(mine).write_bytes(bytes(range(200)))
        run("song", "dashboard", mine)
        self.assertIn(b"My song", self.get("/")[1])
        status, body, headers = self.get("/music/dashboard", Range="bytes=10-19")
        self.assertEqual((status, body, headers["Content-Range"]), (206, bytes(range(10, 20)), "bytes 10-19/200"))
        run("song", "dashboard", "off")
        self.assertEqual(self.get("/music/dashboard")[0], 404)

    def test_files_stay_private(self):
        settings.save(client_id=KEY)
        for path in ("/../app.py", "/%2e%2e/tracker/settings.py", "/..%5capp.py", "/settings.json"):
            self.assertEqual(self.get(path)[0], 404, path)

    def test_live(self):
        run("key", KEY)
        tracker.save_token({"access_token": "old", "refresh_token": "r1", "expires_in": 0})
        calls = []

        def spotify(method, url, data=None, headers=None):
            calls.append(url)
            if url == tracker.TOKEN_URL:
                time.sleep(.1)
                return 200, {"access_token": "a", "expires_in": 3600}, {}
            if "recently" in url:
                return 200, {"items": [{"track": track(1), "played_at": NOW.strftime("%Y-%m-%dT%H:%M:%S.123Z"), "context": None}]}, {}
            return 200, {"is_playing": True, "progress_ms": 1000, "item": track(1)}, {}

        with mock.patch.object(tracker, "http_json", spotify), contextlib.redirect_stdout(io.StringIO()):
            threads = [threading.Thread(target=tracker.get_access_token) for _ in range(5)]
            [t.start() for t in threads]
            [t.join() for t in threads]
            self.assertEqual(calls.count(tracker.TOKEN_URL), 1)
            self.assertEqual(tracker.load_token()["refresh_token"], "r1")
            for _ in range(5):
                self.assertEqual(json.loads(self.get("/api/now")[1])["name"], "Song 1")
            self.assertEqual(sum("currently" in c for c in calls), 1)
            time.sleep(4)  # the dashboard saves the finished play by itself
        self.assertEqual(self.stats()["totals"]["plays"], 1)


if __name__ == "__main__":
    unittest.main()
