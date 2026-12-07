export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const num = v => Math.round(v).toLocaleString();
export const plural = (v, one) => `${num(v)} ${one}${Math.round(v) === 1 ? "" : "s"}`;
export const percent = v => v > 0 && v < .01 ? "<1%" : `${num(v * 100)}%`;

export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function duration(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : m < 6000 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${num(m / 60)} h`;
}

const date = (d, options) => d.toLocaleDateString(undefined, options);

export function parseDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const longDate = d => date(typeof d === "string" ? parseDay(d) : d, { day: "numeric", month: "short", year: "numeric" });

/* 13.25 -> "1:15 PM" */
export const hour = x => new Date(2024, 0, 1, Math.floor(x), Math.round(x % 1 * 60))
  .toLocaleTimeString([], { hour: "numeric", minute: x % 1 ? "2-digit" : undefined });

export const dateTime = t => new Date(t * 1000)
  .toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export function ago(t) {
  const m = Math.floor((Date.now() / 1000 - t) / 60);
  if (m < 1) return "Now";
  if (m < 60) return `${m} min`;
  return m < 1440 ? `${Math.floor(m / 60)} h` : date(new Date(t * 1000), { day: "numeric", month: "short" });
}

/* A day, week, month, quarter or year, named by its first day. */
export function period(iso, unit) {
  const d = parseDay(iso);
  if (unit === "day") return date(d, { weekday: "short", day: "numeric", month: "short" });
  if (unit === "week") return "Week of " + date(d, { day: "numeric", month: "short" });
  if (unit === "month") return date(d, { month: "long", year: "numeric" });
  return periodShort(iso, unit);
}

export function periodShort(iso, unit) {
  const d = parseDay(iso);
  if (unit === "day" || unit === "week") return date(d, { day: "numeric", month: "short" });
  if (unit === "month") return date(d, { month: "short", year: "numeric" });
  return unit === "quarter" ? `Q${d.getMonth() / 3 + 1} ${d.getFullYear()}` : String(d.getFullYear());
}
