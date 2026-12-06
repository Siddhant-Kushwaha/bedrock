// Talks to the Ask bridge (bridge/server.py). The page never sees a key: the bridge holds the provider.
export const DEFAULT_URL = "http://127.0.0.1:8793";
const KEY = "ask-bridge-url";
export const bridgeUrl = () => { try { return localStorage.getItem(KEY) || DEFAULT_URL; } catch { return DEFAULT_URL; } };
export const setBridgeUrl = (u) => { try { u && u !== DEFAULT_URL ? localStorage.setItem(KEY, u.replace(/\/+$/, "")) : localStorage.removeItem(KEY); } catch {} };

async function call(path, { method = "GET", body, timeout = 8000 } = {}) {
  const r = await fetch(bridgeUrl() + path, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeout),
    headers: body ? { "Content-Type": "application/json" } : {},
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `The bridge answered ${r.status}.`);
  return d;
}

export const api = {
  health: () => call("/health", { timeout: 1500 }),
  settings: () => call("/settings"),
  saveSettings: (s) => call("/settings", { method: "PUT", body: s }),
  threads: (doc) => call("/threads" + (doc ? "?doc=" + encodeURIComponent(doc) : "")).then((d) => d.threads),
  thread: (id) => call("/threads/" + id),
  create: (t) => call("/threads", { method: "POST", body: t }),
  remove: (id) => call("/threads/" + id, { method: "DELETE" }),
  /** Streams an answer. on(event, data) gets "user", "delta" {text}, "done" {message} or "error" {error}. */
  async ask(id, content, on, signal) {
    const r = await fetch(`${bridgeUrl()}/threads/${id}/messages`, { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content }) });
    if (!r.ok || !r.body) { const d = await r.json().catch(() => ({})); throw new Error(d.error || `The bridge answered ${r.status}.`); }
    const rd = r.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      for (let i; (i = buf.indexOf("\n\n")) >= 0; ) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        let ev = "message", data = "";
        for (const line of chunk.split("\n")) {
          if (line.startsWith("event:")) ev = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        try { on(ev, JSON.parse(data || "{}")); } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
      }
    }
  },
};
