// A lesson: one 5–10 minute read in the Bedrock path.
// It opens with a calm "What this answers" box (the lesson's 2–3 questions, nothing to answer), then the read.
// Then: cold open, the idea, predict-first checkpoints, diagrams, the line you can say out loud, sources.
import { attachReading } from "./reading.js";
import { attachAsk } from "./ask/index.js";
import { attachPhoneNav } from "./phonenav.js";
import { mountWidgets } from "./widgets.js";
import { store } from "./store.js";
import { linkTerms } from "./plan.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const plain = (h) => String(h || "").replace(/<[^>]+>/g, " ");
export const words = (L) => plain(JSON.stringify(L.blocks || [])).replace(/\\[nrt"]/g, " ").split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
export const minutes = (L) => L.minutes || Math.max(3, Math.round(words(L) / 210));

function quiz(b, i, tag = "Checkpoint · predict first") {
  return `<figure class="ls-quiz" data-q="${i}"><p class="ls-tag">${esc(b.tag || tag)}</p><p class="ls-q">${b.q}</p>
    <div class="ls-opts">${b.opts.map((o, k) => `<button type="button" data-k="${k}" data-ok="${o.correct ? 1 : 0}"><i>${"abc"[k]}</i><span>${o.html}</span></button>`).join("")}</div>
    <div class="ls-why" hidden>${(b.explain || []).map((p) => `<p>${p}</p>`).join("")}</div></figure>`;
}
let opts_title = () => "";
function block(b, i, L) {
  switch (b.t) {
    case "h2": return `<h2 class="rd-h ls-h2" id="s${i}">${esc(b.text)}</h2>`;
    case "p": return `<p class="rd-p">${b.html}</p>`;
    case "coldopen": return `<div class="ls-cold"><p class="ls-tag">${esc(b.tag || "Cold open")}</p>${b.paras.map((p) => `<p>${p}</p>`).join("")}</div>`;
    case "quiz": return quiz(b, i);
    case "callout": return `<aside class="ls-call ls-call--${esc(b.kind || "note")}"><p class="ls-tag">${esc(b.tag || "Note")}</p>${b.paras.map((p) => `<p>${p}</p>`).join("")}</aside>`;
    case "figure": return `<figure class="ls-fig">${b.svg ? b.svg : `<img class="ls-img ls-img--l" src="img/${esc(b.img)}-light.png" alt="" loading="lazy"><img class="ls-img ls-img--d" src="img/${esc(b.img)}-dark.png" alt="" loading="lazy">`}<figcaption>${b.caption || ""}</figcaption></figure>`;
    case "table": return `<div class="ls-tw${b.stack ? " ls-tw--stack" : ""}"><table class="ls-table"><thead><tr>${b.headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, k) => `<td class="${esc(c.cls || "")}" data-l="${esc(plain(b.headers[k]).trim())}">${c.html ?? c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    case "gen": return `<div class="ls-gen"><p class="ls-tag">${esc(b.tag || "Say it out loud")}</p><p class="ls-q">${b.q}</p><button type="button" class="ls-btn ls-reveal">Show the answer</button><ul hidden>${b.points.map((p) => `<li>${p}</li>`).join("")}</ul></div>`;
    case "take": return `<div class="ls-take"><p class="ls-tag">${esc(b.title || "The take")}</p><ol>${b.items.map((p) => `<li>${p}</li>`).join("")}</ol></div>`;
    case "line": return `<blockquote class="ls-line"><p class="ls-tag">Say this in the meeting</p><p>${b.html}</p></blockquote>`;
    case "code": return `<figure class="ls-code"><pre><code>${esc(b.code)}</code></pre>${b.caption ? `<figcaption>${b.caption}</figcaption>` : ""}</figure>`;
    case "tease": return `<p class="ls-tease">${b.html}</p>`;
    case "recall": return ""; // the Atlas "recall the last chapter" opener is replaced by the gut check
    case "widget": return `<div class="ls-widget" data-w="${esc(b.w)}" data-ask-skip></div>`;
    // book blocks (the Evals Book): a chapter head with its one-line gist, + drawers for detail, a word list
    case "chapter": return `<header class="ev-ch"><p class="ev-ch__k">${esc(b.kick)}${b.min ? ` · ${b.min} min` : ""}</p><h2 class="rd-h ls-h2 ev-h" id="s${i}">${esc(b.title)}</h2><p class="ev-gist"><span>In one line</span>${b.gist}</p></header>`;
    case "drawer": return `<details class="ls-drawer"><summary><i aria-hidden="true"></i><span>${b.sum}</span></summary><div class="ls-drawer__b">${b.paras.map((p) => `<p>${p}</p>`).join("")}</div></details>`;
    case "terms": return `<dl class="ev-terms">${b.items.map((x) => `<div><dt>${x.term}</dt><dd>${x.def}</dd></div>`).join("")}</dl>`;
    case "steps": return `<ol class="ev-steps">${b.items.map((x) => `<li><b>${x[0]}</b><span>${x[1]}</span></li>`).join("")}</ol>${b.loop ? `<p class="ev-steps__loop">${b.loop}</p>` : ""}`;
    case "h3": return `<h3 class="ls-h3">${esc(b.text)}</h3>`;
    // an earlier idea, offered when it's needed: closed by default, so the read never stops for it
    case "refresh": return `<details class="ls-refresh"><summary><i aria-hidden="true">↺</i><span>Quick refresher · <b>${esc(b.term)}</b></span>${opts_title(b.from) ? `<small>from ${esc(opts_title(b.from))}</small>` : ""}</summary><div class="ls-refresh__b"><p>${b.html}</p>${b.from ? `<a href="#lesson/${esc(b.from)}" data-lesson="${esc(b.from)}">Open that lesson →</a>` : ""}</div></details>`;
    case "chlist": return `<ol class="ev-toc ev-chlist">${b.items.map(([id, n, t, m, k]) => `<li><button type="button" data-lesson="${esc(id)}"><i>${String(n).padStart(2, "0")}</i><span>${esc(t)}<small class="ev-chlist__k">${esc(k)}</small></span><small>${m} min</small></button></li>`).join("")}</ol>`;
    default: return "";
  }
}

export function renderLesson(L, opts = {}) {
  opts_title = opts.titleOf || (() => "");
  const el = document.createElement("article"); el.className = "rd ls";
  const owned = store.owned(L.id), gut = L.gut || [];
  // what the lesson answers: the questions, calmly, before the article starts; no options, nothing to answer
  const gutHtml = gut.length ? `<section class="ls-what" aria-label="What this answers">
      <p class="ls-tag">What this answers</p>
      <ol>${gut.map((g) => `<li><span>${g.q}</span></li>`).join("")}</ol></section>` : "";
  // a book opens with its contents and a 3-minute skim (only the one-liners)
  const chapters = (L.blocks || []).map((b, i) => [b, i]).filter(([b]) => b.t === "chapter");
  const coverHtml = L.cover ? `<section class="ev-cover">${L.cover.map((p) => `<p>${p}</p>`).join("")}
      <ol class="ev-toc">${chapters.map(([b, i], k) => `<li><button type="button" data-to="s${i}"><i>${String(k + 1).padStart(2, "0")}</i><span>${esc(b.title)}</span><small>${b.min ? b.min + " min" : ""}</small></button></li>`).join("")}</ol>
      <div class="ls-row"><button type="button" class="ls-btn ls-btn--solid ev-start">Start reading ↓</button><button type="button" class="ls-btn ev-skim" aria-pressed="false">3-minute skim</button></div></section>
      <p class="ev-skimnote" hidden>Skim mode: only the one-liners. <button type="button" class="ev-skim">Read everything</button></p>` : "";
  el.innerHTML = gutHtml + coverHtml +
    (opts.parent ? `<p class="ls-divenote"><b>Deep dive · optional.</b> The gist is in <a href="#lesson/${esc(opts.parent.id)}" data-lesson="${esc(opts.parent.id)}">${esc(opts.parent.title)}</a>; this is the mechanics underneath, for when you want them.</p>` : "") +
    (L.verified === false ? `<p class="ls-unv">Ported from the Scaling Atlas. Its numbers are still being re-checked against primary sources; treat them as approximate until this note goes away.</p>` : "") +
    `<div class="ls-body">${(L.blocks || []).map((b, i) => block(b, i, L)).join("")}</div>` +
    (L.line ? block({ t: "line", html: L.line }) : "") +
    (L.miss && L.miss.length ? `<div class="ls-take ls-miss ls-miss--end"><p class="ls-tag">What people who "know this" still miss</p><ol>${L.miss.map((p) => `<li>${p}</li>`).join("")}</ol></div>` : "") +
    (L.sources && L.sources.length ? `<section class="ls-src"><p class="ls-tag">Sources · read further</p><ol>${L.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>${s.by ? ` <span>${esc(s.by)}</span>` : ""}${s.note ? `<small>${esc(s.note)}</small>` : ""}</li>`).join("")}</ol></section>` : "") +
    (L.cards && L.cards.length ? `<p class="ls-cardsnote"><b>${L.cards.length} quick questions</b> from this lesson join your review tomorrow. Pulling it back from memory a few times is what makes it stay.</p>` : "") +
    `<footer class="ls-end"><button type="button" class="ls-btn ls-btn--solid ls-done">${owned ? "Owned ✓" : "I've got this · mark it owned"}</button>${opts.next ? `<button type="button" class="ls-btn ls-next">Next: ${esc(opts.next.title)} →</button>${opts.skipped ? `<small class="ls-skipnote">Skips ${opts.skipped} lesson${opts.skipped > 1 ? "s" : ""} still being written; they join the path in order.</small>` : ""}` : ""}</footer>` +
    (opts.dives && opts.dives.length ? `<aside class="ls-deeper"><p class="ls-tag">Go deeper · optional</p><p class="ls-deeper__l">Not needed for the path. Read one when you want the mechanics underneath.</p><ol>${opts.dives.map((d) => `<li>${d.status === "ready" ? `<a href="#lesson/${esc(d.id)}" data-lesson="${esc(d.id)}">${esc(d.title)}</a> <span>${d.minutes} min</span>` : `<span class="soon">${esc(d.title)}</span> <span>being written</span>`}</li>`).join("")}</ol></aside>` : "");

  // checkpoints: commit first, then the explanation for every option
  el.addEventListener("click", (e) => {
    const b = e.target.closest(".ls-opts button");
    if (b) {
      const f = b.closest(".ls-quiz"); if (f.classList.contains("done")) return;
      f.classList.add("done"); b.classList.add("pick");
      f.querySelectorAll(".ls-opts button").forEach((x) => x.classList.add(x.dataset.ok === "1" ? "ok" : "no"));
      f.dataset.right = b.dataset.ok; f.querySelector(".ls-why").hidden = false;
      return;
    }
    const to = e.target.closest(".ev-toc [data-to]");
    if (to || e.target.closest(".ev-start")) { const t = to ? el.querySelector("#" + to.dataset.to) : el.querySelector(".ls-body"); t && t.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (e.target.closest(".ev-skim")) { const on = el.classList.toggle("is-skim"); el.querySelectorAll(".ev-skim").forEach((x) => x.setAttribute("aria-pressed", on)); el.querySelector(".ev-skimnote").hidden = !on; el.querySelector(".ev-cover .ev-skim").textContent = on ? "Read everything" : "3-minute skim"; on && el.querySelector(".ls-body").scrollIntoView({ block: "start" }); return; }
    if (e.target.closest(".ls-reveal")) { const g = e.target.closest(".ls-gen"); g.querySelector("ul").hidden = false; e.target.remove(); return; }
    if (e.target.closest(".ls-done")) { store.own(L.id); e.target.textContent = "Owned ✓"; opts.onOwn && opts.onOwn(L.id); return; }
    if (e.target.closest(".ls-next")) { opts.onNext && opts.onNext(); return; }
    if (e.target.closest(".ls-skip")) { const s = el.querySelector(".ls-miss--end") || el.querySelector(".ls-end"); s && s.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  });
  linkTerms(el, L.id, opts.titleOf || (() => ""));
  const headings = [...el.querySelectorAll(".ls-h2")].map((h) => ({ id: h.id, text: h.textContent, el: h }));
  let detach = null, seen = null;
  return {
    el,
    mount() {
      const off = attachReading(el, { id: "ls-" + L.id, minutes: minutes(L), ask: true }, headings);
      // select to ask: a thread beside the text, answered by the AI the local bridge is set to
      const host = el.closest(".reader");
      const ask = host ? attachAsk({ root: el, host, doc: { id: L.id, title: L.title, url: "#lesson/" + L.id }, openDoc: (id) => dispatchEvent(new CustomEvent("ask:open-doc", { detail: { id } })) }) : null;
      const pn = host ? attachPhoneNav({ root: el, host, headings, nav: opts.nav }) : null;
      const wg = mountWidgets(el);
      detach = () => { ask && ask(); pn && pn(); wg(); off(); };
      // reading to the end counts as read
      const end = el.querySelector(".ls-end");
      seen = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { store.read(L.id); opts.onRead && opts.onRead(L.id); } }), { threshold: 0.6 });
      end && seen.observe(end);
    },
    destroy() { detach && detach(); seen && seen.disconnect(); },
  };
}
