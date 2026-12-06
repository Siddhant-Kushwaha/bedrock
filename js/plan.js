// The 15-day plan and the daily review.
// One obvious next step at any moment: today's review (if anything is due), then today's reads in order.
// Review cards come from lessons you have read. Each card returns after 1, 2, 4, 8, then 16 days while you
// remember it, and comes back tomorrow when you don't. Retrieval, spaced out, is what makes things stick.
import { store } from "./store.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const KEY = "bedrock:plan:v1", GAPS = [1, 2, 4, 8, 16], DAY = 864e5;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let S = Object.assign({ cards: {}, done: {}, reviewed: {} }, load());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d + "T00:00:00").getTime() + n * DAY).toISOString().slice(0, 10);

export let PLAN = { days: [] }, GLOSS = {};
export function setPlan(p, g) { PLAN = p || { days: [] }; GLOSS = g || {}; }
export const planOrder = () => PLAN.days.flatMap((d) => d.lessons);
export const nextInPlan = (id) => { const o = planOrder(), k = o.indexOf(id); return k >= 0 ? o[k + 1] || null : null; };
export const dayOf = (id) => { const d = PLAN.days.find((x) => x.lessons.includes(id)); return d ? d.n : null; };

const isDone = (id) => store.isRead(id) || store.owned(id);
// the day you're on: the first one with an unread lesson. A day finished today stays "today" until tomorrow.
export function dayState() {
  const days = PLAN.days; if (!days.length) return null;
  days.forEach((d) => { if (!S.done[d.n] && d.lessons.every(isDone)) { S.done[d.n] = today(); save(); } });
  const open = days.find((d) => !d.lessons.every(isDone));
  const last = [...days].reverse().find((d) => S.done[d.n]);
  const finishedToday = last && S.done[last.n] === today() && (!open || open.n === last.n + 1);
  return { day: finishedToday ? last : open || days[days.length - 1], next: open, finishedToday: !!finishedToday, all: !open, of: days.length };
}

// cards: enrol every card of every lesson you've read; due the day after you read it
export async function dueCards(getLesson) {
  const ids = Object.keys(store.all.read || {});
  const Ls = await Promise.all(ids.map((id) => getLesson(id)));
  const out = []; let changed = false;
  Ls.forEach((L, k) => {
    if (!L || !L.cards) return;
    L.cards.forEach((c, i) => {
      const id = `${L.id}#${i}`;
      if (!S.cards[id]) { S.cards[id] = { box: 0, due: addDays((store.all.read[L.id] || today()).slice(0, 10), 1) }; changed = true; }
      if (S.cards[id].due <= today()) out.push({ id, q: c.q, a: c.a, from: L.title, lesson: L.id });
    });
  });
  if (changed) save();
  return out.slice(0, 12); // a review never runs longer than a few minutes
}
export const reviewedToday = () => S.reviewed[today()] || 0;

export function renderReview(cards, { onDone, open } = {}) {
  const el = document.createElement("article"); el.className = "rd rv";
  let i = 0, again = [];
  const q = [...cards];
  const paint = () => {
    const c = q[i];
    if (!c) {
      el.innerHTML = `<div class="rv-end"><p class="ls-tag">Review done</p><p class="rv-big">${cards.length} card${cards.length === 1 ? "" : "s"}, recalled from memory.</p>
        <p class="rd-p">That small effort of pulling it back is what makes it stay. The ones you missed return tomorrow; the rest come back later and later.</p>
        <div class="ls-row"><button type="button" class="ls-btn ls-btn--solid rv-close">Continue →</button></div></div>`;
      S.reviewed[today()] = (S.reviewed[today()] || 0) + cards.length; save(); return;
    }
    el.innerHTML = `<p class="rv-n">${i + 1} / ${q.length}</p>
      <div class="rv-card"><p class="ls-tag">From · ${esc(c.from)}</p><p class="rv-q">${c.q}</p>
        <p class="rv-hint">Say the answer to yourself first, even a rough one.</p>
        <div class="rv-a" hidden><p>${c.a}</p></div></div>
      <div class="ls-row rv-btns"><button type="button" class="ls-btn ls-btn--solid rv-show">Show the answer</button></div>`;
  };
  el.addEventListener("click", (e) => {
    if (e.target.closest(".rv-close")) return onDone && onDone();
    const c = q[i];
    if (e.target.closest(".rv-show")) {
      el.querySelector(".rv-a").hidden = false; el.querySelector(".rv-hint").hidden = true;
      el.querySelector(".rv-btns").innerHTML = `<button type="button" class="ls-btn rv-again">Not yet</button><button type="button" class="ls-btn ls-btn--solid rv-got">I had it</button>
        <button type="button" class="ls-btn rv-open" data-l="${esc(c.lesson)}">Open the lesson</button>`;
      return;
    }
    if (e.target.closest(".rv-open")) return open && open(c.lesson);
    const got = e.target.closest(".rv-got"), no = e.target.closest(".rv-again");
    if (got || no) {
      const st = S.cards[c.id] || { box: 0 };
      if (got) { st.box = Math.min(GAPS.length - 1, (st.box || 0) + (again.includes(c.id) ? 0 : 1)); st.due = addDays(today(), GAPS[st.box]); }
      else { st.box = 0; st.due = addDays(today(), 1); if (!again.includes(c.id)) { again.push(c.id); q.push(c); } } // once more at the end of this session
      S.cards[c.id] = st; save(); i++; paint();
    }
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === " " && el.querySelector(".rv-show")) { e.preventDefault(); el.querySelector(".rv-show").click(); }
    else if (e.key === "1" && el.querySelector(".rv-again")) el.querySelector(".rv-again").click();
    else if (e.key === "2" && el.querySelector(".rv-got")) el.querySelector(".rv-got").click();
  });
  paint();
  return { el, destroy() {} };
}

// glossary: in a lesson, the first mention of a term taught in an EARLIER lesson becomes a quiet tap-target
// with its one-line meaning and where it was taught. Nothing is inserted into the text itself.
export function linkTerms(root, lessonId, titleOf) {
  const order = planOrder(), here = order.indexOf(lessonId);
  const terms = Object.entries(GLOSS).filter(([, t]) => t.from !== lessonId && (here < 0 || order.indexOf(t.from) < here) && order.indexOf(t.from) >= 0);
  if (!terms.length) return;
  const pats = terms.map(([slug, t]) => ({ slug, t, re: new RegExp(`\\b(${[t.term, ...(t.aka || [])].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i") }));
  const used = new Set(); let n = 0;
  root.querySelectorAll(".rd-p, .ls-cold p, .ls-take li").forEach((p) => {
    if (n >= 10) return;
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: (x) => (x.parentElement.closest("a, code, b, strong, button, .gl") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      for (const P of pats) {
        if (used.has(P.slug) || n >= 10) continue;
        const m = node.nodeValue.match(P.re); if (!m) continue;
        const after = node.splitText(m.index); after.nodeValue = after.nodeValue.slice(m[0].length);
        const b = document.createElement("button"); b.type = "button"; b.className = "gl"; b.textContent = m[0]; b.dataset.term = P.slug;
        after.parentNode.insertBefore(b, after); used.add(P.slug); n++;
        break;
      }
    }
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".gl"); if (!b) return;
    const open = root.querySelector(".gl-pop"); if (open) { const same = open.dataset.term === b.dataset.term; open.remove(); if (same) return; }
    const t = GLOSS[b.dataset.term]; if (!t) return;
    const pop = document.createElement("span"); pop.className = "gl-pop"; pop.dataset.term = b.dataset.term; pop.setAttribute("role", "note");
    pop.innerHTML = `<b>${esc(t.term)}</b> ${t.def} <a href="#lesson/${esc(t.from)}" data-lesson="${esc(t.from)}">From ${esc(titleOf(t.from) || "an earlier lesson")} →</a>`;
    b.after(pop);
  });
}
