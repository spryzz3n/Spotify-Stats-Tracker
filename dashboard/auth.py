"""The front door: one password, session cookies, and longer waits for repeated wrong guesses.

Sessions live in memory, so restarting the dashboard logs everyone out."""

import hashlib
import ipaddress
import math
import secrets
import threading
import time

from tracker import settings

COOKIE = "listening_session"
SESSION_S = 30 * 24 * 3600
FREE_TRIES = 5           # wrong guesses before waiting starts: 5 s, 10 s, 20 s, up to a minute
MAX_WAIT_S = 60
FORGET_S = 3600          # wrong guesses are forgotten after this long without one


def digest(text):
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).digest()


class Door:
    def __init__(self):
        self.secret = settings.password_hash  # asked every time, so a new password works at once
        self.started_locked = False
        self.guessing, self.lock = threading.Lock(), threading.Lock()
        self.sessions = {}  # hash of token -> (when it ends, the password it was opened with)
        self.wrong = {}     # visitor -> (wrong guesses, time of the last, no guesses before)

    def use(self, password):
        """The demo has its own password, or none."""
        stored = settings.hash_password(password) if password else None
        self.secret = lambda: stored

    @property
    def locked(self):
        """Once there was a password, the door stays locked until a restart, even if it's removed."""
        self.started_locked = self.started_locked or bool(self.secret())
        return self.started_locked

    def knock(self, visitor, password):
        """One login attempt: (HTTP status, answer, session token or None)."""
        with self.guessing:  # one at a time, so parallel guesses can't slip past the count
            now = time.monotonic()
            self.wrong = {k: v for k, v in self.wrong.items() if now - v[1] < FORGET_S}
            tries, last, until = self.wrong.get(visitor, (0, now, now))
            if now < until:
                return 429, {"attempts": tries, "wait": math.ceil(until - now)}, None
            secret = self.secret()
            if secret and settings.password_matches(password, secret):
                self.wrong.pop(visitor, None)
                token = secrets.token_urlsafe(32)
                with self.lock:
                    self.sessions = {k: v for k, v in self.sessions.items() if v[0] > time.time()}
                    self.sessions[digest(token)] = (time.time() + SESSION_S, secret)
                return 200, {"ok": True, "attempts": tries}, token
            tries += 1
            wait = min(MAX_WAIT_S, 5 * 2 ** min(tries - FREE_TRIES, 10)) if tries >= FREE_TRIES else 0
            self.wrong[visitor] = (tries, now, now + wait)
            return 401, {"attempts": tries, "wait": wait}, None

    def knows(self, token):
        with self.lock:
            end, secret = self.sessions.get(digest(token), (0, None))
        return end > time.time() and secret == self.secret()

    def forget(self, token):
        with self.lock:
            self.sessions.pop(digest(token), None)


def visitor(address, forwarded):
    """Who is guessing. A proxy on this machine adds the real address at the end of X-Forwarded-For."""
    try:
        ip = ipaddress.ip_address(address)
        if ip.is_loopback and forwarded:
            ip = ipaddress.ip_address(forwarded.split(",")[-1].strip())
    except ValueError:
        return address
    if ip.version == 6:  # one home or server usually owns a whole /64
        return str(ipaddress.ip_network((ip, 64), strict=False))
    return str(ip)


door = Door()
