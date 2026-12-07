/* Top albums as a shelf of records. One sleeve is open, with the vinyl sliding out. */
import { accentOf, cover } from "../ui/cover.js";
import { $, h } from "../ui/dom.js";
import { duration, num, plural } from "../ui/format.js";
import { countNow, countUp, reveal } from "../ui/motion.js";

const shelf = $("albums");
let albums = [], open = null;
const id = a => `${a.album}|${a.artist}`;

function choose(a, move = true) {
  open = id(a);
  albums.forEach((x, i) => {
    const on = x === a;
    shelf.children[i].classList.toggle("on", on);
    shelf.children[i].firstChild.setAttribute("aria-pressed", on);
  });
  $("album-name").textContent = a.album;
  $("album-by").textContent = `${a.artist} · ${duration(a.ms)}`;
  if (move) countUp($("album-plays"), a.plays, num, 700);
  else countNow($("album-plays"), a.plays, num);
}

export function showShelf(list, animate) {
  const same = albums.map(id).join() === list.map(id).join() && shelf.children.length && !animate;
  albums = list;
  if (!same) {
    shelf.replaceChildren(...albums.map((a, i) => {
      const b = h("button", { class: "sleeve", "aria-label": `${a.album} by ${a.artist}, ${plural(a.plays, "play")}` },
        h("span", { class: "vinyl" }), cover(a), h("span", { class: "spine" }, a.album));
      const go = () => { if (open !== id(albums[i])) choose(albums[i]); };
      b.onclick = go;
      b.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") go(); });
      b.addEventListener("focus", () => { if (b.matches(":focus-visible")) go(); });
      accentOf(a).then(c => b.style.setProperty("--tone", c)).catch(() => {});
      return h("li", { style: { "--wait": `${i * 80}ms` } }, b);
    }));
    reveal(shelf);
  }
  if (albums.length) choose(albums.find(a => id(a) === open) || albums[0], animate);
}
