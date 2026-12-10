#!/usr/bin/env bash
# Sets up Graphite's web version on a fresh Ubuntu cloud host (致远一号 ECS: arm64 or x86-64), as root.
#   1. Copy the app here first:  scp graphite-web.tar.gz root@HOST:/root/
#   2. Run:                       bash setup-server.sh /root/graphite-web.tar.gz
# Safe to run again for an update: the app folder is replaced, accounts and notes (/srv/graphite-data) and
# the settings file (/opt/graphite/cloud/cloud.env) stay.
set -euo pipefail
TARBALL="${1:?usage: setup-server.sh graphite-web.tar.gz}"
APP=/opt/graphite
DATA=/srv/graphite-data
NODE_VERSION=22.12.0

# Node.js (from the npmmirror copy of nodejs.org, which is quick from campus)
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  case "$(uname -m)" in aarch64|arm64) ARCH=arm64 ;; x86_64) ARCH=x64 ;; *) echo "unsupported CPU $(uname -m)"; exit 1 ;; esac
  curl -fsSL "https://npmmirror.com/mirrors/node/v$NODE_VERSION/node-v$NODE_VERSION-linux-$ARCH.tar.xz" -o /tmp/node.tar.xz
  tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1
fi
node -v

# A user without a login for the app to run as
id graphite >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin graphite
mkdir -p "$DATA"
chown graphite:graphite "$DATA"
chmod 700 "$DATA"

# The app (keeping cloud.env across updates)
KEEP=""
[ -f "$APP/cloud/cloud.env" ] && KEEP=$(mktemp) && cp "$APP/cloud/cloud.env" "$KEEP"
rm -rf "$APP.new" && mkdir -p "$APP.new"
tar -xzf "$TARBALL" -C "$APP.new"
(cd "$APP.new" && npm ci --omit=dev --no-audit --no-fund --registry=https://registry.npmmirror.com)
rm -rf "$APP" && mv "$APP.new" "$APP"
if [ -n "$KEEP" ]; then cp "$KEEP" "$APP/cloud/cloud.env"; rm -f "$KEEP"; fi
if [ ! -f "$APP/cloud/cloud.env" ]; then cp "$APP/cloud/cloud.env.example" "$APP/cloud/cloud.env"; fi
chown root:graphite "$APP/cloud/cloud.env"
chmod 640 "$APP/cloud/cloud.env"

# A service that starts with the machine and restarts if it stops
cat > /etc/systemd/system/graphite.service <<EOF
[Unit]
Description=Graphite web
After=network-online.target
Wants=network-online.target

[Service]
User=graphite
Group=graphite
WorkingDirectory=$APP
Environment=GRAPHITE_DATA=$DATA
Environment=PORT=80
ExecStart=/usr/local/bin/node $APP/cloud/cloud.js
Restart=always
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DATA
ProtectHome=true
PrivateTmp=true
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable graphite >/dev/null
systemctl restart graphite
sleep 2
systemctl --no-pager --lines=5 status graphite || true
curl -fsS http://127.0.0.1/healthz && echo && echo "Graphite is running on port 80."
