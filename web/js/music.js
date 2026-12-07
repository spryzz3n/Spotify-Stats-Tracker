/* The page's own background song (#music): plays it, and measures it for the graphs.

   It starts by itself on every visit. Browsers may refuse sound until the visitor has
   clicked or typed; then it starts on the first click, tap or key. README.md says how
   to allow it from the start. */
import { $ } from "./ui/dom.js";
import { clamp } from "./ui/motion.js";

const VOLUME = .55, box = $("music"), button = $("music-toggle"), audio = new Audio();
audio.crossOrigin = "anonymous"; // needed to measure a song from another server
audio.loop = true;
audio.preload = "auto";
if (box.dataset.src) audio.src = box.dataset.src;

let context, volume, analyser, bytes, loudest = .5, trying = false;
const listeners = [];

export const audible = () => !audio.paused && context?.state === "running";
export const onMusic = fn => listeners.push(fn);

function show() {
  const on = audible();
  box.classList.toggle("on", on);
  button.textContent = on ? "Pause" : "Play";
  button.setAttribute("aria-label", `${on ? "Pause" : "Play"} ${box.dataset.name}`);
  for (const fn of listeners) fn(on);
}
function fade(to, seconds) {
  volume.gain.cancelScheduledValues(context.currentTime);
  volume.gain.setTargetAtTime(to, context.currentTime, seconds / 3);
}

async function play() {
  if (trying || audible()) return;
  trying = true;
  try {
    if (!context) {
      context = new AudioContext();
      volume = context.createGain();
      volume.gain.value = 0;
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = .72;
      bytes = new Uint8Array(analyser.frequencyBinCount);
      context.createMediaElementSource(audio).connect(analyser).connect(volume).connect(context.destination);
      context.onstatechange = show;
    }
    // A blocked resume() never answers, so don't wait for it for long.
    await Promise.race([context.resume(), new Promise(r => setTimeout(r, 300))]);
    if (context.state === "running") {
      await audio.play();
      box.classList.remove("broken");
      fade(VOLUME, 1.5);
    }
  } catch (e) {
    if (e.name !== "NotAllowedError" && e.name !== "AbortError") {
      console.error(e);
      box.classList.add("broken");
    }
  }
  trying = false;
  show();
}

const GESTURES = ["pointerdown", "pointerup", "click", "keydown"];
const stopWaiting = () => { for (const g of GESTURES) removeEventListener(g, firstGesture, true); };
async function firstGesture(e) {
  if (box.contains(e.target)) return; // the button speaks for itself
  await play();
  if (audible()) stopWaiting();
}
button.onclick = () => {
  stopWaiting(); // from here on it's the visitor's choice
  if (audible()) { audio.pause(); show(); } else play();
};

export async function startMusic() {
  if (!box.dataset.src) return; // turned off
  show();
  for (const g of GESTURES) addEventListener(g, firstGesture, true);
  await play();
  if (audible()) stopWaiting();
}
export function fadeOut(seconds) {
  if (audible()) fade(0, seconds);
}

/* n levels 0..1 from bass to treble, or null while silent. */
export function spectrum(n) {
  if (!audible()) return null;
  analyser.getByteFrequencyData(bytes);
  const hz = context.sampleRate / analyser.fftSize, out = new Float32Array(n);
  let top = 0;
  for (let i = 0; i < n; i++) { // equal musical steps from 45 Hz to 11 kHz
    const at = k => 45 * (11000 / 45) ** (k / n) / hz, from = at(i), to = Math.max(from + 1, at(i + 1));
    let peak = 0;
    for (let b = Math.floor(from); b < to; b++) peak = Math.max(peak, bytes[b]);
    out[i] = peak / 255 * (.8 + .45 * i / n); // treble is always quieter
    top = Math.max(top, out[i]);
  }
  loudest = Math.max(.25, top, loudest * .997); // quiet songs fill the graph too
  return out.map(v => clamp((v / loudest - .25) / .75) ** 1.7);
}
