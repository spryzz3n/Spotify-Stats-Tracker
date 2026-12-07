"""One play, whichever source it came from."""


class Play:
    __slots__ = ("t", "ms", "kind", "name", "artist", "album", "uri", "art",
                 "export", "skipped", "shuffle", "platform", "day", "minute")

    def __init__(self, t, ms, kind, name, artist, album, uri, art=None,
                 export=False, skipped=None, shuffle=None, platform=None):
        self.t, self.ms, self.kind = t, ms or 0, kind
        self.name, self.artist, self.album = name or "Unknown", artist or "Unknown", album
        self.uri, self.art, self.export = uri, art, export
        self.skipped, self.shuffle, self.platform = skipped, shuffle, platform
