// Highlights live in this browser (localStorage), so they work with no bridge at all.
// A mark is { id, anchor, kind: "hl" | "ask", threadId?, created }.
const KEY = "ask-marks:v1";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {} };
export const id = () => Math.random().toString(36).slice(2, 10);
export const list = (doc) => read()[doc] || [];
export function add(doc, mark) { const all = read(); (all[doc] ||= []).push(mark); write(all); return mark; }
export function update(doc, mid, patch) { const all = read(); const m = (all[doc] || []).find((x) => x.id === mid); if (m) Object.assign(m, patch); write(all); }
export function remove(doc, mid) { const all = read(); all[doc] = (all[doc] || []).filter((x) => x.id !== mid); write(all); }
export function dropThread(tid) { const all = read(); for (const d in all) all[d] = all[d].filter((x) => x.threadId !== tid); write(all); }
