/* The record: each ring is a day (or a few), each position around it a time of day. */
import { $ } from "../ui/dom.js";
import { duration, hour, longDate, parseDay } from "../ui/format.js";
import { hideTip, showTip } from "../ui/tooltip.js";
import { grey, quantile } from "./scale.js";

const TAU = 2 * Math.PI, SLOTS = 96;
const still = matchMedia("(prefers-reduced-motion: reduce)");
let data = null, frame = 0;

function geometry() {
  const size = $("disc").clientWidth;
  return { size, mid: size / 2, outer: size * .44, inner: size * .165 };
}

export function drawRecord(shown = 1) {
  const { size, mid, outer, inner } = geometry();
  if (!data || !size) return;
  const canvas = $("record"), dpr = Math.min(2, devicePixelRatio || 1), g = canvas.getContext("2d");
  if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size, size);

  const rings = data.record.rings, w = (outer - inner) / rings.length, max = quantile(rings.flat(), .95);
  g.lineWidth = w - Math.min(1.5, w * .25);
  rings.forEach((ring, i) => {
    const r = outer - (i + .5) * w;
    g.strokeStyle = "#131313";
    g.beginPath(); g.arc(mid, mid, r, 0, TAU); g.stroke();
    if (i / rings.length > shown) return;
    ring.forEach((v, s) => {
      if (!v) return;
      const a = s / SLOTS * TAU - Math.PI / 2;
      g.strokeStyle = grey(.2 + .8 * v / max);
      g.beginPath(); g.arc(mid, mid, r, a, a + TAU / SLOTS + .004); g.stroke();
    });
  });

  g.fillStyle = "#9b9b9b";
  g.font = `400 ${Math.max(12, size * .02)}px Geist, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  [0, 6, 12, 18].forEach(x => {
    const a = x / 24 * TAU - Math.PI / 2;
    g.save();
    g.translate(mid + Math.cos(a) * size * .479, mid + Math.sin(a) * size * .479);
    if (x % 12) g.rotate(x === 6 ? Math.PI / 2 : -Math.PI / 2);
    g.fillText(hour(x), 0, 0);
    g.restore();
  });
}

export function moveNeedle() {
  const d = new Date();
  $("needle").style.transform = `rotate(${(d.getHours() * 60 + d.getMinutes()) / 1440}turn)`;
}

export function setRecord(stats, animate) {
  data = stats;
  moveNeedle();
  cancelAnimationFrame(frame);
  if (!animate || still.matches) return drawRecord();
  const start = performance.now();
  const step = t => {
    const k = Math.min(1, Math.max(0, (t - start) / 1200));
    drawRecord(1 - (1 - k) ** 2);
    if (k < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

function ringName(i) {
  const at = k => { const d = parseDay(data.from); d.setDate(d.getDate() + k); return d; };
  const a = at(data.record.days[i]), b = at(data.record.days[i + 1] - 1);
  return +a === +b ? longDate(a) : `${longDate(a)} to ${longDate(b)}`;
}

$("disc").addEventListener("pointermove", e => {
  if (!data) return;
  const box = $("disc").getBoundingClientRect(), { mid, outer, inner } = geometry();
  const x = e.clientX - box.x - mid, y = e.clientY - box.y - mid, r = Math.hypot(x, y);
  if (r > outer || r <= inner) return hideTip();
  const rings = data.record.rings, i = Math.min(rings.length - 1, Math.floor((outer - r) / (outer - inner) * rings.length));
  const s = Math.floor(((Math.atan2(y, x) + Math.PI / 2 + TAU) % TAU) / TAU * SLOTS) % SLOTS, v = rings[i][s];
  showTip(e.clientX, e.clientY, v ? duration(v * 60000) : "Silence", ringName(i), `${hour(s / 4)} to ${hour((s + 1) / 4 % 24)}`);
});
$("disc").addEventListener("pointerleave", hideTip);
