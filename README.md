# Spotify Stats Tracker

Your whole Spotify history as a live, animated website that you host yourself.

It saves every song you play, imports everything you played before, and shows what's playing
right now. It needs Python 3.9 or newer and nothing else: no packages, no build step, no database server.

![The dashboard: the current song on the left, a record of your day on the right](docs/player.jpg)

| | |
|---|---|
| ![Top artists](docs/artists.jpg) | ![Listening time as a skyline](docs/skyline.jpg) |
| ![More artists as bubbles](docs/bubbles.jpg) | ![Top albums](docs/albums.jpg) |
| ![The race for number one](docs/race.jpg) | ![Your week](docs/ridges.jpg) |
| ![Top songs](docs/songs.jpg) | ![The login page, with a face that judges wrong passwords](docs/login.jpg) |

(The pictures show the demo, with made-up plays.)

## Try it without an account

```
git clone https://github.com/spryzz3n/Spotify-Stats-Tracker.git
cd Spotify-Stats-Tracker
python app.py demo
```

On Linux and macOS, write `python3` instead of `python` everywhere.

## Set it up

```
python app.py setup
python app.py start
```

`setup` asks for everything, one step at a time. `start` opens the website at
http://127.0.0.1:8080 and saves new plays for as long as it runs.

Setup needs a free API key from Spotify:

1. Open the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and log in.
   Since February 2026, Spotify only lets accounts with **Premium** use new API apps.
2. Click **Create app**. The name and description can be anything.
3. Under **Redirect URIs**, add exactly `http://127.0.0.1:8888/callback`
4. Tick **Web API** and save.
5. Copy the **Client ID**. You don't need the client secret.

## Import your old plays

Spotify's API only knows your last 50 plays. For everything before that, ask Spotify for your data:

1. Open your account's [privacy page](https://www.spotify.com/account/privacy/) and find "Download your data".
2. Choose **Extended streaming history**. The shorter "Account data" doesn't work here.
3. Confirm the email from Spotify, then wait for the download. It can take up to 30 days.
4. Import the ZIP file as it is, or the unpacked folder:

```
python app.py import my_spotify_data.zip
```

You can import the same file twice, or a newer one later. Plays are never counted double.
The IP addresses in Spotify's files are not saved.

## Commands

| Command | What it does |
|---|---|
| `setup` | set everything up, step by step |
| `start` | open your website and keep saving new plays |
| `demo` | look around with made-up plays; `--password music` also shows the login page |
| `status` | what is set up, and a short summary of your plays |
| `key` | save your Spotify API key (Client ID) |
| `login` | log in to Spotify again |
| `import FILE` | add your old plays |
| `password` | set the website's password; `--remove` removes it |
| `song PAGE ...` | change a background song, see below |
| `hide ARTIST`, `unhide ARTIST` | keep an artist, such as rain sounds, out of the top lists |
| `fetch` | save new plays once, without the website |
| `now` | what's playing |
| `export plays.csv` | write all plays to a CSV file |

Put `python app.py` in front of each one. `python app.py start --help` shows the options of a command.
Most changes reach a running website at once; just reload the page.

### Background songs

The login page and the dashboard each play a song, and the graphs move to it.

```
python app.py song dashboard "blinding lights"   # search, then pick one (30-second preview)
python app.py song login my-song.mp3             # your own file, in full
python app.py song login off                     # silence
python app.py song login default
```

Browsers block sound until you click something. To let a song start by itself:

- **Chrome:** click the icon left of the address, then Site settings, Sound: Allow.
- **Firefox:** Settings, Privacy & Security, Permissions, Autoplay, then allow audio for the site.

Anyone who can open the login page can also download its song.

## Put it online

To use it from anywhere and save plays around the clock, run it on a small Linux server:

```
bash deploy/install.sh stats.example.com
```

This sets up a service that starts at boot, and HTTPS for your domain.
[docs/DEPLOY.md](docs/DEPLOY.md) explains every step.

## Your data

Everything stays in one folder on your machine, `~/.spotify_tracker`, outside this project:

| File | What |
|---|---|
| `plays.db` | your plays (SQLite) |
| `token.json` | your Spotify login. Treat it like a password |
| `settings.json` | your Client ID, the website's password (hashed), songs and hidden artists |
| `art.json` | addresses of album covers |

To back up, stop the website and copy the folder. To start over, delete it.

There is no tracking and no account with us. These are the only connections it makes:

- **Spotify:** your plays, the current song and album covers
- **Apple:** background song previews and the song search, and the demo's covers
- **Google Fonts:** the typeface

The environment variables `SPOTIFY_TRACKER_DIR` (the data folder), `SPOTIFY_CLIENT_ID` and
`DASHBOARD_PASSWORD` override the files.

## When something is wrong

| Problem | Fix |
|---|---|
| Spotify shows "INVALID_CLIENT" or "redirect URI" | The redirect URI must be exactly `http://127.0.0.1:8888/callback`, and the Client ID must be from the same app |
| Error 403 from Spotify | Check that the app's owner has Premium and that your account is listed in the app under User Management |
| "token refresh failed" | Run `python app.py login` |
| "can't use port 8080" | It's already running, or another program uses the port. Try `--port 8090` |
| Plays are missing | Spotify only gives the last 50, so leave it running or put it on a server. A later import fills the gaps |
| Covers appear slowly after an import | They are looked up a few at a time and then remembered |

Plays saved live count with the song's full length, because Spotify's API doesn't say how long
you listened. Importing your history later replaces them with the exact times.

## How it's built

```
app.py        all commands
tracker/      talks to Spotify, imports history, settings
dashboard/    web server, login, statistics (stats.py), background songs
web/          the page: plain HTML, CSS and JavaScript modules, drawn with canvas and SVG
  js/scenes/    one file per animated section
  js/remarks.js what the login page says after a wrong password; edit freely
deploy/       server installation
tests/        python -m unittest discover tests
```

Ideas, bug reports and pull requests are welcome.

## License

[MIT](LICENSE). This project is not made by, or connected to, Spotify or Apple.
Song names, covers and previews belong to their owners.
