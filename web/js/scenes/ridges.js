/* Your week as seven mountain ridges, one per day, measured every 15 minutes.
   Light runs along them; today's ridge and the current time carry the accent. */
import { $, h } from "../ui/dom.js";
import { DAYS, duration, hour } from "../ui/format.js";
import { clamp, entrance, fit, loop, reduced } from "../ui/motion.js";
import { hideTip, showTip } from "../ui/tooltip.js";

const SLOTS = 96, box = $("ridges"), canvas = h("canvas", { "aria-hidden": "true" });
box.append(canvas);
const enter = entrance(box, 2200);
let days = [], max = 1, mouse = null, warm = Array(7).fill(0);

function layout() {
  const W = box.clientWidth, H = box.clientHeight, L = W < 600 ? 38 : 52, peak = H * .27, top = peak + 10, gap = (H - top - 40) / 6;
  return { W, H, L, peak, top, gap, x: s => L + s / (SLOTS - 1) * (W - L) };
}
/* Springs past the target and settles. */
const spring = k => k >= 1 ? 1 : k <= 0 ? 0 : 1 - Math.cos(k * 9) * Math.exp(-k * 5.5) * (1 - k);

function pointed() {
  if (!mouse) return null;
  const { W, L, top, gap } = layout();
  if (mouse[0] < L) return null;
  return { d: clamp(Math.round((mouse[1] - top + gap * .3) / gap), 0, 6), s: clamp(Math.round((mouse[0] - L) / (W - L) * (SLOTS - 1)), 0, SLOTS - 1) };
}

function frame(t) {
  if (!days.length || !box.clientWidth) return;
  const { W, H, L, peak, top, gap, x } = layout(), g = fit(canvas, W, H), k = enter.k(), on = pointed();
  const now = new Date(), today = (now.getDay() + 6) % 7, accent = getComputedStyle(document.documentElement).getPropertyValue("--accent");
  const nowSlot = Math.floor((now.getHours() * 60 + now.getMinutes()) / 15), sweep = (t * .16 % 1.5) - .25;
  g.font = "400 12px Geist, sans-serif"; g.lineJoin = "round";
  days.forEach((ridge, d) => {
    const base = top + d * gap, rise = spring(clamp(k * 1.8 - d * .12));
    const y = s => base - ridge[s] / max * peak * rise;
    warm[d] += ((on?.d === d ? 1 : 0) - warm[d]) * (reduced.matches ? 1 : .14);
    const shape = new Path2D();
    ridge.forEach((_, s) => shape[s ? "lineTo" : "moveTo"](x(s), y(s)));
    const body = new Path2D(shape);
    body.lineTo(W, base + gap); body.lineTo(L, base + gap); body.closePath();
    const fill = g.createLinearGradient(0, base - peak, 0, base + 8);
    const lift = Math.round(34 + 46 * warm[d]);
    fill.addColorStop(0, `rgb(${lift},${lift},${lift})`); fill.addColorStop(1, "#000");
    g.fillStyle = fill; g.fill(body);

    const line = g.createLinearGradient(L, 0, W, 0), base1 = d === today ? accent : `rgb(${[0, 0, 0].map(() => Math.round(128 + 127 * warm[d]))})`;
    const spot = sweep - d * .02;
    line.addColorStop(0, base1);
    for (const [o, c] of [[-.12, base1], [0, "#fff"], [.03, base1]]) line.addColorStop(clamp(spot + o), c);
    line.addColorStop(1, base1);
    g.strokeStyle = line; g.lineWidth = 1.6 + warm[d]; g.stroke(shape);
    g.fillStyle = d === today || warm[d] > .5 ? "#f4f4f4" : "#9b9b9b"; g.fillText(DAYS[d], 0, base + 4);
    if (d === today && k >= .9) {
      const r = 4 + Math.sin(t * 3);
      g.fillStyle = accent; g.globalAlpha = .25; g.beginPath(); g.arc(x(nowSlot), y(nowSlot), r * 2.4, 0, 7); g.fill();
      g.globalAlpha = 1; g.beginPath(); g.arc(x(nowSlot), y(nowSlot), 4, 0, 7); g.fill();
    }
    if (on?.d === d) { g.fillStyle = "#fff"; g.beginPath(); g.arc(x(on.s), y(on.s), 5, 0, 7); g.fill(); }
  });
  g.fillStyle = "#9b9b9b";
  for (const q of [0, 6, 12, 18]) g.fillText(hour(q), x(q * 4), H - 8);
}
const scene = loop(box, frame);

box.addEventListener("pointermove", e => {
  const r = box.getBoundingClientRect();
  mouse = [e.clientX - r.x, e.clientY - r.y];
  const on = pointed();
  if (!on || !days.length) return hideTip();
  const v = days[on.d][on.s];
  showTip(e.clientX, e.clientY, v ? duration(v) : "Silence", `${DAYS[on.d]}, ${hour(on.s / 4)} to ${hour((on.s + 1) / 4 % 24)}`);
  scene.draw();
});
box.addEventListener("pointerleave", () => { mouse = null; hideTip(); scene.draw(); });

export const drawRidges = () => scene.draw();
export function showRidges(week, animate) {
  days = week;
  max = Math.max(...week.flat(), 1);
  if (animate) enter.replay();
  scene.draw();
}
