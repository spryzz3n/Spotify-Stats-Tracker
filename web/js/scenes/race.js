/* Artist rankings as a race: five covers leave trails of light while the calendar
   runs behind them. It plays once on its own, then the slider moves through time. */
import { cover } from "../ui/cover.js";
import { $, h } from "../ui/dom.js";
import { period, periodShort } from "../ui/format.js";
import { clamp, fit, loop, reduced } from "../ui/motion.js";
import { hideTip, showTip } from "../ui/tooltip.js";

const box = $("race"), canvas = h("canvas", { "aria-hidden": "true" }), slider = $("race-time"), button = $("race-play");
box.append(canvas);
const TONES = ["#ff7a50", "#5cb8ff", "#ffd166", "#4fd6a0", "#f4f4f4"]; // covers often share a colour, these never do
let runners = [], periods = [], unit = "month", at = 0, playing = false, waiting = true, lead = null;
const last = () => periods.length - 1;
const row = r => r && r <= 10 ? r : 11.2; // out of the top ten: below the chart, invisible

function rankAt(a, u) {
  const i = Math.min(last() - 1, Math.floor(u)), f = u - i, s = f * f * (3 - 2 * f);
  return row(a.ranks[i]) * (1 - s) + row(a.ranks[i + 1]) * s;
}
function layout() {
  const W = box.clientWidth, H = box.clientHeight, wide = W > 640, L = 46, R = wide ? 190 : 34, T = 34, B = 34;
  return { W, H, wide, L, R, T, x: u => L + 14 + u / last() * (W - L - R - 14), y: r => T + (r - 1) / 9.6 * (H - T - B) };
}

function frame(t, dt) {
  if (!runners.length || !box.clientWidth) return;
  if (playing) {
    at = Math.min(last(), at + dt * Math.max(.45, last() / 8));
    if (at >= last()) setPlaying(false);
    sync();
  }
  const { W, H, wide, L, R, x, y } = layout(), g = fit(canvas, W, H), size = wide ? 19 : 14;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#191919"; g.font = `700 ${Math.min(190, (W - R) * .19)}px Geist, sans-serif`;
  g.fillText(periodShort(periods[Math.round(at)], unit), (W - R + L) / 2, H * .47);
  g.textAlign = "left"; g.font = "400 12px Geist, sans-serif";
  for (let r = 1; r <= 10; r++) {
    g.fillStyle = "#1d1d1d"; g.fillRect(L, y(r), W - L - R, 1);
    g.fillStyle = "#9b9b9b"; if (r === 1 || r === 5 || r === 10) g.fillText(`#${r}`, 0, y(r));
  }

  const order = [...runners].sort((a, b) => (a === lead) - (b === lead) || rankAt(b, at) - rankAt(a, at));
  g.lineCap = g.lineJoin = "round";
  const end = Math.max(at, .02);
  for (const a of order) {
    const faded = lead && a !== lead ? .2 : 1, path = new Path2D();
    for (let u = 0; u < end; u += .05) path[u ? "lineTo" : "moveTo"](x(u), y(rankAt(a, u)));
    path.lineTo(x(end), y(rankAt(a, end)));
    for (const [width, old, fresh] of [[17, .06, .16], [8, .12, .26], [2.6, .75, 1]]) { // wide and faint to thin and bright
      const paint = g.createLinearGradient(x(0), 0, x(end), 0);
      for (let n = 0; n <= 120; n++) {
        const u = n / 120 * end, alpha = clamp(11 - rankAt(a, u)) * faded * (old + (fresh - old) * clamp(1 - (end - u) / 2.2));
        paint.addColorStop(n / 120, a.tone + Math.round(alpha * 255).toString(16).padStart(2, "0"));
      }
      g.strokeStyle = paint; g.lineWidth = width; g.stroke(path);
    }
  }
  // names keep a line's distance from each other
  const labels = new Map();
  let above = -99;
  for (const a of [...order].sort((a, b) => rankAt(a, at) - rankAt(b, at))) labels.set(a, above = Math.max(y(rankAt(a, at)), above + 19));
  for (const a of order) {
    const r = rankAt(a, at), cx = x(at), cy = y(r), alpha = clamp(11 - r) * (lead && a !== lead ? .3 : 1);
    if (alpha < .02) continue;
    const halo = g.createRadialGradient(cx, cy, size * .6, cx, cy, size * (playing ? 3 + .3 * Math.sin(t * 9) : 2.4));
    halo.addColorStop(0, a.tone); halo.addColorStop(1, "transparent");
    g.globalAlpha = alpha * .5; g.fillStyle = halo; g.fillRect(cx - size * 4, cy - size * 4, size * 8, size * 8);
    g.globalAlpha = alpha;
    g.fillStyle = a.tone; g.beginPath(); g.arc(cx, cy, size + 2, 0, 7); g.fill();
    if (a.image?.complete && a.image.naturalWidth) {
      g.save(); g.beginPath(); g.arc(cx, cy, size, 0, 7); g.clip();
      g.drawImage(a.image, cx - size, cy - size, size * 2, size * 2);
      g.restore();
    }
    if (wide) {
      g.fillStyle = "#f4f4f4"; g.font = "600 14px Geist, sans-serif";
      g.fillText(a.name.length > 20 ? a.name.slice(0, 19) + "…" : a.name, cx + size + 10, labels.get(a) + 1);
    }
  }
  g.globalAlpha = 1;
}
const scene = loop(box, frame);

function sync() {
  slider.value = at;
  slider.setAttribute("aria-valuetext", period(periods[Math.round(at)], unit));
}
function setPlaying(on) {
  playing = on;
  button.textContent = on ? "Pause" : at >= last() ? "Replay" : "Play";
}
button.onclick = () => {
  if (!playing && at >= last()) at = 0;
  if (reduced.matches) at = last();
  setPlaying(!playing && !reduced.matches);
  sync();
  scene.draw();
};
slider.addEventListener("input", () => {
  at = +slider.value;
  setPlaying(false);
  sync();
  scene.draw();
});
new IntersectionObserver(entries => {
  if (!entries.some(e => e.isIntersecting) || !waiting || !runners.length) return;
  waiting = false;
  setPlaying(true);
}, { threshold: [.4] }).observe(box);

box.addEventListener("pointermove", e => {
  if (!runners.length) return;
  const { L, R, W } = layout(), r = box.getBoundingClientRect();
  const i = clamp(Math.round((e.clientX - r.x - L - 14) / (W - L - R - 14) * last()), 0, last());
  const rows = runners.map(a => [a.name, a.ranks[i]]).sort((a, b) => (a[1] || 1e9) - (b[1] || 1e9));
  showTip(e.clientX, e.clientY, period(periods[i], unit), ...rows.map(([n, k]) => `${k ? "#" + k : "–"}  ${n}`));
});
box.addEventListener("pointerleave", hideTip);

export const drawRace = () => scene.draw();

/* race: { unit, periods, artists: [{ name, ranks }] }, top: the same artists with their songs. */
export function showRace(race, top, animate) {
  const ended = at >= last() && !playing && !waiting, old = runners;
  ({ unit, periods } = race);
  const kept = old.filter(o => race.artists.some(a => a.name === o.name)).map(o => o.tone), free = TONES.filter(t => !kept.includes(t));
  runners = race.artists.map((a, i) => {
    const before = old.find(o => o.name === a.name), song = top[i].songs[0];
    const runner = { ...a, tone: before?.tone || free.shift(), image: before?.image };
    if (!runner.image && song.art) {
      runner.image = new Image();
      runner.image.onload = scene.draw;
      runner.image.src = song.art;
    }
    runner.chip = h("button", { "aria-pressed": "false", style: { "--tone": runner.tone } }, cover(song), a.name);
    runner.chip.onclick = () => {
      lead = lead === runner ? null : runner;
      for (const x of runners) x.chip.setAttribute("aria-pressed", x === lead);
      scene.draw();
    };
    return runner;
  });
  lead = runners.find(x => x.name === lead?.name && !animate) || null;
  lead?.chip.setAttribute("aria-pressed", true);
  $("race-names").replaceChildren(...runners.map(r => r.chip));
  slider.max = last();
  if (reduced.matches || (ended && !animate)) {
    at = last();
    waiting = false;
    setPlaying(false);
  } else if (animate) {
    at = 0;
    const r = box.getBoundingClientRect(), inView = r.height && r.top < innerHeight * .7 && r.bottom > innerHeight * .3;
    waiting = !inView;
    setPlaying(!!inView);
  }
  at = Math.min(at, last());
  sync();
  scene.draw();
}
