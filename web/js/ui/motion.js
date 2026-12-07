/* Shared animation tools. Nothing runs while it is off screen, and visitors who
   ask for less motion get every scene in its finished state. */

export const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const ease = k => 1 - (1 - clamp(k)) ** 3;

/* Repeatable random number 0..1 from whole numbers. */
export function hash(a, b = 0, c = 0) {
  let x = Math.imul(a + 1, 0x85ebca6b) ^ Math.imul(b + 7, 0xc2b2ae35) ^ Math.imul(c + 13, 0x27d4eb2f);
  x = Math.imul(x ^ x >>> 15, 0x2c1b3c6d);
  x = Math.imul(x ^ x >>> 12, 0x297a2d39);
  return ((x ^ x >>> 15) >>> 0) / 2 ** 32;
}

/* Size a canvas for the screen and return its 2D context, cleared. */
export function fit(canvas, W, H) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(W * dpr), hh = Math.round(H * dpr), g = canvas.getContext("2d");
  if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  return g;
}

/* Call frame(seconds, dt) while el is on screen. draw() forces one frame. */
export function loop(el, frame, fps = 60) {
  let visible = false, id = 0, last = 0;
  const run = t => {
    id = visible && !reduced.matches ? requestAnimationFrame(run) : 0;
    if (id && t - last < 1000 / fps - 3) return;
    const dt = Math.min(.05, (t - last) / 1000);
    last = t;
    frame(t / 1000, dt);
  };
  const start = () => { if (!id) id = requestAnimationFrame(run); };
  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) start();
  }, { rootMargin: "80px" }).observe(el);
  return { draw: start };
}

/* A 0..1 clock that starts when el is first seen. replay() runs it again. */
export function entrance(el, ms) {
  let start = null, seen = false, waiting = true;
  new IntersectionObserver(entries => {
    seen = entries[entries.length - 1].isIntersecting;
    if (seen && waiting) { waiting = false; start = performance.now(); }
  }, { threshold: .2 }).observe(el);
  return {
    k: () => reduced.matches ? 1 : start == null ? 0 : clamp((performance.now() - start) / ms),
    replay() {
      waiting = !seen;
      start = seen ? performance.now() : null;
    },
  };
}

/* The same for CSS scenes: el gets the class "seen" when it scrolls into view. */
const watchers = new WeakMap();
export function reveal(el) {
  watchers.get(el)?.disconnect();
  el.classList.remove("seen");
  if (reduced.matches) return el.classList.add("seen");
  void el.offsetWidth; // let the browser notice the class is gone
  const io = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    io.disconnect();
    el.classList.add("seen");
  }, { threshold: .15 });
  io.observe(el);
  watchers.set(el, io);
}

/* Count el's text up to value. */
const counts = new WeakMap();
export function countUp(el, value, format, ms = 1200) {
  cancelAnimationFrame(counts.get(el));
  if (reduced.matches) { el.textContent = format(value); return; }
  const start = performance.now();
  const step = t => {
    const k = clamp((t - start) / ms);
    el.textContent = format(value * (1 - (1 - k) ** 4));
    if (k < 1) counts.set(el, requestAnimationFrame(step));
  };
  step(start);
}

/* Set it at once, stopping any count still running. */
export function countNow(el, value, format) {
  cancelAnimationFrame(counts.get(el));
  el.textContent = format(value);
}
