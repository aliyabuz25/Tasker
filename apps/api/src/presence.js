// Who has Tasker open right now. Kept in memory only: nothing is stored about when somebody was here.
// A page that is closed or lost gets a few seconds (a reload is no goodbye), one that is only out of sight gets longer.
export function createPresence({ onChange, goneMs = 8e3, hiddenMs = 60e3 }) {
  const open = new Map(), timers = new Map(), online = new Set();   // user → pages on screen · user → pending goodbye · users shown as online
  const calm = uid => { clearTimeout(timers.get(uid)); timers.delete(uid); };
  const away = (uid, page, ms) => {
    open.get(uid)?.delete(page);
    if (open.get(uid)?.size || !online.has(uid)) return;
    calm(uid);
    const t = setTimeout(() => { timers.delete(uid); open.delete(uid); online.delete(uid); onChange(uid); }, ms);
    t.unref?.();
    timers.set(uid, t);
  };
  return {
    isOnline: uid => online.has(uid),
    seen(uid, page) {
      calm(uid);
      if (!open.has(uid)) open.set(uid, new Set());
      open.get(uid).add(page);
      if (!online.has(uid)) { online.add(uid); onChange(uid); }
    },
    hidden: (uid, page) => away(uid, page, hiddenMs),
    gone: (uid, page) => away(uid, page, goneMs),
  };
}
