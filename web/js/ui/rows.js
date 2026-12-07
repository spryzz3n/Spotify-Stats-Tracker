/* List rows shared by the sections and the bar details. */
import { cover } from "./cover.js";
import { h } from "./dom.js";

export function spotifyLink(uri) {
  const m = /^spotify:(track|episode):(\w+)$/.exec(uri || "");
  return m && { href: `https://open.spotify.com/${m[1]}/${m[2]}`, target: "_blank", rel: "noopener" };
}

export function songRow(item, end) {
  const link = spotifyLink(item.uri);
  return h(link ? "a" : "div", { class: "it", ...link }, cover(item),
    h("span", { class: "clip" }, h("b", { class: "clip" }, item.name), h("small", { class: "clip" }, item.artist)), h("span", { class: "end num" }, end));
}

export const barRow = (label, value, share) => h("li", {}, h("div", { class: "row" }, h("span", { class: "clip" }, label), h("span", { class: "num" }, value)), h("i", { style: { width: `${share * 100}%` } }));
