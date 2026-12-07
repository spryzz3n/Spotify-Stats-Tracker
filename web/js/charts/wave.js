/* Listening to one artist, day by day, drawn like a soundwave. Colour comes from CSS. */
import { h } from "../ui/dom.js";
import { duration, longDate, parseDay } from "../ui/format.js";
import { hideTip, showTip } from "../ui/tooltip.js";

/* wave: { ms: [...], days: [...] }, where days[i] is bar i's first day, counted from `from`. */
export function drawWave(box, wave, from, animate) {
  const n = wave.ms.length, W = box.clientWidth, H = W < 600 ? 130 : 210, mid = H / 2, slot = W / n;
  const w = Math.min(14, Math.max(1.4, slot * .58)), max = Math.max(...wave.ms, 1);
  const bars = wave.ms.map((ms, i) => {
    const tall = ms ? Math.max(w, ms / max * H) : Math.min(w, 3);
    const bar = h("rect", { class: ms ? null : "quiet", x: i * slot + (slot - w) / 2, y: mid - tall / 2, width: w, height: tall, rx: w / 2 });
    if (animate) bar.style.animationDelay = `${Math.abs(i - n / 2) / n * 700}ms`;
    return bar;
  });
  const svg = h("svg", { viewBox: `0 0 ${W} ${H}`, height: H, "aria-hidden": "true" }, bars);
  const date = k => { const d = parseDay(from); d.setDate(d.getDate() + k); return d; };
  let hot = null;
  const clear = () => { hot?.classList.remove("hot"); hot = null; hideTip(); };
  svg.addEventListener("pointermove", e => {
    const i = Math.min(n - 1, Math.max(0, Math.floor((e.clientX - svg.getBoundingClientRect().x) / slot)));
    const a = date(wave.days[i]), b = date(wave.days[i + 1] - 1);
    hot?.classList.remove("hot");
    hot = bars[i];
    hot.classList.add("hot");
    showTip(e.clientX, e.clientY, wave.ms[i] ? duration(wave.ms[i]) : "Silence", +a === +b ? longDate(a) : `${longDate(a)} to ${longDate(b)}`);
  });
  svg.addEventListener("pointerleave", clear);
  box.classList.toggle("grow", !!animate);
  box.replaceChildren(svg);
}
