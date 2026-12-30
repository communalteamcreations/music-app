"use strict";
/* Music App — rainy liquid-glass player. Vanilla JS, no framework, low RAM. */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("musicapp:" + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem("musicapp:" + k, JSON.stringify(v)); }
};
const state = {
  queue: [], index: -1, current: null, lyrics: [], lyricOffset: 0, syncStart: null,
  liked: store.get("liked", []), history: store.get("history", []),
  links: store.get("links", []), posts: store.get("posts", []),
  settings: Object.assign({ palette: 0, layout: "sidebar", rain: 55, blur: 18, lyric: 28, motion: true, meme: true }, store.get("settings", {})),
  sleepTimer: null
};
const audio = $("#audio");
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2000);
}
const fmt = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------- Rain on glass ---------- */
const rain = { drops: [], raf: null };
function startRain(canvas, amount) {
  const ctx = canvas.getContext("2d");
  const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
  resize(); addEventListener("resize", resize);
  rain.drops = Array.from({ length: 140 }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    r: 1 + Math.random() * 3.2, v: .4 + Math.random() * 1.6, wob: Math.random() * 6.28
  }));
  cancelAnimationFrame(rain.raf);
  (function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const n = Math.floor(rain.drops.length * amount / 100);
    for (let i = 0; i < n; i++) {
      const d = rain.drops[i];
      d.y += d.v; d.x += Math.sin(d.wob += .02) * .25;
      if (d.y > canvas.height + 8) { d.y = -8; d.x = Math.random() * canvas.width; }
      const g = ctx.createRadialGradient(d.x - d.r * .3, d.y - d.r * .3, 0, d.x, d.y, d.r);
      g.addColorStop(0, "rgba(255,255,255,.85)"); g.addColorStop(.55, "rgba(255,255,255,.18)"); g.addColorStop(1, "rgba(255,255,255,.03)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.29); ctx.fill();
    }
    rain.raf = requestAnimationFrame(tick);
  })();
}

/* ---------- Tabs / layout ---------- */
function showTab(name) {
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === "tab-" + name));
  $$("#nav button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $("#main").scrollTop = 0;
}
$$("#nav button").forEach(b => b.onclick = () => showTab(b.dataset.tab));
$$("[data-goto]").forEach(b => b.onclick = () => showTab(b.dataset.goto));

/* ---------- Catalog search (Apple catalog, 30s previews) ---------- */
async function searchCatalog(term) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=30`;
  const res = await fetch(url); const data = await res.json();
  return (data.results || []).map(r => ({
    id: "apple:" + r.trackId, title: r.trackName, artist: r.artistName, album: r.collectionName,
    art: (r.artworkUrl100 || "").replace("100x100", "400x400"),
    preview: r.previewUrl, duration: (r.trackTimeMillis || 0) / 1000,
    appleUrl: r.trackViewUrl, source: "catalog"
  }));
}
function trackRow(t, i, queue) {
  const el = document.createElement("div");
  el.className = "track glass" + (state.current?.id === t.id ? " playing" : "");
  el.innerHTML = `<span class="num">${i + 1}</span><img src="${esc(safeMediaUrl(t.art))}" alt="">
    <div class="meta"><div class="t">${esc(t.title)}</div><div class="a">${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}</div></div>
    <span class="dur">${t.duration ? fmt(t.duration) : ""}</span>
    <button class="chip pink">FULL</button>`;
  el.onclick = () => playTrack(t, queue, i);
  el.querySelector(".pink").onclick = e => { e.stopPropagation(); playFull(t); };
  return el;
}
function renderList(el, tracks) {
  el.innerHTML = tracks.length ? "" : `<p class="sub">Nothing here yet.</p>`;
  tracks.forEach((t, i) => el.appendChild(trackRow(t, i, tracks)));
}
$("#searchForm").onsubmit = async e => {
  e.preventDefault();
  const q = $("#searchInput").value.trim(); if (!q) return;
  $("#resultsTitle").textContent = "Searching…"; showTab("search");
  try {
    const tracks = await searchCatalog(q);
    $("#resultsTitle").textContent = `Results for “${q}”`;
    renderList($("#results"), tracks);
    $("#resultsTitle").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch { $("#resultsTitle").textContent = "Search failed — check your connection."; }
};
["chill vibes", "workout", "sad songs", "throwbacks", "focus", "party"].forEach(v => {
  const b = document.createElement("button"); b.className = "chip"; b.textContent = v;
  b.onclick = () => { $("#searchInput").value = v; $("#searchForm").requestSubmit(); };
  $("#vibes").appendChild(b);
});

/* ---------- Playback ---------- */
function playTrack(t, queue = [t], index = 0) {
  state.queue = queue; state.index = index; state.current = t; state.syncStart = null; state.lyricOffset = 0;
  $("#pArt").src = safeMediaUrl(t.art); $("#pTitle").textContent = t.title; $("#pArtist").textContent = t.artist || "";
  $("#cinemaArt").src = safeMediaUrl(t.art);
  $("#fullBtn").hidden = !(t.appleUrl || t.spotifyUrl);
  $("#likeBtn").textContent = state.liked.some(x => x.id === t.id) ? "♥" : "♡";
  const src = safeMediaUrl(t.preview) || safeMediaUrl(t.localUrl);
  if (src) { audio.src = src; audio.play().catch(() => toast("Tap play to start")); }
  else playFull(t);
  state.history = [t, ...state.history.filter(x => x.id !== t.id)].slice(0, 30);
  store.set("history", state.history); renderHome();
  loadLyrics(t);
}
// Only ever embed the real Apple/Spotify hosts. A pasted or stored link is
// untrusted: substring checks let lookalike hosts (music.apple.com.evil.com),
// userinfo tricks (music.apple.com@evil.com) and javascript:/data: URLs into
// the iframe. Parse and check protocol + exact hostname, then rebuild the
// embed URL from the path only.
function parseServiceUrl(raw, host) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && u.hostname === host && !u.username && !u.password ? u : null;
  } catch { return null; }
}
const safeMediaUrl = raw => /^(https:|blob:)/.test(raw || "") ? raw : "";
function playFull(t) {
  // Official embeds work properly in the desktop app (no blocked nested frame).
  let src = null, title = "Full song player";
  const apple = t.appleUrl && parseServiceUrl(t.appleUrl, "music.apple.com");
  const spotify = t.spotifyUrl && parseServiceUrl(t.spotifyUrl, "open.spotify.com");
  if (apple) {
    src = `https://embed.music.apple.com${apple.pathname}${apple.search}`;
    title = "🍎 Apple Music — full song";
  } else if (spotify) {
    const m = spotify.pathname.match(/^\/(track|album|playlist|artist)\/([A-Za-z0-9]+)/);
    if (m) { src = `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator`; title = "🟢 Spotify — full song"; }
  }
  if (!src) { toast("No full-song link for this track"); return; }
  audio.pause();
  $("#embedTitle").textContent = title;
  $("#embedWrap").classList.toggle("playlist", /playlist|album/.test(src));
  $("#embedFrame").src = src; $("#embedWrap").hidden = false;
  state.syncStart = Date.now();
  if (t.title && t.artist) loadLyrics(t);
}
$("#embedClose").onclick = () => { $("#embedWrap").hidden = true; $("#embedFrame").src = ""; };
$("#fullBtn").onclick = () => state.current && playFull(state.current);
$("#playBtn").onclick = () => {
  if (!audio.paused) checkSabrina420(audio.currentTime);
  else if (!$("#embedWrap").hidden && state.syncStart)
    checkSabrina420((Date.now() - state.syncStart) / 1000);
  audio.paused ? audio.play() : audio.pause();
};
audio.onplay = () => $("#playBtn").textContent = "⏸";
audio.onpause = () => { $("#playBtn").textContent = "▶"; checkSabrina420(audio.currentTime); };
audio.onended = () => step(1);
function step(d) {
  const n = state.index + d;
  if (n >= 0 && n < state.queue.length) playTrack(state.queue[n], state.queue, n);
}
$("#nextBtn").onclick = () => step(1);
$("#prevBtn").onclick = () => step(-1);
audio.ontimeupdate = () => {
  $("#tCur").textContent = fmt(audio.currentTime);
  $("#tDur").textContent = fmt(audio.duration);
  if (audio.duration) $("#seek").value = audio.currentTime / audio.duration * 1000;
  updateLyrics(audio.currentTime);
};
$("#seek").oninput = e => { if (audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration; };
$("#vol").oninput = e => audio.volume = e.target.value / 100;
$("#likeBtn").onclick = () => {
  const t = state.current; if (!t) return;
  const has = state.liked.some(x => x.id === t.id);
  state.liked = has ? state.liked.filter(x => x.id !== t.id) : [t, ...state.liked];
  store.set("liked", state.liked); $("#likeBtn").textContent = has ? "♡" : "♥";
  toast(has ? "Removed from Liked" : "Liked"); renderLibrary();
};

/* ---------- Synced karaoke lyrics (LRCLIB) ---------- */
function parseLrc(text) {
  return (text || "").split("\n").map(line => {
    const m = line.match(/\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/);
    return m ? { time: +m[1] * 60 + +m[2], text: m[3] } : null;
  }).filter(Boolean).sort((a, b) => a.time - b.time);
}
const clean = s => (s || "").replace(/\(.*?\)|\[.*?\]/g, "").replace(/feat\..*$/i, "").trim();
async function fetchLyrics(title, artist) {
  const tries = [
    `https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`,
    `https://lrclib.net/api/search?track_name=${encodeURIComponent(clean(title))}&artist_name=${encodeURIComponent(clean(artist))}`,
    `https://lrclib.net/api/search?q=${encodeURIComponent(clean(title) + " " + clean(artist))}`
  ];
  for (const url of tries) {
    try {
      const r = await fetch(url);
      if (r.status === 429) { await new Promise(x => setTimeout(x, 1200)); continue; }
      if (!r.ok) continue;
      const d = await r.json();
      const hit = Array.isArray(d) ? d.find(x => x.syncedLyrics) || d[0] : d;
      if (hit?.syncedLyrics) return parseLrc(hit.syncedLyrics);
      if (hit?.plainLyrics) return hit.plainLyrics.split("\n").map((text, i) => ({ time: i * 4, text }));
    } catch { /* try next */ }
  }
  return [];
}
async function loadLyrics(t) {
  $("#lyricsMeta").textContent = `${t.title} — ${t.artist || ""}`;
  $("#lyricsBox").innerHTML = `<div class="lyric-line active">Finding lyrics…</div>`;
  state.lyrics = t.ownLyrics ? parseLrc(t.ownLyrics) : await fetchLyrics(t.title, t.artist || "");
  $("#lyricsBox").innerHTML = state.lyrics.length
    ? state.lyrics.map((l, i) => `<div class="lyric-line" data-i="${i}">${esc(l.text) || "♪"}</div>`).join("")
    : `<div class="lyric-line active">Lyrics not found for this one yet.</div>`;
}
function updateLyrics(now) {
  if (!state.lyrics.length) return;
  const t = now + state.lyricOffset;
  let active = -1;
  state.lyrics.forEach((l, i) => { if (t >= l.time) active = i; });
  $$(".lyric-line").forEach((el, i) => {
    el.classList.toggle("active", i === active);
    if (i === active) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      $("#cinemaLyrics").textContent = state.lyrics[i].text;
    }
  });
}
setInterval(() => { // full-song embed has no position API: sync timer + nudges
  if (state.syncStart && !$("#embedWrap").hidden)
    updateLyrics((Date.now() - state.syncStart) / 1000);
}, 250);
$("#syncStart").onclick = () => { state.syncStart = Date.now(); toast("Lyrics sync started"); };
$("#syncMinus").onclick = () => { state.lyricOffset -= 2; $("#syncInfo").textContent = `Offset ${state.lyricOffset}s`; };
$("#syncPlus").onclick = () => { state.lyricOffset += 2; $("#syncInfo").textContent = `Offset ${state.lyricOffset}s`; };

/* ---------- Library: links, playlists ---------- */
function linkKind(url) {
  const apple = parseServiceUrl(url, "music.apple.com");
  if (apple) return apple.pathname.includes("/playlist/") ? "apple-playlist" : "apple";
  const spotify = parseServiceUrl(url, "open.spotify.com");
  if (spotify) return spotify.pathname.startsWith("/playlist/") ? "spotify-playlist" : "spotify";
  return null;
}
async function resolveLink(url) {
  const kind = linkKind(url);
  if (!kind) throw new Error("That doesn't look like an Apple Music or Spotify link.");
  let title = url, art = "";
  try {
    if (kind.startsWith("spotify")) {
      const d = await (await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`)).json();
      title = d.title || title; art = d.thumbnail_url || "";
    } else {
      const id = url.match(/\/(\d+)(?:\?|$)/)?.[1] || url.match(/pl\.([A-Za-z0-9.-]+)/)?.[1];
      if (id && !url.includes("playlist")) {
        const d = await (await fetch(`https://itunes.apple.com/lookup?id=${id}`)).json();
        const r = d.results?.[0];
        if (r) { title = r.trackName || r.collectionName || title; art = (r.artworkUrl100 || "").replace("100x100", "400x400"); }
      } else title = "Apple Music playlist";
    }
  } catch { /* keep fallback title */ }
  return { id: "link:" + url, title, artist: kind.startsWith("apple") ? "Apple Music" : "Spotify",
           art, appleUrl: kind.startsWith("apple") ? url : null,
           spotifyUrl: kind.startsWith("spotify") ? url : null, kind, source: "link" };
}
async function addLink(url) {
  const item = await resolveLink(url.trim());
  state.links = [item, ...state.links.filter(x => x.id !== item.id)];
  store.set("links", state.links); renderLibrary(); renderPlaylists();
  toast("Added to Library"); showTab(item.kind.includes("playlist") ? "playlists" : "library");
  if (item.kind.includes("playlist")) openPlaylist(item);
}
$("#appleLinkForm").onsubmit = e => { e.preventDefault(); addLink($("#appleLink").value).catch(err => toast(err.message)); };
$("#spotifyLinkForm").onsubmit = e => { e.preventDefault(); addLink($("#spotifyLink").value).catch(err => toast(err.message)); };
$("#appleSignIn").onclick = () => openExternal("https://music.apple.com");
$("#spotifySignIn").onclick = () => openExternal("https://open.spotify.com");
function openExternal(url) {
  // In Tauri this opens the system browser; in a plain browser, a new tab.
  window.open(url, "_blank", "noopener,noreferrer");
  markConnected(url.includes("apple") ? "Apple Music" : "Spotify");
}
function markConnected(name) {
  store.set("connected", name);
  $("#connStatus").textContent = `Connected: ${name}`;
  toast(`${name} — sign in there, then paste a link here`);
}
async function openPlaylist(item) {
  showTab("playlists");
  const view = $("#playlistView");
  view.innerHTML = `<div class="glass card"><h2>${esc(item.title)}</h2>
    <p class="sub">Full playlist plays in the official player inside this app.</p>
    <div class="row gap"><button class="primary" id="plPlay">▶ Play full playlist</button></div>
    <div id="plTracks" class="tracklist"></div></div>`;
  $("#plPlay").onclick = () => playFull(item);
  // Best-effort public track listing via Apple catalog search of the playlist title.
  $("#plTracks").innerHTML = `<p class="sub">Loading songs…</p>`;
  try {
    const tracks = item.appleUrl ? await searchCatalog(item.title) : [];
    $("#plTracks").innerHTML = tracks.length
      ? `<p class="sub">${tracks.length} songs · ${fmt(tracks.reduce((a, t) => a + (t.duration || 0), 0))} total (catalog matches)</p>` : "";
    tracks.forEach((t, i) => $("#plTracks").appendChild(trackRow(t, i, tracks)));
  } catch { $("#plTracks").innerHTML = ""; }
}
function renderPlaylists() {
  const pls = state.links.filter(x => x.kind?.includes("playlist"));
  $("#playlistView").innerHTML = pls.length ? "" : `<p class="sub">Paste a playlist link in Settings → Connect accounts.</p>`;
  pls.forEach(p => {
    const el = document.createElement("div"); el.className = "track glass";
    el.innerHTML = `<img src="${esc(safeMediaUrl(p.art))}" alt=""><div class="meta"><div class="t">${esc(p.title)}</div><div class="a">${esc(p.artist)} playlist</div></div>`;
    el.onclick = () => openPlaylist(p);
    $("#playlistView").appendChild(el);
  });
}
function renderLibrary() {
  renderList($("#libraryLinks"), state.links);
  renderList($("#likedList"), state.liked);
  renderList($("#postsList"), state.posts);
}
function renderHome() {
  renderList($("#historyList"), state.history.slice(0, 8));
  const grid = $("#homeGrid"); grid.innerHTML = "";
  [...state.links, ...state.liked].slice(0, 8).forEach(t => {
    const c = document.createElement("div"); c.className = "glass card"; c.style.cursor = "pointer";
    c.innerHTML = `<img src="${esc(safeMediaUrl(t.art))}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px" alt="">
      <strong>${esc(t.title)}</strong><span class="sub">${esc(t.artist || "")}</span>`;
    c.onclick = () => t.kind?.includes("playlist") ? openPlaylist(t) : playTrack(t);
    grid.appendChild(c);
  });
  if (!grid.children.length) grid.innerHTML = `<p class="sub">Connect Apple Music or Spotify in Settings, or search a song.</p>`;
}

/* ---------- Local files + post your music ---------- */
$("#localFiles").onchange = e => {
  const tracks = [...e.target.files].map(f => ({
    id: "local:" + f.name, title: f.name.replace(/\.[^.]+$/, ""), artist: "Local file",
    art: "", localUrl: URL.createObjectURL(f), source: "local"
  }));
  if (tracks.length) { playTrack(tracks[0], tracks, 0); toast(`${tracks.length} local file(s) queued`); }
};
$("#postAudio").onchange = e => $("#postAudioName").textContent = e.target.files[0]?.name || "";
$("#postForm").onsubmit = e => {
  e.preventDefault();
  const f = $("#postAudio").files[0]; if (!f) return;
  const post = {
    id: "post:" + Date.now(), title: $("#postTitle").value, artist: $("#artistName").value,
    art: "", localUrl: URL.createObjectURL(f), ownLyrics: $("#postLyrics").value, source: "post"
  };
  state.posts = [post, ...state.posts];
  // Audio bytes stay on this device for the session; metadata persists.
  store.set("posts", state.posts.map(({ localUrl, ...rest }) => rest));
  store.set("artist", post.artist);
  renderLibrary(); toast("Posted — plays in full here"); playTrack(post);
};

/* ---------- Spotify OAuth PKCE (user's own Client ID) ---------- */
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
$("#spotifyConnect").onclick = async () => {
  const clientId = $("#spotifyClientId").value.trim();
  if (!clientId) { toast("Paste your Spotify Client ID first"); return; }
  store.set("spotifyClientId", clientId);
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem("spotifyVerifier", verifier);
  const oauthState = b64url(crypto.getRandomValues(new Uint8Array(24)));
  sessionStorage.setItem("spotifyState", oauthState);
  const redirect = location.origin + location.pathname;
  const params = new URLSearchParams({
    client_id: clientId, response_type: "code", redirect_uri: redirect, state: oauthState,
    code_challenge_method: "S256", code_challenge: challenge,
    scope: "playlist-read-private playlist-read-collaborative user-library-read"
  });
  $("#spotifySyncInfo").textContent = `Add this redirect URI in your Spotify app settings: ${redirect}`;
  openExternal(`https://accounts.spotify.com/authorize?${params}`);
};
async function spotifyCallback() {
  const qs = new URLSearchParams(location.search);
  const code = qs.get("code");
  const clientId = store.get("spotifyClientId", "");
  const verifier = sessionStorage.getItem("spotifyVerifier");
  const expectedState = sessionStorage.getItem("spotifyState");
  if (!code || !clientId || !verifier) return;
  sessionStorage.removeItem("spotifyVerifier"); sessionStorage.removeItem("spotifyState");
  if (!expectedState || qs.get("state") !== expectedState) { toast("Spotify sign-in blocked (bad state)"); history.replaceState({}, "", location.pathname); return; }
  try {
    const tok = await (await fetch("https://accounts.spotify.com/api/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code,
        redirect_uri: location.origin + location.pathname, code_verifier: verifier })
    })).json();
    if (!tok.access_token) throw new Error("Spotify sign-in failed");
    const pls = await (await fetch("https://api.spotify.com/v1/me/playlists?limit=50",
      { headers: { Authorization: "Bearer " + tok.access_token } })).json();
    (pls.items || []).forEach(p => state.links.unshift({
      id: "link:" + p.external_urls.spotify, title: p.name, artist: "Spotify",
      art: p.images?.[0]?.url || "", spotifyUrl: p.external_urls.spotify,
      kind: "spotify-playlist", source: "link"
    }));
    store.set("links", state.links); markConnected("Spotify");
    renderLibrary(); renderPlaylists(); renderHome();
    toast(`Synced ${(pls.items || []).length} Spotify playlists`);
    history.replaceState({}, "", location.pathname);
  } catch (err) { toast(err.message); }
}

/* ---------- Customize / mini / cinema / sleep ---------- */
const PALETTES = [
  ["#7c3aed", "#ec4899", "#06b6d4"], ["#0ea5e9", "#22d3ee", "#a78bfa"],
  ["#f43f5e", "#f59e0b", "#ec4899"], ["#10b981", "#06b6d4", "#3b82f6"],
  ["#f59e0b", "#ef4444", "#ec4899"], ["#6366f1", "#8b5cf6", "#d946ef"],
  ["#14b8a6", "#84cc16", "#facc15"], ["#334155", "#64748b", "#38bdf8"]
];
PALETTES.forEach((p, i) => {
  const b = document.createElement("button"); b.className = "palette";
  b.style.background = `linear-gradient(135deg,${p.join(",")})`; b.title = `Palette ${i + 1}`;
  b.onclick = () => { state.settings.palette = i; applySettings(); toast("Palette changed"); };
  $("#palettes").appendChild(b);
});
$$(".layoutBtn").forEach(b => b.onclick = () => { state.settings.layout = b.dataset.layout; applySettings(); });
$("#rainRange").oninput = e => { state.settings.rain = +e.target.value; applySettings(false); };
$("#blurRange").oninput = e => { state.settings.blur = +e.target.value; applySettings(false); };
$("#lyricRange").oninput = e => { state.settings.lyric = +e.target.value; applySettings(false); };
$("#motionToggle").onchange = e => { state.settings.motion = e.target.checked; applySettings(false); };
$("#memeToggle").onchange = e => {
  state.settings.meme = e.target.checked; applySettings();
  toast(e.target.checked ? "😂 Meme mode ON" : "Meme mode off. Boring.");
};
function applySettings(save = true) {
  const s = state.settings, p = PALETTES[s.palette] || PALETTES[0];
  document.documentElement.style.setProperty("--c1", p[0]);
  document.documentElement.style.setProperty("--c2", p[1]);
  document.documentElement.style.setProperty("--c3", p[2]);
  document.documentElement.style.setProperty("--blur", s.blur + "px");
  document.documentElement.style.setProperty("--lyric", s.lyric + "px");
  document.body.className = document.body.className.replace(/layout-\w+/g, "").trim() +
    (s.layout !== "sidebar" ? ` layout-${s.layout}` : "") + (s.motion ? "" : " no-motion");
  $("#rainRange").value = s.rain; $("#blurRange").value = s.blur;
  $("#lyricRange").value = s.lyric; $("#motionToggle").checked = s.motion;
  $("#memeToggle").checked = s.meme !== false;
  $("#hitsSection").hidden = s.meme === false;
  startRain($("#rain"), s.motion ? s.rain : 0);
  if (save) store.set("settings", s);
}
let mini = false;
$("#miniBtn").onclick = async () => {
  mini = !mini; document.body.classList.toggle("mini", mini);
  try { await window.__TAURI__?.core.invoke("set_mini_player", { mini }); } catch { /* browser */ }
  toast(mini ? "Mini player" : "Full player");
};
$("#cinemaBtn").onclick = () => { $("#cinema").hidden = false; startRain($("#cinemaRain"), state.settings.rain); };
$("#cinemaClose").onclick = () => { $("#cinema").hidden = true; applySettings(false); };
$$(".sleepBtn").forEach(b => b.onclick = () => {
  clearTimeout(state.sleepTimer);
  const min = +b.dataset.min;
  $("#sleepInfo").textContent = min ? `Stops in ${min} min` : "";
  if (min) state.sleepTimer = setTimeout(() => { audio.pause(); $("#embedClose").click(); toast("Sleep timer — good night"); }, min * 60000);
  toast(min ? `Sleep timer ${min} min` : "Sleep timer off");
});

/* ---------- Meme easter eggs (Settings → Meme mode) ---------- */
const memeOn = () => state.settings.meme !== false;
const RICK = {
  id: "apple:1773293184", title: "Never Gonna Give You Up", artist: "Rick Astley",
  album: "Whenever You Need Somebody",
  art: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/db/9e/2a/db9e2ae0-cb9f-f2a9-2774-de399dff2580/4099964133639.jpg/400x400bb.jpg",
  preview: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/ae/6a/21/ae6a2188-3402-214d-be3e-10473798d770/mzaf_1639432720182834181.plus.aac.p.m4a",
  duration: 213, appleUrl: "https://music.apple.com/us/album/never-gonna-give-you-up/1773292758?i=1773293184",
  source: "catalog"
};
function memeSurprise(emoji, title, text, confetti = false) {
  $("#memeEmoji").textContent = emoji;
  $("#memeTitle").textContent = title;
  $("#memeText").textContent = text;
  $("#memeOverlay").hidden = false;
  if (confetti) rainConfetti();
}
$("#memeClose").onclick = () => $("#memeOverlay").hidden = true;
$("#memeOverlay").onclick = e => { if (e.target.id === "memeOverlay") $("#memeOverlay").hidden = true; };
function rainConfetti() {
  const colors = ["#ec4899", "#7c3aed", "#06b6d4", "#facc15", "#10b981", "#f43f5e"];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    c.style.left = Math.random() * 100 + "vw";
    c.style.background = colors[i % colors.length];
    c.style.animationDuration = 1.6 + Math.random() * 1.8 + "s";
    c.style.animationDelay = Math.random() * .5 + "s";
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 4200);
  }
}
function rickroll() {
  playTrack(RICK);
  memeSurprise("🕺", "You just got rickrolled 😂",
    "Never gonna give you up, never gonna let you down 🎶 (Hit FULL in the player for the whole song.)", true);
  toast("😂 rickrolled");
}
// "Hits" row: looks legit, every card is Rick. Catalog-fresh titles/artwork,
// Rick filtered out of the decoys so nobody sees it coming.
const HIT_FALLBACKS = [
  ["Espresso", "Sabrina Carpenter"], ["Birds of a Feather", "Billie Eilish"],
  ["Die With A Smile", "Lady Gaga & Bruno Mars"], ["APT.", "ROSÉ & Bruno Mars"],
  ["Golden", "HUNTR/X"], ["Ordinary", "Alex Warren"],
  ["Manchild", "Sabrina Carpenter"], ["Lose Control", "Teddy Swims"]
];
async function renderHits() {
  const row = $("#hitsRow");
  let decoys = [];
  try {
    decoys = (await searchCatalog("top hits"))
      .filter(t => !/rick astley/i.test(t.artist) && !/never gonna give you up/i.test(t.title))
      .slice(0, 10);
  } catch { /* offline: fallbacks below */ }
  if (!decoys.length)
    decoys = HIT_FALLBACKS.map(([title, artist]) => ({ title, artist, art: "" }));
  row.innerHTML = "";
  decoys.forEach((t, i) => {
    const c = document.createElement("div");
    c.className = "glass hit-card";
    c.innerHTML = `<div class="rank">#${i + 1} HIT</div>` +
      (safeMediaUrl(t.art) ? `<img src="${esc(safeMediaUrl(t.art))}" alt="">` : `<div class="hit-tile">🔥</div>`) +
      `<div class="t">${esc(t.title)}</div><div class="a">${esc(t.artist)}</div>`;
    c.onclick = () => memeOn() ? rickroll() : playTrack(t);
    row.appendChild(c);
  });
}
// Sabrina Carpenter + pause at exactly 4:20 (260s ±1s) = surprise. Only Sabrina.
const isSabrina420 = (artist, seconds) =>
  /sabrina carpenter/i.test(artist || "") && Math.abs(seconds - 260) <= 1;
let last420At = 0;
function checkSabrina420(seconds) {
  if (!memeOn() || !state.current) return;
  if (!isSabrina420(state.current.artist, seconds)) return;
  if (Date.now() - last420At < 10000) return; // once per pause-spree
  last420At = Date.now();
  memeSurprise("✨", "4:20. Nice. 😏",
    "You paused Sabrina Carpenter at exactly 4:20. She would be so proud. Espresso, anyone? ☕", true);
  toast("✨ 4:20 Sabrina moment");
}
// Secret #3: click the logo 5 times fast → disco rain.
let logoClicks = 0, logoTimer;
$("#logo").onclick = () => {
  if (!memeOn()) return;
  clearTimeout(logoTimer);
  logoTimer = setTimeout(() => logoClicks = 0, 2000);
  if (++logoClicks >= 5) {
    logoClicks = 0;
    document.body.classList.toggle("disco");
    const on = document.body.classList.contains("disco");
    if (on) rainConfetti();
    toast(on ? "🪩 Disco rain unlocked" : "Disco off. Back to rain.");
  }
};

/* ---------- Init ---------- */
const connected = store.get("connected", "");
if (connected) $("#connStatus").textContent = `Connected: ${connected}`;
$("#artistName").value = store.get("artist", "");
applySettings(false); renderHome(); renderLibrary(); renderPlaylists(); spotifyCallback(); renderHits();
searchCatalog("top hits").then(t => renderList($("#results"), t)).catch(() => {});
