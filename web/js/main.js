import { get, logOut, statsUrl } from "./api.js";
import { moveNeedle } from "./charts/record.js";
import { startLive } from "./live.js";
import { startMusic } from "./music.js";
import { closePeriod } from "./period.js";
import { resizeCharts, showMessage, showStats } from "./sections.js";
import { $, h } from "./ui/dom.js";

const RANGES = { "4w": "4 weeks", "6m": "6 months", "1y": "1 year", all: "All time" };
let range = "4w", version = null, request = 0;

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
    showStats(stats, RANGES[range], animate);
  } catch (e) {
    console.error(e);
    if (mine === request && (animate || !version)) showMessage("Couldn't load your stats", "Check that the dashboard server is still running, then reload the page.");
  } finally {
    if (mine === request) $("stats").classList.remove("loading");
  }
}

for (const [id, name] of Object.entries(RANGES)) {
  const button = h("button", { "aria-pressed": id === range }, name);
  button.onclick = () => {
    range = id;
    closePeriod();
    for (const b of $("ranges").children) b.setAttribute("aria-pressed", b === button);
    load(true);
  };
  $("ranges").append(button);
}

let resizing;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(resizeCharts, 120); });
$("logout").onclick = logOut;
setInterval(moveNeedle, 30000);
document.fonts.ready.then(resizeCharts);

load(true);
startMusic();
startLive(v => { if (version && v !== version) load(false); });
