/* Top songs as a wall of type. Each title fills with light up to its share of the
   number one's plays. The cover follows the mouse. */
import { accentOf, cover } from "../ui/cover.js";
import { $, h } from "../ui/dom.js";
import { duration, num, plural } from "../ui/format.js";
import { clamp, reduced, reveal } from "../ui/motion.js";
import { spotifyLink } from "../ui/rows.js";

const list = $("songs"), float = $("song-float");
let frame = 0, at = null, to = null;

/* "Song (From "Film") [feat. X] - Remastered" -> "Song" */
function shortTitle(name) {
  const s = name.replace(/\s*[([](from|feat|ft|with|music from|original)\b[^)\]]*[)\]]/gi, "").replace(/\s+-\s+(from|feat|.*remaster|.*version).*$/i, "").trim();
  return s || name;
}

export function showSongs(songs, animate) {
  const most = songs[0]?.plays || 1;
  list.replaceChildren(...songs.map((s, i) => {
    const link = spotifyLink(s.uri);
    const row = h(link ? "a" : "div", { class: "type-row", title: s.name, ...link }, cover(s),
      h("span", { class: "type-line" }, h("strong", { class: "type-title", style: { "--to": `${s.plays / most * 100}%`, "--wait": `${i * 90}ms` } }, shortTitle(s.name)),
        h("small", {}, `${s.artist} · ${duration(s.ms)}`)),
      h("span", { class: "type-plays" }, h("b", {}, num(s.plays)), h("small", {}, plural(s.plays, "play").replace(/^\S+ /, ""))));
    accentOf(s).then(c => row.style.setProperty("--tone", c)).catch(() => {});
    row.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") show(s, e); });
    row.addEventListener("pointermove", e => { to = [e.clientX, e.clientY]; });
    row.addEventListener("pointerleave", hide);
    return h("li", {}, row);
  }));
  hide();
  fitSongs();
  if (animate || !list.classList.contains("seen")) reveal(list);
}

/* Every title as big as its line allows. */
export function fitSongs() {
  const titles = [...list.querySelectorAll(".type-title")];
  for (const t of titles) t.style.fontSize = "";
  const sizes = titles.map(t => [parseFloat(getComputedStyle(t).fontSize), t.parentNode.clientWidth / t.scrollWidth]);
  titles.forEach((t, i) => { if (sizes[i][1] < 1) t.style.fontSize = `${Math.max(20, sizes[i][0] * sizes[i][1] * .985)}px`; });
}

function show(song, e) {
  if (reduced.matches) return;
  to = [e.clientX, e.clientY];
  at ||= [...to];
  float.replaceChildren(cover(song));
  float.classList.add("on");
  if (!frame) frame = requestAnimationFrame(follow);
}
function hide() {
  float.classList.remove("on");
}
function follow() {
  const dx = to[0] - at[0], dy = to[1] - at[1];
  at[0] += dx * .14;
  at[1] += dy * .14;
  const size = float.offsetWidth, x = clamp(at[0] + 30, 0, innerWidth - size - 12), y = clamp(at[1] - size / 2, 12, innerHeight - size - 12);
  float.style.transform = `translate(${x}px, ${y}px) rotate(${clamp(dx * .07, -14, 14)}deg)`;
  const on = float.classList.contains("on");
  frame = on || Math.abs(dx) + Math.abs(dy) > 1 ? requestAnimationFrame(follow) : 0;
  if (!frame) at = null;
}
