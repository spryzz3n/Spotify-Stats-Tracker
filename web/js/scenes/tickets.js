/* Personal records as concert tickets pegged to a wire. They swing when they arrive
   and when the mouse brushes past. */
import { $, h } from "../ui/dom.js";
import { dateTime, duration, longDate, plural } from "../ui/format.js";
import { clamp, hash, loop, reduced } from "../ui/motion.js";

const wire = $("records");
let tickets = [], arrived = false;

/* Decoration only: stripes that differ per ticket. */
function stripes(i) {
  return h("span", { class: "barcode", "aria-hidden": "true" }, Array.from({ length: 34 }, (_, n) => h("i", { style: { width: `${1 + Math.floor(hash(i, n, 51) * 4)}px`, marginRight: `${1 + Math.floor(hash(i, n, 52) * 3)}px` } })));
}

loop(wire, (t, dt) => {
  if (reduced.matches) return;
  tickets.forEach((k, i) => {
    const breeze = Math.sin(t * .8 + i * 1.3) * 1.1;
    k.speed += ((breeze - k.angle) * 22 - k.speed * 1.5) * dt;
    k.angle = clamp(k.angle + k.speed * dt, -38, 38);
    k.el.style.transform = `rotate(${k.angle}deg)`;
  });
});
new IntersectionObserver((entries, io) => {
  if (!entries.some(e => e.isIntersecting) || !tickets.length) return;
  io.disconnect();
  arrived = true;
  swing();
}, { threshold: .3 }).observe(wire);

function swing() {
  wire.classList.add("up");
  tickets.forEach((k, i) => { k.angle = i % 2 ? 11 : -11; k.speed = 0; });
}

export function showTickets(r, animate) {
  const facts = [
    ["Biggest day", duration(r.big_day.ms), longDate(r.big_day.d)],
    ["Longest sitting", duration(r.session.s * 1000), dateTime(r.session.t)],
    r.repeat && ["One song, one day", plural(r.repeat.n, "play"), `${r.repeat.name} by ${r.repeat.artist}, ${longDate(r.repeat.d)}`],
    ["Longest streak", plural(r.streak.days, "day"), `In a row, up to ${longDate(r.streak.end)}`],
  ].filter(Boolean);
  const old = tickets;
  tickets = facts.map(([title, value, note], i) => {
    const [, big, unit] = /^(\S+(?: h(?= ))?) ?(.*)$/.exec(value); // "3 h 56 min" -> "3 h", "56 min"
    const el = h("div", { class: "ticket" }, h("h3", {}, title), h("p", { class: "ticket-value" }, h("b", {}, big.replace(" ", "")), " ", h("span", {}, unit)), h("p", { class: "ticket-note" }, note), stripes(i));
    const ticket = { el, angle: old[i]?.angle || 0, speed: old[i]?.speed || 0 };
    el.addEventListener("pointermove", e => { if (e.pointerType === "mouse") ticket.speed = clamp(ticket.speed - e.movementX * 1.6, -150, 150); });
    el.addEventListener("pointerdown", () => { ticket.speed += 90; });
    return ticket;
  });
  wire.replaceChildren(...tickets.map(k => h("li", { class: "peg" }, k.el)));
  if (reduced.matches) wire.classList.add("up");
  else if (animate && arrived) swing();
}
