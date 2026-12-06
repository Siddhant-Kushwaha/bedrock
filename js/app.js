// The app layer: offline reading through a service worker, a quiet "new version" prompt, and a status bar that
// follows light and dark. On localhost the worker stays off (and any old one is removed) so edits are never stale;
// add ?sw to the URL to test it locally.
const meta = document.querySelector('meta[name="theme-color"]');
const sync = () => { const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(); if (meta && bg) meta.content = bg; };
new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
sync();

const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
const WANT = "serviceWorker" in navigator && (!LOCAL || new URLSearchParams(location.search).has("sw"));

function offer(worker) {
  if (document.querySelector(".upd")) return;
  const t = document.createElement("div");
  t.className = "upd"; t.setAttribute("role", "status");
  t.innerHTML = `<span>A new version of Bedrock is ready</span><button type="button" class="upd-go">Reload</button><button type="button" class="upd-x" aria-label="Later">×</button>`;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add("is-on"));
  t.querySelector(".upd-go").addEventListener("click", () => { t.querySelector(".upd-go").textContent = "Updating…"; worker.postMessage("skip-waiting"); });
  t.querySelector(".upd-x").addEventListener("click", () => { t.classList.remove("is-on"); setTimeout(() => t.remove(), 400); });
}

if (WANT) {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
    });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
} else if ("serviceWorker" in navigator && LOCAL) {
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
}
