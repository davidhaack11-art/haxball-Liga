// Haxball Liga – Raum starten (Node.js)
// Start per Doppelklick auf start.bat (Windows) bzw. start.command (Mac).

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { exec } = require("child_process");

const DIR = __dirname;
const CONFIG_FILE = path.join(DIR, "einstellungen.json");
const DATA_FILE = path.join(DIR, "liga-daten.json");
const LINK_FILE = path.join(DIR, "raum-link.txt");

// ---------- Node-Version prüfen ----------
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.log(`\n❌ Node.js ${process.versions.node} ist zu alt. Bitte die aktuelle LTS-Version von https://nodejs.org installieren.\n`);
  openUrl("https://nodejs.org");
  process.exit(1);
}

// ---------- Einstellungen ----------
function randomPw() { return Math.random().toString(36).slice(2, 10); }
let settings = {
  roomName: "🏆 Haxball Liga", password: "", adminPassword: randomPw(), maxPlayers: 12, public: false,
  github: { owner: "davidhaack11-art", repo: "haxball-liga-daten", branch: "main", token: "", gefragt: false },
};
if (fs.existsSync(CONFIG_FILE)) {
  try {
    const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    settings = { ...settings, ...saved, github: { ...settings.github, ...(saved.github || {}) } };
    // Umstellung: Daten liegen jetzt im eigenen Repo "haxball-liga-daten" -> alten Schlüssel neu abfragen
    if (settings.github.repo === "haxball-liga" && settings.github.branch === "daten") {
      settings.github = { ...settings.github, repo: "haxball-liga-daten", branch: "main", token: "", gefragt: false };
    }
  }
  catch (e) { console.log("⚠️  einstellungen.json ist kaputt – nutze Standardwerte."); }
}
fs.writeFileSync(CONFIG_FILE, JSON.stringify(settings, null, 2));

// ---------- Speicher (liga-daten.json) ----------
let github = null; // wird gesetzt, wenn ein GitHub-Schlüssel eingetragen ist
function writeLocal(text) {
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, DATA_FILE);
}
const store = {
  load() { return fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, "utf8") : null; },
  save(text) {
    writeLocal(text);
    if (github) github.queue(text);
  },
};
function stampOf(text) { try { return JSON.parse(text).updatedAt || 0; } catch (e) { return -1; } }

// ---------- Karten (eingebaute + alle .hbs-Dateien im Ordner "maps") ----------
function loadMaps() {
  const maps = [{ name: "Classic", builtin: "Classic" }, { name: "Small", builtin: "Small" }, { name: "Hockey", builtin: "Hockey" }];
  // .hbs-Dateien direkt neben start.bat oder im Unterordner "maps"
  const files = [];
  for (const dir of [DIR, path.join(DIR, "maps")]) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) if (f.toLowerCase().endsWith(".hbs")) files.push(path.join(dir, f));
  }
  const seen = new Set();
  for (const full of files) {
    const file = path.basename(full);
    try {
      const json = fs.readFileSync(full, "utf8");
      const m = json.match(/"name"\s*:\s*"([^"]+)"/);
      const name = (m ? m[1] : file.replace(/\.hbs$/i, "")).replace(/\s*from HaxMaps\s*$/i, "").trim();
      if (seen.has(name)) continue;
      seen.add(name);
      maps.push({ name: name.slice(0, 30), json });
    } catch (e) { console.log("⚠️  Karte " + file + " konnte nicht gelesen werden."); }
  }
  return maps;
}

// ---------- Hilfsfunktionen ----------
function openUrl(url) {
  const cmd = process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}
function copyToClipboard(text) {
  const cmd = process.platform === "win32" ? "clip" : process.platform === "darwin" ? "pbcopy" : null;
  if (!cmd) return;
  try { const p = exec(cmd, () => {}); p.stdin.end(text); } catch (e) {}
}
let rl = null;
const lines = [], waiters = [];
function ask(question) {
  if (!rl) {
    rl = readline.createInterface({ input: process.stdin });
    rl.on("line", (l) => { const w = waiters.shift(); if (w) w(l.trim()); else lines.push(l.trim()); });
  }
  process.stdout.write(question);
  if (lines.length) return Promise.resolve(lines.shift());
  return new Promise((resolve) => waiters.push(resolve));
}

// ---------- Start ----------
(async () => {
  console.log("\n==============================================");
  console.log("        🏆  HAXBALL LIGA – RAUM STARTEN");
  console.log("==============================================\n");
  // ---------- GitHub (Statistik-Seite + gemeinsamer Stand) ----------
  const gh = settings.github;
  if (!gh.token && !gh.gefragt) {
    console.log("📊 Statistik-Seite: Damit Elo & Liga automatisch auf GitHub landen (und jeder Host");
    console.log("   denselben Stand hat), hier einmal den Liga-Schlüssel einfügen (steht angepinnt im Discord).");
    console.log("   Ohne Schlüssel einfach Enter drücken – dann bleibt alles nur auf diesem PC.\n");
    gh.token = (await ask("Liga-Schlüssel (github_pat_…): ")).replace(/["'\s]/g, "");
    gh.gefragt = true;
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(settings, null, 2));
    console.log("");
  }
  if (gh.token) {
    github = require("./github.js")({ ...gh, log: console.log });
    try {
      const problem = await github.check();
      if (problem) { console.log("⚠️  GitHub: " + problem + " Es wird nur lokal gespeichert.\n"); github = null; }
      else {
        const remote = await github.download();
        const local = store.load();
        if (remote && (!local || stampOf(remote) > stampOf(local))) {
          writeLocal(remote);
          console.log("☁️  Neuester Liga-Stand von GitHub geladen.\n");
        } else if (local && (!remote || stampOf(local) > stampOf(remote))) {
          github.queue(local);
          console.log("☁️  Dieser PC hat den neueren Stand – wird auf GitHub hochgeladen.\n");
        } else {
          console.log("☁️  Liga-Stand ist aktuell.\n");
        }
      }
    } catch (e) {
      console.log("⚠️  GitHub nicht erreichbar (" + e.message + "). Es wird nur lokal gespeichert.\n");
      github = null;
    }
  }

  console.log("Haxball braucht bei jedem Start einen Host-Schlüssel (Token).");
  console.log("Im Browser geht gleich haxball.com/headlesstoken auf:");
  console.log("  1. Captcha anklicken");
  console.log("  2. Den angezeigten Token kopieren (fängt mit thr1. an)");
  console.log("  3. Hier einfügen (Rechtsklick oder Strg+V) und Enter drücken\n");
  openUrl("https://www.haxball.com/headlesstoken");

  let token = "";
  while (!token) {
    token = (await ask("Token: ")).replace(/^.*?(thr1\.)/, "$1").replace(/["'\s]/g, "");
    if (!token.startsWith("thr1.")) { console.log("Das sieht nicht wie ein Token aus (muss mit thr1. anfangen). Nochmal:"); token = ""; }
  }

  if (rl) { rl.close(); rl = null; }
  console.log("\n⏳ Starte Raum …");
  const HaxballJS = require("haxball.js").default;
  let HBInit;
  try { HBInit = await HaxballJS(); }
  catch (e) { console.log("❌ Haxball konnte nicht geladen werden:", e.message || e); return; }

  let linked = false;
  setTimeout(() => {
    if (!linked) console.log("\n⚠️  Noch kein Link nach 30 Sekunden. Meist ist der Token abgelaufen (er gilt nur kurz) – Fenster schließen und neu starten.");
  }, 30000);

  try {
    startLigaBot();
  } catch (e) {
    console.log("❌ Raum konnte nicht gestartet werden:", e.message || e);
  }

  function startLigaBot() {
    const bot = require("./bot.js")(HBInit, {
      roomName: settings.roomName,
      password: settings.password || null,
      adminPassword: settings.adminPassword,
      maxPlayers: settings.maxPlayers,
      public: !!settings.public,
      maps: loadMaps(),
      token,
    }, store, (link) => {
      linked = true;
      fs.writeFileSync(LINK_FILE, link + "\n");
      copyToClipboard(link);
      const s = bot.stats();
      console.log("\n✅ RAUM LÄUFT!\n");
      console.log("   Link:  " + link + "   (schon in der Zwischenablage – einfach in Discord einfügen)");
      console.log("   Admin: im Raum  !admin " + settings.adminPassword + "  schreiben");
      console.log(`   Daten: ${s.spieler} Spieler, ${s.teams} Ligateams geladen (liga-daten.json)\n`);
      if (github) console.log("   Statistik: https://" + gh.owner.toLowerCase() + ".github.io/haxball-liga/");
      console.log("   Dieses Fenster offen lassen. Schließen = Raum zu.\n");
    });
  }
})();
