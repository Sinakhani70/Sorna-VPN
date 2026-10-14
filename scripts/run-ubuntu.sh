#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v node >/dev/null || { echo 'Install Node.js 22 LTS first.' >&2; exit 1; }
command -v npm >/dev/null || { echo 'npm is required.' >&2; exit 1; }
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("Node.js 22 or newer is required"); process.exit(1); }'
echo 'Sorna UI demo: VPN operations and login are simulated.'
npm ci --no-audit --no-fund
npm run lint
npm run build
exec npm run preview -- --host 127.0.0.1 --port 3000 --strictPort
