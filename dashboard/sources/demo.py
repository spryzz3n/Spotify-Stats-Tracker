"""Made-up plays for previews."""

import json
import pathlib
import random
import threading
import time
from collections import namedtuple
from datetime import datetime, timedelta

from ..models import Play

Song = namedtuple("Song", "name artist album ms uri art weight")


class DemoSource:
    """Real songs (demo_songs.json) with made-up plays, to preview without a login."""
    demo = True

    def __init__(self):
        r = self.r = random.Random(11)
        catalogue = json.loads(pathlib.Path(__file__).with_name("demo_songs.json").read_text(encoding="utf-8"))
        self.songs = [Song(x["name"], a["artist"], x["album"], x["ms"], f"demo:{i}:{j}", x["art"], 1 / (1 + j))
                      for i, a in enumerate(catalogue) for j, x in enumerate(a["songs"])]
        artists, per = len(catalogue), len(self.songs) // len(catalogue)
        self.list, self.lock = [], threading.Lock()
        today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        shape = [2, 1, .4, .1, 0, .2, 1, 3, 5, 3, 2, 2, 3, 3, 2, 2, 3, 5, 6, 5, 5, 7, 8, 5]
        peak = [r.uniform(0, 900) for _ in range(artists)]
        base = [1 / (1 + i * .35) for i in range(artists)]
        found = dict(zip(range(artists - 8, artists), (886, 874, 840, 800, 745, 690, 620, 560)))  # discovered late: artist -> day
        for i, day in found.items():
            base[i], peak[i] = .5, day + 40
        for back in range(900, -1, -1):
            day, d = today - timedelta(days=back), 900 - back
            if r.random() < .05 and back > 12:
                continue
            w = [b * (.25 + 3 * 2.718 ** (-((d - p) / 130) ** 2)) * (d > p - 260) + 1e-6 for b, p in zip(base, peak)]
            w = [0 if d < found.get(i, 0) else x for i, x in enumerate(w)]
            weekend = day.weekday() >= 5
            hours = [s * (1.7 if weekend and 10 <= h <= 16 else .3 if weekend and h in (7, 8) else 1) for h, s in enumerate(shape)]
            for _ in range(r.choice([1, 2, 2, 3, 3, 4])):
                t = day + timedelta(hours=r.choices(range(24), hours)[0], minutes=r.randint(0, 59))
                focus = r.choices(range(len(w)), w, k=4)
                for _ in range(r.randint(3, 17)):
                    a = r.choice(focus)
                    own = self.songs[a * per:(a + 1) * per]
                    song = r.choices(own, [s.weight for s in own])[0]
                    skipped = r.random() < .16
                    ms = r.randint(4, 28) * 1000 if skipped else song.ms
                    t += timedelta(milliseconds=ms)
                    if t < datetime.now():
                        self.add(t.timestamp(), song, ms, skipped)
        self.list.sort(key=lambda p: p.t)
        self.song = self.songs[2]
        self.started = time.time() - self.song.ms / 1000 + 45  # first song ends 45s in

    def add(self, t, song, ms, skipped=False):
        plat = self.r.choices(["android", "windows", "web_player", "cast"], [70, 18, 8, 4])[0]
        self.list.append(Play(int(t), ms, "track", song.name, song.artist, song.album, song.uri, song.art, True,
                              int(skipped), int(self.r.random() < .4), plat))

    def version(self):
        return f"demo{len(self.list)}"

    def plays(self):
        return [Play(p.t, p.ms, p.kind, p.name, p.artist, p.album, p.uri, p.art, True, p.skipped, p.shuffle, p.platform)
                for p in list(self.list)]

    def now(self):
        with self.lock:
            while time.time() - self.started >= self.song.ms / 1000:
                self.started += self.song.ms / 1000
                self.add(self.started, self.song, self.song.ms)
                self.song = self.r.choice(self.songs[:90])
            s = self.song
            return {"state": "playing", "name": s.name, "artist": s.artist, "album": s.album, "art": s.art, "uri": s.uri,
                    "duration_ms": s.ms, "progress_ms": int((time.time() - self.started) * 1000)}
