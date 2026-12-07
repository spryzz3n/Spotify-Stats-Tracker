"""Cover art for plays that came without any."""

import json
import os
import threading
import time
import urllib.parse
import urllib.request

from tracker import spotify_tracker as tracker


class ArtCache:
    """Imported plays have no cover art. Look covers up through Spotify's public
    oEmbed endpoint, a few at a time, and remember them in art.json."""

    def __init__(self):
        self.path = os.path.join(tracker.DATA_DIR, "art.json")
        self.version, self.busy = 0, threading.Lock()
        try:
            with open(self.path, encoding="utf-8") as f:
                self.urls = json.load(f)
        except (OSError, ValueError):
            self.urls = {}
        self.failed = set()

    def want(self, uris):
        todo = [u for u in dict.fromkeys(uris) if u and u not in self.urls and u not in self.failed]
        if todo and self.busy.acquire(blocking=False):
            threading.Thread(target=self.work, args=(todo,), daemon=True).start()

    def work(self, todo):
        try:
            found = {}
            for uri in todo:
                try:
                    q = urllib.parse.urlencode({"url": uri})
                    with urllib.request.urlopen("https://open.spotify.com/oembed?" + q, timeout=10) as r:
                        found[uri] = json.load(r)["thumbnail_url"]
                except Exception:
                    self.failed.add(uri)
                time.sleep(0.2)
            if found:
                self.urls = {**self.urls, **found}
                tmp = self.path + ".tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(self.urls, f)
                os.replace(tmp, self.path)
                self.version += 1  # open pages reload and pick the covers up
        except OSError as e:
            tracker.log(f"could not save art.json: {e!r}")
        finally:
            self.busy.release()
