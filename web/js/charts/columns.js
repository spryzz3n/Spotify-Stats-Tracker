/* Small column charts for the hours and days inside one building.
   items: [{ ms, name, tick }] */
import { h } from "../ui/dom.js";
import { duration } from "../ui/format.js";
import { hover } from "../ui/tooltip.js";

const STEPS = [1 / 60, 5 / 60, .25, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const axis = v => !v ? "0" : v < 1 ? `${Math.round(v * 60)} min` : `${+v.toFixed(2)} h`;

export function drawColumns(box, { items, height = 300 }) {
  const W = box.clientWidth, H = W < 600 ? Math.min(220, height) : height, L = 48, T = 24, base = H - 28;
  const hours = items.map(i => i.ms / 36e5), top = Math.max(...hours, 1 / 60);
  const step = STEPS.find(s => top / s <= 4) || 2000, lines = Math.ceil(top / step - 1e-9), max = lines * step;
  const y = v => T + (base - T) * (1 - v / max);
  const slot = (W - L) / items.length, w = Math.min(24, Math.max(1, slot - Math.max(2, slot * .25)));
  const every = Math.ceil(items.length / Math.max(2, Math.floor((W - L) / 80)));
  const best = hours.indexOf(Math.max(...hours));
  const svg = h("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, height: H });

  for (let i = 0; i <= lines; i++) {
    svg.append(h("line", { class: "grid", x1: L, x2: W, y1: y(i * step), y2: y(i * step) }), h("text", { x: 0, y: y(i * step) + 4 }, axis(i * step)));
  }
  items.forEach((it, i) => {
    const x = L + i * slot + (slot - w) / 2, t = y(hours[i]), r = Math.min(3, w / 2, base - t);
    const hit = h("rect", { class: "hit", x: L + i * slot, y: 0, width: slot, height: base });
    svg.append(h("g", { class: "g" },
      hours[i] > 0 && h("path", {
        class: "mark",
        d: `M${x} ${base}V${t + r}Q${x} ${t} ${x + r} ${t}H${x + w - r}Q${x + w} ${t} ${x + w} ${t + r}V${base}Z`,
      }), hit));
    hover(hit, `${it.name}: ${duration(it.ms)}`, () => [it.ms ? duration(it.ms) : "Silence", it.name]);
    if (i % every === 0 && x < W - 40) svg.append(h("text", { x, y: H - 6 }, it.tick));
    if (i === best && it.ms) svg.append(h("text", { class: "strong", x: Math.max(L + 34, Math.min(W - 34, x + w / 2)), y: t - 8, "text-anchor": "middle" }, duration(it.ms)));
  });
  box.replaceChildren(svg);
}
