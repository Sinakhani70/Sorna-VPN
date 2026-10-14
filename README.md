<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Sorna VPN UI — Ubuntu execution

## Windows installer and real SSH provisioning

The project now also contains a Windows desktop installer. Its source is in
`desktop/`, and the Ubuntu provisioner/control plane is in `remote/`.
Use the generated unsigned setup program under `artifacts/windows/` for
Windows → SSH → Ubuntu installation. The app opens the existing nine-step
installer and requires real server credentials. Verify the SSH fingerprint
with your provider before accepting it. Browser preview cannot run SSH.

```text
npm ci
npm run desktop
npm run package:win
```

Read `docs/IMPLEMENTATION-STATUS.md` before testing on a server. In particular,
multi-location and reverse tunnels, quota/device limits and several advanced
panel editors are incomplete. Actual Ubuntu deployment has not been tested.
The sections below describe the original browser preview.

This is a React/Vite frontend prototype. VPN provisioning, SSH checks,
authentication and server operations are simulated in browser memory.
There is no real VPN backend in this folder. UI source files are preserved.

View your app in AI Studio: https://ai.studio/apps/cb782df2-2019-426e-be29-64a87326a211

## Run on Ubuntu

Prerequisites: Ubuntu, Bash, Node.js 22 LTS or newer, npm, and network access
to the npm registry. A Gemini API key is not needed by the current UI.


Extract the source archive, enter its directory, then run:

```bash
bash scripts/run-ubuntu.sh
```

Open http://127.0.0.1:3000. The script installs the locked dependencies,
checks TypeScript, builds the UI and starts a local preview. Stop with Ctrl+C.
The preview is for local demonstration, not a production VPN service.

For a remote Ubuntu machine, keep the listener local and use an SSH tunnel:

```bash
ssh -L 3000:127.0.0.1:3000 user@server
```

Then open http://127.0.0.1:3000 on your computer.

## Development and static hosting

```bash
npm ci
npm run dev -- --host 127.0.0.1
```

`npm run build` produces `dist/`. An optional loopback Nginx configuration
is in `deploy/nginx.conf`; its root expects the contents of `dist/` under
`/var/www/sorna-ui`. It does not install or configure Nginx automatically.
Do not expose this demo as an authenticated administration service.
Fonts still load from Google Fonts, as in the original UI.

`package-lock.json` is the reproducible npm dependency lock used by the
Ubuntu script. The original Bun lock remains available.
