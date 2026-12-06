// Small teaching toys that live inside a read. A block {t:"widget", w:"name"} renders <div class="ls-widget" data-w="name">;
// mountWidgets(root) fills each one and returns a cleanup. Everything is tap-driven (no hover), deterministic on first
// render (seeded), loads nothing from the network, and is skipped by select-to-ask (data-ask-skip).
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x, d = 0) => (x * 100).toFixed(d) + "%";
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const chips = (name, vals, on, fmt = (v) => v) => `<div class="wg-chips" role="group" aria-label="${esc(name)}"><span>${esc(name)}</span>${vals.map((v) => `<button type="button" data-v="${v}" aria-pressed="${v === on}">${fmt(v)}</button>`).join("")}</div>`;

// 1 · pass@k vs pass^k: one success in k tries, or k successes in k tries
function passk(el) {
  let p = 0.75, k = 3;
  el.innerHTML = `<p class="ls-tag">Try it · one per-try success rate, two very different numbers</p>
    ${chips("Succeeds on one try", [0.5, 0.75, 0.9, 0.99], p, (v) => pct(v))}
    ${chips("Tries", [1, 3, 5, 10], k)}
    <div class="wg-pk"><div><b class="wg-pk__a"></b><span>pass@k · at least one of the tries works</span><i class="wg-bar"><u class="wg-pk__ab"></u></i></div>
    <div><b class="wg-pk__c"></b><span>pass^k · every one of the tries works</span><i class="wg-bar"><u class="wg-pk__cb"></u></i></div></div>
    <p class="wg-note"></p>`;
  const draw = () => {
    const a = 1 - (1 - p) ** k, c = p ** k;
    const show = (x) => (x >= 0.9995 && x < 1 ? "> 99.9%" : x > 0 && x < 0.0005 ? "< 0.1%" : pct(x, x < 0.1 || (x > 0.99 && x < 1) ? 1 : 0));
    el.querySelector(".wg-pk__a").textContent = show(a); el.querySelector(".wg-pk__c").textContent = show(c);
    el.querySelector(".wg-pk__ab").style.width = pct(a, 2); el.querySelector(".wg-pk__cb").style.width = pct(c, 2);
    el.querySelector(".wg-note").textContent = k === 1 ? "With one try the two numbers are the same thing." : `Same agent, same ${pct(p)} per try. A tool you can retry until it works lives on the first number; a support agent that must get it right for every customer lives on the second.`;
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest(".wg-chips button"); if (!b) return;
    const g = b.parentElement; g.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    if (g.getAttribute("aria-label").startsWith("Succeeds")) p = +b.dataset.v; else k = +b.dataset.v; draw();
  });
  draw();
}

// 2 · field order: a model writes its answer left to right, so the score can only lean on what is already written
const FO = {
  first: [["{", ""], ['"item": ', ""], ['"The reply states the 30-day limit"', ""], [",\n", ""], ['"score": ', ""], ['"Partial"', "score"], [",\n", ""], ['"evidence": ', ""],
    ['"The reply says refunds are possible within 30 days of delivery and links to the policy page."', "ev"], ["\n}", ""]],
  last: [["{", ""], ['"item": ', ""], ['"The reply states the 30-day limit"', ""], [",\n", ""], ['"evidence": ', ""], ['"The reply says refunds are possible within 30 days of delivery and links to the policy page."', "ev"],
    [",\n", ""], ['"shortfall": ', ""], ['"none"', "ev"], [",\n", ""], ['"score": ', ""], ['"Pass"', "score"], ["\n}", ""]],
};
function fieldorder(el) {
  el.innerHTML = `<p class="ls-tag">Try it · the same judge, the same reply, two answer formats</p>
    <div class="wg-fo"><figure><figcaption>Score first</figcaption><pre class="wg-fo__a" aria-live="off"></pre><p class="wg-fo__m"></p></figure>
    <figure><figcaption>Evidence, then shortfall, then score</figcaption><pre class="wg-fo__b" aria-live="off"></pre><p class="wg-fo__m"></p></figure></div>
    <div class="ls-row"><button type="button" class="ls-btn ls-btn--solid wg-play">Write both answers</button></div>
    <p class="wg-note">Illustrative: the wording is made up, the mechanism is real. A model writes one token at a time, and each token can only lean on what is already on the page.</p>`;
  const panes = [[el.querySelector(".wg-fo__a"), FO.first], [el.querySelector(".wg-fo__b"), FO.last]];
  let timer = null;
  const words = (s) => s.split(/\s+/).filter(Boolean).length;
  function play() {
    clearInterval(timer);
    const st = panes.map(([pre, parts]) => { pre.innerHTML = ""; pre.nextElementSibling.textContent = ""; return { pre, parts, i: 0, c: 0, ev: 0 }; });
    timer = setInterval(() => {
      let busy = false;
      for (const s of st) {
        if (s.i >= s.parts.length) continue; busy = true;
        const [txt, kind] = s.parts[s.i];
        if (s.c === 0) { s.span = document.createElement("span"); if (kind) s.span.className = "wg-fo__" + kind; s.pre.appendChild(s.span); }
        s.c = Math.min(txt.length, s.c + 3); s.span.textContent = txt.slice(0, s.c);
        if (s.c >= txt.length) {
          if (kind === "ev") s.ev += words(txt.replace(/"/g, ""));
          if (kind === "score") s.pre.nextElementSibling.textContent = s.ev ? `Score written after ${s.ev} words of evidence.` : "Score written with 0 words of evidence on the page.";
          s.i++; s.c = 0;
        }
      }
      if (!busy) clearInterval(timer);
    }, 28);
  }
  el.querySelector(".wg-play").addEventListener("click", play);
  // first render: both answers fully written, so the point reads without pressing anything
  panes.forEach(([pre, parts]) => { let ev = 0; pre.innerHTML = parts.map(([t, k]) => { if (k === "ev") ev += words(t.replace(/"/g, "")); return k ? `<span class="wg-fo__${k}">${esc(t)}</span>` : esc(t); }).join("");
    const sc = parts.findIndex(([, k]) => k === "score"), before = parts.slice(0, sc).filter(([, k]) => k === "ev").reduce((n, [t]) => n + words(t.replace(/"/g, "")), 0);
    pre.nextElementSibling.textContent = before ? `Score written after ${before} words of evidence.` : "Score written with 0 words of evidence on the page."; });
  return () => clearInterval(timer);
}

// 3 · noise: two systems that are exactly as good as each other, scored on n tasks. How often does one "win"?
function noise(el) {
  const TRUE = 0.7, LUCK = 0.05;
  let n = 10, seed = 20261206, runs = [];
  el.innerHTML = `<p class="ls-tag">Try it · two systems with the same true pass rate (70%)</p>
    ${chips("Tasks in the set", [10, 30, 100, 300], n)}
    <div class="wg-nz"><div class="wg-nz__s"><span>System A</span><b class="wg-nz__a"></b></div><div class="wg-nz__s"><span>System B</span><b class="wg-nz__b"></b></div>
    <div class="wg-nz__s wg-nz__d"><span>B minus A</span><b class="wg-nz__dv"></b><small class="wg-nz__ci"></small></div></div>
    <div class="wg-strip" aria-hidden="true"><i class="wg-strip__z"></i></div>
    <div class="ls-row"><button type="button" class="ls-btn ls-btn--solid wg-again">Run both again</button><button type="button" class="ls-btn wg-twenty">Run 20 times</button></div>
    <p class="wg-note wg-nz__t"></p>`;
  const strip = el.querySelector(".wg-strip");
  function once() {
    const r = rng(seed++), a = Array.from({ length: n }, () => (r() < TRUE ? 1 : 0)), b = Array.from({ length: n }, () => (r() < TRUE ? 1 : 0));
    const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length, d = mean(b) - mean(a);
    // bootstrap: resample each set of task results with replacement, 1,000 times, and keep the middle 95% of differences
    const ds = [];
    for (let k = 0; k < 1000; k++) { let sa = 0, sb = 0; for (let j = 0; j < n; j++) { sa += a[(r() * n) | 0]; sb += b[(r() * n) | 0]; } ds.push((sb - sa) / n); }
    ds.sort((x, y) => x - y);
    return { a: mean(a), b: mean(b), d, lo: ds[24], hi: ds[974] };
  }
  function draw(x) {
    el.querySelector(".wg-nz__a").textContent = pct(x.a); el.querySelector(".wg-nz__b").textContent = pct(x.b);
    el.querySelector(".wg-nz__dv").textContent = (x.d > 0 ? "+" : "") + Math.round(x.d * 100) + " points";
    const zero = x.lo <= 0 && x.hi >= 0;
    el.querySelector(".wg-nz__ci").textContent = `bootstrap 95% range ${Math.round(x.lo * 100)} to ${Math.round(x.hi * 100)} · ${zero ? "includes 0: no winner" : "excludes 0: looks like a winner"}`;
    strip.querySelectorAll("b").forEach((d) => d.remove());
    runs.slice(-40).forEach((y, i, all) => { const d = document.createElement("b"); d.style.left = `${50 + y.d * 100 * 0.8}%`; d.className = Math.abs(y.d) >= LUCK ? "far" : ""; d.style.opacity = 0.35 + 0.65 * ((i + 1) / all.length); strip.appendChild(d); });
    const far = runs.filter((y) => Math.abs(y.d) >= LUCK).length, fake = runs.filter((y) => y.lo > 0 || y.hi < 0).length;
    el.querySelector(".wg-nz__t").textContent = `${runs.length} run${runs.length > 1 ? "s" : ""} with ${n} tasks: one system "won" by 5 points or more in ${far} (${pct(far / runs.length)}), by luck alone. The bootstrap range called a winner in ${fake}.`;
  }
  const go = (times) => { for (let t = 0; t < times; t++) runs.push(once()); draw(runs[runs.length - 1]); };
  el.addEventListener("click", (e) => {
    const c = e.target.closest(".wg-chips button");
    if (c) { c.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === c)); n = +c.dataset.v; runs = []; seed = 20261206; go(1); return; }
    if (e.target.closest(".wg-again")) go(1);
    if (e.target.closest(".wg-twenty")) go(20);
  });
  go(1);
}

const REG = { passk, fieldorder, noise };
export function mountWidgets(root) {
  const offs = [...root.querySelectorAll(".ls-widget[data-w]")].map((el) => (REG[el.dataset.w] ? REG[el.dataset.w](el) : null)).filter(Boolean);
  return () => offs.forEach((f) => f());
}
