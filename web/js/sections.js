/* Fills the page from /api/stats. Each animated section lives in scenes/. */
import { drawArtists, showArtists } from "./artists.js";
import { drawRecord, setRecord } from "./charts/record.js";
import { drawPeriod, openDay, refreshPeriod, togglePeriod } from "./period.js";
import { resizeBubbles, showBubbles } from "./scenes/bubbles.js";
import { showDesk } from "./scenes/desk.js";
import { drawOrbits, showOrbits } from "./scenes/orbits.js";
import { drawRace, showRace } from "./scenes/race.js";
import { drawRidges, showRidges } from "./scenes/ridges.js";
import { showShelf } from "./scenes/shelf.js";
import { layoutSkyline, pickBuilding, showSkyline } from "./scenes/skyline.js";
import { fitSongs, showSongs } from "./scenes/songs.js";
import { showTickets } from "./scenes/tickets.js";
import { $, fillTable, h } from "./ui/dom.js";
import { DAYS, ago, duration, hour, longDate, num, period, periodShort, plural } from "./ui/format.js";
import { countNow, countUp } from "./ui/motion.js";
import { songRow } from "./ui/rows.js";

const FULL_DAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
let shown = null, recentIds = null;

const fill = (id, items) => $(id).replaceChildren(...items.filter(Boolean));

export function showMessage(title, text) {
  shown = null;
  $("stats").hidden = true;
  $("recent-box").hidden = true;
  $("dates").textContent = "";
  const [h2, p] = $("message").children;
  h2.textContent = title;
  p.textContent = text;
  $("message").hidden = false;
}

const repick = () => pickBuilding(openDay());

/* After a resize, whatever was measured in pixels is laid out again. */
export function resizeCharts() {
  if (!shown) return;
  drawRecord();
  drawOrbits();
  layoutSkyline();
  drawPeriod();
  drawArtists();
  fitSongs();
  resizeBubbles();
  drawRace();
  drawRidges();
}

export function showStats(s, rangeName, animate) {
  if (s.empty) {
    return s.has_history ? showMessage("Nothing played in this range", "Pick a longer range above.")
      : showMessage("No plays saved yet", "Play something on Spotify. It shows up here a minute or two after the song ends.");
  }
  shown = s;
  $("message").hidden = true;
  $("stats").hidden = false;
  const has = {
    music: s.artists.length > 0, more: s.artists.length > s.top_five.length, albums: s.albums.length > 0,
    race: s.artists.length > 0 && s.race.periods.length > 1, habits: !!s.habits, hot: s.hot_songs.length > 0,
  };
  document.querySelectorAll("[data-needs]").forEach(e => { e.hidden = !has[e.dataset.needs]; });

  overview(s, rangeName, animate);
  recent(s.recent);
  setRecord(s, animate);
  if (has.hot) showOrbits(s.hot_songs, s.hot_artists, animate);
  refreshPeriod(s, repick);
  showSkyline(s.timeline, openDay(), day => togglePeriod(day, shown, repick), animate);
  if (has.music) {
    showArtists(s, animate);
    showSongs(s.songs, animate);
  }
  if (has.more) showBubbles(s.artists.slice(s.top_five.length), animate);
  if (has.albums) showShelf(s.albums, animate);
  if (has.race) showRace(s.race, s.top_five, animate);
  showRidges(s.week, animate);
  showTickets(s.records, animate);
  if (has.habits) showDesk(s.habits, animate);
  drawPeriod();
  chartText(s);

  $("foot").textContent = [
    s.demo && "This is demo data: the songs are real, the plays are made up.",
    "Plays under 30 seconds count as skips.",
    s.estimated > 0 && `Spotify's live feed doesn't say how long you listened, so ${num(Math.max(1, s.estimated * 100))}% of these plays use the full song length.`,
    s.habits && !s.demo && "Skips, shuffle and devices come only from your imported history.",
  ].filter(Boolean).join(" ");
}

function overview(s, rangeName, animate) {
  const t = s.totals, hours = t.ms / 36e5, days = s.span / s.record.rings.length, small = hours < 1;
  $("dates").textContent = `${longDate(s.from)} to ${longDate(s.to)}`;
  const set = (el, value, format) => { if (animate) countUp(el, value, format); else countNow(el, value, format); };
  set($("total"), small ? t.ms / 60000 : hours, num);
  $("total-unit").textContent = small ? "minutes" : Math.round(hours) === 1 ? "hour" : "hours";
  $("record-note").textContent = `Each groove is ${days > 1 ? `about ${num(Math.max(2, days))} days` : "one day"}, oldest at the edge. Brighter means more listening. The needle is the time now.`;
  fill("figures", [
    ["Plays", t.plays, num], ["Songs", t.songs, num], ["Artists", t.artists, num], s.new && ["New artists", s.new.count, num],
    ["Average day", t.ms / s.span, duration], ["Current streak", s.records.current_streak, v => plural(v, "day")],
  ].filter(Boolean).map(([label, value, format]) => {
    const dd = h("dd", {});
    set(dd, value, format);
    return h("div", {}, h("dt", {}, label), dd);
  }));
  const p = t.previous_ms ? Math.round((t.ms / t.previous_ms - 1) * 100) : null, before = `the ${rangeName.replace("1 ", "")} before`;
  $("change").textContent = p == null ? "" : p ? `You listened ${Math.abs(p)}% ${p > 0 ? "more" : "less"} than ${before}.` : `You listened as much as ${before}.`;
}

function recent(items) {
  const id = x => `${x.t}${x.uri}`, seen = recentIds;
  recentIds = new Set(items.map(id));
  $("recent-box").hidden = false;
  fill("recent", items.map(x => h("li", { class: seen && !seen.has(id(x)) && x === items[0] ? "enter" : null }, songRow(x, ago(x.t)))));
}

function chartText(s) {
  const { unit, items } = s.timeline, max = list => list.indexOf(Math.max(...list));
  $("timeline-note").textContent = `Hours per ${unit}. Click a building to look inside.`;
  fillTable($("timeline-table"), [unit[0].toUpperCase() + unit.slice(1), "Listening"], items.map(i => [period(i.d, unit), duration(i.ms)]));
  $("race-note").textContent = `Your top five, ranked by listening time each ${s.race.unit}. Trails fade below #10.`;
  fillTable($("race-table"), ["Artist", ...s.race.periods.map(p => periodShort(p, s.race.unit))], s.race.artists.map(a => [a.name, ...a.ranks.map(r => r ? "#" + r : "–")]));
  const week = s.week.map(row => Array.from({ length: 24 }, (_, x) => row.slice(x * 4, x * 4 + 4).reduce((a, b) => a + b)));
  const byDay = week.map(row => row.reduce((a, b) => a + b)), byHour = week[0].map((_, x) => week.reduce((a, row) => a + row[x], 0));
  $("week-note").textContent = `You listen most on ${FULL_DAYS[max(byDay)]}. Your busiest hour starts at ${hour(max(byHour))}.`;
  fillTable($("week-table"), ["", ...DAYS], byHour.map((_, x) => [hour(x), ...week.map(row => row[x] ? duration(row[x]) : "–")]));
}
