/* Artists 6 to 15 as bubbles that bump into each other. Area = listening time. They move
   out of the mouse's way, and can be grabbed and thrown. */
import { cover } from "../ui/cover.js";
import { $, h } from "../ui/dom.js";
import { duration } from "../ui/format.js";
import { clamp, hash, loop, reduced } from "../ui/motion.js";

const pool = $("bubbles");
let balls = [], mouse = null, held = null, names = "", W = 0, H = 0;

function size() {
  W = pool.clientWidth;
  H = pool.clientHeight;
  const total = balls.reduce((a, b) => a + b.ms, 0), biggest = Math.max(...balls.map(b => b.ms));
  const scale = Math.min(W * H * .5 / Math.PI / total, (Math.min(W, H) * .25) ** 2 / biggest); // same scale for all, so areas compare
  for (const b of balls) {
    b.r = Math.sqrt(b.ms * scale);
    b.el.style.width = b.el.style.height = `${b.r * 2}px`;
    b.el.style.fontSize = `${clamp(b.r * .2, 11, 24)}px`;
  }
}

function move(t, dt) {
  for (const [i, b] of balls.entries()) {
    if (b === held) {
      b.vx = (mouse[0] - b.x) * 9; b.vy = (mouse[1] - b.y) * 9;
    } else {
      b.vx += ((W / 2 - b.x) * .9 + Math.sin(t * .5 + i * 2.1) * 26) * dt;
      b.vy += ((H / 2 - b.y) * 2.6 + Math.cos(t * .6 + i * 1.7) * 26) * dt;
      if (mouse && !held) {
        const dx = b.x - mouse[0], dy = b.y - mouse[1], d = Math.hypot(dx, dy) || 1, near = b.r + 46;
        if (d < near && d > b.r * .55) { b.vx += dx / d * (near - d) * 22 * dt; b.vy += dy / d * (near - d) * 22 * dt; }
      }
      const drag = Math.exp(-1.1 * dt);
      b.vx *= drag; b.vy *= drag;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, hit = a.r + b.r + 5 - d;
        if (hit <= 0) continue;
        const nx = dx / d, ny = dy / d, share = a === held ? 0 : b === held ? 1 : b.r ** 2 / (a.r ** 2 + b.r ** 2);
        a.x -= nx * hit * share; a.y -= ny * hit * share;
        b.x += nx * hit * (1 - share); b.y += ny * hit * (1 - share);
        const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (speed < 0) {
          a.vx += nx * speed * share * 1.5; a.vy += ny * speed * share * 1.5;
          b.vx -= nx * speed * (1 - share) * 1.5; b.vy -= ny * speed * (1 - share) * 1.5;
        }
      }
      if (a.x < a.r || a.x > W - a.r) { a.x = clamp(a.x, a.r, W - a.r); a.vx *= -.6; }
      if (a.y > H - a.r || (a.y < a.r && a.landed)) { a.y = clamp(a.y, a.r, H - a.r); a.vy *= -.6; }
      if (a.y > a.r) a.landed = true;
    }
  }
}
function place() {
  for (const b of balls) b.el.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px)`;
}
loop(pool, (t, dt) => {
  if (!balls.length || reduced.matches) return;
  move(t, dt);
  place();
});

export function resizeBubbles() {
  if (!balls.length || !pool.clientWidth) return;
  size();
  if (reduced.matches) for (let i = 0; i < 400; i++) move(0, .02);
  place();
}

export function showBubbles(artists, animate) {
  const key = artists.map(a => a.name).join("|");
  if (key !== names || animate) {
    names = key;
    balls = artists.map((a, i) => {
      const text = h("small", {}), el = h("li", { class: "bubble" }, cover(a), h("div", {}, h("b", {}, a.name), text));
      const ball = { el, text, ms: a.ms, r: 1, vx: 0, vy: 0 };
      el.addEventListener("pointerdown", e => {
        if (e.pointerType !== "mouse" || reduced.matches) return;
        e.preventDefault();
        held = ball;
        el.classList.add("held");
      });
      return ball;
    });
    pool.replaceChildren(...balls.map(b => b.el));
    size();
    balls.forEach((b, i) => { // they drop in from above
      b.x = W * (.15 + .7 * hash(i, 21));
      b.y = reduced.matches ? H * hash(i, 22) : -b.r - i * 90;
    });
  }
  balls.forEach((b, i) => { b.ms = artists[i].ms; b.text.textContent = duration(b.ms); });
  resizeBubbles();
}

const point = e => { const r = pool.getBoundingClientRect(); mouse = [e.clientX - r.x, e.clientY - r.y]; };
pool.addEventListener("pointermove", e => { if (e.pointerType === "mouse") point(e); });
pool.addEventListener("pointerleave", () => { if (!held) mouse = null; });
addEventListener("pointermove", e => { if (held) point(e); });
addEventListener("pointerup", () => {
  held?.el.classList.remove("held");
  held = null;
});
