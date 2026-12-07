/* fetch, but back to the login page when the session has ended. */
export async function get(url) {
  const res = await fetch(url);
  if (res.status !== 401) return res;
  location.reload();
  return new Promise(() => {});
}

export async function logOut() {
  await fetch("/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  location.reload();
}

/* Days and hours are counted in the visitor's time zone, so every request names it. */
export function statsUrl(path, params) {
  return `${path}?${new URLSearchParams({
    ...params,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    offset: -new Date().getTimezoneOffset(),
  })}`;
}
