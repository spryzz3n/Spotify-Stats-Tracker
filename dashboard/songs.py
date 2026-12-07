"""The background song of each page: a file of yours, a 30-second Apple Music preview, or none."""

import html
import json
import os
import shutil
import urllib.parse
import urllib.request

from tracker import settings

PREVIEW_HOST = "https://audio-ssl.itunes.apple.com/"  # the only one the page may load sound from
SOUNDS = {".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg"}
DEFAULT = {
    "login": {
        "name": "Let the World Burn", "artist": "Chris Grey", "link": "https://music.apple.com/us/song/1733698504",
        "preview": PREVIEW_HOST + "itunes-assets/AudioPreview211/v4/c5/ba/b7/"
                   "c5bab793-8dc2-1993-7ecd-559dd9e087cb/mzaf_17170083480560412931.plus.aac.p.m4a"},
    "dashboard": {
        "name": "Vazhimuzhudhum Varuvayaa??", "artist": "Siri Xander & Arun Gautham", "link": "https://music.apple.com/in/song/1891587965",
        "preview": PREVIEW_HOST + "itunes-assets/AudioPreview221/v4/fc/8d/f2/"
                   "fc8df24d-562c-6ef8-29ee-dbca19cf5b24/mzaf_2982641541899830363.plus.aac.p.m4a"},
}


def song(page):
    """{"name", "artist", "link", and "preview" or "file"}, or None when it's off."""
    return settings.load().get("songs", {}).get(page, DEFAULT[page]) or None


def choose(page, value):
    """A song, False for silence, or None for the default."""
    songs = {**settings.load().get("songs", {}), page: value}
    settings.save(songs={k: v for k, v in songs.items() if v is not None} or None)


def from_file(page, path):
    ext = os.path.splitext(path)[1].lower()
    folder = os.path.join(settings.DATA_DIR, "music")
    os.makedirs(folder, exist_ok=True)
    target = os.path.join(folder, page + ext)
    if os.path.abspath(path) != target:
        shutil.copyfile(path, target)
    return {"name": os.path.splitext(os.path.basename(path))[0], "artist": "", "link": "", "file": page + ext}


def search(words, country):
    query = urllib.parse.urlencode({"term": words, "entity": "song", "limit": 5, "country": country})
    with urllib.request.urlopen("https://itunes.apple.com/search?" + query, timeout=15) as r:
        found = json.load(r)["results"]
    return [{"name": x["trackName"], "artist": x["artistName"], "link": x.get("trackViewUrl", ""), "preview": x["previewUrl"]}
            for x in found if x.get("previewUrl", "").startswith(PREVIEW_HOST)]


def player(page):
    """The little player in the corner, as HTML."""
    s = song(page)
    if not s:
        return '<div class="music" id="music" data-src="" hidden><button type="button" id="music-toggle"></button></div>'
    e = html.escape
    title = f"<b>{e(s['name'])}</b> {e(s['artist'])}"
    if s["link"].startswith("https://"):
        title = f'<a href="{e(s["link"])}" target="_blank" rel="noopener">{title}</a>'
    else:
        title = f"<a>{title}</a>"
    return (f'<div class="music" id="music" data-src="/music/{page}" data-name="{e(s["name"])}">\n'
            '  <span class="music-bars" aria-hidden="true"><i></i><i></i><i></i></span>\n'
            f'  {title}\n  <button type="button" id="music-toggle">Play</button>\n</div>')
