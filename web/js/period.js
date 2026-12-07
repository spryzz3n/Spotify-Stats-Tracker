/* The panel under the timeline: what one day, week or month sounded like. */
import { get, statsUrl } from "./api.js";
import { drawColumns } from "./charts/columns.js";
import { $, h } from "./ui/dom.js";
import { duration, hour, longDate, num, period, periodShort } from "./ui/format.js";
import { barRow, songRow } from "./ui/rows.js";

let day = null, data = null, stats = null, redrawTimeline = () => {}, request = 0;
const charts = { hours: h("div"), days: h("div") };

export const openDay = () => day;

export function closePeriod() {
  day = data = null;
  request++;
  $("period").hidden = true;
}

/* Click a bar to open it, click it again to close it. */
export function togglePeriod(id, current, redraw) {
  stats = current;
  redrawTimeline = redraw;
  if (id === day) closePeriod();
  else load(id);
  redraw();
}

/* Keep an open panel up to date when new plays arrive. */
export function refreshPeriod(current, redraw) {
  stats = current;
  redrawTimeline = redraw;
  if (!day) return;
  if (stats.timeline.items.some(i => i.d === day && i.ms)) load(day);
  else closePeriod();
}

async function load(id) {
  const mine = ++request, box = $("period");
  day = id;
  box.classList.add("loading");
  try {
    const res = await get(statsUrl("/api/period", { range: stats.range, day: id }));
    if (!res.ok) throw new Error(`period: ${res.status}`);
    const next = await res.json();
    if (mine !== request) return;
    if (next.empty) {
      closePeriod();
      redrawTimeline();
      return;
    }
    data = next;
    show();
  } catch (e) {
    console.error(e);
    if (mine !== request) return;
    day = data = null;
    box.replaceChildren(h("p", {}, "Couldn't load the details. Click the bar again to retry."));
    box.hidden = false;
    redrawTimeline();
  } finally {
    if (mine === request || box.hidden) box.classList.remove("loading");
  }
}

/* The previous or next bar that has any listening, or null at the ends. */
function step(by) {
  const bars = stats.timeline.items.filter(i => i.ms), to = bars[bars.findIndex(i => i.d === day) + by];
  return to ? () => { load(to.d); redrawTimeline(); } : null;
}

function button(text, label, action) {
  const b = h("button", { "aria-label": label, disabled: action ? null : "" }, text);
  b.onclick = action;
  return b;
}

const figure = (label, value) => h("div", {}, h("dt", {}, label), h("dd", {}, value));
const block = (title, wide, ...kids) => h("div", { class: wide ? "wide" : null }, h("h4", {}, title), ...kids);

function show() {
  const p = data, one = p.from === p.to, box = $("period"), active = document.activeElement;
  const kept = box.contains(active) ? active.getAttribute("aria-label") : null;
  const title = one ? longDate(p.from) : p.unit === "month" ? period(day, "month") : `${longDate(p.from)} to ${longDate(p.to)}`;
  box.replaceChildren(
    h("div", { class: "period-head" }, h("h3", {}, title),
      button("Previous", `Previous ${p.unit}`, step(-1)), button("Next", `Next ${p.unit}`, step(1)),
      button("Close", "Close details", () => { closePeriod(); redrawTimeline(); })),
    h("dl", { class: "period-figures" }, figure("Listening", duration(p.ms)), figure("Plays", num(p.plays)), figure("Songs", num(p.songs)),
      figure("Artists", num(p.artists)), p.new_artists != null && figure("New artists", num(p.new_artists))),
    h("div", { class: "period-grid" },
      !one && block("By day", false, charts.days), block("By time of day", one, charts.hours),
      p.top_songs.length > 0 && block("Top songs", false, h("ol", { class: "songs" }, p.top_songs.map(s => h("li", {}, songRow(s, num(s.plays)))))),
      p.top_artists.length > 0 && block("Top artists", false, h("ol", { class: "bars ranked" }, p.top_artists.map(a => barRow(a.name, duration(a.ms), a.ms / p.top_artists[0].ms))))));
  box.hidden = false;
  if (kept) box.querySelector(`[aria-label="${kept}"]`)?.focus({ preventScroll: true });
  drawPeriod();
}

export function drawPeriod() {
  if (!data || $("period").hidden) return;
  drawColumns(charts.hours, { height: 190, items: data.hours.map((ms, x) => ({ ms, name: `${hour(x)} to ${hour((x + 1) % 24)}`, tick: hour(x) })) });
  if (charts.days.isConnected) drawColumns(charts.days, { height: 190, items: data.days.map(d => ({ ms: d.ms, name: period(d.d, "day"), tick: periodShort(d.d, "day") })) });
}
