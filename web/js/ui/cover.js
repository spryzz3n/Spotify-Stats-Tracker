import { h } from "./dom.js";

const isUrl = art => /^https:/.test(art || "");

function seed(item) {
  let x = 2166136261;
  for (const c of (item.album || item.name || "") + (item.artist || "")) x = Math.imul(x ^ c.codePointAt(0), 16777619);
  return (x ^ x >>> 13) >>> 0;
}

/* No purple anywhere: covers are never matched to a purple or magenta accent. */
const isPurple = hue => hue > 235 && hue < 335;
const sleeveHue = x => isPurple(x % 360) ? (x % 360 + 120) % 360 : x % 360;

/* The album cover, or a drawn one-colour sleeve when there is none. */
export function cover(item) {
  if (isUrl(item.art)) {
    const img = h("img", { class: "cover", src: item.art, alt: "", loading: "lazy" });
    img.onerror = () => img.replaceWith(cover({ ...item, art: null }));
    return img;
  }
  const x = seed(item), hue = sleeveHue(x), kind = (x >>> 7) % 4, shift = (x >>> 11) % 30;
  const tone = l => `hsl(${hue} 58% ${l}%)`;
  const s = h("svg", { class: "cover", viewBox: "0 0 100 100", "aria-hidden": "true" }, h("rect", { width: 100, height: 100, fill: tone(16) }));
  if (kind === 0) s.append(h("circle", { cx: 35 + shift, cy: 50, r: 30, fill: tone(58) }), h("rect", { y: 50, width: 100, height: 50, fill: tone(9) }));
  if (kind === 1) for (let i = 0; i < 5; i++) s.append(h("circle", { cx: 100, cy: 100, r: 105 - i * 21, fill: tone(i % 2 ? 14 : 30 + i * 8) }));
  if (kind === 2) for (let i = 0; i < 7; i++) s.append(h("rect", { x: 12 + i * 11, y: 20 + (x >>> i * 3) % 35, width: 7, height: 60 - (x >>> i * 3) % 35, fill: tone(60 - i * 5) }));
  if (kind === 3) s.append(h("path", { d: `M0 100L${50 + shift} ${10 + shift}L100 100Z`, fill: tone(55) }), h("path", { d: `M${50 + shift} ${10 + shift}L100 100H${50 + shift / 2}Z`, fill: tone(34) }));
  return s;
}

/* The cover's main hue that isn't purple, light enough to read on black.
   Grey or all-purple covers give white. */
const found = new Map();
export function accentOf(item) {
  if (!isUrl(item.art)) return Promise.resolve(`hsl(${sleeveHue(seed(item))} 75% 66%)`);
  if (!found.has(item.art)) found.set(item.art, mainColour(item.art));
  return found.get(item.art);
}

async function mainColour(art) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = art;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = 24;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, 24, 24);
  const px = g.getImageData(0, 0, 24, 24).data;
  const bins = Array.from({ length: 12 }, () => ({ weight: 0, hue: 0 }));
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gr = px[i + 1], b = px[i + 2], max = Math.max(r, gr, b), d = max - Math.min(r, gr, b);
    if (d < 30) continue;
    const hue = ((max === r ? (gr - b) / d + 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4) * 60) % 360;
    if (isPurple(hue)) continue;
    const bin = bins[Math.floor(hue / 30) % 12];
    bin.weight += d;
    bin.hue += d * hue;
  }
  const best = bins.reduce((a, b) => b.weight > a.weight ? b : a);
  return best.weight > 900 ? `hsl(${best.hue / best.weight} 75% 66%)` : "#f4f4f4";
}
