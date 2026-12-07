export const $ = id => document.getElementById(id);

const SVG = new Set(["svg", "g", "rect", "line", "path", "circle", "text"]);

/* Build an element. Song and artist names come from Spotify, so strings are only
   ever added as text, never parsed as HTML. */
export function h(tag, props, ...kids) {
  const e = SVG.has(tag) ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null) continue;
    if (k === "style") for (const [name, x] of Object.entries(v)) name.startsWith("--") ? e.style.setProperty(name, x) : e.style[name] = x;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}

/* Every chart has the same numbers as a table, for keyboards and screen readers.
   Stays open when live data replaces it. */
export function fillTable(box, head, rows) {
  const open = box.firstChild?.open;
  const d = h("details", {}, h("summary", {}, "View as table"),
    h("div", { class: "table", tabindex: 0 }, h("table", {},
      h("tr", {}, head.map(x => h("th", {}, x))), rows.map(r => h("tr", {}, r.map(x => h("td", {}, x)))))));
  d.open = !!open;
  box.replaceChildren(d);
}
