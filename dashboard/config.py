"""Settings shared by the dashboard modules."""

import pathlib

WEB_DIR = pathlib.Path(__file__).resolve().parent.parent / "web"

MIN_MS = 30_000          # shorter than this is a skip, not a play
SESSION_GAP_S = 20 * 60  # a longer silence than this ends a listening session
RECENT_DAYS = 7          # what "On repeat" looks at, whatever range is chosen
SLOTS = 96               # the record is cut into 15-minute slices
RANGES = {"6m": 182, "1y": 365, "all": None}  # days back from today
MONTHS_BACK = 6          # besides this month, the menu offers this many earlier months
RANGE_IDS = {f"m{n}" for n in range(MONTHS_BACK + 1)} | set(RANGES)  # m0 = this month, m1 = last month...
WAVE_BARS = 140          # most bars in an artist's soundwave
