// Progress lives in this browser only: what you've read, what you own, which news you've seen.
const KEY = "bedrock:v1";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let S = Object.assign({ read: {}, owned: {}, gut: {}, seen: {}, shelf: {} }, load());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const now = () => new Date().toISOString();
export const store = {
  read(id) { if (!S.read[id]) { S.read[id] = now(); save(); } },
  isRead: (id) => !!S.read[id],
  own(id) { S.owned[id] = now(); S.read[id] ||= now(); save(); },
  owned: (id) => !!S.owned[id],
  gut(id, right, of) { S.gut[id] = { right, of, at: now() }; save(); },
  seen(url) { if (!S.seen[url]) { S.seen[url] = now(); save(); } },
  isSeen: (url) => !!S.seen[url],
  shelf(url) { S.shelf[url] = now(); save(); },
  onShelf: (url) => !!S.shelf[url],
  counts: () => ({ read: Object.keys(S.read).length, owned: Object.keys(S.owned).length }),
  get all() { return S; },
};
