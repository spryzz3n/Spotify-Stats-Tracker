#!/bin/bash
# Puts Spotify Stats online on an Ubuntu or Debian server. See docs/DEPLOY.md.
#   bash deploy/install.sh stats.example.com     with HTTPS on your domain
#   bash deploy/install.sh                       only the service, on 127.0.0.1:8080
# Run it as your normal user; it asks for sudo itself. Running it again is harmless.
set -euo pipefail
domain=${1:-}
folder=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
data=${SPOTIFY_TRACKER_DIR:-$HOME/.spotify_tracker}

[ "$(id -u)" != 0 ] || { echo "Run it as your normal user, without sudo."; exit 1; }
[[ "$folder$data" != *[[:space:]\|\&%]* ]] || { echo "The folder names can't contain spaces or the characters | & %."; exit 1; }
[[ -z "$domain" || "$domain" =~ ^[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$ ]] || { echo "Give only the name, like stats.example.com"; exit 1; }
[ -f "$data/token.json" ] || { echo "First run:  python3 app.py setup"; exit 1; }
grep -q '"password"' "$data/settings.json" 2>/dev/null || (cd "$folder" && python3 app.py password)

echo "Installing the service..."
sed -e "s|@USER@|$(id -un)|" -e "s|@FOLDER@|$folder|" -e "s|@DATA@|$data|" "$folder/deploy/spotify-stats.service" |
  sudo tee /etc/systemd/system/spotify-stats.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable spotify-stats
sudo systemctl restart spotify-stats

if [ -n "$domain" ]; then
  echo "Setting up HTTPS for $domain..."
  command -v caddy > /dev/null || { sudo apt-get update; sudo apt-get install -y caddy; }
  printf '%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:8080\n}\n' "$domain" | sudo tee /etc/caddy/spotify-stats.caddy > /dev/null
  # Your other sites in the Caddyfile stay as they are.
  grep -qxF 'import /etc/caddy/spotify-stats.caddy' /etc/caddy/Caddyfile ||
    printf '\nimport /etc/caddy/spotify-stats.caddy\n' | sudo tee -a /etc/caddy/Caddyfile > /dev/null
  sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
  sudo systemctl enable caddy
  sudo systemctl reload-or-restart caddy
fi

sleep 2
if ! systemctl is-active --quiet spotify-stats; then
  echo "The service didn't start. Its messages:"
  sudo journalctl -u spotify-stats -n 20 --no-pager
  exit 1
fi
echo "Done: ${domain:+https://}${domain:-http://127.0.0.1:8080 on this server}"
