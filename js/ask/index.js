// Select to ask. Select words in a lesson → Ask or Highlight. Ask opens a thread beside the text, anchored to
// that passage, answered by whatever AI the bridge is set to. Every thread from every lesson sits in one history.
//
// attachAsk({ root, host, doc: { id, title, url }, openDoc }) → detach()
//   root     the article element to read and highlight in
//   host     the element the popover and panel live in (a fixed full-screen reader here)
//   openDoc  (docId) => void, used when a thread from another document is opened from the history
import { describe, resolve } from "./anchor.js";
import { api, bridgeUrl, setBridgeUrl, DEFAULT_URL } from "./client.js";
import { md, esc } from "./md.js";
import * as marks from "./marks.js";

const HL = !!(window.Highlight && CSS.highlights);
const PENDING = "ask-pending";
const SUGGEST = ["Explain this more simply", "Why does this matter?", "Give me a concrete example", "What breaks if this is wrong?"];
const svg = (d, w = 16) => `<svg viewBox="0 0 16 16" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  ask: svg('<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/>'),
  hl: svg('<path d="M10.5 2.5l3 3-6.5 6.5H4v-3z"/><path d="M2.5 14h11"/>'),
  x: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  gear: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>'),
  up: svg('<path d="M8 13V3M3.5 7.5L8 3l4.5 4.5"/>'),
  stop: svg('<rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none"/>'),
  back: svg('<path d="M10 3L5 8l5 5"/>'),
};
const ago = (t) => {
  const s = Date.now() / 1000 - t;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

export function attachAsk({ root, host, doc, openDoc }) {
  const scroller = root.closest(".reader__scroll") || document.scrollingElement;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const ui = document.createElement("div");
  ui.className = "ask";
  ui.innerHTML = `
    <div class="ask-pop" role="toolbar" aria-label="Selected text" hidden>
      <button type="button" data-act="ask" class="ask-pop__main">${I.ask}<span>Ask</span></button>
      <button type="button" data-act="hl">${I.hl}<span>Highlight</span></button>
      <button type="button" data-act="unhl" hidden>${I.x}<span>Remove</span></button>
    </div>
    <aside class="ask-panel" aria-label="Ask about this lesson" hidden>
      <header class="ask-ph">
        <nav class="ask-tabs" role="tablist">
          <button type="button" role="tab" data-tab="thread">Thread</button>
          <button type="button" role="tab" data-tab="all">All threads<i class="ask-n"></i></button>
        </nav>
        <button type="button" class="ask-ic" data-act="settings" aria-label="Choose the AI">${I.gear}</button>
        <button type="button" class="ask-ic" data-act="close" aria-label="Close">${I.x}</button>
      </header>
      <div class="ask-body"></div>
      <form class="ask-cmp">
        <textarea rows="1" aria-label="Your question"></textarea>
        <button type="submit" class="ask-send" aria-label="Send">${I.up}</button>
      </form>
      <p class="ask-foot"><i class="ask-dot"></i><span></span></p>
    </aside>`;
  host.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  const pop = $(".ask-pop"), panel = $(".ask-panel"), body = $(".ask-body"), cmp = $(".ask-cmp"), ta = cmp.querySelector("textarea"), send = $(".ask-send");
  const pins = document.createElement("div");
  pins.className = "ask-pins"; pins.dataset.askSkip = "";
  root.appendChild(pins);
  const fab = document.createElement("button");
  fab.type = "button"; fab.className = "ask-fab"; fab.innerHTML = `${I.ask}<span>Ask</span><i class="ask-n"></i>`;
  fab.setAttribute("aria-label", "Open Ask: threads about what you read");
  const dock = host.querySelector(".rk-dock");
  dock ? dock.prepend(fab) : ui.appendChild(fab);

  /* ------------------------------------------------------------ state */
  let health = null;          // null: not asked yet · false: bridge down · object: /health
  let threads = [];           // the common history, newest first
  let view = "all";           // thread | all | settings
  let cur = null;             // { thread } or { draft: { anchor, range?, markId? } }
  let streaming = null;       // AbortController while an answer streams
  let sel = null;             // the live selection: { anchor, range }
  let popMark = null;         // a highlight the popover is acting on
  let ranges = new Map();     // mark id → Range
  let byMark = new Map();     // mark id → mark
  let confirmDel = false;
  let failed = "";           // why the last thread couldn't be created, shown once

  /* ------------------------------------------------------------ highlights */
  function allMarks() {
    const local = marks.list(doc.id), have = new Set(local.map((m) => m.threadId).filter(Boolean));
    const remote = threads.filter((t) => t.doc_id === doc.id && t.anchor && !have.has(t.id)).map((t) => ({ id: "t-" + t.id, kind: "ask", anchor: t.anchor, threadId: t.id }));
    return [...local, ...remote];
  }
  function isOn(m) { return cur && ((cur.thread && m.threadId === cur.thread.id) || (cur.draft && cur.draft.markId === m.id)); }
  function draw() {
    ranges = new Map(); byMark = new Map();
    const hl = [], th = [], on = [];
    for (const m of allMarks()) {
      const r = resolve(root, m.anchor);
      if (!r) continue;
      ranges.set(m.id, r); byMark.set(m.id, m);
      (m.kind === "ask" ? th : hl).push(r);
      if (isOn(m)) on.push(r);
    }
    if (cur && cur.draft && cur.draft.range) on.push(cur.draft.range);
    if (HL) {
      CSS.highlights.set("ask-hl", new Highlight(...hl));
      CSS.highlights.set("ask-th", new Highlight(...th));
      CSS.highlights.set("ask-on", new Highlight(...on));
    }
    placePins();
  }
  function placePins() {
    const base = root.getBoundingClientRect(), rows = [];
    for (const [mid, r] of ranges) {
      const m = byMark.get(mid);
      if (m.kind !== "ask") continue;
      const rc = r.getClientRects()[0];
      if (!rc) continue;
      const y = Math.round(rc.top - base.top), row = rows.find((x) => Math.abs(x.y - y) < 22);
      row ? row.ids.push(m.threadId) : rows.push({ y, ids: [m.threadId] });
    }
    pins.innerHTML = rows.map((r) => `<button type="button" class="ask-pin${cur && cur.thread && r.ids.includes(cur.thread.id) ? " is-on" : ""}" style="top:${r.y}px" data-tid="${r.ids[0]}" aria-label="Open the thread on this line">${I.ask}${r.ids.length > 1 ? `<i>${r.ids.length}</i>` : ""}</button>`).join("");
  }
  let ro = null, roT = 0;
  if (window.ResizeObserver) { ro = new ResizeObserver(() => { cancelAnimationFrame(roT); roT = requestAnimationFrame(placePins); }); ro.observe(root); }

  /* ------------------------------------------------------------ popover */
  function showPop(rect, mode) {
    pop.dataset.mode = mode;
    pop.querySelector('[data-act="hl"]').hidden = mode !== "sel";
    pop.querySelector('[data-act="unhl"]').hidden = mode !== "mark";
    pop.hidden = false;
    const hr = host.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const below = coarse || rect.top - hr.top < h + 70;
    const x = Math.min(hr.width - w / 2 - 10, Math.max(w / 2 + 10, rect.left + rect.width / 2 - hr.left));
    const y = below ? rect.bottom - hr.top + 12 : rect.top - hr.top - h - 10;
    pop.style.left = x + "px"; pop.style.top = y + "px";
    pop.classList.toggle("is-below", below);
  }
  const hidePop = () => { pop.hidden = true; popMark = null; };
  let dragging = false, selT = 0;
  function checkSel() {
    if (dragging) return;
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) { if (pop.dataset.mode === "sel") hidePop(); sel = null; return; }
    const r = s.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer) || pins.contains(r.commonAncestorContainer)) { if (pop.dataset.mode === "sel") hidePop(); return; }
    const len = s.toString().trim().length;
    if (len < 2 || len > 2400) return hidePop();
    const anchor = describe(root, r);
    if (!anchor) return hidePop();
    sel = { anchor, range: r.cloneRange() };
    showPop(r.getBoundingClientRect(), "sel");
  }
  const onSelChange = () => { clearTimeout(selT); selT = setTimeout(checkSel, coarse ? 350 : 120); };
  const onDown = (e) => { if (e.pointerType === "mouse" && root.contains(e.target)) dragging = true; if (!pop.contains(e.target)) { if (pop.dataset.mode === "mark") hidePop(); } };
  const onUp = () => { if (dragging) { dragging = false; setTimeout(checkSel, 10); } };
  document.addEventListener("selectionchange", onSelChange);
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("pointerup", onUp, true);
  pop.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the selection while clicking

  function markAt(x, y) {
    for (const [mid, r] of ranges) for (const rc of r.getClientRects()) if (x >= rc.left - 1 && x <= rc.right + 1 && y >= rc.top - 1 && y <= rc.bottom + 1) return byMark.get(mid);
    return null;
  }
  const onRootClick = (e) => {
    const pin = e.target.closest(".ask-pin");
    if (pin) { openThread(pin.dataset.tid); return; }
    if (!getSelection().isCollapsed || e.target.closest("button, a, input, textarea")) return;
    const m = markAt(e.clientX, e.clientY);
    if (!m) return;
    if (m.kind === "ask") openThread(m.threadId);
    else { popMark = m; const rc = [...ranges.get(m.id).getClientRects()].find((r) => e.clientY >= r.top - 1 && e.clientY <= r.bottom + 1) || ranges.get(m.id).getBoundingClientRect(); showPop(rc, "mark"); }
  };
  root.addEventListener("click", onRootClick);

  pop.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "hl" && sel) {
      marks.add(doc.id, { id: marks.id(), anchor: sel.anchor, kind: "hl", created: Date.now() });
      getSelection().removeAllRanges(); sel = null; hidePop(); draw();
    } else if (act === "unhl" && popMark) {
      marks.remove(doc.id, popMark.id); hidePop(); draw();
    } else if (act === "ask") {
      const draft = pop.dataset.mode === "mark" && popMark ? { anchor: popMark.anchor, markId: popMark.id } : sel ? { anchor: sel.anchor, range: sel.range } : null;
      getSelection().removeAllRanges(); sel = null; hidePop();
      if (draft) startDraft(draft);
    }
  });

  /* ------------------------------------------------------------ bridge */
  async function ping() {
    // the bridge lives on your own Mac: only the local copy of the site can reach it, so the public site never probes it
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) health = false;
    else try { health = await api.health(); } catch { health = false; }
    paintFoot();
    return health;
  }
  async function refresh() {
    if (!health) return;
    try { threads = await api.threads(); } catch { health = false; }
    paintCounts(); draw(); paintFoot();
  }
  function paintCounts() {
    const n = threads.length;
    ui.querySelectorAll(".ask-n").forEach((i) => (i.textContent = n ? String(n) : ""));
    fab.querySelector(".ask-n").textContent = n ? String(n) : "";
  }
  function paintFoot() {
    const f = $(".ask-foot");
    f.classList.toggle("is-ok", !!health); f.classList.toggle("is-down", health === false);
    f.querySelector("span").textContent = health ? `${(health.providers.find((p) => p.name === health.provider) || {}).label || health.provider} · ${health.model || "default model"}` : health === false ? (away ? "Highlights save on this device" : "Bridge not running · highlights still work") : "Looking for the bridge…";
  }

  /* ------------------------------------------------------------ panel */
  const isOpen = () => !panel.hidden;
  function open(v) {
    if (v) view = v;
    const bar = host.querySelector(".reader__bar");
    ui.style.setProperty("--ask-top", (bar ? bar.offsetHeight : 0) + "px");
    if (!isOpen()) { panel.hidden = false; host.classList.add("ask-open"); requestAnimationFrame(() => panel.classList.add("is-on")); }
    render();
    if (health === null || health === false) ping().then(() => { refresh(); render(); });
  }
  function close() {
    if (streaming) streaming.abort();
    panel.classList.remove("is-on"); host.classList.remove("ask-open");
    setTimeout(() => { if (!panel.classList.contains("is-on")) panel.hidden = true; }, 320);
    if (cur && cur.draft) cur = null;
    draw();
  }
  function startDraft(draft) { cur = { draft }; confirmDel = false; open("thread"); draw(); setTimeout(() => ta.focus(), 60); }
  async function openThread(tid, { scroll = false } = {}) {
    if (health === null) await ping();
    if (!health) { open("thread"); return; }
    try { cur = { thread: await api.thread(tid) }; } catch (e) { cur = null; open("all"); return; }
    confirmDel = false; open("thread"); draw();
    if (scroll) glideTo(tid);
  }
  function glideTo(tid) {
    const m = [...byMark.values()].find((x) => x.threadId === tid), r = m && ranges.get(m.id);
    if (!r) return;
    const top = r.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollBy({ top: top - scroller.clientHeight * 0.32, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  // A phone has no bridge: say so calmly. A desktop gets the command, and the origin it needs when hosted.
  const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) || location.protocol === "file:";
  const away = coarse && matchMedia("(max-width: 1024px)").matches;
  const offline = () => away ? `
    <div class="ask-off ask-off--away">
      <p class="ask-k">Ask works on your Mac</p>
      <p>Answers come from the AI running on your computer, so asking needs the Mac. Your highlights save on this phone, and threads you start on the Mac show up there.</p>
      <p class="ask-sm">Select a passage and press <b>Highlight</b> to keep it for later.</p>
    </div>` : `
    <div class="ask-off">
      <p class="ask-k">Bridge not running</p>
      <p>Answers come through a small local server that talks to the AI you choose. Start it from the project folder:</p>
      <pre><code>${local ? "" : `BEDROCK_ASK_ORIGINS=${esc(location.origin)} `}uv run bridge/server.py</code></pre>
      <p class="ask-sm">It runs on your own Mac with the model login you already have, so no key. Highlights work without it.</p>
      <button type="button" class="ask-btn" data-act="retry">Try again</button>
    </div>`;
  const msgHtml = (m) => m.role === "user"
    ? `<div class="ask-m ask-m--u"><p>${esc(m.content)}</p></div>`
    : `<div class="ask-m ask-m--a${m.streaming ? " is-live" : ""}">
         <p class="ask-k">${esc(m.model || (health && health.model) || "answer")}</p>
         <div class="ask-md">${md(m.content)}${m.streaming ? '<i class="ask-caret"></i>' : ""}</div>
         ${m.error ? `<p class="ask-err">${esc(m.error)}</p>` : ""}
       </div>`;

  function render() {
    ui.querySelectorAll(".ask-tabs [data-tab]").forEach((b) => { const on = b.dataset.tab === view; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on); });
    ui.querySelector('[data-tab="thread"]').hidden = !cur;
    cmp.hidden = view === "settings" || (away && health === false);
    panel.dataset.view = view;
    if (view === "settings") return renderSettings();
    if (view === "thread" && cur) {
      const t = cur.thread, a = t ? t.anchor : cur.draft.anchor;
      const msgs = t ? t.messages : [];
      body.innerHTML = `
        <button type="button" class="ask-q" data-act="goto">
          <span class="ask-k">${a ? "Passage" : "Whole lesson"} · ${esc(t ? t.doc_title || doc.title : doc.title)}</span>
          ${a ? `<span class="ask-qt">${esc(clip(a.exact, 420))}</span>` : ""}
        </button>
        <div class="ask-msgs">${msgs.map(msgHtml).join("")}</div>
        ${!msgs.length && health !== false ? `<div class="ask-sug">${SUGGEST.map((s) => `<button type="button" data-sug="${esc(s)}">${esc(s)}</button>`).join("")}</div>` : ""}
        ${health === false ? offline() : ""}
        ${failed ? `<p class="ask-err">${esc(failed)}</p>` : ""}
        ${t ? `<div class="ask-tools"><span>${t.messages.length} message${t.messages.length === 1 ? "" : "s"} · started ${ago(t.created)}</span><button type="button" class="ask-link" data-act="del">${confirmDel ? "Click again to delete" : "Delete thread"}</button></div>` : ""}`;
      ta.placeholder = msgs.length ? "Ask a follow-up…" : "Ask about this passage…";
      body.scrollTop = body.scrollHeight;
    } else {
      view = "all";
      ui.querySelectorAll(".ask-tabs [data-tab]").forEach((b) => b.classList.toggle("is-on", b.dataset.tab === "all"));
      panel.dataset.view = "all";
      const here = threads.filter((t) => t.doc_id === doc.id).length;
      body.innerHTML = health === false ? offline() : threads.length
        ? `<p class="ask-k ask-k--list">${threads.length} thread${threads.length === 1 ? "" : "s"} · ${here} in this lesson</p>
           <ul class="ask-list">${threads.map((t) => `
             <li><button type="button" data-tid="${t.id}" data-doc="${esc(t.doc_id)}" class="${t.doc_id === doc.id ? "is-here" : ""}">
               <span class="ask-k">${esc(t.doc_title || t.doc_id)} · ${ago(t.updated)}</span>
               ${t.quote ? `<span class="ask-qt">${esc(clip(t.quote, 160))}</span>` : `<span class="ask-qt ask-qt--doc">Whole lesson</span>`}
               ${t.last ? `<span class="ask-last">${esc(clip((t.last.role === "user" ? "You: " : "") + t.last.content.replace(/[#*_`>]/g, ""), 150))}</span>` : ""}
             </button></li>`).join("")}</ul>`
        : `<div class="ask-empty"><p class="ask-k">No threads yet</p><p>Select any passage and press <b>Ask</b>. Or ask about the whole lesson below.</p><p class="ask-sm">Every thread, from every lesson, lands here.</p></div>`;
      ta.placeholder = "Ask about this lesson…";
    }
    send.innerHTML = streaming ? I.stop : I.up;
    send.setAttribute("aria-label", streaming ? "Stop" : "Send");
    fit();
  }

  async function renderSettings() {
    body.innerHTML = `<p class="ask-k">Loading…</p>`;
    let s = null;
    if (health) { try { s = await api.settings(); } catch { health = false; } }
    const provs = health ? health.providers : [];
    body.innerHTML = `
      <form class="ask-set">
        <button type="button" class="ask-link ask-back" data-act="back">${I.back} Back</button>
        <p class="ask-k">Answer with</p>
        ${health ? provs.map((p) => `
          <label class="ask-prov"><input type="radio" name="provider" value="${p.name}"${s && s.provider === p.name ? " checked" : ""}>
            <span><b>${esc(p.label)}</b><small>${esc(p.detail || "")}</small></span><i class="ask-dot${p.ready ? " ok" : ""}"></i></label>`).join("") : offline()}
        ${health ? `
        <label class="ask-fld"><span>Model</span><input name="model" value="${esc((s && s.model) || "")}" placeholder="${esc((provs.find((p) => s && p.name === s.provider) || {}).default_model || "default")}" autocomplete="off" spellcheck="false"></label>
        <div class="ask-only" data-for="openai-compatible">
          <label class="ask-fld"><span>Base URL</span><input name="base_url" value="${esc((s && s.base_url) || "")}" autocomplete="off" spellcheck="false"></label>
          <label class="ask-fld"><span>Key variable</span><input name="api_key_env" value="${esc((s && s.api_key_env) || "")}" autocomplete="off" spellcheck="false"><small>${s && s.api_key_present ? "Found on the bridge's machine." : "Not set. Fine for local servers like Ollama."}</small></label>
        </div>
        <div class="ask-only" data-for="anthropic">
          <label class="ask-fld"><span>Effort</span><select name="effort">${["low", "medium", "high"].map((x) => `<option${s && s.effort === x ? " selected" : ""}>${x}</option>`).join("")}</select></label>
        </div>` : ""}
        <label class="ask-fld"><span>Bridge address</span><input name="bridge" value="${esc(bridgeUrl())}" placeholder="${DEFAULT_URL}" autocomplete="off" spellcheck="false"></label>
        <p class="ask-sm">Keys are never typed here. The bridge reads them from environment variables on your machine${s ? ` and keeps settings in <code>${esc(s.file)}</code>` : ""}.</p>
        <div class="ask-row"><button type="submit" class="ask-btn ask-btn--solid">Save</button><span class="ask-saved" hidden>Saved</span></div>
      </form>`;
    const f = body.querySelector(".ask-set");
    const showOnly = () => { const p = (f.querySelector('[name="provider"]:checked') || {}).value; f.querySelectorAll(".ask-only").forEach((d) => (d.hidden = d.dataset.for !== p)); const pv = provs.find((x) => x.name === p); const mi = f.querySelector('[name="model"]'); if (mi && pv) mi.placeholder = pv.default_model || "default"; };
    showOnly();
    f.addEventListener("change", (e) => { if (e.target.name === "provider") { const mi = f.querySelector('[name="model"]'); if (mi) mi.value = ""; showOnly(); } });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(f), url = String(fd.get("bridge") || "").trim();
      if (url !== bridgeUrl()) { setBridgeUrl(url); await ping(); await refresh(); }
      if (health && fd.get("provider")) {
        const out = { provider: fd.get("provider"), model: String(fd.get("model") || "").trim() };
        if (out.provider === "openai-compatible") { out.base_url = String(fd.get("base_url") || "").trim(); out.api_key_env = String(fd.get("api_key_env") || "").trim(); }
        if (out.provider === "anthropic") out.effort = fd.get("effort");
        try { await api.saveSettings(out); await ping(); } catch (err) { alertIn(f, err.message); return; }
      }
      const ok = f.querySelector(".ask-saved"); if (ok) { ok.hidden = false; setTimeout(() => { view = cur ? "thread" : "all"; render(); }, 650); }
    });
  }
  const alertIn = (f, msg) => { const p = document.createElement("p"); p.className = "ask-err"; p.textContent = msg; f.appendChild(p); };

  function fit() { ta.style.height = "auto"; ta.style.height = Math.min(160, ta.scrollHeight) + "px"; }
  ta.addEventListener("input", fit);
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); cmp.requestSubmit(); } });
  cmp.addEventListener("submit", (e) => {
    e.preventDefault();
    if (streaming) { streaming.abort(); return; }
    const q = ta.value.trim();
    if (q) ask(q);
  });

  async function ask(q) {
    if (!health) { await ping(); if (!health) { if (view !== "thread") view = "all"; render(); return; } }
    if (!cur || view === "all") cur = { draft: { anchor: null } };
    ta.value = ""; fit();
    let ans = null;
    failed = "";
    try {
      if (cur.draft) {
        const d = cur.draft;
        const t = await api.create({ doc_id: doc.id, doc_title: doc.title, doc_url: doc.url, anchor: d.anchor, context: `${doc.title}\n\n${root.innerText}` });
        if (d.anchor) d.markId ? marks.update(doc.id, d.markId, { kind: "ask", threadId: t.id }) : marks.add(doc.id, { id: marks.id(), anchor: d.anchor, kind: "ask", threadId: t.id, created: Date.now() });
        cur = { thread: t }; view = "thread";
        threads = [t, ...threads]; paintCounts();
      }
      const t = cur.thread;
      t.messages.push({ role: "user", content: q });
      ans = { role: "assistant", content: "", streaming: true };
      t.messages.push(ans);
      streaming = new AbortController();
      render(); draw();
      const live = () => {
        const el = body.querySelector(".ask-m--a.is-live .ask-md");
        if (!el) return;
        const near = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
        el.innerHTML = md(ans.content) + '<i class="ask-caret"></i>';
        if (near) body.scrollTop = body.scrollHeight;
      };
      await api.ask(t.id, q, (ev, d) => {
        if (ev === "delta") { ans.content += d.text; live(); }
        else if (ev === "done") Object.assign(ans, d);
        else if (ev === "error") { ans.error = d.error; }
      }, streaming.signal);
    } catch (e) {
      if (ans && e.name === "AbortError") ans.error = ans.content ? "Stopped." : "Stopped before an answer arrived.";
      else if (ans) ans.error = e.message || "Lost the bridge mid-answer.";
      else if (!(e instanceof TypeError)) { failed = e.message || "The bridge couldn't start this thread."; ta.value = q; }
      if (e instanceof TypeError) { health = false; paintFoot(); ta.value = ta.value || q; }
    } finally {
      if (ans) ans.streaming = false;
      streaming = null;
      render();
      if (health) refresh();
    }
  }

  /* ------------------------------------------------------------ panel clicks */
  panel.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tab) { if (b.dataset.tab === "thread" && !cur) return; view = b.dataset.tab; confirmDel = false; render(); if (view === "all") refresh().then(() => view === "all" && render()); return; }
    if (b.dataset.sug) { ask(b.dataset.sug); return; }
    if (b.dataset.tid) {
      const tid = b.dataset.tid, d = b.dataset.doc;
      if (d && d !== doc.id) { try { sessionStorage.setItem(PENDING, JSON.stringify({ doc: d, thread: tid })); } catch {} openDoc && openDoc(d); return; }
      openThread(tid, { scroll: true }); return;
    }
    switch (b.dataset.act) {
      case "close": close(); break;
      case "settings": view = view === "settings" ? (cur ? "thread" : "all") : "settings"; render(); break;
      case "back": view = cur ? "thread" : "all"; render(); break;
      case "retry": b.textContent = "Looking…"; await ping(); await refresh(); render(); break;
      case "goto": if (cur && cur.thread) glideTo(cur.thread.id); else if (cur && cur.draft && cur.draft.range) { const top = cur.draft.range.getBoundingClientRect().top - scroller.getBoundingClientRect().top; scroller.scrollBy({ top: top - scroller.clientHeight * 0.32, behavior: "smooth" }); } break;
      case "del":
        if (!confirmDel) { confirmDel = true; render(); break; }
        try { await api.remove(cur.thread.id); } catch {}
        marks.dropThread(cur.thread.id);
        threads = threads.filter((t) => t.id !== cur.thread.id); cur = null; confirmDel = false; view = "all"; paintCounts(); draw(); render(); break;
    }
  });
  fab.addEventListener("click", () => (isOpen() ? close() : open(cur ? "thread" : "all")));

  const onKey = (e) => {
    if (host.hidden || e.key !== "Escape") return;
    if (!pop.hidden) { e.stopImmediatePropagation(); hidePop(); return; }
    if (isOpen()) { e.stopImmediatePropagation(); close(); fab.focus(); }
  };
  addEventListener("keydown", onKey, true);
  const onScroll = () => { if (!pop.hidden) hidePop(); };
  scroller.addEventListener("scroll", onScroll, { passive: true });

  /* ------------------------------------------------------------ start */
  draw();
  paintFoot();
  ping().then(async () => {
    await refresh();
    let p = null;
    try { p = JSON.parse(sessionStorage.getItem(PENDING) || "null"); } catch {}
    if (p && p.doc === doc.id) { sessionStorage.removeItem(PENDING); setTimeout(() => openThread(p.thread, { scroll: true }), 500); }
  });

  return () => {
    if (streaming) streaming.abort();
    document.removeEventListener("selectionchange", onSelChange);
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("pointerup", onUp, true);
    removeEventListener("keydown", onKey, true);
    scroller.removeEventListener("scroll", onScroll);
    root.removeEventListener("click", onRootClick);
    ro && ro.disconnect();
    host.classList.remove("ask-open");
    ui.remove(); pins.remove(); fab.remove();
    if (HL) ["ask-hl", "ask-th", "ask-on"].forEach((k) => CSS.highlights.delete(k));
  };
}
