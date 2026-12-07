/* Your top five artists: a 3D deck of cards, and the story of the one in front. */
import { drawWave } from "./charts/wave.js";
import { accentOf, cover } from "./ui/cover.js";
import { $, fillTable, h } from "./ui/dom.js";
import { duration, hour, longDate, num, percent, period, plural } from "./ui/format.js";
import { songRow } from "./ui/rows.js";

const still = matchMedia("(prefers-reduced-motion: reduce)");
let artists = [], stats = null, picked = null, built = "", counting = 0, seen = false, swiped = false;
const front = () => Math.max(0, artists.findIndex(a => a.name === picked));

/* ---- deck */
function cardText(a) {
  const song = a.songs[0];
  return [h("span", { class: "deck-name" }, a.name), h("span", { class: "deck-time" }, duration(a.ms)),
    h("span", { class: "deck-song clip" }, song.name), h("small", {}, `Most played song, ${plural(song.plays, "play")}`)];
}

function build() {
  $("deck").replaceChildren(...artists.map((a, i) => {
    const b = h("button", { class: "deck-card" }, cover(a.songs[0]), h("span", { class: "deck-rank" }, i + 1), h("span", { class: "deck-text" }));
    b.onclick = () => { if (!swiped) choose(i); };
    b.addEventListener("pointermove", e => tilt(b, e));
    b.addEventListener("pointerleave", () => tilt(b, null));
    return h("li", {}, b);
  }));
}

/* The card in front leans towards the pointer and catches the light there. */
function tilt(card, e) {
  const set = (k, v) => card.style.setProperty(k, v);
  if (!e || e.pointerType === "touch" || still.matches || !card.parentNode.classList.contains("on")) {
    return ["--rx", "--ry", "--mx", "--my"].forEach(k => card.style.removeProperty(k));
  }
  const r = card.parentNode.getBoundingClientRect(), x = (e.clientX - r.x) / r.width, y = (e.clientY - r.y) / r.height;
  set("--ry", `${(x - .5) * 22}deg`);
  set("--rx", `${(.5 - y) * 18}deg`);
  set("--mx", `${x * 100}%`);
  set("--my", `${y * 100}%`);
}

function arrange() {
  const n = artists.length, at = front(), left = Math.floor((n - 1) / 2);
  [...$("deck").children].forEach((li, i) => {
    const o = (i - at + left + n) % n - left, side = Math.sign(o), far = Math.abs(o); // 0 = front, then out to both sides
    li.style.setProperty("--x", side * [0, .93, 1.66][far]);
    li.style.setProperty("--depth", far);
    li.style.setProperty("--turn", side * -[0, 26, 36][far]);
    li.style.zIndex = 5 - far;
    li.classList.toggle("on", !o);
    li.firstChild.setAttribute("aria-pressed", !o);
    tilt(li.firstChild, null);
  });
}

function choose(i) {
  const next = artists[(i + artists.length) % artists.length];
  if (next === artists[front()]) return;
  picked = next.name;
  arrange();
  story(true);
}

/* ---- the artist in front */
function countTo(el, value) {
  cancelAnimationFrame(counting);
  const start = performance.now();
  const step = t => {
    const k = Math.min(1, Math.max(0, (t - start) / 1100));
    el.textContent = num(value * (1 - (1 - k) ** 4));
    if (k < 1) counting = requestAnimationFrame(step);
  };
  counting = requestAnimationFrame(step);
}

function tone(a) {
  accentOf(a.songs[0]).catch(() => "#f4f4f4").then(c => { if (a.name === artists[front()]?.name) $("stage").style.setProperty("--tone", c); });
}

function story(animate) {
  const a = artists[front()], [one, ...rest] = a.songs, minutes = a.ms / 60000, move = animate && !still.matches;
  cancelAnimationFrame(counting);
  $("spot-minutes").textContent = num(minutes);
  if (move) countTo($("spot-minutes"), minutes);
  $("spot-name").textContent = `${Math.round(minutes) === 1 ? "minute" : "minutes"} with ${a.name}`;
  $("spot-share").textContent = `${percent(a.share)} of all your music`;
  tone(a);

  drawWave($("wave"), a.wave, stats.from, move);
  $("wave-ends").replaceChildren(h("span", {}, longDate(stats.from)), h("b", {}, `Biggest day: ${longDate(a.big_day.d)}, ${duration(a.big_day.ms)}`), h("span", {}, longDate(stats.to)));
  fillTable($("wave-table"), [stats.race.unit[0].toUpperCase() + stats.race.unit.slice(1), "Listening"], a.items.map(i => [period(i.d, stats.race.unit), duration(i.ms)]));

  $("hits").replaceChildren(
    h("div", { class: "hit-one" }, cover(one), h("div", {}, h("p", {}, "Most played song"), h("strong", {}, one.name), h("b", {}, plural(one.plays, "play")), h("p", {}, duration(one.ms)))),
    h("ol", { class: "songs" }, rest.map(s => h("li", {}, songRow({ ...s, artist: duration(s.ms) }, plural(s.plays, "play"))))));
  const fact = (label, value) => h("div", {}, h("dt", {}, label), h("dd", {}, value));
  $("strip").replaceChildren(fact("Plays", num(a.plays)), fact("Different songs", num(a.song_count)), fact("Days together", num(a.days)),
    fact("Favourite hour", hour(a.hour)), fact("First saved play", longDate(a.first.d)));
}

export function showArtists(s, animate) {
  stats = s;
  artists = s.top_five;
  const key = artists.map(a => [a.name, a.songs[0].name, a.songs[0].art].join()).join("|"), fresh = key !== built;
  if (fresh) { built = key; build(); }
  [...$("deck").children].forEach((li, i) => li.querySelector(".deck-text").replaceChildren(...cardText(artists[i])));
  arrange();
  story(animate && seen);
}

export function drawArtists() {
  if (artists.length && $("wave").clientWidth) drawWave($("wave"), artists[front()].wave, stats.from, false);
}

/* ---- keys, swipes, and dealing the cards when the deck first scrolls into view */
$("deck").addEventListener("keydown", e => {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!by) return;
  e.preventDefault();
  choose(front() + by);
  $("deck").children[front()].firstChild.focus({ preventScroll: true });
});
let downAt = null;
$("deck").addEventListener("pointerdown", e => { downAt = e.clientX; swiped = false; });
addEventListener("pointerup", e => {
  if (downAt == null) return;
  const dx = e.clientX - downAt;
  downAt = null;
  if (Math.abs(dx) < 40 || artists.length < 2) return;
  swiped = true; // the click that follows isn't a choice
  setTimeout(() => { swiped = false; }, 50);
  choose(front() + (dx < 0 ? 1 : -1));
});
addEventListener("pointercancel", () => { downAt = null; });
new IntersectionObserver((entries, observer) => {
  if (!entries.some(e => e.isIntersecting) || !artists.length) return;
  observer.disconnect();
  seen = true;
  $("deck").classList.remove("closed");
  story(true);
}, { threshold: .3 }).observe($("deck"));
