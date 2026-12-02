# Pomfret Astro Network — NINA plugin

Installable build **0.2.0** (mount pointing + safety-monitor piggyback).

## Install (Windows + NINA 3)

1. Quit NINA.
2. Unzip [`dist/PomfretAstro.Network-Plugin-0.2.0.zip`](dist/PomfretAstro.Network-Plugin-0.2.0.zip), or copy the folder [`dist/PomfretAstro.MountTelemetry/`](dist/PomfretAstro.MountTelemetry/) into:

   `%LOCALAPPDATA%\NINA\Plugins\3.0.0\`

   Final path:

   `%LOCALAPPDATA%\NINA\Plugins\3.0.0\PomfretAstro.MountTelemetry\PomfretAstro.MountTelemetry.dll`

3. Remove any old `PomfretAstro.MountTelemetry.bak-*` folders under `Plugins\3.0.0` (NINA loads every subfolder).
4. Start NINA → Options → Plugins → **Pomfret Astro Network**.

### Settings

| Field | Pomfret | Other site (e.g. Cygnus) |
|-------|---------|---------------------------|
| Enable HTTP telemetry | on | on |
| POST URL | `https://www.pomfretastro.org/api/imaging/mount-pointing` | same URL with `?site=<siteId>` (e.g. `?site=cygnus`) |
| Shared secret | Vercel `NINA_MOUNT_TELEMETRY_SECRET` | same secret |
| Station ID | leave empty | set to the site id (e.g. `cygnus`) |

## Source

`PomfretAstro.MountTelemetry/` is the **0.2.0** C# project. There is no separate V1 tree in this repo; 0.1.0 existed only as an older git revision of these same files.
