/* 0..1 -> near-black to white. */
export function grey(v) {
  const c = Math.round(28 + 227 * Math.min(1, Math.max(0, v)));
  return `rgb(${c},${c},${c})`;
}

/* The value that counts as "full brightness", so one huge day can't dim the rest. */
export function quantile(values, q) {
  const s = values.filter(v => v > 0).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) * q)] : 1;
}
