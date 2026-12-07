/* Habits and devices as a mixing desk: two knobs turn to your skips and shuffle,
   and each device is a fader pushed up to its share. */
import { $, h } from "../ui/dom.js";
import { percent } from "../ui/format.js";
import { reveal } from "../ui/motion.js";

const desk = $("desk"), TICKS = 41, LEDS = 25;

function knob(label, v) {
  const ticks = Array.from({ length: TICKS }, (_, i) => {
    const a = (-135 + i / (TICKS - 1) * 270) * Math.PI / 180, at = r => [100 + Math.sin(a) * r, 100 - Math.cos(a) * r];
    const [x1, y1] = at(84), [x2, y2] = at(i % 10 ? 92 : 97);
    return h("line", { class: v > 0 && i / (TICKS - 1) <= v ? "lit" : null, x1, y1, x2, y2, style: { "--wait": `${300 + i * 22}ms` } });
  });
  return h("li", { class: "knob", style: { "--turn": `${-135 + v * 270}deg` } },
    h("div", { class: "knob-dial", "aria-hidden": "true" }, h("svg", { viewBox: "0 0 200 200" }, ticks), h("span", {})),
    h("b", {}, percent(v)), h("span", {}, label));
}

function fader(label, v, i) {
  const lit = Math.round(v * LEDS);
  return h("li", { class: "fader", style: { "--v": v, "--wait": `${i * 120}ms` } },
    h("div", { class: "fader-slot", "aria-hidden": "true" },
      h("span", { class: "leds" }, Array.from({ length: LEDS }, (_, n) => h("i", { class: n < Math.max(1, lit) ? "lit" : null, style: { "--wait": `${i * 120 + n * 30}ms` } }))),
      h("span", { class: "rail-slot" }, h("span", { class: "cap" }))),
    h("b", {}, percent(v)), h("span", {}, label));
}

export function showDesk(habits, animate) {
  $("knobs").replaceChildren(...[habits.skip != null && knob("Songs skipped", habits.skip), knob("Played on shuffle", habits.shuffle)].filter(Boolean));
  $("faders").replaceChildren(...habits.platforms.map(([name, share], i) => fader(name, share, i)));
  if (animate || !desk.classList.contains("seen")) reveal(desk);
}
