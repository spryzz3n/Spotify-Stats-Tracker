/* The face on the login page. Two graphs surround it: the inner ring of bars reacts to
   your typing and to its own voice, the outer ring of fire is the song. It watches the mouse, looks away while you type, and its mood drops with every wrong guess. */
import { spectrum } from "./music.js";
import { $ } from "./ui/dom.js";
import { clamp, fit, hash, reduced } from "./ui/motion.js";

const BARS = 132, canvas = $("doorman");
const FLAMES = 90, heat = new Float32Array(FLAMES); // bass at the top, the same on both sides
const levels = new Float32Array(BARS), kicks = new Float32Array(BARS);
const dust = Array.from({ length: 150 }, (_, i) => ({ a: hash(i, 1) * Math.PI * 2, d: .15 + hash(i, 2) * .95, s: .4 + hash(i, 3) }));
let sparks = [], embers = [], bass = 0, mouse = null, last = 0, shake = 0, burst = 0, rollAt = -9, blinkAt = 2, openedAt = null, queued = false;
/* What the face is doing now, and what it is moving towards. */
const is = { left: 0, right: 0, slant: 0, smile: .25, talk: 0, anger: 0, x: 0, y: 0, happy: 0 };
const mind = { talking: false, hiding: false, peeking: false, bored: false, wrongs: 0 };

const MOODS = [[244, 244, 244], [255, 178, 120], [255, 112, 70], [255, 58, 44]];
function colour(anger, alpha = 1) {
  const k = clamp(anger) * 3, i = Math.min(2, Math.floor(k)), f = k - i;
  return `rgba(${MOODS[i].map((v, n) => Math.round(v + (MOODS[i + 1][n] - v) * f))},${alpha})`;
}

function targets(t, face) {
  const cross = clamp(mind.wrongs / 8), heavy = mind.wrongs ? .24 + .22 * cross : 0;
  const to = { left: heavy, right: heavy, slant: mind.wrongs ? .3 + .7 * cross : 0, smile: mind.wrongs ? -.25 - .6 * cross : .3, talk: mind.talking ? 1 : 0, anger: cross, x: 0, y: 0, happy: 0 };
  if (mouse) {
    const dx = mouse[0] - face.x, dy = mouse[1] - face.y, d = Math.hypot(dx, dy) || 1, far = Math.min(1, d / 260);
    to.x = dx / d * far; to.y = dy / d * far;
  } else {
    to.x = Math.sin(t * .6) * .5; to.y = Math.sin(t * .37) * .25;
  }
  if (mind.hiding && !mind.talking) { // not looking at your password, or only with one eye
    to.left = 1; to.right = mind.peeking ? .45 : 1;
    to.x = mind.peeking ? .3 : -.5; to.y = mind.peeking ? .9 : -.25;
  }
  if (mind.bored && !mind.talking) { to.left = to.right = .55; to.x = .9; to.y = .1; }
  const roll = (t - rollAt) / 1.1;
  if (roll > 0 && roll < 1) { // the eye roll
    const a = Math.PI * (1 + roll * 1.1);
    to.x = Math.cos(a); to.y = Math.sin(a); to.left = to.right = .1;
  }
  if (openedAt != null) Object.assign(to, { left: 0, right: 0, slant: 0, smile: 1, anger: 0, x: 0, y: 0, happy: t - openedAt < .95 ? 1 : 0 });
  return to;
}

function eye(g, r, side, t) {
  const rx = r * .17, ry = r * .225, lid = side < 0 ? is.left : is.right;
  const blink = t > blinkAt && t < blinkAt + .13 && openedAt == null ? 1 : 0, shut = Math.max(lid, blink);
  g.save();
  g.translate(side * r * .33, -r * .13);
  g.strokeStyle = g.fillStyle = colour(is.anger * .6);
  g.lineWidth = r * .055; g.lineCap = "round";
  if (is.happy > .5 || shut > .93) {
    g.beginPath();
    if (is.happy > .5) g.arc(0, ry * .45, rx, Math.PI * 1.12, Math.PI * 1.88);
    else g.arc(0, -ry * .35, rx, Math.PI * .15, Math.PI * .85);
    g.stroke();
  } else {
    const edge = -ry + 2 * ry * shut, tilt = is.slant * ry * .42 * side; // the lid, lower towards the nose
    g.beginPath(); g.moveTo(-rx * 1.2, edge + tilt); g.lineTo(rx * 1.2, edge - tilt); g.lineTo(rx * 1.2, ry * 1.2); g.lineTo(-rx * 1.2, ry * 1.2); g.clip();
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.clip(); g.fill();
    g.fillStyle = "#000";
    g.beginPath(); g.arc(is.x * rx * .42, Math.max(is.y * ry * .48, edge + rx * .12), rx * .56, 0, 7); g.fill();
  }
  g.restore();
}

function mouth(g, r, t) {
  const wide = r * (.3 + .06 * is.smile), loud = is.talk * (.45 + .55 * hash(Math.floor(t * 11), 5));
  g.beginPath();
  for (let i = 0; i <= 48; i++) {
    const u = i / 24 - 1, hump = 1 - u * u;
    const wave = loud * hump * (Math.sin(u * 8 + t * 21) + .6 * Math.sin(u * 17 - t * 29)) * r * .085;
    g[i ? "lineTo" : "moveTo"](u * wide, r * .36 + (hump - .5) * is.smile * r * .2 + wave);
  }
  g.strokeStyle = colour(is.anger * .6); g.lineWidth = r * .05; g.lineCap = g.lineJoin = "round"; g.stroke();
}

/* Fire between a circle and the song's levels, in three layers from deep red to pale. */
function fire(g, R, t, dt) {
  const heard = spectrum(FLAMES), base = R * .86, tall = R * .42, steps = FLAMES * 2;
  let low = 0;
  for (let i = 0; i < FLAMES; i++) {
    const to = heard ? heard[i] : 0;
    heat[i] += (to - heat[i]) * (reduced.matches ? 1 : 1 - Math.exp(-dt * (to > heat[i] ? 30 : 9)));
    if (i < 12) low += heat[i] / 12;
  }
  if (low > bass + .06 && low > .45 && !reduced.matches) { // a beat throws embers
    for (let n = 0; n < 7 && embers.length < 90; n++) embers.push({ a: (Math.random() - .5) * 2.6, d: base + tall * .5, v: 60 + Math.random() * 150, life: 1, s: 1 + Math.random() * 1.8 });
  }
  bass = low;
  g.globalCompositeOperation = "lighter";
  for (const [size, r, gr, b, alpha, pace] of [[1, 190, 24, 8, .62, 5], [.66, 255, 84, 20, .6, 7.5], [.34, 255, 190, 130, .6, 10]]) {
    const path = new Path2D(), points = [];
    for (let s = 0; s < steps; s++) {
      const i = s < FLAMES ? s : steps - 1 - s, a = (s + .5) / steps * Math.PI * 2;
      const near = (heat[Math.max(0, i - 1)] + heat[i] * 2 + heat[Math.min(FLAMES - 1, i + 1)]) / 4;
      const flick = reduced.matches ? .8 : .72 + .2 * Math.sin(s * 1.9 + t * pace) + .18 * Math.sin(s * .73 - t * pace * 1.4);
      const d = base + tall * size * (.035 + near) * flick;
      points.push([Math.sin(a) * d, -Math.cos(a) * d]);
    }
    const [x0, y0] = points[0], [x1, y1] = points[steps - 1];
    path.moveTo((x0 + x1) / 2, (y0 + y1) / 2);
    points.forEach(([x, y], s) => { // smooth through the midpoints
      const [nx, ny] = points[(s + 1) % steps];
      path.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    });
    path.closePath();
    path.moveTo(base, 0); path.arc(0, 0, base, 0, Math.PI * 2);
    const paint = g.createRadialGradient(0, 0, base, 0, 0, base + tall * size);
    paint.addColorStop(0, `rgba(${r},${gr},${b},${alpha})`); paint.addColorStop(1, `rgba(${r},${gr},${b},${alpha * .25})`);
    g.fillStyle = paint; g.fill(path, "evenodd");
  }
  embers = embers.filter(e => (e.life -= dt * .7) > 0);
  for (const e of embers) {
    e.d += e.v * dt; e.a += Math.sin(t * 3 + e.v) * dt * .25;
    g.fillStyle = `rgba(255,${Math.round(70 + 110 * e.life)},40,${e.life})`;
    g.beginPath(); g.arc(Math.sin(e.a) * e.d, -Math.cos(e.a) * e.d, e.s, 0, 7); g.fill();
  }
  g.globalCompositeOperation = "source-over";
}

function frame(ms) {
  queued = false;
  const t = ms / 1000, dt = Math.min(.05, Math.max(.001, t - last)), W = innerWidth, H = innerHeight;
  last = t;
  const g = fit(canvas, W, H), b = $("face").getBoundingClientRect(), R = b.width / 2, r = R * .56;
  const face = { x: b.x + R, y: b.y + R }, to = targets(t, face);
  for (const k in is) is[k] += (to[k] - is[k]) * (reduced.matches ? 1 : 1 - Math.exp(-dt * (k === "talk" || k === "happy" ? 22 : k === "anger" ? 4 : 13)));
  shake *= Math.exp(-dt * 3.4); burst *= Math.exp(-dt * 3);
  if (t > blinkAt + .13) blinkAt = t + 1.6 + hash(Math.floor(t * 10), 6) * 4;

  const fly = openedAt == null ? 0 : clamp((t - openedAt - 1.15) / .95), zoom = 1 + fly ** 4 * 150;
  g.save();
  if (fly) { // through the pupil and into the dashboard
    const ex = face.x - r * .33, ey = face.y - r * .13, k = 1 - (1 - fly) ** 3;
    g.translate(ex + (W / 2 - ex) * k, ey + (H / 2 - ey) * k);
    g.scale(zoom, zoom);
    g.translate(-ex, -ey);
  }

  const reach = Math.hypot(W, H) * .6, rush = openedAt == null ? burst * .5 : .25 + fly * 3;
  for (const p of dust) {
    if (!reduced.matches) p.d += dt * (.012 * p.s + rush * p.s * .7);
    if (p.d > 1.1) p.d = .2 + (p.d - 1.1) % .1;
    const x = Math.cos(p.a), y = Math.sin(p.a), d = p.d * reach, tail = 1.2 + rush * 46 * p.s;
    g.strokeStyle = colour(is.anger, clamp(p.d * 1.3 - .2) * .5); g.lineWidth = p.s;
    g.beginPath(); g.moveTo(face.x + x * d, face.y + y * d); g.lineTo(face.x + x * (d + tail), face.y + y * (d + tail)); g.stroke();
  }

  const glow = g.createRadialGradient(face.x, face.y, r * .8, face.x, face.y, R * 1.7);
  glow.addColorStop(0, colour(is.anger, .13 + .22 * burst + .12 * is.talk * hash(Math.floor(t * 11), 5))); glow.addColorStop(1, colour(is.anger, 0));
  g.fillStyle = glow; g.fillRect(face.x - R * 1.7, face.y - R * 1.7, R * 3.4, R * 3.4);

  const no = Math.sin(t * 24) * shake;
  g.translate(face.x + no * R * .05, face.y + (reduced.matches ? 0 : Math.sin(t * 1.3) * 4));
  fire(g, R, t, dt);
  const ring = r * 1.1, room = R * .83 - ring;
  g.beginPath();
  for (let i = 0; i < BARS; i++) {
    const a = i / BARS * Math.PI * 2, mirror = Math.min(i, BARS - i);
    const calm = .1 + .09 * Math.sin(t * 1.7 + mirror * .35) + .06 * Math.sin(t * 2.9 - mirror * .8);
    const voice = is.talk * hash(mirror, Math.floor(t * 13)) ** 2 * .65, jag = burst * hash(i, Math.floor(t * 26)) * 1.1;
    const party = openedAt == null ? 0 : .35 + .45 * Math.abs(Math.sin((t - openedAt) * 9 + mirror * .5));
    kicks[i] *= Math.exp(-dt * 6);
    const want = calm + voice + jag + party + kicks[i];
    levels[i] += (want - levels[i]) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 24));
    const x = Math.sin(a), y = Math.cos(a), end = ring + clamp(levels[i], .03, 1) * room;
    g.moveTo(x * ring, y * ring); g.lineTo(x * end, y * end);
  }
  g.strokeStyle = colour(is.anger); g.lineWidth = Math.max(1.6, r * .022); g.lineCap = "round"; g.stroke();

  const skin = g.createRadialGradient(-r * .3, -r * .5, 0, 0, 0, r);
  skin.addColorStop(0, "#1c1c1c"); skin.addColorStop(.55, "#0a0a0a"); skin.addColorStop(1, "#0a0a0a");
  g.fillStyle = skin; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.save(); // the features slide further than the head, so it seems to turn
  g.translate(is.x * r * .1 * (1 - fly) + no * r * .3, is.y * r * .08 * (1 - fly));
  eye(g, r, -1, t); eye(g, r, 1, t); mouth(g, r, t);
  g.restore();
  g.restore();

  sparks = sparks.filter(s => (s.k += dt * 2.6) < 1 || hit(s));
  for (const s of sparks) {
    const k = s.k * s.k, x = s.x + (face.x + Math.sin(s.a) * R * .7 - s.x) * k, y = s.y + (face.y + Math.cos(s.a) * R * .7 - s.y) * k;
    g.fillStyle = colour(is.anger); g.beginPath(); g.arc(x + Math.sin(s.k * Math.PI) * s.bend, y, 3.2, 0, 7); g.fill();
  }
  if (fly > .9) { g.fillStyle = `rgba(0,0,0,${(fly - .9) * 10})`; g.fillRect(0, 0, W, H); }
  document.documentElement.style.setProperty("--mood", colour(is.anger));
  if (!reduced.matches) look();
}
function hit(s) {
  const at = Math.round(s.a / (Math.PI * 2) * BARS);
  for (let n = -7; n <= 7; n++) kicks[(at + n + BARS) % BARS] += .75 * Math.exp(-n * n / 10);
  return false;
}
function look() {
  if (!queued) { queued = true; requestAnimationFrame(frame); }
}

addEventListener("pointermove", e => { mouse = [e.clientX, e.clientY]; if (!reduced.matches) look(); });
document.documentElement.addEventListener("pointerleave", () => { mouse = null; });
addEventListener("resize", look);
reduced.addEventListener("change", look);
look();

/* Change its mind: talking, hiding, peeking, bored, wrongs. */
export function feel(change) {
  Object.assign(mind, change);
  look();
}
/* A key was pressed: a spark flies from the field into the ring. */
export function spark(x, y) {
  if (!reduced.matches && sparks.length < 40) sparks.push({ x, y, k: 0, a: (Math.random() - .5) * 1.8 + (Math.random() < .5 ? 0 : Math.PI * 2), bend: (Math.random() - .5) * 120 });
}
export function refuse(wrongs) {
  shake = burst = reduced.matches ? 0 : 1;
  rollAt = reduced.matches ? -9 : performance.now() / 1000 + .55;
  feel({ wrongs, hiding: false });
}
/* Resolves when the camera is inside the eye. */
export function letIn() {
  openedAt = performance.now() / 1000;
  look();
  return new Promise(done => setTimeout(done, reduced.matches ? 500 : 2150));
}
