#!/usr/bin/env python3
"""Spotify Stats: every command in one place. Start with:  python app.py setup"""

import sys

if sys.version_info < (3, 9):
    sys.exit("Spotify Stats needs Python 3.9 or newer. You have " + sys.version.split()[0] + ".")

import argparse
import getpass
import os
import re
import sqlite3
import threading
import urllib.error
import webbrowser

from dashboard import songs
from tracker import settings
from tracker import spotify_tracker as tracker

DEVELOPER_PAGE = "https://developer.spotify.com/dashboard"
LOCAL = ("127.0.0.1", "localhost", "::1")


def ask(question):
    try:
        return input(question).strip()
    except EOFError:
        tracker.die("this command asks questions, so run it in a terminal")


def logged_in():
    return os.path.exists(tracker.TOKEN_FILE)


# ---------------------------------------------------------------- setup -----

def save_key(text):
    key = text.strip().strip("\"'")
    if not re.fullmatch(r"[0-9a-fA-F]{32}", key):
        return False
    changed = key != settings.load().get("client_id")
    settings.save(client_id=key)
    print("Client ID saved.")
    if os.environ.get("SPOTIFY_CLIENT_ID", key) != key:
        print("Note: the environment variable SPOTIFY_CLIENT_ID is set to another ID, and it wins.")
    if changed and logged_in():
        print("A login belongs to one Client ID, so log in again:  python app.py login")
    return True


def ask_key():
    while not save_key(ask("Client ID: ")):
        print("That isn't a Client ID. It has 32 characters: digits and the letters a to f.")


def cmd_key(args):
    if not args.client_id:
        ask_key()
    elif not save_key(args.client_id):
        tracker.die("that isn't a Client ID. It has 32 characters: digits and the letters a to f.")


def cmd_setup(args):
    print("Spotify Stats setup. Press Ctrl+C to stop; you can run it again any time.\n")
    print("1. Your Spotify API key")
    if settings.client_id() and ask("   You already have one. Keep it? [Y/n] ").lower() not in ("n", "no"):
        pass
    else:
        print(f"""   Open {DEVELOPER_PAGE} and log in (you need Spotify Premium).
   Click "Create app" and fill in:
     App name, description   anything
     Redirect URI            {tracker.REDIRECT_URI}   (exactly this; click Add)
     Which API               Web API
   Save, then copy the Client ID. You don't need the client secret.
""")
        ask_key()

    print("\n2. Log in to Spotify")
    if not logged_in() or ask("   You're already logged in. Log in again? [y/N] ").lower() in ("y", "yes"):
        tracker.cmd_auth(args)
    tracker.cmd_fetch(args)

    print("""
3. Your old plays (optional)
   Spotify can send you your whole history, see "Import your old plays" in README.md.
   If you have it, drag the ZIP file or folder here. Otherwise press Enter.""")
    path = ask("   ZIP or folder: ")
    if path:
        try:
            run_import(path)
        except SystemExit:
            print('   Skipped. Try again later with:  python app.py import "path"')

    print("\n4. A password for the website (optional)")
    print("   You need one if other people can reach it. On your own computer you can press Enter.")
    if not settings.password_hash():
        set_password(optional=True)
    else:
        print("   Already set. Change it with:  python app.py password")
    print("\nDone. Start your website with:\n\n    python app.py start\n")


def cmd_login(args):
    tracker.cmd_auth(args)


# ---------------------------------------------------------------- data ------

def run_import(path):
    tracker.import_history(os.path.expanduser(path.strip().strip("\"'")))


def cmd_import(args):
    run_import(args.path)


def cmd_status(_args):
    print(f"Data folder    {settings.DATA_DIR}")
    print("Client ID      " + ("saved" if settings.client_id() else "missing. Run:  python app.py key"))
    print("Spotify login  " + ("saved" if logged_in() else "missing. Run:  python app.py login"))
    print("Password       " + ("on" if settings.password_hash() else "off (fine on your own computer)"))
    for page in songs.DEFAULT:
        s = songs.song(page)
        print(f"{page.capitalize() + ' song':<15}" + (f"{s['name']}  {s['artist']}" if s else "off"))
    print("Hidden         " + (", ".join(settings.load().get("hidden_artists", [])) or "nobody"))
    print()
    tracker.cmd_stats(None)


# ---------------------------------------------------------------- website ---

def open_website(source, args):
    from dashboard.server import serve
    address = f"http://{'127.0.0.1' if args.host == '0.0.0.0' else args.host}:{args.port}"
    if not args.no_browser and not tracker.headless():
        threading.Timer(1, webbrowser.open, (address,)).start()
    try:
        serve(source, args.host, args.port)
    except OSError as e:
        tracker.die(f"can't use port {args.port} ({e.strerror}). Is it already running? Try another one:  --port 8090")


def cmd_start(args):
    from dashboard.sources import LiveSource
    source = LiveSource()
    if not logged_in() and not source.plays():
        tracker.die("nothing is set up yet. Run:  python app.py setup   (or look around with:  python app.py demo)")
    if (args.require_password or args.host not in LOCAL) and not settings.password_hash():
        tracker.die("other people could open this, so set a password first:  python app.py password")
    if not settings.client_id() or not logged_in():
        print("Not connected to Spotify, so no new plays are saved. Fix it with:  python app.py setup")
    source.keep_fetching(args.minutes)
    open_website(source, args)


def cmd_demo(args):
    from dashboard.auth import door
    from dashboard.sources import DemoSource
    door.use(args.password)
    open_website(DemoSource(), args)


def set_password(optional=False):
    while True:
        try:
            first = getpass.getpass("   New password (at least 10 characters, nothing shows while you type): ")
            if optional and not first:
                return
            if len(first) < 10:
                print("   Too short.")
            elif first != getpass.getpass("   Again: "):
                print("   They don't match.")
            else:
                settings.save(password=settings.hash_password(first))
                return print("   Password saved. Everyone has been logged out.")
        except EOFError:
            tracker.die("this command asks questions, so run it in a terminal")


def cmd_password(args):
    if args.remove:
        settings.save(password=None)
        print("Password removed. Restart the website for this to take effect.")
    else:
        set_password()


def cmd_song(args):
    words = " ".join(args.song)
    if not words or words == "default":
        songs.choose(args.page, None)
    elif words == "off":
        songs.choose(args.page, False)
    elif os.path.splitext(words)[1].lower() in songs.SOUNDS:
        if not os.path.isfile(words):
            tracker.die(f"there is no file {words}")
        songs.choose(args.page, songs.from_file(args.page, words))
    else:
        try:
            found = songs.search(words, args.country)
        except (OSError, ValueError, KeyError) as e:
            tracker.die(f"the song search didn't work ({e}). Try again later.")
        if not found:
            tracker.die("no song found. Try other words, or another store, for example:  --country IN")
        for i, s in enumerate(found, 1):
            print(f"  {i}  {s['name']}  -  {s['artist']}")
        pick = "1" if args.first else ask("Which one? [1] ") or "1"
        if not pick.isdigit() or not 1 <= int(pick) <= len(found):
            tracker.die("nothing changed")
        songs.choose(args.page, found[int(pick) - 1])
    s = songs.song(args.page)
    print(f"The {args.page} page now plays: " + (f"{s['name']}  {s['artist']}" if s else "nothing") + "\nReload the page to hear it.")


def cmd_hide(args):
    hidden, name = settings.load().get("hidden_artists", []), " ".join(args.artist)
    if name:
        hidden = [a for a in hidden if a.lower() != name.lower()]
        if args.cmd == "hide":
            hidden.append(name)
        settings.save(hidden_artists=hidden or None)
    print("Kept out of the top lists: " + (", ".join(hidden) or "nobody"))


# ---------------------------------------------------------------- main ------

def parser():
    p = argparse.ArgumentParser(prog="python app.py", description="Your Spotify history as a live website.",
                                epilog="First time here? Run:  python app.py setup")
    sub = p.add_subparsers(dest="cmd", required=True, metavar="command")

    def add(name, fn, text):
        c = sub.add_parser(name, help=text, description=text)
        c.set_defaults(fn=fn)
        return c

    def website(c):
        c.add_argument("--host", default="127.0.0.1", help="0.0.0.0 lets other devices in your network open it")
        c.add_argument("--port", type=int, default=8080)
        c.add_argument("--no-browser", action="store_true", help="don't open the browser")

    paste = "print the login address instead of opening the browser (for servers)"
    c = add("setup", cmd_setup, "set everything up, step by step")
    c.add_argument("--paste", action="store_true", help=paste)
    c = add("start", cmd_start, "open your website and keep saving new plays")
    website(c)
    c.add_argument("--minutes", type=float, default=15, help="how often to save new plays (default 15)")
    c.add_argument("--require-password", action="store_true", help="refuse to start without a password")
    c = add("demo", cmd_demo, "look around with made-up plays, no account needed")
    website(c)
    c.add_argument("--password", help="also show the login page, with this password")
    add("status", cmd_status, "show what is set up and what is saved")

    c = add("key", cmd_key, "save your Spotify API key (Client ID)")
    c.add_argument("client_id", nargs="?")
    c = add("login", cmd_login, "log in to Spotify")
    c.add_argument("--paste", action="store_true", help=paste)
    c = add("import", cmd_import, "add your old plays from Spotify's Extended streaming history")
    c.add_argument("path", help="the ZIP file from Spotify, or the unpacked folder")
    c = add("password", cmd_password, "set the website's password")
    c.add_argument("--remove", action="store_true")
    c = add("song", cmd_song, "choose the background song of a page")
    c.add_argument("page", choices=list(songs.DEFAULT))
    c.add_argument("song", nargs="*", help='words to search for, your own .mp3/.m4a/.ogg file, "off" or "default"')
    c.add_argument("--country", default="US", help="Apple Music store to search, for example IN")
    c.add_argument("--first", action="store_true", help="take the first result without asking")
    c = add("hide", cmd_hide, "keep an artist out of the top lists (white noise, sleep sounds)")
    c.add_argument("artist", nargs="*")
    c = add("unhide", cmd_hide, "put a hidden artist back")
    c.add_argument("artist", nargs="+")

    add("fetch", tracker.cmd_fetch, "save new plays once")
    add("now", tracker.cmd_now, "show what's playing")
    c = add("export", tracker.cmd_export, "write all plays to a CSV file")
    c.add_argument("out", nargs="?", default="plays.csv")
    return p


def main():
    for stream in (sys.stdout, sys.stderr):  # song names in any script, on any terminal
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    args = parser().parse_args()
    try:
        args.fn(args)
    except KeyboardInterrupt:
        print("\nStopped.")
    except urllib.error.URLError as e:
        tracker.die(f"can't reach the internet ({e.reason})")
    except sqlite3.Error as e:
        tracker.die(f"the database had a problem: {e}")


if __name__ == "__main__":
    main()
