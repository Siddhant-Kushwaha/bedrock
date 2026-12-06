// Phone reading bar: previous lesson · contents · next lesson, in thumb reach at the bottom of the screen.
// It slides away while you read down and comes back when you scroll up or reach the end.
// Contents is a sheet with this lesson's sections and every lesson in the lane. Hidden on wide screens (CSS).
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const svg = (d) => `<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export function attachPhoneNav({ root, host, headings, nav }) {
  if (!nav) return () => {};
  const scroller = root.closest(".reader__scroll");
  const bar = document.createElement("nav");
  bar.className = "pn";
  bar.setAttribute("aria-label", "Lesson navigation");
  bar.innerHTML = `
    <button type="button" class="pn-b pn-prev" ${nav.prev ? "" : "disabled"} aria-label="${nav.prev ? "Previous: " + esc(nav.prev.title) : "No previous lesson"}">${svg('<path d="M10 3L5 8l5 5"/>')}<span>Prev</span></button>
    <button type="button" class="pn-b pn-toc" aria-expanded="false">${svg('<path d="M3 4.5h10M3 8h10M3 11.5h6"/>')}<span>Contents</span></button>
    <button type="button" class="pn-b pn-next" ${nav.next ? "" : "disabled"} aria-label="${nav.next ? "Next: " + esc(nav.next.title) : "No next lesson"}"><span>Next</span>${svg('<path d="M6 3l5 5-5 5"/>')}</button>
    <div class="pn-sheet" role="dialog" aria-label="Contents" hidden>
      <div class="pn-grip" aria-hidden="true"></div>
      ${headings.length ? `<p class="pn-k">In this lesson</p><ol class="pn-secs">${headings.map((h, i) => `<li><button type="button" data-to="${h.id}"><i>${String(i + 1).padStart(2, "0")}</i>${esc(h.text)}</button></li>`).join("")}</ol>` : ""}
      <p class="pn-k">${esc(nav.laneName || "Lessons")}</p>
      <ol class="pn-lessons">${nav.lane.map((l) => `<li><button type="button" data-id="${esc(l.id)}" ${l.ready ? "" : "disabled"} class="${l.id === nav.current ? "is-on" : ""}"><i>${esc(l.num || "")}</i><span>${esc(l.title)}</span><small>${l.id === nav.current ? "reading" : l.done ? "owned ✓" : l.ready ? `${l.minutes} min` : "soon"}</small></button></li>`).join("")}</ol>
    </div>`;
  host.appendChild(bar);
  const sheet = bar.querySelector(".pn-sheet"), tocB = bar.querySelector(".pn-toc");
  const setSheet = (open) => {
    tocB.setAttribute("aria-expanded", open);
    if (open) { sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add("is-on")); bar.classList.add("is-sheet"); sheet.querySelector(".is-on")?.scrollIntoView({ block: "center" }); }
    else { sheet.classList.remove("is-on"); bar.classList.remove("is-sheet"); setTimeout(() => { if (!sheet.classList.contains("is-on")) sheet.hidden = true; }, 300); }
  };
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.classList.contains("pn-prev")) nav.open(nav.prev.id);
    else if (b.classList.contains("pn-next")) nav.open(nav.next.id);
    else if (b === tocB) setSheet(sheet.hidden);
    else if (b.dataset.to) {
      setSheet(false);
      const t = root.querySelector("#" + CSS.escape(b.dataset.to));
      t && scroller.scrollBy({ top: t.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 20, behavior: "smooth" });
    } else if (b.dataset.id && b.dataset.id !== nav.current) { setSheet(false); nav.open(b.dataset.id); }
  });
  const onDoc = (e) => { if (!sheet.hidden && !bar.contains(e.target)) setSheet(false); };
  document.addEventListener("pointerdown", onDoc, true);

  // hide while reading down, show on the way up and at the end
  let last = scroller.scrollTop;
  const onScroll = () => {
    const y = scroller.scrollTop, end = y + scroller.clientHeight > scroller.scrollHeight - 140;
    if (!sheet.hidden) return;
    if (end || y < 80 || y < last - 6) bar.classList.remove("is-away");
    else if (y > last + 6) bar.classList.add("is-away");
    last = y;
  };
  scroller.addEventListener("scroll", onScroll, { passive: true });
  return () => { scroller.removeEventListener("scroll", onScroll); document.removeEventListener("pointerdown", onDoc, true); bar.remove(); };
}
