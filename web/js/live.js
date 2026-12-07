/* Now playing: asks /api/now every 5 seconds and moves the progress bar between. */
import { get } from "./api.js";
import { accentOf, cover } from "./ui/cover.js";
import { $, h } from "./ui/dom.js";
import { clock } from "./ui/format.js";
import { setMusic } from "./visualizer.js";

const POLL_MS = 5000;
const LABELS = { playing: "Playing now", paused: "Paused", idle: "Nothing playing", error: "Live updates unavailable" };
let now = null, receivedAt = 0, nextPoll = 0, onVersion = () => {};

const isSong = x => x?.state === "playing" || x?.state === "paused";
const identity = x => x && [isSong(x) || x.state, x.uri, x.name, x.art, x.message].join("|");

async function tint(item) {
  let colour = "#f4f4f4";
  if (isSong(item)) colour = await accentOf(item).catch(() => colour);
  if (identity(item) === identity(now)) document.documentElement.style.setProperty("--accent", colour);
}

function show(prev) {
  const song = isSong(now), playing = now.state === "playing";
  $("rail").classList.toggle("playing", playing);
  $("disc").classList.toggle("live", playing);
  if ($("now-state").textContent !== LABELS[now.state]) $("now-state").textContent = LABELS[now.state];
  $("now-progress").hidden = !song || !now.duration_ms;
  document.title = playing ? `${now.name} · ${now.artist}` : "Spotify stats";
  setMusic({ playing, song: song ? now.uri || now.name : "", position });
  if (identity(prev) === identity(now)) return;

  $("now-title").textContent = song ? now.name || "Unknown" : now.state === "idle" ? "It's quiet" : "Not live right now";
  $("now-by").textContent = song ? [now.artist, now.album].filter(Boolean).join(" · ") : now.state === "idle" ? "Play something on Spotify and it appears here." : now.message || "";
  $("now-art").replaceChildren(song ? cover(now) : h("div", { class: "cover" }));
  tint(now);
}

/* Where the song is right now, in ms. */
function position() {
  if (!now?.duration_ms) return 0;
  return Math.min(now.duration_ms, now.progress_ms + (now.state === "playing" ? Date.now() - receivedAt : 0));
}

async function poll() {
  nextPoll = Date.now() + POLL_MS;
  const prev = now;
  let next;
  try {
    const res = await get("/api/now");
    if (!res.ok) throw new Error(res.status);
    next = await res.json();
  } catch {
    next = { state: "error", message: "Lost contact with the dashboard server. Retrying." };
  }
  now = next;
  receivedAt = Date.now();
  show(prev);
  if (now.version) $("logout").hidden = !now.login;
  if (now.version) onVersion(now.version);
}

function tick() {
  if (now?.duration_ms) {
    const at = position();
    $("now-fill").style.transform = `scaleX(${at / now.duration_ms})`;
    $("now-pos").textContent = clock(at);
    $("now-dur").textContent = clock(now.duration_ms);
  }
  if (!document.hidden && Date.now() >= nextPoll) poll(); // a hidden tab stops asking
}

/* The same player, filling the screen. Esc closes it. */
function expand(full) {
  const label = full ? "Close full screen player" : "Full screen player", button = $("expand");
  $("rail").classList.toggle("full", full);
  $("main").inert = full;
  document.documentElement.style.overflow = full ? "hidden" : "";
  button.setAttribute("aria-expanded", full);
  button.setAttribute("aria-label", label);
  button.title = label;
}
$("expand").onclick = () => expand(!$("rail").classList.contains("full"));
addEventListener("keydown", e => { if (e.key === "Escape" && $("rail").classList.contains("full")) expand(false); });

/* versionChanged(v) runs after every poll with the database version. */
export function startLive(versionChanged) {
  onVersion = versionChanged;
  setInterval(tick, 250);
  document.addEventListener("visibilitychange", tick);
  tick();
}
