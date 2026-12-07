/* Listening time as a city at night. Each building is a day, week or month and its
   roof is the exact value; windows, stars and water are decoration. */
import { $, h } from "../ui/dom.js";
import { duration, period, periodShort } from "../ui/format.js";
import { clamp, ease, entrance, fit, hash, loop, reduced } from "../ui/motion.js";
import { hideTip, hover } from "../ui/tooltip.js";

const STEPS = [5 / 60, .25, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const box = $("skyline"), canvas = h("canvas", { "aria-hidden": "true" }), hits = h("div", { class: "skyline-hits" });
box.append(canvas, hits);
const enter = entrance(box, 1900), glow = [];
let items = [], unit = "day", picked = null, pick = () => {}, over = -1, max = 1, step = 1;

function layout() {
  const W = box.clientWidth, H = box.clientHeight, L = W < 600 ? 34 : 46;
  return { W, H, L, T: 44, ground: H - 78, slot: (W - L) / (items.length || 1) };
}
const axis = v => !v ? "" : v < 1 ? `${Math.round(v * 60)} min` : `${v} h`;

function frame(t) {
  if (!items.length || !box.clientWidth) return;
  const { W, H, L, T, ground, slot } = layout(), g = fit(canvas, W, H), k = enter.k(), n = items.length;
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent");
  const y = hours => ground - (ground - T) * hours / max, w = Math.min(58, slot * (slot > 12 ? .88 : .8));
  g.font = "400 12px Geist, sans-serif";

  const haze = g.createLinearGradient(0, T, 0, ground); // city light on the sky
  haze.addColorStop(0, "transparent"); haze.addColorStop(1, "rgba(255,255,255,.13)");
  g.fillStyle = haze; g.fillRect(L, T, W - L, ground - T);
  for (let i = 0; i < 90; i++) {
    g.globalAlpha = (.15 + .5 * hash(i, 3)) * (.6 + .4 * Math.sin(t * (.4 + hash(i, 4)) + i));
    g.fillStyle = "#fff";
    const s = hash(i, 5) > .9 ? 1.8 : 1;
    g.fillRect(L + hash(i, 1) * (W - L), hash(i, 2) * (ground - 40), s, s);
  }
  g.globalAlpha = 1;
  for (let v = step; v <= max + 1e-9; v += step) {
    g.fillStyle = "#1b1b1b"; g.fillRect(L, y(v), W - L, 1);
    g.fillStyle = "#9b9b9b"; g.fillText(axis(v), 0, y(v) + 4);
  }

  const best = items.reduce((b, it, i) => it.ms > items[b].ms ? i : b, 0);
  items.forEach((it, i) => {
    const rise = ease(clamp(k * 1.7 - i / n * .7)), roof = y(it.ms / 36e5 * rise), tall = ground - roof;
    const now = i === n - 1, on = it.d === picked, lit = on || i === over;
    glow[i] = (glow[i] || 0) + ((lit ? 1 : 0) - (glow[i] || 0)) * (reduced.matches ? 1 : .16);
    if (!it.ms || tall < 1) return;
    const x = L + i * slot + (slot - w) / 2, dim = picked && !on ? .4 : 1;
    if (glow[i] > .02) { // light above a chosen building
      const beam = g.createLinearGradient(0, roof - 130, 0, roof);
      beam.addColorStop(0, "transparent"); beam.addColorStop(1, "rgba(255,255,255,.42)");
      g.globalAlpha = glow[i]; g.fillStyle = beam;
      g.beginPath(); g.moveTo(x, roof); g.lineTo(x - w * .7, roof - 130); g.lineTo(x + w * 1.7, roof - 130); g.lineTo(x + w, roof); g.fill();
    }
    g.globalAlpha = dim;
    const wall = g.createLinearGradient(x, 0, x + w, 0);
    wall.addColorStop(0, "#343434"); wall.addColorStop(.3, "#1f1f1f"); wall.addColorStop(1, "#141414");
    g.fillStyle = wall; g.fillRect(x, roof, w, tall);
    g.fillStyle = now ? accent : "#8d8d8d"; g.fillRect(x, roof, w, now ? 3 : 1.5);

    const slim = w < 24, pane = slim ? 2.6 : 3.4, cols = Math.max(1, Math.floor((w - 2) / (slim ? 4.6 : 7))), gap = (w - cols * pane) / (cols + 1), rows = Math.floor((tall - 10) / 9);
    const bright = new Path2D(), soft = new Path2D();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const id = i * 64 + c, pace = 5 + hash(id, r) * 22, v = hash(id, r, Math.floor(t / pace + hash(r, id) * 9));
        if (v < .42 - .42 * glow[i]) continue; // nobody home
        (v > .74 ? bright : soft).rect(x + gap + c * (pane + gap), ground - 10 - r * 9, pane, 4.6);
      }
    }
    g.fillStyle = now ? accent : "#fff";
    g.globalAlpha = dim * (.3 + .4 * glow[i]); g.fill(soft);
    g.globalAlpha = dim * .95; g.fill(bright);
    if (i === best && rise > .98) {
      g.globalAlpha = 1; g.textAlign = "center"; g.fillStyle = "#f4f4f4"; g.font = "600 13px Geist, sans-serif";
      g.fillText(duration(it.ms), clamp(x + w / 2, L + 34, W - 34), roof - 17);
      g.font = "400 12px Geist, sans-serif"; g.textAlign = "left";
      g.globalAlpha = .4 + .6 * Math.max(0, Math.sin(t * 2.6)); g.fillStyle = "#ff5a4a";
      g.beginPath(); g.arc(x + w / 2, roof - 5, 2.4, 0, 7); g.fill();
    }
  });

  // the city mirrored in moving water
  g.globalAlpha = 1;
  const px = canvas.width / W;
  for (let d = 0; d < 46; d += 2) {
    g.globalAlpha = .42 * (1 - d / 46);
    g.drawImage(canvas, L * px, (ground - 2 - d * 2.2) * px, (W - L) * px, 2 * px, L + Math.sin(d * .55 + t * 1.8) * (1 + d * .07), ground + 2 + d, W - L, 2);
  }
  g.globalAlpha = 1; g.fillStyle = "#4a4a4a"; g.fillRect(L, ground, W - L, 1);
  g.fillStyle = "#9b9b9b";
  const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 84)));
  items.forEach((it, i) => { if (i % every === 0 && L + i * slot < W - 50) g.fillText(periodShort(it.d, unit), L + i * slot + 2, H - 8); });
}
const scene = loop(box, frame, 40);

/* Real buttons over the drawing, so every building can be clicked and tabbed to. */
export function layoutSkyline() {
  const { W, L, slot } = layout(), active = document.activeElement;
  const kept = hits.contains(active) && active.matches(":focus-visible") ? active.dataset.day : null;
  hideTip();
  over = -1;
  hits.replaceChildren(...items.map((it, i) => {
    const name = period(it.d, unit), b = h(it.ms ? "button" : "div", { style: { left: `${(L + i * slot) / W * 100}%`, width: `${slot / W * 100}%` } });
    hover(b, `${name}: ${duration(it.ms)}`, () => [it.ms ? duration(it.ms) : "Silence", name], !!it.ms);
    if (it.ms) {
      b.setAttribute("role", "button");
      b.setAttribute("aria-pressed", it.d === picked);
      b.dataset.day = it.d;
      b.onclick = () => pick(it.d);
      for (const e of ["pointerenter", "focus"]) b.addEventListener(e, () => { over = i; scene.draw(); });
      for (const e of ["pointerleave", "blur"]) b.addEventListener(e, () => { if (over === i) over = -1; scene.draw(); });
    }
    return b;
  }));
  if (kept) hits.querySelector(`[data-day="${kept}"]`)?.focus({ preventScroll: true });
  scene.draw();
}

export function pickBuilding(day) {
  picked = day;
  for (const b of hits.children) if (b.dataset.day) b.setAttribute("aria-pressed", b.dataset.day === day);
  scene.draw();
}

export function showSkyline(timeline, day, onPick, animate) {
  ({ items, unit } = timeline);
  picked = day;
  pick = onPick;
  const top = Math.max(...items.map(i => i.ms / 36e5), 1 / 60);
  step = STEPS.find(s => top / s <= 4) || 2000;
  max = Math.ceil(top / step - 1e-9) * step;
  if (animate) enter.replay();
  layoutSkyline();
}
