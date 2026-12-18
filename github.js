// Speichert den Liga-Stand im GitHub-Repo (data/liga-daten.json) und lädt ihn beim Start.
// Nutzt die GitHub-Contents-API mit einem Schlüssel, der nur für dieses Repo gilt.

const API = process.env.HAXLIGA_GITHUB_API || "https://api.github.com";

module.exports = function createGithubSync({ owner, repo, branch = "main", token, path = "liga-daten.json", log = console.log }) {
  const url = `${API}/repos/${owner}/${repo}/contents/${path}`;
  // path liegt im Zweig `branch` (Standard: daten)
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "haxball-liga-host",
  };
  let sha = null;
  let lastUploaded = null;
  let pending = null;
  let timer = null;
  let busy = false;

  async function check() {
    const r = await fetch(`${API}/repos/${owner}/${repo}`, { headers });
    if (r.status === 401) return "Der GitHub-Schlüssel ist ungültig oder abgelaufen.";
    if (r.status === 404) return `Repo ${owner}/${repo} nicht gefunden oder der Schlüssel hat keinen Zugriff darauf.`;
    if (!r.ok) return `GitHub antwortet mit Fehler ${r.status}.`;
    const info = await r.json();
    // eigener Zweig für die Daten, damit nicht bei jedem Spiel die Webseite neu gebaut wird
    const ref = await fetch(`${API}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, { headers });
    if (ref.status === 404 && branch === (info.default_branch || "main")) {
      // leeres Repo: der erste Upload legt den Zweig automatisch an
    } else if (ref.status === 404) {
      const base = await fetch(`${API}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(info.default_branch || "main")}`, { headers });
      if (!base.ok) return `Konnte Zweig ${branch} nicht anlegen (${base.status}).`;
      const created = await fetch(`${API}/repos/${owner}/${repo}/git/refs`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: (await base.json()).object.sha }),
      });
      if (!created.ok) return `Konnte Zweig ${branch} nicht anlegen (${created.status}). Hat der Schlüssel „Contents: Read and write“?`;
      log(`☁️  Datenzweig „${branch}“ auf GitHub angelegt.`);
    } else if (!ref.ok) return `GitHub antwortet mit Fehler ${ref.status}.`;
    return null;
  }

  async function download() {
    const r = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers });
    if (r.status === 404) { sha = null; return null; }
    if (!r.ok) throw new Error(`Laden fehlgeschlagen (${r.status})`);
    const j = await r.json();
    sha = j.sha;
    let text;
    if (j.content) text = Buffer.from(j.content, "base64").toString("utf8");
    else if (j.download_url) text = await (await fetch(j.download_url, { headers })).text(); // Dateien > 1 MB
    lastUploaded = text;
    return text;
  }

  async function put(text) {
    const body = {
      message: "Liga-Stand aktualisiert",
      content: Buffer.from(text, "utf8").toString("base64"),
      branch,
    };
    if (sha) body.sha = sha;
    return fetch(url, { method: "PUT", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  async function upload(text) {
    if (text === lastUploaded) return;
    let r = await put(text);
    if (r.status === 409 || r.status === 422) { // sha veraltet -> neu holen, nochmal
      const g = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers });
      sha = g.ok ? (await g.json()).sha : null;
      r = await put(text);
    }
    if (!r.ok) throw new Error(`Hochladen fehlgeschlagen (${r.status})`);
    sha = (await r.json()).content.sha;
    lastUploaded = text;
  }

  async function flush() {
    if (busy || pending === null) return;
    busy = true;
    const text = pending;
    pending = null;
    try { await upload(text); log("☁️  Stand auf GitHub gespeichert – Statistik-Seite aktualisiert sich gleich."); }
    catch (e) { log("⚠️  GitHub: " + e.message + " (wird beim nächsten Speichern erneut versucht)"); if (pending === null) pending = text; }
    busy = false;
    if (pending !== null) schedule(5000);
  }

  function schedule(ms = 5000) {
    clearTimeout(timer);
    timer = setTimeout(flush, ms);
  }

  return {
    check,
    download,
    queue(text) { pending = text; schedule(); },
    flushNow: () => { clearTimeout(timer); return flush(); },
  };
};
