/* What the doorman says. Add, remove or reorder lines freely. */

export const HELLO = "Password, please.";
export const WELCOME = "Oh. It really is you. Come in.";
export const FINALLY = "Finally. I was about to change the locks.";
export const OFFLINE = "I can't reach the server. Not your fault, for once.";

/* One per wrong attempt, in this order. After the last, the ones from ENCORE on repeat. */
export const WRONG = [
  "Wrong. Bold start, though.",
  "Wrong again, but you typed it with such confidence.",
  "Three tries. Is this your account or your hobby?",
  "I've heard better guesses from shuffle.",
  "Five wrong. Go sit down and think about it.",
  "You know every lyric from 2014, but not this?",
  "Have you tried knowing the password? It helps.",
  "Skip. That's me, listening to your guesses.",
  "I'd give you a hint, but I'm enjoying this.",
  "Ten. Double digits. Your parents must be proud.",
  "Even the keyboard is embarrassed now.",
  "A cat walking on the keys would be closer.",
  "This is the longest song I've ever sat through.",
  "Your memory called. It's not coming back.",
  "I've started rooting for the password.",
];
const ENCORE = 5;

const SAME = ["The same one again? It didn't get better with age.", "Still that one? We've been over this.", "Repeat is for songs, not for wrong passwords."];
const COMMON = /^(pass(word|wd)?|admin|qwerty\w*|letmein|welcome|iloveyou|spotify|abc|0+|1+|1?2345*6?7?8?9?0?)\W*\d{0,4}$/i;

export const EMPTY = ["Nothing? A minimalist. Still no.", "You have to type something. That's how doors work.", "Silence is golden. It isn't the password."];
export const WAITING = ["I said wait. The numbers are going down, see?", "Pressing it harder doesn't make time go faster.", "Patience. You have an album's worth of it somewhere."];
export const pickOne = list => list[Math.floor(Math.random() * list.length)];

/* attempts: wrong guesses so far, this one included. */
export function remark(guess, previous, attempts) {
  if (guess === previous) return pickOne(SAME);
  if (COMMON.test(guess)) return "That's everybody's password. Just not this one.";
  if (guess.length < 3) return "That's not a password. That's a typo.";
  const i = attempts - 1;
  return WRONG[i < WRONG.length ? Math.max(0, i) : ENCORE + (i - WRONG.length) % (WRONG.length - ENCORE)];
}
