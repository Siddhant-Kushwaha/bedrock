// Reading tools shared by every site's reader. Attaches to the .reader__scroll the article sits in.
//  - contents rail (wide screens) and time left; a site that draws its own (.reader__toc / .reader__left) keeps it
//  - "pick up where you left off"
//  - Aa: text size and an opt-in spotlight on the paragraph being read (both remembered)
//  - select a passage → copy a link that reopens the article on that passage, highlighted
//  - j / k jump between sections
const KEY = (id) => `rd-pos:${id}`;
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const SCALES = [0.9, 1, 1.12, 1.25];

export function attachReading(root, meta, headings) {
  const scroller = root.closest(".reader__scroll");
  const host = root.closest(".reader") || scroller;
  if (!scroller || !host) return () => {};
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hasToc = !!host.querySelector(".reader__toc"), hasLeft = !!host.querySelector(".reader__left");
  const kit = document.createElement("div");
  kit.className = "rk";
  kit.innerHTML =
    (hasToc ? "" : `<nav class="rk-toc" aria-label="Contents">${headings.map((h) => `<a href="#${h.id}" data-to="${h.id}">${h.text}</a>`).join("")}</nav>`) +
    `<div class="rk-dock">${hasLeft ? "" : `<span class="rk-left" aria-hidden="true"></span>`}<button type="button" class="rk-aa" aria-expanded="false" aria-label="Reading settings">Aa</button></div>` +
    `<div class="rk-panel" role="dialog" aria-label="Reading settings" hidden>
       <div class="rk-row"><span>Text size</span><div class="rk-size"><button type="button" data-d="-1" aria-label="Smaller text">A−</button><i class="rk-dots">${SCALES.map(() => "<b></b>").join("")}</i><button type="button" data-d="1" aria-label="Larger text">A+</button></div></div>
       <label class="rk-row"><span>Spotlight<small>Dim everything but the paragraph you're on</small></span><input type="checkbox" class="rk-spot-t" role="switch"><i class="rk-switch"></i></label>
       <p class="rk-hint"><kbd>j</kbd> <kbd>k</kbd> jump between sections · select text to share it</p>
     </div>` +
    `<button type="button" class="rk-quote" hidden>Copy link to this passage</button>` +
    `<div class="rk-resume" hidden><button type="button" class="rk-resume__go"></button><button type="button" class="rk-resume__x" aria-label="Dismiss">×</button></div>`;
  host.appendChild(kit);
  // solid chips use the reader's text colour with a contrasting label
  const fg = getComputedStyle(kit).color.match(/[\d.]+/g).map(Number);
  const lum = (0.2126 * fg[0] + 0.7152 * fg[1] + 0.0722 * fg[2]) / 255;
  kit.style.setProperty("--rk-ink", lum > 0.5 ? "#141210" : "#fffdf8");
  kit.style.setProperty("--rk-fg", `rgb(${fg[0]} ${fg[1]} ${fg[2]})`);
  const $ = (s) => kit.querySelector(s);
  const toc = $(".rk-toc"), left = $(".rk-left"), resume = $(".rk-resume"), aa = $(".rk-aa"), panel = $(".rk-panel"), quote = $(".rk-quote");
  const max = () => Math.max(1, scroller.scrollHeight - scroller.clientHeight);
  const topIn = (el) => { let y = 0, n = el; while (n && n !== scroller) { y += n.offsetTop; n = n.offsetParent; } return y; };
  // where the article itself starts and ends inside the scroller (head and footer don't count)
  const span = () => { const y = topIn(root); return [y - scroller.clientHeight * 0.3, y + root.offsetHeight - scroller.clientHeight * 0.7]; };
  const frac = () => { const [a, b] = span(); return Math.min(1, Math.max(0, (scroller.scrollTop - a) / Math.max(1, b - a))); };
  const toFrac = (f) => { const [a, b] = span(); return Math.min(max(), a + f * (b - a)); };
  const glide = (y) => scroller.scrollTo({ top: Math.max(0, y), behavior: RM ? "auto" : "smooth" });
  const offTop = () => (host.querySelector(".reader__bar")?.offsetHeight || 60) + 40;

  /* ---------------- text size + spotlight */
  let scale = ls.get("rk-scale", 1), spot = ls.get("rk-spot", false);
  const applySize = () => {
    root.style.fontSize = "";
    const base = parseFloat(getComputedStyle(root).fontSize);
    if (scale !== 1) root.style.fontSize = (base * scale).toFixed(2) + "px";
    const i = SCALES.indexOf(scale);
    kit.querySelectorAll(".rk-dots b").forEach((b, j) => b.classList.toggle("on", j <= i));
  };
  const keepPlace = (fn) => { const f = frac(); fn(); scroller.scrollTop = toFrac(f); };
  applySize();
  const onResize = () => applySize();
  addEventListener("resize", onResize);
  $(".rk-size").addEventListener("click", (e) => {
    const b = e.target.closest("[data-d]"); if (!b) return;
    const i = Math.min(SCALES.length - 1, Math.max(0, SCALES.indexOf(scale) + +b.dataset.d));
    scale = SCALES[i]; ls.set("rk-scale", scale); keepPlace(applySize);
  });
  const spotT = $(".rk-spot-t");
  spotT.checked = spot; root.classList.toggle("rk-spot", spot);
  spotT.addEventListener("change", () => { spot = spotT.checked; ls.set("rk-spot", spot); root.classList.toggle("rk-spot", spot); light(); });
  const blocks = [...root.children].filter((c) => !c.classList.contains("rd-note"));
  let lit = null;
  function light() {
    if (!spot) { lit && lit.classList.remove("is-lit"); lit = null; return; }
    const line = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.42;
    let best = null, bd = Infinity;
    for (const b of blocks) { const r = b.getBoundingClientRect(); const d = r.top > line ? r.top - line : r.bottom < line ? line - r.bottom : 0; if (d < bd) { bd = d; best = b; } }
    if (best !== lit) { lit && lit.classList.remove("is-lit"); best && best.classList.add("is-lit"); lit = best; }
  }
  const togglePanel = (open = panel.hidden) => {
    panel.hidden = !open; aa.setAttribute("aria-expanded", open);
    if (open) requestAnimationFrame(() => panel.classList.add("is-on")); else panel.classList.remove("is-on");
  };
  aa.addEventListener("click", (e) => { e.stopPropagation(); togglePanel(); });
  const onDocDown = (e) => { if (!panel.hidden && !panel.contains(e.target) && e.target !== aa) togglePanel(false); };
  document.addEventListener("pointerdown", onDocDown);

  /* ---------------- share a passage */
  let picked = "";
  const onSel = () => {
    const s = getSelection();
    const t = s && !s.isCollapsed ? s.toString().replace(/\s+/g, " ").trim() : "";
    if (!t || t.length < 6 || t.length > 300 || !root.contains(s.anchorNode)) { quote.hidden = true; return; }
    picked = t;
    const r = s.getRangeAt(0).getBoundingClientRect(), hr = host.getBoundingClientRect();
    quote.textContent = "Copy link to this passage";
    quote.style.left = Math.min(hr.width - 120, Math.max(120, r.left + r.width / 2 - hr.left)) + "px";
    quote.style.top = Math.max(70, r.top - hr.top - 14) + "px";
    quote.hidden = false;
  };
  if (!meta.ask) document.addEventListener("selectionchange", onSel); // with Ask attached, its popover owns selections
  quote.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the selection
  quote.addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}?q=${encodeURIComponent(picked.slice(0, 160))}#read/${meta.id}`;
    try { await navigator.clipboard.writeText(url); quote.textContent = "Link copied"; }
    catch { quote.textContent = "Couldn't copy"; }
    quote.dataset.url = url;
    setTimeout(() => { quote.hidden = true; }, 1300);
  });

  // opened from a shared passage: glide there and mark it
  const q = new URLSearchParams(location.search).get("q");
  let marked = false;
  if (q) {
    const want = q.replace(/\s+/g, " ").trim();
    for (const b of blocks) {
      const text = b.textContent.replace(/\s+/g, " ");
      const at = text.indexOf(want);
      if (at < 0) continue;
      // map character offsets onto text nodes (whitespace in this markup is already single spaces)
      const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      let n, pos = 0, start = null, end = null;
      while ((n = tw.nextNode())) {
        const L = n.data.length;
        if (!start && at < pos + L) start = [n, at - pos];
        if (start && at + want.length <= pos + L) { end = [n, at + want.length - pos]; break; }
        pos += L;
      }
      if (start && end && window.Highlight && CSS.highlights) {
        const r = new Range(); r.setStart(...start); r.setEnd(...end);
        CSS.highlights.set("rk-quote", new Highlight(r));
      }
      b.classList.add("rk-quoted");
      setTimeout(() => glide(topIn(b) - scroller.clientHeight * 0.3), RM ? 0 : 350);
      marked = true;
      history.replaceState(history.state, "", location.pathname + location.hash);
      break;
    }
  }

  /* ---------------- resume */
  const saved = ls.get(KEY(meta.id));
  let resumeShown = false, hideT = 0;
  const hideResume = () => { if (!resumeShown) return; resumeShown = false; resume.classList.remove("is-on"); setTimeout(() => (resume.hidden = true), 400); };
  if (!marked && saved && saved.f > 0.06 && saved.f < 0.92) {
    const mins = Math.max(1, Math.ceil(meta.minutes * (1 - saved.f)));
    resume.querySelector(".rk-resume__go").textContent = `Pick up where you left off · ${mins} min left`;
    resume.hidden = false; resumeShown = true;
    requestAnimationFrame(() => resume.classList.add("is-on"));
    hideT = setTimeout(hideResume, 12000);
  }
  resume.querySelector(".rk-resume__go").addEventListener("click", () => { glide(toFrac(saved.f)); hideResume(); });
  resume.querySelector(".rk-resume__x").addEventListener("click", hideResume);

  /* ---------------- contents + keys */
  toc && toc.addEventListener("click", (e) => {
    const a = e.target.closest("[data-to]"); if (!a) return;
    e.preventDefault(); glide(topIn(root.querySelector("#" + CSS.escape(a.dataset.to))) - offTop());
  });
  const onKey = (e) => {
    if (host.hidden) return;
    if (e.key === "Escape" && !panel.hidden) { e.stopImmediatePropagation(); togglePanel(false); aa.focus(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(e.target.tagName)) return;
    if (e.key !== "j" && e.key !== "k") return;
    const stops = [0, ...headings.map((h) => topIn(h.el) - offTop())], now = scroller.scrollTop;
    const to = e.key === "j" ? stops.find((y) => y > now + 8) : [...stops].reverse().find((y) => y < now - 8);
    if (to !== undefined) glide(to);
  };
  addEventListener("keydown", onKey, true);

  /* ---------------- scroll */
  let saveT = 0;
  const onScroll = () => {
    const f = frac();
    if (left) {
      const mins = Math.max(0, Math.ceil(meta.minutes * (1 - f)));
      left.textContent = f > 0.97 ? "Finished" : f < 0.01 ? `${meta.minutes} min read` : `${mins} min left`;
      left.classList.toggle("is-on", scroller.scrollTop > 40);
    }
    if (toc) {
      let on = null;
      for (const h of headings) if (h.el.getBoundingClientRect().top < innerHeight * 0.35) on = h.id;
      toc.classList.toggle("is-on", scroller.scrollTop > innerHeight * 0.5);
      toc.querySelectorAll("a").forEach((a) => a.classList.toggle("is-on", a.dataset.to === on));
    }
    if (!quote.hidden) quote.hidden = true;
    light();
    if (resumeShown && f > 0.06) hideResume();
    clearTimeout(saveT);
    // finished → forget; reading → remember; still at the top → leave any older position alone
    saveT = setTimeout(() => { if (f > 0.92) ls.set(KEY(meta.id), null); else if (f > 0.03) ls.set(KEY(meta.id), { f, t: Date.now() }); }, 400);
  };
  scroller.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  return () => {
    scroller.removeEventListener("scroll", onScroll); removeEventListener("keydown", onKey, true); removeEventListener("resize", onResize);
    document.removeEventListener("selectionchange", onSel); document.removeEventListener("pointerdown", onDocDown);
    clearTimeout(saveT); clearTimeout(hideT); kit.remove(); root.style.fontSize = "";
    CSS.highlights && CSS.highlights.delete("rk-quote");
  };
}
