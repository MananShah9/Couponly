#!/bin/sh
# One-time installation on DietPi. Only run from a reviewed local checkout.
set -eu
umask 022
: "${HOST:?Set HOST to the Pi LAN IPv4 address}"
: "${LAN:?Set LAN to the trusted IPv4 subnet in CIDR notation}"
python3 - "$HOST" "$LAN" <<'PY'
import ipaddress,sys
host=ipaddress.IPv4Address(sys.argv[1])
lan=ipaddress.IPv4Network(sys.argv[2])
if host not in lan or not lan.is_private:
    raise SystemExit("Use the Pi's private LAN address and its subnet")
PY
app=/opt/couponly
data=/var/lib/couponly
for user in couponly couponly-build; do
  if ! id "$user" >/dev/null 2>&1; then
    useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$user"
  fi
done
install -d -m 755 -o root -g root "$app" "$app/releases" /etc/couponly /usr/local/lib/couponly
install -d -m 700 -o couponly -g couponly "$data"
install -d -m 700 -o couponly-build -g couponly-build /var/cache/couponly-update
printf 'HOST=%s\nLAN=%s\n' "$HOST" "$LAN" >/etc/couponly/network
if [ ! -e "$app/.env" ]; then
  install -m 640 -o root -g couponly .env.example "$app/.env"
fi
if [ ! -e "$data/wallet.sqlite" ] && [ -e data/preview.json ]; then
  install -m 600 -o couponly -g couponly data/preview.json "$data/preview.json"
fi
if [ ! -e "$app/current" ]; then
  baseline="$app/releases/bootstrap"
  install -d -m 755 "$baseline/public"
  install -m 644 public/* "$baseline/public/"
  install -m 644 server.py router_ai.py "$baseline/"
  ln -s "$baseline" "$app/current"
fi
install -m 644 deploy/update.py /usr/local/lib/couponly/update.py
install -m 644 couponly.service deploy/couponly-update.service deploy/couponly-update.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable couponly.service
systemctl restart couponly.service
systemctl enable --now couponly-update.timer
systemctl is-active couponly.service couponly-update.timer
