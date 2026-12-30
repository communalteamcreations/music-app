# 🎧 Music App

A free, open-source, **lightweight music player for Mac, Windows and Linux** — rainy liquid-glass UI, word-by-word synced lyrics, and your own Apple Music / Spotify account doing the actual streaming. Built with [Tauri](https://tauri.app) (Rust + web frontend, no embedded Chromium), so it sips RAM instead of eating it.

Inspired by the idea behind [Overglow](https://overglow.fun), with our own flavor: rain droplets on frosted glass, multi-color gradients, deep customization, Apple Music **and** Spotify, and posting your own music.

<!-- TODO: screenshots — drop images in docs/ and link them here -->

## Features

- 🌧️ **Rainy liquid-glass UI** — real backdrop blur, refraction highlights, animated rain droplets, morphing color blobs, springy motion
- 🎨 **Super customizable** — 8 multi-color palettes, layout (sidebar / bottom bar / top tabs, optional), rain amount, glass blur, lyric size, motion on/off — all in Settings, all saved
- 🧭 **Sidebar + tabs** — Home, Search, Lyrics, Library, Playlists, Post music, Settings
- 🔍 **Catalog search** with instant 30-second previews; search jumps straight to results
- 🎤 **Karaoke lyrics** — synced line-by-line highlighting with auto-scroll (LRCLIB), plus a sync timer with ±2s nudges for full-song playback
- 🎵 **Playlist pages** — songs listed in order with artwork, artist, album and length, total runtime, Play/Shuffle
- 🍎 **Apple Music connect** — sign in on Apple's own website (no developer account), paste playlist/album/song links, full songs play in Apple's official player inside the app
- 🟢 **Spotify connect** — same link flow, plus optional official OAuth (PKCE) library sync using your own free Spotify app Client ID
- ⬆️ **Post your own music** — artist sign-up, upload a track, it plays in full with your own timestamped lyrics
- 📁 **Local files**, 🪟 **mini player** (real window resize), 🎬 **Cinema mode** (full-screen art + lyrics + rain), 😴 **sleep timer**, ♥ liked songs, history
- 🔔 Toasts that vanish in ~2 seconds

## How playback works (honest limits)

The songs belong to Apple/Spotify's catalogs, so full-length playback always runs through **your** account in their official player — that's how artists get paid and how every legit player (including Overglow) does it.

| Source | Full songs? | Needs |
|---|---|---|
| Apple Music link / embed | ✅ in-app official player | Active Apple Music subscription; sign in once |
| Spotify link / embed | ✅ in-app official player | Spotify Premium for full playback in embeds |
| Spotify library sync | Playlists import automatically | Your own free Spotify app Client ID (developer.spotify.com) |
| Apple Music library sync | Not automatic | Apple MusicKit developer token ($99/yr Apple Developer) — optional field in Settings |
| Catalog previews | 30 seconds | Nothing |
| Local files / your uploads | ✅ full, anywhere | Nothing |

This app never sees your Apple/Spotify password — sign-in happens on their websites.

## Build it

Prereqs: [Node.js](https://nodejs.org) 18+, [Rust](https://rustup.rs), and Tauri's platform deps ([guide](https://tauri.app/start/prerequisites/)).

```bash
npm install
npm run dev     # run the desktop app in dev mode
npm run build   # build installers for your OS
```

- **macOS:** produces `.app` / `.dmg` (universal binary in CI)
- **Windows:** produces `.msi` / `.exe` (NSIS)
- **Linux:** produces `.deb` / `.AppImage` / `.rpm`

Linux build deps (Debian/Ubuntu):

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libsoup-3.0-dev
```

No Rust handy? The frontend is plain HTML/CSS/JS with zero dependencies — preview it in a browser:

```bash
npm run serve   # http://localhost:5173
```

Releases for all three OSes are built by GitHub Actions (`.github/workflows/release.yml`) on version tags.

## Project layout

```
src/                  Frontend (vanilla JS — index.html, styles.css, app.js)
src-tauri/            Rust shell (Tauri v2): window, mini-player command, bundling
.github/workflows/    Mac/Windows/Linux release builds
docs/                 Screenshots etc.
```

## Contributing

Issues and PRs welcome. Keep it lightweight: no heavy frameworks, no tracking, respect Apple/Spotify playback rules (official players only — no ripping or circumventing DRM).

## License

[MIT](LICENSE) © Communal Creations

## Installers bundle everything

End users install **nothing else** — no Node, no Rust, no separate runtime. The only thing they bring is their own Spotify/Apple Music account.

- **Windows (.exe NSIS / .msi):** the Microsoft Edge WebView2 bootstrapper is embedded in the installer (`webviewInstallMode: embedBootstrapper`), so WebView2 is installed automatically if missing. Per-user install, no admin needed.
- **macOS (.dmg, universal Intel + Apple Silicon):** self-contained `.app` using the system WKWebView — nothing to install alongside it.
- **Linux:** `.AppImage` (bundled media framework, runs anywhere) and `.deb` (declares its WebKitGTK/GTK dependencies so the package manager pulls them automatically).

Release installers for all three are built by GitHub Actions on version tags and attached to the GitHub Release — download, install, open, sign in to your music account. Done.
