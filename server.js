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
let github = null;
let MAPS = []; // wird gesetzt, wenn ein GitHub-Schlüssel eingetragen ist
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
  const maps = [
    { name: "Classic", builtin: "Classic" }, { name: "Small", builtin: "Small" }, { name: "Hockey", builtin: "Hockey" },
    { name: "Futsal 1x1 2x2", json: FUTSAL_SMALL }, { name: "Futsal 3x3 4x4", json: FUTSAL_BIG },
  ];
  // .hbs-Dateien direkt neben start.bat oder im Unterordner "maps"
  const files = [];
  for (const dir of [DIR, path.join(DIR, "maps")]) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) if (f.toLowerCase().endsWith(".hbs")) files.push(path.join(dir, f));
  }
  const seen = new Set(maps.map((m) => m.name.toLowerCase()));
  for (const full of files) {
    const file = path.basename(full);
    try {
      const json = fs.readFileSync(full, "utf8");
      const m = json.match(/"name"\s*:\s*"([^"]+)"/);
      const name = (m ? m[1] : file.replace(/\.hbs$/i, "")).replace(/\s*from HaxMaps\s*$/i, "").trim();
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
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
    MAPS = loadMaps();
    console.log("🗺️  Karten: " + MAPS.map((m) => m.name).join(", "));
    const bot = require("./bot.js")(HBInit, {
      roomName: settings.roomName,
      password: settings.password || null,
      adminPassword: settings.adminPassword,
      maxPlayers: settings.maxPlayers,
      public: !!settings.public,
      maps: MAPS,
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

// ---------- Eingebaute Futsal-Karten (von haxmaps.com) ----------
const FUTSAL_SMALL = "{\"name\":\"Futsal 1x1 2x2 from HaxMaps\",\"width\":420,\"height\":200,\"spawnDistance\":180,\"bg\":{\"type\":\"hockey\",\"width\":368,\"height\":171,\"kickOffRadius\":65,\"cornerRadius\":0},\"vertexes\":[{\"x\":-368,\"y\":171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-368,\"y\":65,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-368,\"y\":-65,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-368,\"y\":-171,\"trait\":\"ballArea\",\"bCoef\":1,\"cMask\":[\"ball\"]},{\"x\":368,\"y\":171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":368,\"y\":65,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":368,\"y\":-65,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":368,\"y\":-171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":0,\"y\":65,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":-65,\"trait\":\"line\"},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":-384,\"y\":-65},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":384,\"y\":-65},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":-384,\"y\":65},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":384,\"y\":65},{\"bCoef\":1,\"trait\":\"ballArea\",\"x\":368,\"y\":171},{\"bCoef\":1,\"trait\":\"ballArea\",\"x\":368,\"y\":-171},{\"bCoef\":0,\"trait\":\"line\",\"x\":0,\"y\":171},{\"bCoef\":0,\"trait\":\"line\",\"x\":0,\"y\":-171},{\"x\":0,\"y\":65,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":-65,\"trait\":\"kickOffBarrier\"},{\"x\":377,\"y\":-65,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":377,\"y\":-171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-377,\"y\":-65,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-377,\"y\":-171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-377,\"y\":65,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-377,\"y\":171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":377,\"y\":65,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":377,\"y\":171,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":0,\"y\":199,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":65,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":-65,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":-199,\"trait\":\"kickOffBarrier\"}],\"segments\":[{\"v0\":0,\"v1\":1,\"trait\":\"ballArea\"},{\"v0\":2,\"v1\":3,\"trait\":\"ballArea\"},{\"v0\":4,\"v1\":5,\"trait\":\"ballArea\"},{\"v0\":6,\"v1\":7,\"trait\":\"ballArea\"},{\"v0\":8,\"v1\":9,\"trait\":\"kickOffBarrier\",\"curve\":180,\"cGroup\":[\"blueKO\"]},{\"v0\":8,\"v1\":9,\"trait\":\"kickOffBarrier\",\"curve\":-180,\"cGroup\":[\"redKO\"]},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"all\"],\"trait\":\"goalNet\",\"v0\":2,\"v1\":10,\"color\":\"FFFFFF\",\"curve\":-35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"all\"],\"trait\":\"goalNet\",\"v0\":6,\"v1\":11,\"color\":\"FFFFFF\",\"curve\":35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"all\"],\"trait\":\"goalNet\",\"v0\":1,\"v1\":12,\"color\":\"FFFFFF\",\"curve\":35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"all\"],\"trait\":\"goalNet\",\"v0\":5,\"v1\":13,\"color\":\"FFFFFF\",\"curve\":-35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":10,\"v1\":12,\"x\":-585,\"color\":\"FFFFFF\",\"curve\":-35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":11,\"v1\":13,\"x\":585,\"color\":\"FFFFFF\",\"curve\":35},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":1,\"v1\":0,\"cMask\":[\"ball\"],\"x\":-368},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":5,\"v1\":4,\"cMask\":[\"ball\"],\"x\":368},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":2,\"v1\":3,\"cMask\":[\"ball\"],\"x\":-368},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":6,\"v1\":7,\"cMask\":[\"ball\"],\"x\":368},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":0,\"v1\":14,\"y\":171},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":3,\"v1\":15,\"y\":-171},{\"curve\":0,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":16,\"v1\":17},{\"curve\":-180,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":9,\"v1\":8},{\"curve\":180,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":19,\"v1\":18},{\"curve\":0,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":2,\"v1\":1},{\"curve\":0,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":6,\"v1\":5},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":20,\"v1\":21,\"cMask\":[\"ball\"],\"x\":330},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":22,\"v1\":23,\"cMask\":[\"ball\"],\"x\":-330},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":24,\"v1\":25,\"cMask\":[\"ball\"],\"x\":-330},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":26,\"v1\":27,\"cMask\":[\"ball\"],\"x\":330},{\"v0\":28,\"v1\":29,\"trait\":\"kickOffBarrier\"},{\"v0\":30,\"v1\":31,\"trait\":\"kickOffBarrier\"}],\"goals\":[{\"p0\":[-377,-65],\"p1\":[-377,65],\"team\":\"red\"},{\"p0\":[377,65],\"p1\":[377,-65],\"team\":\"blue\"}],\"discs\":[{\"pos\":[-368,65],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5},{\"pos\":[-368,-65],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5},{\"pos\":[368,65],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5},{\"pos\":[368,-65],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5}],\"planes\":[{\"normal\":[0,1],\"dist\":-171,\"trait\":\"ballArea\"},{\"normal\":[0,-1],\"dist\":-171,\"trait\":\"ballArea\"},{\"normal\":[0,1],\"dist\":-200,\"bCoef\":0.2,\"cMask\":[\"all\"]},{\"normal\":[0,-1],\"dist\":-200,\"bCoef\":0.2,\"cMask\":[\"all\"]},{\"normal\":[1,0],\"dist\":-420,\"bCoef\":0.2,\"cMask\":[\"all\"]},{\"normal\":[-1,0],\"dist\":-420,\"bCoef\":0.2,\"cMask\":[\"all\"]}],\"traits\":{\"ballArea\":{\"vis\":false,\"bCoef\":1,\"cMask\":[\"ball\"]},\"goalPost\":{\"radius\":8,\"invMass\":0,\"bCoef\":1},\"goalNet\":{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"all\"]},\"kickOffBarrier\":{\"vis\":false,\"bCoef\":0.1,\"cGroup\":[\"redKO\",\"blueKO\"],\"cMask\":[\"red\",\"blue\"]},\"line\":{\"vis\":true,\"bCoef\":0,\"cMask\":[\"\"]},\"arco\":{\"radius\":2,\"cMask\":[\"n\\/d\"],\"color\":\"cccccc\"}},\"playerPhysics\":{\"acceleration\":0.11,\"kickingAcceleration\":0.1,\"kickStrength\":7},\"ballPhysics\":{\"radius\":6.4,\"color\":\"EAFF00\"}}";
const FUTSAL_BIG = "{\"name\":\"Futsal 3x3 4x4 from HaxMaps\",\"width\":755,\"height\":339,\"spawnDistance\":310,\"bg\":{\"type\":\"hockey\",\"width\":665,\"height\":290,\"kickOffRadius\":80,\"cornerRadius\":0},\"vertexes\":[{\"x\":-665,\"y\":290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-665,\"y\":80,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-665,\"y\":-80,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-665,\"y\":-290,\"trait\":\"ballArea\",\"bCoef\":1,\"cMask\":[\"ball\"]},{\"x\":665,\"y\":290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":665,\"y\":80,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":665,\"y\":-80,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":665,\"y\":-290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":0,\"y\":306,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":80,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":-80,\"trait\":\"line\"},{\"x\":0,\"y\":-306,\"trait\":\"kickOffBarrier\"},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":-693,\"y\":-80},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":693,\"y\":-80},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":-693,\"y\":80},{\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"x\":693,\"y\":80},{\"trait\":\"line\",\"x\":-665,\"y\":-215},{\"trait\":\"line\",\"x\":-500,\"y\":-50},{\"trait\":\"line\",\"x\":665,\"y\":-215},{\"trait\":\"line\",\"x\":500,\"y\":-50},{\"trait\":\"line\",\"x\":-665,\"y\":215},{\"trait\":\"line\",\"x\":-500,\"y\":50},{\"trait\":\"line\",\"x\":665,\"y\":215},{\"trait\":\"line\",\"x\":500,\"y\":50},{\"bCoef\":1,\"trait\":\"ballArea\",\"x\":665,\"y\":290},{\"bCoef\":1,\"trait\":\"ballArea\",\"x\":665,\"y\":-290},{\"bCoef\":0,\"trait\":\"line\",\"x\":0,\"y\":290},{\"bCoef\":0,\"trait\":\"line\",\"x\":0,\"y\":-290},{\"x\":0,\"y\":80,\"trait\":\"kickOffBarrier\"},{\"x\":0,\"y\":-80,\"trait\":\"kickOffBarrier\"},{\"x\":674,\"y\":-80,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":674,\"y\":-290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-674,\"y\":-80,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-674,\"y\":-290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-674,\"y\":80,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":-674,\"y\":290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":674,\"y\":80,\"trait\":\"line\",\"cMask\":[\"ball\"],\"bCoef\":1},{\"x\":674,\"y\":290,\"trait\":\"ballArea\",\"cMask\":[\"ball\"],\"bCoef\":1}],\"segments\":[{\"v0\":0,\"v1\":1,\"trait\":\"ballArea\"},{\"v0\":2,\"v1\":3,\"trait\":\"ballArea\"},{\"v0\":4,\"v1\":5,\"trait\":\"ballArea\"},{\"v0\":6,\"v1\":7,\"trait\":\"ballArea\"},{\"v0\":8,\"v1\":9,\"trait\":\"kickOffBarrier\"},{\"v0\":9,\"v1\":10,\"trait\":\"kickOffBarrier\",\"curve\":180,\"cGroup\":[\"blueKO\"]},{\"v0\":9,\"v1\":10,\"trait\":\"kickOffBarrier\",\"curve\":-180,\"cGroup\":[\"redKO\"]},{\"v0\":10,\"v1\":11,\"trait\":\"kickOffBarrier\"},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":2,\"v1\":12,\"color\":\"FFFFFF\",\"curve\":-35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":6,\"v1\":13,\"color\":\"FFFFFF\",\"curve\":35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":1,\"v1\":14,\"color\":\"FFFFFF\",\"curve\":35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":5,\"v1\":15,\"color\":\"FFFFFF\",\"curve\":-35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":12,\"v1\":14,\"x\":-585,\"color\":\"FFFFFF\",\"curve\":-35},{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"ball\"],\"trait\":\"goalNet\",\"v0\":13,\"v1\":15,\"x\":585,\"color\":\"FFFFFF\",\"curve\":35},{\"color\":\"FFFFFF\",\"trait\":\"line\",\"v0\":16,\"v1\":17,\"curve\":90},{\"color\":\"FFFFFF\",\"trait\":\"line\",\"v0\":18,\"v1\":19,\"curve\":-90},{\"color\":\"FFFFFF\",\"trait\":\"line\",\"v0\":20,\"v1\":21,\"curve\":-90},{\"color\":\"FFFFFF\",\"trait\":\"line\",\"v0\":22,\"v1\":23,\"curve\":90},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":17,\"v1\":21,\"curve\":0},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":19,\"v1\":23,\"curve\":0},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":1,\"v1\":0,\"cMask\":[\"ball\"],\"x\":-665},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":5,\"v1\":4,\"cMask\":[\"ball\"],\"x\":665},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":2,\"v1\":3,\"cMask\":[\"ball\"],\"x\":-665},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":6,\"v1\":7,\"cMask\":[\"ball\"],\"x\":665},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":0,\"v1\":24,\"y\":290},{\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":3,\"v1\":25,\"y\":-290},{\"curve\":0,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":26,\"v1\":27},{\"curve\":-180,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":10,\"v1\":9},{\"curve\":180,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":29,\"v1\":28},{\"curve\":0,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":2,\"v1\":1},{\"curve\":0,\"vis\":true,\"color\":\"FFFFFF\",\"bCoef\":0,\"trait\":\"line\",\"v0\":6,\"v1\":5},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":30,\"v1\":31,\"cMask\":[\"ball\"],\"x\":614},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":32,\"v1\":33,\"cMask\":[\"ball\"],\"x\":-614},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":34,\"v1\":35,\"cMask\":[\"ball\"],\"x\":-614},{\"vis\":false,\"color\":\"FFFFFF\",\"bCoef\":1,\"trait\":\"ballArea\",\"v0\":36,\"v1\":37,\"cMask\":[\"ball\"],\"x\":614}],\"goals\":[{\"p0\":[-674,-80],\"p1\":[-674,80],\"team\":\"red\"},{\"p0\":[674,80],\"p1\":[674,-80],\"team\":\"blue\"}],\"discs\":[{\"pos\":[-665,80],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5},{\"pos\":[-665,-80],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5},{\"pos\":[665,80],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5},{\"pos\":[665,-80],\"trait\":\"goalPost\",\"color\":\"FFFFFF\",\"radius\":5}],\"planes\":[{\"normal\":[0,1],\"dist\":-290,\"trait\":\"ballArea\"},{\"normal\":[0,-1],\"dist\":-290,\"trait\":\"ballArea\"},{\"normal\":[0,1],\"dist\":-339,\"bCoef\":0.2,\"cMask\":[\"all\"]},{\"normal\":[0,-1],\"dist\":-339,\"bCoef\":0.2,\"cMask\":[\"all\"]},{\"normal\":[1,0],\"dist\":-755,\"bCoef\":0.2,\"cMask\":[\"all\"]},{\"normal\":[-1,0],\"dist\":-755,\"bCoef\":0.2,\"cMask\":[\"all\"]}],\"traits\":{\"ballArea\":{\"vis\":false,\"bCoef\":1,\"cMask\":[\"ball\"]},\"goalPost\":{\"radius\":8,\"invMass\":0,\"bCoef\":1},\"goalNet\":{\"vis\":true,\"bCoef\":0.1,\"cMask\":[\"all\"]},\"kickOffBarrier\":{\"vis\":false,\"bCoef\":0.1,\"cGroup\":[\"redKO\",\"blueKO\"],\"cMask\":[\"red\",\"blue\"]},\"line\":{\"vis\":true,\"bCoef\":0,\"cMask\":[\"\"]},\"arco\":{\"radius\":2,\"cMask\":[\"n\\/d\"],\"color\":\"cccccc\"}},\"playerPhysics\":{\"acceleration\":0.11,\"kickingAcceleration\":0.1,\"kickStrength\":7},\"ballPhysics\":{\"radius\":6.4,\"color\":\"EAFF00\"}}";
