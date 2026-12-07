"""Settings shared by the dashboard modules."""

import pathlib

WEB_DIR = pathlib.Path(__file__).resolve().parent.parent / "web"

MIN_MS = 30_000          # shorter than this is a skip, not a play
SESSION_GAP_S = 20 * 60  # a longer silence than this ends a listening session
RECENT_DAYS = 7          # what "On repeat" looks at, whatever range is chosen
SLOTS = 96               # the record is cut into 15-minute slices
RANGES = {"4w": 28, "6m": 182, "1y": 365, "all": None}
WAVE_BARS = 140          # most bars in an artist's soundwave
