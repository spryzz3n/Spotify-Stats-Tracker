import { $, h } from "./dom.js";

export function showTip(x, y, strong, ...lines) {
  const t = $("tip");
  t.replaceChildren(h("b", {}, strong), ...lines.map(l => h("div", {}, l)));
  t.hidden = false;
  const r = t.getBoundingClientRect();
  const left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2));
  const top = y - r.height - 14 < 8 ? y + 18 : y - r.height - 14;
  t.style.transform = `translate(${left}px, ${top}px)`;
}

export const hideTip = () => { $("tip").hidden = true; };
addEventListener("scroll", hideTip, { passive: true, capture: true });

/* Show content() as a tooltip on hover, and on keyboard focus if focusable. */
export function hover(el, label, content, focusable = true) {
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", label);
  if (focusable) el.setAttribute("tabindex", "0");
  el.addEventListener("pointermove", e => showTip(e.clientX, e.clientY, ...content()));
  el.addEventListener("focus", () => {
    const r = el.getBoundingClientRect();
    showTip(r.x + r.width / 2, r.y, ...content());
  });
  el.addEventListener("pointerleave", hideTip);
  el.addEventListener("blur", hideTip);
}
