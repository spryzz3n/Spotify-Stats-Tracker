"""Turns a list of plays into everything the page shows."""

import json
import threading
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from tracker import settings

from .config import MIN_MS, RANGES, RECENT_DAYS, SESSION_GAP_S, SLOTS, WAVE_BARS


def make_tz(name, offset_min):
    """The visitor's time zone, or its current UTC offset if the name is unknown."""
    if name:
        try:
            return ZoneInfo(name)
        except Exception:
            pass
    return timezone(timedelta(minutes=max(-840, min(840, offset_min))))


def platform_name(p):
    p = (p or "").lower()
    for keys, label in ((("android tv", "cast", "tv", "sonos", "playstation", "xbox", "speaker"), "TV and speakers"),
                        (("web",), "Web player"), (("android",), "Android"), (("ios", "iphone", "ipad"), "iPhone and iPad"),
                        (("windows",), "Windows"), (("os x", "osx", "macos"), "Mac"), (("linux",), "Linux")):
        if any(k in p for k in keys):
            return label
    return "Other"


def bucket_start(day, unit):
    if unit == "week":
        return day - timedelta(days=day.weekday())
    if unit == "month":
        return day.replace(day=1)
    if unit == "quarter":
        return date(day.year, (day.month - 1) // 3 * 3 + 1, 1)
    if unit == "year":
        return date(day.year, 1, 1)
    return day


# Enough days to land in the next bucket from the first day of this one.
STEP = {"day": 1, "week": 7, "month": 32, "quarter": 100, "year": 367}


def buckets(first, last, unit):
    out, d = [], bucket_start(first, unit)
    while d <= last:
        out.append(d)
        d = bucket_start(d + timedelta(days=STEP[unit]), unit)
    return out


def top(plays, key, n, by_time=False):
    """Rank by plays, or by listening time. Returns [(key, plays, ms, latest play)]."""
    count, ms, last = Counter(), Counter(), {}
    for p in plays:
        k = key(p)
        count[k] += 1
        ms[k] += p.ms
        last[k] = p
    return [(k, count[k], ms[k], last[k]) for k in sorted(count, key=lambda k: (-ms[k], -count[k]) if by_time else (-count[k], -ms[k]))[:n]]


def favourites(music):
    """Without the hidden artists (python app.py hide), unless there is nothing else."""
    hidden = settings.hidden_artists()
    return [p for p in music if p.artist.lower() not in hidden] or music


def song_key(p):  # the same song often has several URIs (single, album, reissue)
    return (p.name.lower(), p.artist.lower())


def streaks(days, today):
    best = run = 0
    best_end = prev = None
    for d in sorted(days):
        run = run + 1 if prev is not None and d == prev + 1 else 1
        if run > best:
            best, best_end = run, d
        prev = d
    return best, best_end, (run if prev is not None and prev >= today - 1 else 0)


def only_heard(rows):
    return [p for p in rows if p.ms >= MIN_MS or not p.export]


def month_start(today, back):
    y, m = divmod(today.year * 12 + today.month - 1 - back, 12)
    return date(y, m + 1, 1)


def month_end(first):
    return bucket_start(first + timedelta(days=32), "month") - timedelta(days=1)


def window(heard, rng, today):
    """The range as day ordinals: (start, end, the period to compare with or None, its name)."""
    if rng.startswith("m"):  # a calendar month; m0 is this one, so far
        back = int(rng[1:])
        first = month_start(today, back)
        last = min(today, month_end(first))
        before = month_start(today, back + 1)
        if back:
            prev, name = (before, month_end(before)), "the month before"
        else:  # a month that has just begun is compared with the same days of the last one
            prev, name = (before, min(month_end(before), before + timedelta(days=last.day - 1))), "the same days last month"
        start, end, prev = first.toordinal(), last.toordinal(), (prev[0].toordinal(), prev[1].toordinal())
    else:
        days, end = RANGES[rng], today.toordinal()
        start = end - days + 1 if days else heard[0].day
        prev = (start - days, start - 1) if days else None
        name = {"6m": "the 6 months before", "1y": "the year before"}.get(rng)
    if prev and heard[0].day > prev[0]:  # the history doesn't cover all of it
        prev = None
    return max(start, heard[0].day), end, prev, name


def timeline_unit(span):
    return "day" if span <= 45 else "week" if span <= 400 else "month"


def cover_finder(rows, art):
    """Covers: from any play of that song or album that has one, else the lookup cache."""
    songs, albums = {}, {}
    for p in rows:
        a = p.art or art.get(p.uri)
        if a:
            songs[song_key(p)] = a
            albums[(p.album, p.artist)] = a
    return lambda p: songs.get(song_key(p)) or albums.get((p.album, p.artist))


def song_item(p, cover, **extra):
    return {"name": p.name, "artist": p.artist, "album": p.album, "uri": p.uri, "art": cover(p), **extra}


def compute_period(rows, rng, tz, art, day):
    """Details for the timeline bar that contains `day`, cut to the chosen range
    so the numbers match the bar."""
    heard = only_heard(rows)
    if not heard:
        return {"empty": True}
    start, end, *_ = window(heard, rng, datetime.now(tz).date())
    if not start <= day.toordinal() + 31 <= end + 62:  # nowhere near the range
        return {"empty": True}
    unit = timeline_unit(end - start + 1)
    first = bucket_start(day, unit)
    after = bucket_start(first + timedelta(days=STEP[unit]), unit)
    lo, hi = max(start, first.toordinal()), min(end, after.toordinal() - 1)
    sel = [p for p in heard if lo <= p.day <= hi]
    if not sel:
        return {"empty": True}
    music = [p for p in sel if p.kind == "track"]
    cover = cover_finder(rows, art)
    hours, days, first_heard = [0] * 24, Counter(), {}
    for p in sel:
        hours[p.minute // 60] += p.ms
        days[p.day] += p.ms
    for p in heard:
        first_heard.setdefault(p.artist, p.day)
    iso = lambda o: date.fromordinal(o).isoformat()
    return {
        "from": iso(lo), "to": iso(hi), "unit": unit,
        "ms": sum(p.ms for p in sel), "plays": len(sel), "songs": len({song_key(p) for p in music}),
        "artists": len({p.artist for p in music}),
        "new_artists": len({p.artist for p in music if first_heard[p.artist] >= lo}) if lo > heard[0].day else None,
        "hours": hours, "days": [{"d": iso(o), "ms": days[o]} for o in range(lo, hi + 1)],
        "top_artists": [{"name": k, "plays": c, "ms": m} for k, c, m, _ in top(favourites(music), lambda p: p.artist, 5, by_time=True)],
        "top_songs": [song_item(p, cover, plays=c, ms=m) for _, c, m, p in top(favourites(music), song_key, 5)],
    }


def artist_detail(name, music, heard, periods, unit, cover, start, span):
    """One of the top five: how long, which songs, when."""
    mine = [p for p in music if p.artist == name]
    ms = sum(p.ms for p in mine)
    per, days, hours = Counter(), Counter(), Counter()
    for p in mine:
        per[bucket_start(date.fromordinal(p.day), unit)] += p.ms
        days[p.day] += p.ms
        hours[p.minute // 60] += p.ms
    bars = min(span, WAVE_BARS)
    wave = [0] * bars
    for day, v in days.items():
        wave[min(bars - 1, (day - start) * bars // span)] += v
    big = max(days, key=days.get)
    first = next(p for p in heard if p.kind == "track" and p.artist == name)
    return {
        "name": name, "ms": ms, "plays": len(mine), "share": ms / (sum(p.ms for p in music) or 1),
        "song_count": len({song_key(p) for p in mine}), "days": len(days),
        "songs": [song_item(p, cover, plays=c, ms=m) for _, c, m, p in top(mine, song_key, 5)],
        "items": [{"d": b.isoformat(), "ms": per[b]} for b in periods],
        "wave": {"ms": wave, "days": [-(-i * span // bars) for i in range(bars + 1)]},
        "big_day": {"d": date.fromordinal(big).isoformat(), "ms": days[big]}, "hour": max(hours, key=hours.get),
        "first": {"d": date.fromordinal(first.day).isoformat(), "name": first.name},
    }


def compute(rows, rng, tz, art):
    today = datetime.now(tz).date()
    heard = only_heard(rows)
    if not heard:
        return {"empty": True}
    first_day = heard[0].day
    start, end, prev, prev_name = window(heard, rng, today)
    last = date.fromordinal(end)
    span = end - start + 1
    sel = [p for p in heard if start <= p.day <= end]
    if not sel:
        return {"empty": True, "has_history": True}
    music = [p for p in sel if p.kind == "track"]
    iso = lambda o: date.fromordinal(o).isoformat()
    cover = cover_finder(rows, art)

    # Compare with the period before, only if the history covers all of it.
    previous = sum(p.ms for p in heard if prev[0] <= p.day <= prev[1]) if prev else None

    first_heard = {}
    for p in heard:
        if p.kind == "track":
            first_heard.setdefault(p.artist, p.day)
    new = None
    if start > first_day:
        new = {"count": len({p.artist for p in music if first_heard[p.artist] >= start})}

    # The record: one groove per day (or group of days), outside in.
    rings = min(span, 60)
    record = [[0] * SLOTS for _ in range(rings)]
    for p in sel:
        if p.day <= end:
            record[(p.day - start) * rings // span][p.minute * SLOTS // 1440] += p.ms
    ring_days = [-(-i * span // rings) for i in range(rings + 1)]

    unit = timeline_unit(span)
    per = Counter()
    for p in sel:
        per[bucket_start(date.fromordinal(p.day), unit)] += p.ms
    timeline = [{"d": b.isoformat(), "ms": per[b]} for b in buckets(date.fromordinal(start), last, unit)]

    week = [[0] * SLOTS for _ in range(7)]  # Monday to Sunday, every 15 minutes
    for p in sel:
        week[(p.day - 1) % 7][p.minute * SLOTS // 1440] += p.ms  # ordinal 1 was a Monday

    liked = favourites(music)
    five = top(liked, lambda p: p.artist, 5, by_time=True)
    shown = {k for k, *_ in five}
    more = top([p for p in music if p.artist not in shown], lambda p: p.artist, 10, by_time=True)
    runit = "week" if span <= 45 else "month" if span <= 400 else "quarter" if span <= 1100 else "year"
    by = defaultdict(Counter)
    for p in liked:
        by[bucket_start(date.fromordinal(p.day), runit)][p.artist] += p.ms
    periods = buckets(date.fromordinal(start), last, runit)
    place = {b: {a: i + 1 for i, (a, _) in enumerate(by[b].most_common())} for b in periods}
    race = {"unit": runit, "periods": [b.isoformat() for b in periods],
            "artists": [{"name": k, "ranks": [place[b].get(k) for b in periods]} for k, *_ in five]}

    item = lambda p, **extra: song_item(p, cover, **extra)
    songs = top(liked, song_key, 10)
    albums = top([p for p in liked if p.album], lambda p: (p.album, p.artist), 6)
    recent = heard[:-13:-1]  # these three are about now, whatever the range
    hot = favourites([p for p in heard if p.kind == "track" and p.day > today.toordinal() - RECENT_DAYS])

    day_ms = Counter()
    for p in sel:
        day_ms[p.day] += p.ms
    big = max(day_ms, key=day_ms.get)
    best, best_end, _ = streaks(day_ms, end)
    current = streaks({p.day for p in heard}, today.toordinal())[2]
    sess = (0, 0)
    s0 = prev = None
    for p in sel:
        begin = p.t - p.ms // 1000
        if prev is None or begin - prev > SESSION_GAP_S:
            s0 = begin
        prev = p.t
        sess = max(sess, (p.t - s0, s0))
    records = {"big_day": {"d": iso(big), "ms": day_ms[big]}, "streak": {"days": best, "end": iso(best_end)},
               "current_streak": current, "session": {"s": sess[0], "t": sess[1]}}
    if music:
        (d, _), n, _, p = top(music, lambda p: (p.day, song_key(p)), 1)[0]
        records["repeat"] = {"name": p.name, "artist": p.artist, "n": n, "d": iso(d)}

    # Skips, shuffle and device are only in the export, not in the API.
    ex = [p for p in rows if p.export and start <= p.day <= end and p.kind == "track"]
    habits = None
    if ex:
        known = [p for p in ex if p.skipped is not None]
        habits = {"n": len(ex), "skip": sum(p.skipped for p in known) / len(known) if known else None,
                  "shuffle": sum(bool(p.shuffle) for p in ex) / len(ex),
                  "platforms": [[k, c / len(ex)] for k, c in Counter(platform_name(p.platform) for p in ex).most_common(5)]}

    return {
        "from": iso(start), "to": iso(end), "span": span,
        "totals": {"ms": sum(p.ms for p in sel), "plays": len(sel), "artists": len({p.artist for p in music}),
                   "songs": len({song_key(p) for p in music}), "active_days": len(day_ms),
                   "previous_ms": previous, "previous_name": prev_name},
        "record": {"rings": [[round(v / 60000, 1) for v in r] for r in record], "days": ring_days},
        "timeline": {"unit": unit, "items": timeline}, "week": week, "race": race,
        "artists": [{"name": k, "plays": c, "ms": m, "uri": p.uri, "art": cover(p)} for k, c, m, p in five + more],
        "top_five": [artist_detail(k, music, heard, periods, runit, cover, start, span) for k, *_ in five],
        "songs": [item(p, plays=c, ms=m) for _, c, m, p in songs],
        "albums": [item(p, plays=c, ms=m) for _, c, m, p in albums],
        "recent": [item(p, t=p.t) for p in recent],
        "hot_songs": [item(p, plays=c, ms=m) for _, c, m, p in top(hot, song_key, 3)],
        "hot_artists": [{"name": k, "plays": c, "ms": m, "uri": p.uri, "art": cover(p)}
                        for k, c, m, p in top(hot, lambda p: p.artist, 3)],
        "new": new, "records": records, "habits": habits,
        "estimated": sum(not p.export for p in sel) / len(sel),
    }


class Stats:
    def __init__(self, source):
        self.source, self.lock = source, threading.Lock()
        self.key, self.rows, self.cache = None, [], {}

    def get(self, rng, tzname, offset):
        """Everything for one range, as JSON bytes."""
        return self.cached(tzname, offset, (rng, None), ("songs", "albums", "recent", "artists", "hot_songs", "hot_artists"),
                           lambda tz, art: compute(self.rows, rng, tz, art))

    def period(self, rng, tzname, offset, day):
        """One bar of the timeline, as JSON bytes."""
        return self.cached(tzname, offset, (rng, day), ("top_songs",),
                           lambda tz, art: compute_period(self.rows, rng, tz, art, day))

    def cached(self, tzname, offset, what, songs_in, work):
        with self.lock:
            version, tz = self.source.version(), make_tz(tzname, offset)
            if (version, str(tz)) != self.key:
                self.rows = self.source.plays()
                for p in self.rows:
                    local = datetime.fromtimestamp(p.t, tz)
                    p.day, p.minute = local.toordinal(), local.hour * 60 + local.minute
                self.key, self.cache = (version, str(tz)), {}
            key = (*what, datetime.now(tz).date())
            if key not in self.cache:
                art = getattr(self.source, "art", None)
                out = work(tz, art.urls if art else {})
                if art and not out.get("empty"):
                    lists = [out[k] for k in songs_in] + [a["songs"] for a in out.get("top_five", [])]
                    art.want(x["uri"] for songs in lists for x in songs if not x["art"])
                out.update(version=version, demo=self.source.demo)
                if len(self.cache) > 200:
                    self.cache.clear()
                self.cache[key] = json.dumps(out, separators=(",", ":")).encode()
            return self.cache[key]
