# Put it on a server

You need:

- a Linux server with Ubuntu or Debian and Python 3.9+. The smallest size is enough (1 GB of memory).
- a domain name, or a free one, see step 2
- ports **80** and **443** open to everyone, and **22** (SSH) ideally only to you.
  On AWS these are the inbound rules of the security group. Leave 8080 closed.

```
browser --HTTPS--> Caddy --> 127.0.0.1:8080, the website --> ~/.spotify_tracker
```

## 1. Give the server a fixed address

On AWS, attach an Elastic IP. Otherwise the address can change when the server restarts.

## 2. Point a name to it

At your domain provider, add an **A** record, for example `stats` pointing to the server's IP address.
On Cloudflare, set it to **DNS only** (grey cloud).

No domain? `203-0-113-7.sslip.io` always points to `203.0.113.7`, so you can use your own IP
address written that way.

## 3. Install

On the server:

```bash
sudo apt-get update && sudo apt-get install -y git python3
git clone https://github.com/spryzz3n/Spotify-Stats-Tracker.git
cd Spotify-Stats-Tracker
python3 app.py setup
bash deploy/install.sh stats.example.com
```

The server has no browser, so `setup` shows an address to open on your own computer. After you
log in, Spotify sends you to a page that can't load. That's expected: copy its whole address from
the address bar and paste it into the terminal.

`install.sh` asks for a website password if there is none yet, adds a service that starts at
boot, and installs [Caddy](https://caddyserver.com), which gets and renews the HTTPS certificate.

### Already set up on your computer?

Stop the website there, then copy your data instead of running `setup`:

```
scp -r ~/.spotify_tracker you@server:
```

Use it in one place only afterwards. Spotify can replace the login when it's renewed, which would
leave the other copy with an old one.

## Import your history on the server

```
scp my_spotify_data.zip you@server:
ssh you@server
cd Spotify-Stats-Tracker && python3 app.py import ~/my_spotify_data.zip
```

## Everyday jobs

| Job | On the server, in the project folder |
|---|---|
| Change the password | `python3 app.py password` |
| Update | `git pull && sudo systemctl restart spotify-stats` (logs you out) |
| See messages | `journalctl -u spotify-stats -n 50` |
| HTTPS messages | `sudo journalctl -u caddy -n 50` |
| Change the domain | `bash deploy/install.sh new.example.com` |

## Remove it

Your plays in `~/.spotify_tracker` stay.

```bash
sudo systemctl disable --now spotify-stats
sudo rm /etc/systemd/system/spotify-stats.service /etc/caddy/spotify-stats.caddy
sudo sed -i '\|import /etc/caddy/spotify-stats.caddy|d' /etc/caddy/Caddyfile
sudo systemctl daemon-reload
sudo systemctl reload caddy
```
