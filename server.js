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
let settings = { roomName: "🏆 Haxball Liga", password: "", adminPassword: randomPw(), maxPlayers: 12, public: false };
if (fs.existsSync(CONFIG_FILE)) {
  try { Object.assign(settings, JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"))); }
  catch (e) { console.log("⚠️  einstellungen.json ist kaputt – nutze Standardwerte."); }
}
fs.writeFileSync(CONFIG_FILE, JSON.stringify(settings, null, 2));

// ---------- Speicher (liga-daten.json) ----------
const store = {
  load() { return fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, "utf8") : null; },
  save(text) {
    const tmp = DATA_FILE + ".tmp";
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, DATA_FILE);
  },
};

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
      console.log("   Dieses Fenster offen lassen. Schließen = Raum zu.\n");
    });
  }
})();
