/* On repeat: the last week's three most played songs and artists as planets.
   Every dot in orbit is one play; dots pass in front of the cover and behind it. */
import { accentOf } from "../ui/cover.js";
import { $, h } from "../ui/dom.js";
import { duration, plural } from "../ui/format.js";
import { clamp, ease, entrance, fit, hash, loop, reduced } from "../ui/motion.js";
import { spotifyLink } from "../ui/rows.js";

const box = $("orbits"), canvas = h("canvas", { "aria-hidden": "true" });
box.prepend(canvas);
const enter = entrance(box, 2400);
const PATHS = [[1.38, -.42], [1.62, .3], [1.86, -.08]], TAIL = 5; // width and tilt of the three orbits
let planets = [];

function dots(g, p, front, cx, cy, r, k) {
  g.fillStyle = p.tone;
  for (let i = 0; i < p.plays; i++) {
    const [wide, tilt] = PATHS[i % 3], lane = Math.floor(i / 3), onLane = Math.ceil((p.plays - i % 3) / 3);
    const born = ease(clamp(k * 2 - i / p.plays)), R = r * (wide + (hash(i, 61) - .5) * .1) * (1 + (1 - born) * 2.2);
    const way = i % 3 === 1 ? -1 : 1, a = way * (p.turn * (1.15 - i % 3 * .2) + lane / onLane * Math.PI * 2);
    for (let n = 0; n < TAIL; n++) {
      const b = a - way * n * .05, depth = Math.sin(b);
      if (depth > 0 !== front) continue;
      const x = Math.cos(b) * R, y = depth * R * .3;
      g.globalAlpha = born * (n ? .34 * (1 - n / TAIL) : 1) * (.3 + .7 * (.5 + .5 * depth));
      g.beginPath();
      g.arc(cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt), r * (.034 + .02 * depth) * (1 - n * .1) + .5, 0, 7);
      g.fill();
    }
  }
  g.globalAlpha = 1;
}

const scene = loop(box, (t, dt) => {
  if (!planets.length || !box.clientWidth) return;
  const g = fit(canvas, box.clientWidth, box.clientHeight), from = box.getBoundingClientRect(), k = enter.k();
  planets.forEach((p, i) => {
    const b = p.space.getBoundingClientRect(), r = Math.min(b.width / 3.95, b.height / 2.9), grown = ease(clamp(k * 2 - i * .12));
    const cx = b.x - from.x + b.width / 2, cy = b.y - from.y + b.height / 2 + (reduced.matches ? 0 : Math.sin(t * .9 + i * 1.4) * r * .04);
    p.speed += ((p.over ? 2.6 : .5) - p.speed) * .06;
    p.turn += dt * p.speed * (reduced.matches ? 0 : 1);
    const halo = g.createRadialGradient(cx, cy, r * .7, cx, cy, r * 1.9);
    halo.addColorStop(0, p.tone); halo.addColorStop(1, "transparent");
    g.globalAlpha = grown * (p.over ? .34 : .2); g.fillStyle = halo; g.fillRect(cx - r * 2, cy - r * 2, r * 4, r * 4);
    g.globalAlpha = 1;
    dots(g, p, false, cx, cy, r, k);
    const size = r * grown;
    if (size > 1) {
      g.save();
      g.beginPath(); g.arc(cx, cy, size, 0, 7); g.clip();
      g.fillStyle = "#1a1a1a"; g.fillRect(cx - size, cy - size, size * 2, size * 2);
      if (p.image?.complete && p.image.naturalWidth) g.drawImage(p.image, cx - size, cy - size, size * 2, size * 2);
      const shade = g.createRadialGradient(cx - size * .4, cy - size * .45, size * .2, cx, cy, size); // lit from the upper left
      shade.addColorStop(0, "rgba(255,255,255,.14)"); shade.addColorStop(.5, "transparent"); shade.addColorStop(1, "rgba(0,0,0,.62)");
      g.fillStyle = shade; g.fillRect(cx - size, cy - size, size * 2, size * 2);
      g.restore();
    }
    dots(g, p, true, cx, cy, r, k);
  });
});
export const drawOrbits = () => scene.draw();

function planet(item, id, by, uri) {
  const old = planets.find(p => p.id === id), link = spotifyLink(uri), space = h("span", { class: "planet" });
  const p = { id, space, plays: item.plays, art: item.art, tone: old?.tone || "#f4f4f4", image: old?.image, turn: old?.turn ?? hash(item.plays, 62) * 6, speed: .5, over: false };
  p.el = h("li", {}, h(link ? "a" : "div", { ...link }, space, h("b", {}, item.name), by && h("small", {}, by), h("small", {}, `${plural(item.plays, "play")} · ${duration(item.ms)}`)));
  p.el.addEventListener("pointerenter", () => { p.over = true; });
  p.el.addEventListener("pointerleave", () => { p.over = false; });
  accentOf(item).then(c => { p.tone = c; scene.draw(); }).catch(() => {});
  if (item.art && old?.art !== item.art) {
    p.image = new Image();
    p.image.onload = scene.draw;
    p.image.src = item.art;
  }
  return p;
}

export function showOrbits(songs, artists, animate) {
  const a = songs.map(s => planet(s, `song|${s.artist}|${s.name}`, s.artist, s.uri));
  const b = artists.map(s => planet(s, `artist|${s.name}`)); // their uri is a song's, so no link
  planets = [...a, ...b];
  $("hot-songs").replaceChildren(...a.map(p => p.el));
  $("hot-artists").replaceChildren(...b.map(p => p.el));
  if (animate) enter.replay();
  scene.draw();
}
