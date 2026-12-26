import { get, logOut, statsUrl } from "./api.js";
import { moveNeedle } from "./charts/record.js";
import { startLive } from "./live.js";
import { startMusic } from "./music.js";
import { closePeriod } from "./period.js";
import { resizeCharts, showMessage, showStats } from "./sections.js";
import { period } from "./ui/format.js";
import { $, h } from "./ui/dom.js";

const LONGER = { "6m": "6 months", "1y": "1 year", all: "All time" }, MONTHS_BACK = 6;
let range = "m0", version = null, request = 0;

async function load(animate) {
  const mine = ++request;
  if (animate) $("stats").classList.add("loading");
  try {
    const asked = range, res = await get(statsUrl("/api/stats", { range }));
    if (!res.ok) throw new Error(`stats: ${res.status}`);
    const stats = await res.json();
    if (mine !== request) return; // a newer request is on its way
    version = stats.version;
    stats.range = asked;
    showStats(stats, animate);
  } catch (e) {
    console.error(e);
    if (mine === request && (animate || !version)) showMessage("Couldn't load your stats", "Check that the dashboard server is still running, then reload the page.");
  } finally {
    if (mine === request) $("stats").classList.remove("loading");
  }
}

/* The month a range id names: m0 is this month, m1 the one before... */
function monthName(id) {
  const now = new Date(), d = new Date(now.getFullYear(), now.getMonth() - +id.slice(1), 1);
  return id === "m0" ? "This month" : period(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`, "month");
}

function choose(id) {
  if (id === range) return;
  range = id;
  closePeriod();
  showChoice();
  load(true);
}

const monthButton = h("button", { class: "month-main" }), opener = h("button", {
  class: "month-open", "aria-label": "Earlier months", "aria-haspopup": "true", "aria-expanded": "false",
}, h("span", { "aria-hidden": "true" }));
const menu = h("ul", { class: "month-menu", hidden: true }), picker = h("div", { class: "month-pick" }, monthButton, opener, menu);
const items = Array.from({ length: MONTHS_BACK + 1 }, (_, n) => {
  const id = "m" + n, button = h("button", {}, monthName(id));
  button.onclick = e => { showMenu(false); if (!e.detail) opener.focus(); choose(id); }; // back to the arrow only for keyboards
  menu.append(h("li", {}, button));
  return [id, button];
});
const longer = Object.entries(LONGER).map(([id, name]) => {
  const button = h("button", {}, name);
  button.onclick = () => choose(id);
  return [id, button];
});
monthButton.onclick = () => choose(range.startsWith("m") ? range : "m0");
$("ranges").append(picker, ...longer.map(([, b]) => b));

function showChoice() {
  const month = range.startsWith("m");
  monthButton.textContent = monthName(month ? range : "m0");
  monthButton.setAttribute("aria-pressed", month);
  picker.classList.toggle("on", month);
  for (const [id, b] of items) b.setAttribute("aria-current", id === range);
  for (const [id, b] of longer) b.setAttribute("aria-pressed", id === range);
}
function showMenu(open) {
  menu.hidden = !open;
  opener.setAttribute("aria-expanded", open);
  if (open) (items.find(([id]) => id === range) || items[0])[1].focus();
}
opener.onclick = () => showMenu(menu.hidden);
addEventListener("pointerdown", e => { if (!menu.hidden && !picker.contains(e.target)) showMenu(false); });
menu.addEventListener("keydown", e => {
  const list = items.map(([, b]) => b), at = list.indexOf(document.activeElement);
  if (e.key === "Escape") { showMenu(false); opener.focus(); }
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    list[(at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length].focus();
  }
});
menu.addEventListener("focusout", e => { if (!picker.contains(e.relatedTarget)) showMenu(false); });
showChoice();

let resizing;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(resizeCharts, 120); });
$("logout").onclick = logOut;
setInterval(moveNeedle, 30000);
document.fonts.ready.then(resizeCharts);

load(true);
startMusic();
startLive(v => { if (version && v !== version) load(false); });
