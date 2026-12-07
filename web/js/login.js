/* The login form. The server decides; this only talks back. */
import { feel, letIn, refuse, spark } from "./doorman.js";
import { fadeOut, startMusic } from "./music.js";
import { EMPTY, FINALLY, HELLO, OFFLINE, WAITING, WELCOME, pickOne, remark } from "./remarks.js";
import { $ } from "./ui/dom.js";
import { reduced } from "./ui/motion.js";

const form = $("form"), field = $("password"), enter = $("enter"), hint = $("hint");
let previous = null, busy = false, freeAt = 0, caps = false, typing, clock;

function say(text) {
  clearInterval(typing);
  $("says-aloud").textContent = text;
  if (reduced.matches) { $("says").textContent = text; return; }
  let n = 0;
  $("says").textContent = "";
  feel({ talking: true });
  typing = setInterval(() => {
    $("says").textContent = text.slice(0, ++n);
    if (n < text.length) return;
    clearInterval(typing);
    feel({ talking: false });
  }, 30);
}

function showHint() {
  const left = Math.ceil((freeAt - Date.now()) / 1000);
  enter.textContent = left > 0 ? `${left} s` : "Enter";
  enter.setAttribute("aria-disabled", left > 0);
  hint.textContent = left > 0 ? "Too many wrong tries. You can go again when the timer ends." : caps ? "Caps Lock is on." : "";
  feel({ bored: left > 0 });
  if (left <= 0) clearInterval(clock);
}
function waitFor(seconds) {
  freeAt = Date.now() + seconds * 1000;
  clearInterval(clock);
  if (seconds) clock = setInterval(showHint, 250);
  showHint();
}
function shakeForm() {
  form.classList.remove("wrong");
  void form.offsetWidth; // restart the animation
  form.classList.add("wrong");
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  if (busy) return;
  if (Date.now() < freeAt) { shakeForm(); say(pickOne(WAITING)); return; }
  const guess = field.value;
  if (!guess) { shakeForm(); say(pickOne(EMPTY)); return; }
  busy = true;
  try {
    const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: guess }) });
    const answer = await res.json();
    if (res.ok) {
      field.blur();
      fadeOut(1.8);
      $("door").classList.add("open");
      say(answer.attempts > 3 ? FINALLY : WELCOME);
      await letIn();
      location.replace("/");
      return;
    }
    if (res.status !== 401 && res.status !== 429) throw new Error(res.status);
    refuse(answer.attempts);
    shakeForm();
    if (res.status === 401) {
      say(remark(guess, previous, answer.attempts));
      previous = guess;
      field.value = "";
    } else say(pickOne(WAITING));
    waitFor(answer.wait);
    field.focus();
  } catch {
    say(OFFLINE);
  }
  busy = false;
});

const watch = () => feel({ hiding: document.activeElement === field && field.value !== "", peeking: field.type === "text" });
field.addEventListener("input", () => {
  watch();
  const r = field.getBoundingClientRect();
  spark(r.x + Math.min(r.width - 10, 24 + field.value.length * 9), r.y + r.height / 2);
});
field.addEventListener("focus", watch);
field.addEventListener("blur", watch);
for (const type of ["keydown", "keyup"]) field.addEventListener(type, e => {
  const on = !!e.getModifierState?.("CapsLock");
  if (on !== caps) { caps = on; showHint(); }
});
$("peek").onclick = () => {
  const show = field.type === "password";
  field.type = show ? "text" : "password";
  $("peek").textContent = show ? "Hide" : "Show";
  $("peek").setAttribute("aria-pressed", show);
  field.focus();
  watch();
};

say(HELLO);
startMusic();
