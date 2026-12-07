/* The ring of bars around the cover. It turns while there is music; the cover stays still.

   When the page's own song is playing, the bars follow its real sound (music.js).
   Otherwise they stand for what is playing on Spotify:

   Spotify gives a website neither the sound nor (for new apps) its beat analysis,
   so this is not measured from the music. Each song gets its own made-up tempo
   and pattern from its ID, and the bars follow the song's real position: the same
   moment of a song always looks the same, and pausing lets them settle. */
import { audible, onMusic, spectrum } from "./music.js";
import { $ } from "./ui/dom.js";

const BARS = 60; // on each side; the two halves mirror each other
const still = matchMedia("(prefers-reduced-motion: reduce)");
const levels = new Float32Array(BARS);
let music = { playing: false, song: "", position: () => 0 }, seed = 1, bpm = 100, frame = 0, last = 0, pulse = 0, turn = 0, speed = 0;

function hash(a, b = 0) {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  x = Math.imul(x ^ x >>> 15, 0x2c1b3c6d);
  return ((x ^ x >>> 13) >>> 0) / 2 ** 32;
}

/* Smooth random curve over t, 0..1. */
function noise(id, t) {
  const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f);
  return hash(id, i) * (1 - s) + hash(id, i + 1) * s;
}

function target(i, t) {
  const pitch = i / (BARS - 1); // 0 = bass (bottom), 1 = treble (top)
  const beat = t * bpm / 60, phase = beat % 1, half = beat * 2 % 1, backbeat = Math.floor(beat) % 2;
  const kick = Math.exp(-5 * phase) * Math.exp(-5 * pitch);
  const snare = backbeat * Math.exp(-7 * phase) * Math.exp(-(((pitch - .5) / .22) ** 2));
  const hat = Math.exp(-8 * half) * pitch * .45;
  const melody = noise(seed + i, t * 5) ** 2 * (1 - .35 * pitch);
  const energy = .55 + .45 * noise(seed + 999, t / 7); // quieter and louder parts
  return Math.min(1, energy * (.75 * kick + .6 * snare + hat + .75 * melody));
}

function draw() {
  const canvas = $("visualizer"), size = canvas.clientWidth, dpr = Math.min(2, devicePixelRatio || 1), g = canvas.getContext("2d");
  if (!size) return;
  if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
  const mid = size / 2, inner = size * .315, reach = size * .165;
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f4f4f4";
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size, size);

  const glow = g.createRadialGradient(mid, mid, size * .26, mid, mid, mid);
  glow.addColorStop(0, accent);
  glow.addColorStop(1, "transparent");
  g.globalAlpha = .06 + .26 * pulse;
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);

  g.globalAlpha = 1;
  g.strokeStyle = accent;
  g.lineCap = "round";
  g.lineWidth = Math.max(2, inner * Math.PI / BARS * .5);
  g.beginPath();
  levels.forEach((v, i) => {
    const a = (i + .5) / BARS * Math.PI, end = inner + 1 + v * reach;
    for (const side of [-1, 1]) {
      const x = Math.sin(a * side + turn), y = Math.cos(a * side + turn);
      g.moveTo(mid + x * inner, mid + y * inner);
      g.lineTo(mid + x * end, mid + y * end);
    }
  });
  g.stroke();

  if (speed > .01) { // two comets circle the cover the other way
    g.lineWidth = Math.max(2, size * .008);
    g.lineCap = "butt";
    for (const half of [0, Math.PI]) {
      const head = turn * 3.4 + half;
      for (let n = 0; n < 26; n++) {
        g.globalAlpha = speed * (1 - n / 26) ** 1.6;
        g.beginPath(); g.arc(mid, mid, size * .302, head - (n + 1) * .045, head - n * .045); g.stroke();
      }
    }
    g.globalAlpha = 1;
  }
}

function run(time) {
  const dt = Math.min(.1, Math.max(.001, (time - last) / 1000)), t = music.position() / 1000;
  last = time;
  const heard = spectrum(BARS), on = !!heard || music.playing;
  let moving = on, bass = 0;
  levels.forEach((v, i) => {
    const to = heard ? heard[i] : music.playing ? target(i, t) : 0;
    levels[i] = v + (to - v) * (1 - Math.exp(-dt * (to > v ? 28 : 8))); // jump up, fall slowly
    if (levels[i] > .004) moving = true;
    if (i < 8) bass += levels[i] / 8;
  });
  pulse = bass;
  speed += ((on ? 1 : 0) - speed) * (1 - Math.exp(-dt * 2));
  turn = (turn + dt * speed * (.35 + .9 * bass)) % (Math.PI * 20);
  if (speed > .01) moving = true;
  draw();
  frame = moving ? requestAnimationFrame(run) : 0;
}

function start() {
  if (still.matches) { // no motion: one quiet, fixed shape
    levels.forEach((_, i) => { levels[i] = music.song ? .15 + .4 * noise(seed + i, 1) : 0; });
    draw();
  } else if (!frame) {
    last = performance.now();
    frame = requestAnimationFrame(run);
  }
}

export function setMusic(next) {
  if (next.song !== music.song) {
    seed = 7;
    for (const c of next.song) seed = Math.imul(seed, 31) + c.codePointAt(0) | 0;
    bpm = 84 + Math.floor(hash(seed) * 52);
  }
  music = next;
  start();
}

onMusic(() => { if (audible()) start(); });
new ResizeObserver(() => { if (!frame) draw(); }).observe($("player"));
