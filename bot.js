// Haxball Liga-Bot (Elo + offizielle 2v2-Liga + Dash) – Kern für den Node-Host
module.exports = function startLigaBot(HBInit, USER, store, onLink) {
  const api = {};
  const CONFIG = Object.assign({
    roomName: "🏆 Haxball Liga",
    maxPlayers: 12,
    public: false,
    password: null,            // z. B. "geheim" für einen Raum mit Passwort
    token: "",                 // optional: https://www.haxball.com/headlesstoken
    adminPassword: "AENDERMICH", // unbedingt ändern! Einloggen per: !admin <passwort>

    startElo: 1000,
    kFactor: 32,               // Elo-Schwankung für erfahrene Spieler
    kFactorNew: 48,            // größere Schwankung für neue Spieler ...
    newPlayerGames: 10,        // ... in ihren ersten X Spielen

    defaultScoreLimit: 3,
    defaultTimeLimit: 3,
    leagueScoreLimit: 3,       // Tore bis zum Sieg in Ligaspielen
    leagueTimeLimit: 5,        // Minuten in Ligaspielen
    leagueDoubleRound: true,   // Hin- und Rückrunde
    pointsWin: 3,              // Punkte pro Ligasieg (Haxball kennt kein Unentschieden)

    storageKey: "haxliga_v1",

    // Dash (Shift über das Tampermonkey-Skript, oder !d im Chat)
    dashEnabled: true,
    dashInLeague: true,        // auch in Ligaspielen erlaubt?
    dashBoost: 3.2,            // Zusatz-Tempo (normales Höchsttempo ≈ 2.5)
    dashCooldownMs: 2500,
    dashTapMs: 250,            // Doppeltipp: max. Abstand zwischen zwei Tipps (ms)
    maps: [{ name: "Classic", builtin: "Classic" }, { name: "Small", builtin: "Small" }, { name: "Hockey", builtin: "Hockey" }],
    mapVoteSeconds: 15,
    autoMapVote: true,         // vor jedem (freien) Spiel automatisch abstimmen
    dashDefaultMode: "schuss", // Standard für neue Spieler: "schuss", "doppeltipp" oder "beide" (jeder ändert es mit !dashmodus)
  }, USER);

  // ------------------------------------------------------------
  //  Datenhaltung
  // ------------------------------------------------------------
  function emptyDb() {
    return {
      version: 1,
      settings: { rankedCasual: true, dashEnabled: true, kickDash: null, tapDash: true, autoVote: null },
      players: {},   // auth -> { name, elo, games, wins, losses, goals }
      adminAuths: [],
      teams: [],     // { id, name, p1, p2 }  (p1/p2 = auth)
      fixtures: [],  // { id, round, home, away, played, hs, as, ts, manual }
      history: [],   // letzte Spiele
      nextTeamId: 1,
    };
  }

  let db = emptyDb();
  try {
    const raw = store.load();
    if (raw) db = Object.assign(emptyDb(), JSON.parse(raw));
    db.settings = Object.assign(emptyDb().settings, db.settings);
  delete db.players["undefined"]; delete db.players["null"]; // Altlast aus einer früheren Version
  } catch (e) { console.warn("Konnte gespeicherte Daten nicht laden:", e); }

  function save() {
    db.updatedAt = Date.now();
    try { store.save(JSON.stringify(db, null, 1)); }
    catch (e) { console.warn("Speichern fehlgeschlagen:", e); }
  }

  // ------------------------------------------------------------
  //  Raum
  // ------------------------------------------------------------
  const roomConfig = {
    roomName: CONFIG.roomName,
    maxPlayers: CONFIG.maxPlayers,
    public: CONFIG.public,
    noPlayer: true,
  };
  if (CONFIG.password) roomConfig.password = CONFIG.password;
  if (CONFIG.token) roomConfig.token = CONFIG.token;

  const room = HBInit(roomConfig);
    api.room = room;
  room.setDefaultStadium("Classic");
  room.setScoreLimit(CONFIG.defaultScoreLimit);
  room.setTimeLimit(CONFIG.defaultTimeLimit);

  const COLORS = { info: 0x8FD3FF, good: 0x7CFC9A, bad: 0xFF7A7A, gold: 0xFFD54F, grey: 0xBBBBBB };

  const idToAuth = new Map();   // Spieler-ID im Raum -> auth (dauerhafte ID)
  let gameRunning = false;
  let match = null;             // laufendes Spiel (Aufstellung, Tore, Status)
  let leagueGame = null;        // { fixtureId } wenn Ligaspiel läuft
  let lastKick = null;          // { id, team }

  function say(msg, target = null, color = COLORS.info, style = "normal") {
    room.sendAnnouncement(msg, target, color, style, 0);
  }

  function getP(auth) {
    if (!auth) return { name: "?", elo: CONFIG.startElo, games: 0, wins: 0, losses: 0, goals: 0 }; // nie unter "undefined" speichern
    if (!db.players[auth]) {
      db.players[auth] = { name: "?", elo: CONFIG.startElo, games: 0, wins: 0, losses: 0, goals: 0 };
    }
    return db.players[auth];
  }

  function isAdmin(player) {
    return player.admin || db.adminAuths.includes(idToAuth.get(player.id));
  }

  function onlineIdOf(auth) {
    for (const [id, a] of idToAuth) if (a === auth) return id;
    return null;
  }

  function teamById(id) { return db.teams.find(t => t.id === id); }
  function teamOfAuth(auth) { return db.teams.find(t => t.p1 === auth || t.p2 === auth); }
  function nameOf(auth) { return db.players[auth] ? db.players[auth].name : "?"; }

  // ------------------------------------------------------------
  //  Elo
  // ------------------------------------------------------------
  function goalMultiplier(diff) {
    const d = Math.abs(diff);
    if (d <= 1) return 1;
    if (d === 2) return 1.5;
    return (11 + d) / 8;
  }

  function rateMatch(red, blue, redScore, blueScore) {
    const avg = list => list.reduce((s, a) => s + getP(a).elo, 0) / list.length;
    const rRed = avg(red), rBlue = avg(blue);
    const expRed = 1 / (1 + Math.pow(10, (rBlue - rRed) / 400));
    const resRed = redScore > blueScore ? 1 : 0;
    const mult = goalMultiplier(redScore - blueScore);
    const changes = {};

    const apply = (list, actual, expected) => {
      for (const a of list) {
        const p = getP(a);
        const k = p.games < CONFIG.newPlayerGames ? CONFIG.kFactorNew : CONFIG.kFactor;
        const delta = Math.round(k * mult * (actual - expected));
        p.elo += delta;
        p.games += 1;
        if (actual === 1) p.wins += 1; else p.losses += 1;
        changes[a] = delta;
      }
    };
    apply(red, resRed, expRed);
    apply(blue, 1 - resRed, 1 - expRed);
    return changes;
  }

  // ------------------------------------------------------------
  //  Liga
  // ------------------------------------------------------------
  function buildSchedule() {
    const ids = db.teams.map(t => t.id);
    if (ids.length % 2 === 1) ids.push(null); // spielfrei
    const n = ids.length;
    const rounds = [];
    const rot = ids.slice();
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = rot[i], b = rot[n - 1 - i];
        if (a !== null && b !== null) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
      }
      rounds.push(pairs);
      rot.splice(1, 0, rot.pop()); // Kreis-Methode
    }
    const fixtures = [];
    let fid = 1;
    rounds.forEach((pairs, r) => pairs.forEach(([h, a]) =>
      fixtures.push({ id: fid++, round: r + 1, home: h, away: a, played: false })));
    if (CONFIG.leagueDoubleRound) {
      const first = rounds.length;
      rounds.forEach((pairs, r) => pairs.forEach(([h, a]) =>
        fixtures.push({ id: fid++, round: first + r + 1, home: a, away: h, played: false })));
    }
    return fixtures;
  }

  function computeTable() {
    const rows = {};
    for (const t of db.teams) rows[t.id] = { team: t, sp: 0, s: 0, n: 0, tf: 0, tg: 0, pkt: 0 };
    for (const f of db.fixtures) {
      if (!f.played || !rows[f.home] || !rows[f.away]) continue;
      const h = rows[f.home], a = rows[f.away];
      h.sp++; a.sp++;
      h.tf += f.hs; h.tg += f.as; a.tf += f.as; a.tg += f.hs;
      if (f.hs > f.as) { h.s++; a.n++; h.pkt += CONFIG.pointsWin; }
      else { a.s++; h.n++; a.pkt += CONFIG.pointsWin; }
    }
    return Object.values(rows).sort((x, y) =>
      y.pkt - x.pkt || (y.tf - y.tg) - (x.tf - x.tg) || y.tf - x.tf || x.team.name.localeCompare(y.team.name));
  }

  function fixtureLabel(f) {
    const h = teamById(f.home), a = teamById(f.away);
    const res = f.played ? `  ${f.hs}:${f.as}` : "";
    return `#${f.id} (R${f.round}) ${h ? h.name : "?"} vs ${a ? a.name : "?"}${res}`;
  }

  // ------------------------------------------------------------
  //  Spielablauf
  // ------------------------------------------------------------
  // Namen gehören dem, der sie zuerst benutzt hat (Groß/Klein, Leerzeichen, Akzente egal)
  const normName = (n) => String(n || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  function nameOwner(name, exceptAuth) {
    const key = normName(name);
    if (!key) return null;
    const hit = Object.entries(db.players).find(([a, p]) => a !== exceptAuth && !p.nameFree && normName(p.name) === key);
    return hit ? hit[0] : null;
  }

  const crypto = require("crypto");
  // langsamer Hash (scrypt), weil der Liga-Stand öffentlich auf GitHub liegt
  const hashPw = (salt, pw) => crypto.scryptSync(String(pw), "haxliga:" + salt, 32).toString("hex");
  const pendingLogin = new Map(); // Spieler-ID -> { auth, owner, timer }
  const LOGIN_SECONDS = 45;

  // Stats eines alten Accounts auf einen neuen Schlüssel umziehen (PC-/Browser-Wechsel)
  function moveAccount(oldAuth, newAuth) {
    if (oldAuth === newAuth) return;
    db.players[newAuth] = { ...db.players[oldAuth] };
    delete db.players[oldAuth];
    for (const t of db.teams) { if (t.p1 === oldAuth) t.p1 = newAuth; if (t.p2 === oldAuth) t.p2 = newAuth; }
    db.adminAuths = db.adminAuths.map((a) => a === oldAuth ? newAuth : a);
    for (const h of db.history) { h.red = h.red.map((a) => a === oldAuth ? newAuth : a); h.blue = h.blue.map((a) => a === oldAuth ? newAuth : a); }
  }

  function claimName(auth, name) {
    const p = getP(auth);
    p.name = name;
    delete p.nameFree;
    for (const [a, o] of Object.entries(db.players)) // alte, freigegebene Stats mit gleichem Namen umbenennen
      if (a !== auth && o.nameFree && normName(o.name) === normName(name)) o.name = o.name + " (alt)";
    return p;
  }

  function welcome(player) {
    idToAuth.set(player.id, player.auth);
    const p = claimName(player.auth, player.name);
    save();
    say(`Willkommen ${player.name}! Elo: ${p.elo}  ·  !hilfe für alle Befehle`, player.id, COLORS.good);
    say(`💨 Dash: ${DASH_MODES[dashModeOf(player)]} · ändern mit !dashmodus`, player.id, COLORS.grey);
    if (db.adminAuths.includes(player.auth)) room.setPlayerAdmin(player.id, true);
  }

  function findByName(name) { // auch freigegebene / "(alt)"-Einträge
    const key = normName(name);
    const hit = Object.entries(db.players).find(([, p]) => normName(p.name) === key);
    return hit ? hit[0] : null;
  }

  room.onPlayerJoin = (player) => {
    const twin = room.getPlayerList().find((o) => o.id !== player.id && normName(o.name) === normName(player.name));
    if (twin) {
      room.kickPlayer(player.id, `"${player.name}" ist schon im Raum. Bitte wähle einen anderen Namen.`, false);
      return;
    }
    const owner = nameOwner(player.name, player.auth);
    if (owner && !db.players[owner].pwHash) {
      room.kickPlayer(player.id, `Der Name "${player.name}" ist vergeben. Bist du das? Mit anderem Namen joinen und einen Admin um !uebertragen bitten.`, false);
      return;
    }
    const own = db.players[player.auth];
    const needsLogin = !!owner;
    const needsRegister = !owner && !(own && own.pwHash);
    if (needsLogin || needsRegister) {
      const timer = setTimeout(() => {
        if (pendingLogin.has(player.id)) {
          pendingLogin.delete(player.id);
          room.kickPlayer(player.id, needsLogin ? "Kein Login – der Name ist mit Passwort geschützt." : "Kein Passwort festgelegt – bitte nochmal joinen.", false);
        }
      }, LOGIN_SECONDS * 1000);
      pendingLogin.set(player.id, { type: needsLogin ? "login" : "register", auth: player.auth, owner, timer });
      if (needsLogin) say(`🔒 "${player.name}" ist mit Passwort geschützt. Schreib  !login <passwort>  (${LOGIN_SECONDS} Sekunden).`, player.id, COLORS.gold, "bold");
      else {
        say(`🔒 Willkommen ${player.name}! Leg einmalig ein Passwort für deinen Namen fest:  !passwort <geheim>`, player.id, COLORS.gold, "bold");
        say(`Damit gehört der Name nur dir, und du kannst ihn auch von anderen PCs nutzen (!login). Kein Passwort nehmen, das du woanders benutzt! (${LOGIN_SECONDS} Sekunden)`, player.id, COLORS.grey);
      }
      return;
    }
    welcome(player);
  };

  room.onPlayerLeave = (player) => {
    if (gameRunning && match && match.lineup.has(player.id)) {
      match.valid = false;
      say(`${player.name} hat das Spiel verlassen – dieses Spiel wird nicht gewertet.`, null, COLORS.bad);
    }
    const pend = pendingLogin.get(player.id);
    if (pend) { clearTimeout(pend.timer); pendingLogin.delete(player.id); }
    idToAuth.delete(player.id);
  };

  room.onPlayerTeamChange = (changed) => {
    if (pendingLogin.has(changed.id) && changed.team !== 0) { room.setPlayerTeam(changed.id, 0); say("Erst !login <passwort>, dann darfst du mitspielen.", changed.id, COLORS.bad); return; }
    if (!gameRunning || !match || !match.valid) return;
    const before = match.lineup.get(changed.id);
    if (before !== changed.team) {
      match.valid = false;
      say("Aufstellung während des Spiels geändert – dieses Spiel wird nicht gewertet.", null, COLORS.bad);
    }
  };

  room.onGameStart = () => {
    gameRunning = true;
    lastKick = null;
    const players = room.getPlayerList().filter(p => p.team === 1 || p.team === 2);
    const lineup = new Map(players.map(p => [p.id, p.team]));
    const red = players.filter(p => p.team === 1).map(p => idToAuth.get(p.id));
    const blue = players.filter(p => p.team === 2).map(p => idToAuth.get(p.id));
    const balanced = red.length > 0 && red.length === blue.length && red.every(Boolean) && blue.every(Boolean);
    const ranked = !!leagueGame || (db.settings.rankedCasual && balanced);
    match = { lineup, red, blue, valid: balanced, ranked, goals: {} };

    if (leagueGame) say(`⚽ LIGASPIEL ${fixtureLabel(db.fixtures.find(f => f.id === leagueGame.fixtureId))}`, null, COLORS.gold, "bold");
    else if (ranked) say(`Gewertetes Spiel (${red.length}v${blue.length}) – Elo wird berechnet.`, null, COLORS.info);
    else say("Ungewertetes Spiel (Teams ungleich groß oder Wertung aus).", null, COLORS.grey);
  };

  room.onPlayerBallKick = (player) => { lastKick = { id: player.id, team: player.team }; };

  room.onTeamGoal = (team) => {
    if (!match || !lastKick || lastKick.team !== team) return; // Eigentore zählen nicht als Tor
    const auth = idToAuth.get(lastKick.id);
    if (auth) match.goals[auth] = (match.goals[auth] || 0) + 1;
  };

  room.onTeamVictory = (scores) => {
    if (!match) return;
    const counts = match.valid && match.ranked;

    if (counts) {
      const changes = rateMatch(match.red, match.blue, scores.red, scores.blue);
      for (const [auth, g] of Object.entries(match.goals)) getP(auth).goals += g;
      for (const [auth, d] of Object.entries(changes)) {
        const id = onlineIdOf(auth);
        if (id !== null) say(`Elo ${d >= 0 ? "+" : ""}${d}  →  ${getP(auth).elo}`, id, d >= 0 ? COLORS.good : COLORS.bad, "bold");
      }
      db.history.unshift({ ts: Date.now(), red: match.red, blue: match.blue, rs: scores.red, bs: scores.blue, league: !!leagueGame });
      db.history = db.history.slice(0, 300);
    }

    if (leagueGame) {
      const f = db.fixtures.find(x => x.id === leagueGame.fixtureId);
      if (counts && f && !f.played) {
        f.played = true; f.hs = scores.red; f.as = scores.blue; f.ts = Date.now();
        say(`✅ Ergebnis eingetragen: ${fixtureLabel(f)}`, null, COLORS.gold, "bold");
      } else if (!counts) {
        say("Ligaspiel ungültig – ein Admin muss es neu starten oder per !ergebnis eintragen.", null, COLORS.bad);
      }
    }
    save();
  };

  room.onGameStop = () => {
    gameRunning = false;
    match = null;
    if (leagueGame) {
      leagueGame = null;
      room.setTeamsLock(false);
      room.setScoreLimit(CONFIG.defaultScoreLimit);
      room.setTimeLimit(CONFIG.defaultTimeLimit);
    }
  };

  room.onRoomLink = (link) => onLink(link);

  const origGameStart = room.onGameStart, origGameStop = room.onGameStop, origLeave = room.onPlayerLeave;
  let swallowStop = false; // Stopp, den wir selbst fürs Voting auslösen
  room.onGameStart = (by) => {
    // Vor jedem freien Spiel erst die Karte abstimmen (nicht bei Ligaspielen)
    if (autoVoteOn() && !leagueGame && (!votedForNextGame || vote) && CONFIG.maps.length > 1) {
      swallowStop = true;
      room.stopGame();
      if (!vote) { say("🗳️ Erst die Karte wählen – das Spiel startet danach automatisch!", null, COLORS.gold, "bold"); startVote(by, true); }
      else vote.auto = true;
      return;
    }
    votedForNextGame = false;
    origGameStart(by); startDashAvatars();
  };
  room.onGameStop = (by) => {
    if (swallowStop) { swallowStop = false; return; }
    stopDashAvatars(); origGameStop(by);
    if (pendingMap !== null) { const i = pendingMap; pendingMap = null; setTimeout(() => applyMap(i), 300); }
  };
  room.onPlayerLeave = (pl) => { shownAvatar.delete(pl.id); origLeave(pl); };

  // ------------------------------------------------------------
  //  Befehle
  // ------------------------------------------------------------
  const HELP = [
    "📊 !elo [name] · !top · !stats [name]",
    "🏆 !teams · !tabelle · !naechste · !spielplan [seite] · !meinteam",
    "🔧 Admin: !admin <pw> · !ligateam <Name> #id #id · !teamloeschen <Team-Nr>",
    "🔧 !spielplanerstellen · !spielplanreset · !ligaspiel <Spiel-Nr> · !ergebnis <Nr> <Tore> <Tore>",
    "🔧 !random (zufällige Teams, bei ungerade: Rot einer weniger) · !ranked an|aus · !dash an|aus · !ids",
    "🔒 Namen schützen: !passwort <geheim> · von anderem PC: !login <geheim>",
    "🔧 Namen: !namefrei <Name> · !uebertragen <alter Name> #id · !namenreset ja",
    "💨 Dash wählen: !dashmodus schuss | doppeltipp | beide  (oder !d)",
    "🗺️ Vor jedem Spiel: Karte wählen mit !1 !2 … · !maps · !mapvote · Admin: !map <Nr>, !autovote an|aus",
  ];

  function findPlayerByName(name) {
    const q = name.toLowerCase();
    const entries = Object.entries(db.players);
    return entries.find(([, p]) => p.name.toLowerCase() === q) ||
           entries.find(([, p]) => p.name.toLowerCase().includes(q)) || null;
  }

  function parseOnlineId(token) {
    const id = parseInt(String(token).replace("#", ""), 10);
    return idToAuth.has(id) ? id : null;
  }

  // ------------------------------------------------------------
  //  Dash
  // ------------------------------------------------------------
  const lastDash = new Map(); // Spieler-ID -> Zeitpunkt

  function doDash(pl, dir) {
    if (!db.settings.dashEnabled || !gameRunning || pl.team === 0) return;
    if (leagueGame && !CONFIG.dashInLeague) return;
    const now = Date.now();
    if (now - (lastDash.get(pl.id) || 0) < CONFIG.dashCooldownMs) return;
    const disc = room.getPlayerDiscProperties(pl.id);
    if (!disc) return;

    let dx = dir ? dir.x : disc.xspeed, dy = dir ? dir.y : disc.yspeed;
    let len = Math.hypot(dx, dy);
    if (len < 0.15) { // steht still -> Richtung Ball
      const ball = room.getBallPosition();
      if (!ball) return;
      dx = ball.x - disc.x; dy = ball.y - disc.y;
      len = Math.hypot(dx, dy);
      if (len === 0) return;
    }
    lastDash.set(pl.id, now);
    room.setPlayerDiscProperties(pl.id, {
      xspeed: disc.xspeed + (dx / len) * CONFIG.dashBoost,
      yspeed: disc.yspeed + (dy / len) * CONFIG.dashBoost,
    });
  }

  // ⚡-Anzeige auf dem Spieler: bereit = ⚡, sonst Countdown 3 … 2 … 1
  const shownAvatar = new Map(); // Spieler-ID -> aktuell gesetztes Zeichen
  let avatarTimer = null;

  function setAvatar(id, value) {
    if (shownAvatar.get(id) === value) return;
    if (value === null) shownAvatar.delete(id); else shownAvatar.set(id, value);
    room.setPlayerAvatar(id, value);
  }

  function updateDashAvatars() {
    const active = db.settings.dashEnabled && gameRunning && !(leagueGame && !CONFIG.dashInLeague);
    const now = Date.now();
    const onField = new Set();
    for (const p of room.getPlayerList()) {
      if (p.team === 0 || !active) continue;
      onField.add(p.id);
      const left = CONFIG.dashCooldownMs - (now - (lastDash.get(p.id) || 0));
      setAvatar(p.id, left > 0 ? String(Math.ceil(left / 1000)) : "⚡");
    }
    for (const id of [...shownAvatar.keys()]) if (!onField.has(id)) setAvatar(id, null);
  }

  function startDashAvatars() {
    if (avatarTimer) clearInterval(avatarTimer);
    avatarTimer = setInterval(updateDashAvatars, 200);
    updateDashAvatars();
  }

  function stopDashAvatars() {
    if (avatarTimer) clearInterval(avatarTimer);
    avatarTimer = null;
    for (const id of [...shownAvatar.keys()]) setAvatar(id, null);
  }

  // Schusstaste gedrückt, aber kein Ball in Reichweite -> Dash
  const lastTap = new Map(); // Spieler-ID -> { Richtung: Zeitpunkt }
  const DIRS = [[1, 0, -1], [2, 0, 1], [4, -1, 0], [8, 1, 0]]; // [Bit, x, y] oben, unten, links, rechts

  const DASH_MODES = { schuss: "Schusstaste, wenn du nicht am Ball bist", doppeltipp: "Richtungstaste doppelt tippen", beide: "Schusstaste ohne Ball UND Doppeltipp" };
  function dashModeOf(player) {
    const p = db.players[idToAuth.get(player.id)];
    return (p && DASH_MODES[p.dashMode]) ? p.dashMode : CONFIG.dashDefaultMode;
  }

  room.onPlayerInput = (player, prevInput) => {
    if (!gameRunning || player.team === 0) return;
    const mode = dashModeOf(player);

    if (mode === "doppeltipp" || mode === "beide") {
      const now = Date.now();
      const taps = lastTap.get(player.id) || {};
      for (const [bit, x, y] of DIRS) {
        if (!(player.input & bit) || (prevInput & bit)) continue; // nur frisch gedrückt
        if (taps[bit] && now - taps[bit] <= CONFIG.dashTapMs) {
          taps[bit] = 0;
          // gleichzeitig gehaltene Querrichtung mitnehmen (schräg dashen)
          let dx = x, dy = y;
          for (const [b2, x2, y2] of DIRS) if (b2 !== bit && (player.input & b2) && (x === 0) !== (x2 === 0)) { dx += x2; dy += y2; }
          doDash(player, { x: dx, y: dy });
        } else taps[bit] = now;
      }
      lastTap.set(player.id, taps);
    }

    if (mode === "schuss" || mode === "beide") {
      const KICK = 16;
      if (!(player.input & KICK) || (prevInput & KICK)) return; // nur beim Drücken, nicht beim Halten
      const disc = room.getPlayerDiscProperties(player.id);
      const ball = room.getDiscProperties(0);
      if (!disc || !ball) return;
      const reach = disc.radius + ball.radius + 4 + 3; // Schussreichweite + kleiner Puffer
      if (Math.hypot(ball.x - disc.x, ball.y - disc.y) <= reach) return; // am Ball -> normaler Schuss
      doDash(player);
    }
  };

  // ------------------------------------------------------------
  //  Karten & Map-Voting
  // ------------------------------------------------------------
  let currentMap = "Classic";
  let pendingMap = null;   // wird nach dem laufenden Spiel gesetzt
  let vote = null;         // { votes: Map(playerId -> mapIndex), timer, warn }

  function applyMap(i) {
    const m = CONFIG.maps[i];
    if (!m) return false;
    if (gameRunning) { pendingMap = i; say(`🗺️ Nächste Karte: ${m.name} (nach diesem Spiel)`, null, COLORS.info); return true; }
    try {
      if (m.builtin) room.setDefaultStadium(m.builtin); else room.setCustomStadium(m.json);
      currentMap = m.name;
      say(`🗺️ Karte: ${m.name}`, null, COLORS.gold, "bold");
      return true;
    } catch (e) { say(`Karte ${m.name} konnte nicht geladen werden.`, null, COLORS.bad); return false; }
  }

  function listMaps(target) {
    CONFIG.maps.forEach((m, i) => say(`${i + 1}. ${m.name}${m.name === currentMap ? "  ◀ aktuell" : ""}`, target, COLORS.info));
  }

  function voteTally() {
    const counts = CONFIG.maps.map(() => 0);
    for (const i of vote.votes.values()) counts[i]++;
    return counts;
  }

  function endVote() {
    const counts = voteTally();
    const auto = vote.auto;
    clearTimeout(vote.timer); clearTimeout(vote.warn);
    vote = null;
    const max = Math.max(...counts);
    if (max === 0) say("🗳️ Keine Stimmen – Karte bleibt.", null, COLORS.grey);
    else {
      const best = counts.map((c, i) => c === max ? i : -1).filter((i) => i >= 0);
      const win = best[Math.floor(Math.random() * best.length)];
      say(`🗳️ Gewonnen: ${CONFIG.maps[win].name} (${max} Stimme${max === 1 ? "" : "n"})${best.length > 1 ? " – per Los" : ""}`, null, COLORS.gold, "bold");
      applyMap(win);
    }
    if (!gameRunning) votedForNextGame = true;
    if (auto) setTimeout(() => { if (!gameRunning) room.startGame(); }, 600); // Spiel startet automatisch
  }

  let votedForNextGame = false;
  const autoVoteOn = () => db.settings.autoVote === null || db.settings.autoVote === undefined ? CONFIG.autoMapVote : db.settings.autoVote;

  function startVote(by, auto = false) {
    if (vote) return say("Es läuft schon eine Abstimmung – stimm mit !1, !2 … ab.", by ? by.id : null, COLORS.grey);
    vote = { votes: new Map(), auto };
    say(`🗳️ MAP-VOTING (${CONFIG.mapVoteSeconds} s) – schreib die Nummer, z. B. !1`, null, COLORS.gold, "bold");
    listMaps(null);
    vote.warn = setTimeout(() => vote && say("🗳️ Noch 5 Sekunden!", null, COLORS.grey), Math.max(0, CONFIG.mapVoteSeconds - 5) * 1000);
    vote.timer = setTimeout(endVote, CONFIG.mapVoteSeconds * 1000);
  }

  function castVote(pl, n) {
    const i = n - 1;
    if (!vote) return say("Gerade läuft keine Abstimmung – starte eine mit !mapvote", pl.id, COLORS.grey);
    if (!CONFIG.maps[i]) return say(`Gibt es nicht – wähle 1 bis ${CONFIG.maps.length}.`, pl.id, COLORS.bad);
    vote.votes.set(pl.id, i);
    const counts = voteTally();
    say(`🗳️ ${pl.name} → ${CONFIG.maps[i].name}  ·  Stand: ` + CONFIG.maps.map((m, k) => `${k + 1}:${counts[k]}`).join("  "), null, COLORS.info);
    const voters = room.getPlayerList().length;
    if (vote.votes.size >= voters) endVote(); // alle haben abgestimmt
  }

  room.onStadiumChange = (name, byPlayer) => { if (byPlayer) currentMap = name; }; // Admin hat per Hand gewechselt

  const commands = {
    d: (pl) => doDash(pl),

    namenreset: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      if (args[0] !== "ja") return say("Gibt ALLE Namen frei und löscht alle Passwörter (Elo bleibt). Sicher? Dann: !namenreset ja", pl.id, COLORS.bad);
      const online = new Set(room.getPlayerList().map((x) => idToAuth.get(x.id)));
      for (const [a, p] of Object.entries(db.players)) {
        delete p.pwHash; delete p.pwSalt;
        if (!online.has(a)) p.nameFree = true; // wer gerade online ist, behält seinen Namen bis zum nächsten Join
      }
      save();
      say("🔄 Alle Namen wurden freigegeben. Beim nächsten Join legt jeder ein Passwort für seinen Namen fest.", null, COLORS.gold, "bold");
    },

    passwort: (pl, args) => {
      const pw = args.join(" ").trim();
      if (pw.length < 4) return say("Nutzung: !passwort <geheim>  (mind. 4 Zeichen, wird nicht im Chat angezeigt)", pl.id, COLORS.bad);
      const p = getP(idToAuth.get(pl.id));
      p.pwSalt = crypto.randomBytes(16).toString("hex");
      p.pwHash = hashPw(p.pwSalt, pw);
      save();
      say(`🔒 Name "${p.name}" ist jetzt geschützt. Von einem anderen PC: mit diesem Namen joinen und !login <passwort> schreiben. Nimm kein Passwort, das du woanders benutzt!`, pl.id, COLORS.good);
    },
    password: (pl, args) => commands.passwort(pl, args),

    namefrei: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      const name = args.join(" ");
      const owner = findByName(name);
      if (!owner) return say(`Kein Spieler heißt "${name}".`, pl.id, COLORS.bad);
      if (onlineIdOf(owner) !== null) return say("Der Spieler ist gerade online – geht nur, wenn er offline ist.", pl.id, COLORS.bad);
      db.players[owner].name = db.players[owner].name + " (alt)";
      save();
      say(`Name "${name}" ist wieder frei. Die alten Stats heißen jetzt "${db.players[owner].name}".`, pl.id, COLORS.good);
    },

    uebertragen: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      const target = parseOnlineId(args[args.length - 1] || "");
      const name = args.slice(0, -1).join(" ");
      const oldAuth = findByName(name);
      if (target === null || !oldAuth) return say("Nutzung: !uebertragen <alter Name> #id  (z. B. nach PC-Wechsel)", pl.id, COLORS.bad);
      const newAuth = idToAuth.get(target);
      if (oldAuth === newAuth) return say("Das ist schon derselbe Spieler.", pl.id, COLORS.bad);
      if (onlineIdOf(oldAuth) !== null) return say("Der alte Account ist gerade online.", pl.id, COLORS.bad);
      if (db.players[newAuth] && db.players[newAuth].games > 0) return say("Der neue Account hat schon eigene gewertete Spiele – Übertragen abgebrochen.", pl.id, COLORS.bad);
      const keep = db.players[newAuth] ? { name: db.players[newAuth].name, pwHash: db.players[newAuth].pwHash, pwSalt: db.players[newAuth].pwSalt } : null;
      moveAccount(oldAuth, newAuth);
      const rec = db.players[newAuth];
      delete rec.nameFree;
      if (keep && keep.pwHash) Object.assign(rec, keep); // neuer Name + Passwort bleiben
      else rec.name = rec.name.replace(/ \(alt\)$/, "");
      save();
      say(`✅ Die Stats (${rec.elo} Elo, ${rec.games} Spiele) gehören jetzt ${rec.name} (#${target}).`, null, COLORS.good);
    },

    maps: (pl) => { say("🗺️ Karten:", pl.id, COLORS.gold); listMaps(pl.id); },
    karten: (pl) => commands.maps(pl),
    mapvote: (pl) => startVote(pl),

    random: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      if (gameRunning) return say("Geht nur, wenn kein Spiel läuft.", pl.id, COLORS.bad);
      const mitSpec = (args[0] || "").toLowerCase() !== "team"; // "!random team" = nur wer schon in einem Team ist
      const pool = room.getPlayerList().filter((p) => !pendingLogin.has(p.id) && (mitSpec || p.team !== 0));
      if (pool.length < 2) return say("Mindestens 2 Spieler nötig.", pl.id, COLORS.bad);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const redCount = Math.floor(pool.length / 2); // ungerade -> Rot hat einen weniger
      pool.forEach((p, i) => room.setPlayerTeam(p.id, i < redCount ? 1 : 2));
      const red = pool.slice(0, redCount).map((p) => p.name), blue = pool.slice(redCount).map((p) => p.name);
      say(`🎲 Zufällige Teams: 🔴 ${red.join(", ")}  vs  🔵 ${blue.join(", ")}`, null, COLORS.gold, "bold");
      if (red.length !== blue.length) say("Ungleiche Teams – dieses Spiel zählt nicht für die Elo.", null, COLORS.grey);
    },
    zufall: (pl, args) => commands.random(pl, args),
    autovote: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      db.settings.autoVote = args[0] !== "aus"; save();
      say(db.settings.autoVote ? "🗳️ Vor jedem Spiel wird die Karte abgestimmt." : "🗳️ Automatisches Map-Voting ist aus (geht weiter mit !mapvote).", null, COLORS.info);
    },
    vote: (pl, args) => castVote(pl, parseInt(args[0], 10)),
    map: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins – alle anderen: !mapvote", pl.id, COLORS.bad);
      const n = parseInt(args[0], 10);
      if (!CONFIG.maps[n - 1]) { say("Nutzung: !map <Nr>", pl.id, COLORS.bad); return listMaps(pl.id); }
      if (vote) { clearTimeout(vote.timer); clearTimeout(vote.warn); vote = null; }
      applyMap(n - 1);
    },

    dash: (pl, args) => {
      if (!args.length) return doDash(pl);
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      db.settings.dashEnabled = args[0] !== "aus";
      save();
      say(`Dash ist jetzt ${db.settings.dashEnabled ? "AN (Shift)" : "AUS"}.`, null, COLORS.info);
    },

    dashmodus: (pl, args) => {
      const auth = idToAuth.get(pl.id);
      const want = (args[0] || "").toLowerCase();
      if (!DASH_MODES[want]) {
        say(`Dein Dash: ${DASH_MODES[dashModeOf(pl)]}`, pl.id, COLORS.info);
        return say("Ändern: !dashmodus schuss · !dashmodus doppeltipp · !dashmodus beide", pl.id, COLORS.grey);
      }
      getP(auth).dashMode = want; save();
      say(`💨 Dein Dash: ${DASH_MODES[want]} (gespeichert)`, pl.id, COLORS.good);
    },

    hilfe: (pl) => HELP.forEach(l => say(l, pl.id)),
    help: (pl) => commands.hilfe(pl),

    elo: (pl, args) => {
      let entry = args.length ? findPlayerByName(args.join(" ")) : [idToAuth.get(pl.id), getP(idToAuth.get(pl.id))];
      if (!entry) return say("Spieler nicht gefunden.", pl.id, COLORS.bad);
      const [auth, p] = entry;
      const rank = Object.values(db.players).filter(x => x.games > 0 && x.elo > p.elo).length + 1;
      say(`${p.name}: ${p.elo} Elo · Platz ${p.games ? rank : "-"} · ${p.wins}S/${p.losses}N`, pl.id);
    },

    stats: (pl, args) => {
      let entry = args.length ? findPlayerByName(args.join(" ")) : [idToAuth.get(pl.id), getP(idToAuth.get(pl.id))];
      if (!entry) return say("Spieler nicht gefunden.", pl.id, COLORS.bad);
      const [auth, p] = entry;
      const wr = p.games ? Math.round(100 * p.wins / p.games) : 0;
      const t = teamOfAuth(auth);
      say(`${p.name}: ${p.elo} Elo · ${p.games} Spiele · ${wr}% Siege · ${p.goals} Tore${t ? " · Team " + t.name : ""}`, pl.id);
    },

    top: (pl) => {
      const list = Object.values(db.players).filter(p => p.games > 0).sort((a, b) => b.elo - a.elo).slice(0, 10);
      if (!list.length) return say("Noch keine gewerteten Spiele.", pl.id);
      say("🏅 Top 10 Elo", pl.id, COLORS.gold, "bold");
      list.forEach((p, i) => say(`${i + 1}. ${p.name} – ${p.elo} (${p.wins}S/${p.losses}N)`, pl.id));
    },

    teams: (pl) => {
      if (!db.teams.length) return say("Noch keine Ligateams angelegt.", pl.id);
      db.teams.forEach(t => say(`${t.id}. ${t.name}: ${nameOf(t.p1)} & ${nameOf(t.p2)}`, pl.id));
    },

    meinteam: (pl) => {
      const t = teamOfAuth(idToAuth.get(pl.id));
      if (!t) return say("Du bist in keinem Ligateam.", pl.id);
      say(`Dein Team: ${t.name} (${nameOf(t.p1)} & ${nameOf(t.p2)})`, pl.id);
      db.fixtures.filter(f => !f.played && (f.home === t.id || f.away === t.id)).slice(0, 3)
        .forEach(f => say("Offen: " + fixtureLabel(f), pl.id));
    },

    tabelle: (pl) => {
      if (!db.teams.length) return say("Noch keine Ligateams angelegt.", pl.id);
      say("🏆 Tabelle  (Sp · S-N · Tore · Pkt)", pl.id, COLORS.gold, "bold");
      computeTable().forEach((r, i) =>
        say(`${i + 1}. ${r.team.name}  ${r.sp} · ${r.s}-${r.n} · ${r.tf}:${r.tg} · ${r.pkt} Pkt`, pl.id));
    },

    naechste: (pl) => {
      const open = db.fixtures.filter(f => !f.played).slice(0, 5);
      if (!db.fixtures.length) return say("Noch kein Spielplan erstellt.", pl.id);
      if (!open.length) return say("Alle Ligaspiele sind gespielt! 🎉", pl.id, COLORS.gold);
      open.forEach(f => say(fixtureLabel(f), pl.id));
    },

    spielplan: (pl, args) => {
      if (!db.fixtures.length) return say("Noch kein Spielplan erstellt.", pl.id);
      const page = Math.max(1, parseInt(args[0] || "1", 10) || 1);
      const per = 8, pages = Math.ceil(db.fixtures.length / per);
      say(`Spielplan Seite ${Math.min(page, pages)}/${pages}`, pl.id, COLORS.gold, "bold");
      db.fixtures.slice((page - 1) * per, page * per).forEach(f => say(fixtureLabel(f), pl.id));
    },

    // ---------- Admin ----------
    admin: (pl, args) => {
      if (args[0] !== CONFIG.adminPassword) return say("Falsches Passwort.", pl.id, COLORS.bad);
      const auth = idToAuth.get(pl.id);
      if (!db.adminAuths.includes(auth)) db.adminAuths.push(auth);
      room.setPlayerAdmin(pl.id, true);
      save();
      say("Du bist jetzt Liga-Admin (auch beim nächsten Mal).", pl.id, COLORS.good);
    },

    ids: (pl) => room.getPlayerList().forEach(p => say(`#${p.id} ${p.name}`, pl.id)),

    ranked: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      db.settings.rankedCasual = args[0] !== "aus";
      save();
      say(`Freie Spiele werden jetzt ${db.settings.rankedCasual ? "" : "NICHT "}für die Elo gewertet.`, null, COLORS.info);
    },

    ligateam: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      if (args.length !== 3) return say("Nutzung: !ligateam <Name> #id #id  (IDs per !ids)", pl.id, COLORS.bad);
      const [name, a, b] = args;
      if (name.length > 20) return say("Teamname max. 20 Zeichen, ohne Leerzeichen.", pl.id, COLORS.bad);
      if (db.teams.some(t => t.name.toLowerCase() === name.toLowerCase())) return say("Name schon vergeben.", pl.id, COLORS.bad);
      const idA = parseOnlineId(a), idB = parseOnlineId(b);
      if (idA === null || idB === null || idA === idB) return say("Beide Spieler müssen online sein (zwei verschiedene IDs).", pl.id, COLORS.bad);
      const authA = idToAuth.get(idA), authB = idToAuth.get(idB);
      if (teamOfAuth(authA) || teamOfAuth(authB)) return say("Ein Spieler ist schon in einem Ligateam.", pl.id, COLORS.bad);
      db.teams.push({ id: db.nextTeamId++, name, p1: authA, p2: authB });
      save();
      say(`Neues Ligateam: ${name} (${nameOf(authA)} & ${nameOf(authB)})`, null, COLORS.gold, "bold");
    },

    teamloeschen: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      const id = parseInt(args[0], 10);
      if (!teamById(id)) return say("Team nicht gefunden (Nummer per !teams).", pl.id, COLORS.bad);
      if (db.fixtures.some(f => f.home === id || f.away === id)) return say("Team steht im Spielplan – erst !spielplanreset.", pl.id, COLORS.bad);
      db.teams = db.teams.filter(t => t.id !== id);
      save();
      say("Team gelöscht.", pl.id, COLORS.good);
    },

    spielplanerstellen: (pl) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      if (db.teams.length < 2) return say("Mindestens 2 Ligateams nötig.", pl.id, COLORS.bad);
      if (db.fixtures.length) return say("Es gibt schon einen Spielplan – erst !spielplanreset.", pl.id, COLORS.bad);
      db.fixtures = buildSchedule();
      save();
      say(`📅 Spielplan erstellt: ${db.fixtures.length} Spiele. Siehe !naechste`, null, COLORS.gold, "bold");
    },

    spielplanreset: (pl) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      db.fixtures = [];
      save();
      say("Spielplan und Ligaergebnisse wurden zurückgesetzt (Elo bleibt).", null, COLORS.bad);
    },

    ligaspiel: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      if (gameRunning) return say("Erst das laufende Spiel stoppen.", pl.id, COLORS.bad);
      const f = db.fixtures.find(x => x.id === parseInt(String(args[0]).replace("#", ""), 10));
      if (!f) return say("Spiel nicht gefunden (Nummern per !naechste).", pl.id, COLORS.bad);
      if (f.played) return say("Dieses Spiel ist schon gespielt.", pl.id, COLORS.bad);
      const home = teamById(f.home), away = teamById(f.away);
      const ids = [home.p1, home.p2, away.p1, away.p2].map(onlineIdOf);
      if (ids.some(x => x === null)) return say("Nicht alle 4 Spieler sind online.", pl.id, COLORS.bad);

      room.getPlayerList().forEach(p => room.setPlayerTeam(p.id, 0));
      room.setPlayerTeam(ids[0], 1); room.setPlayerTeam(ids[1], 1);
      room.setPlayerTeam(ids[2], 2); room.setPlayerTeam(ids[3], 2);
      room.setTeamsLock(true);
      room.setScoreLimit(CONFIG.leagueScoreLimit);
      room.setTimeLimit(CONFIG.leagueTimeLimit);
      leagueGame = { fixtureId: f.id };
      room.startGame();
    },

    ergebnis: (pl, args) => {
      if (!isAdmin(pl)) return say("Nur für Admins.", pl.id, COLORS.bad);
      const f = db.fixtures.find(x => x.id === parseInt(String(args[0]).replace("#", ""), 10));
      const hs = parseInt(args[1], 10), as = parseInt(args[2], 10);
      if (!f || isNaN(hs) || isNaN(as) || hs === as) return say("Nutzung: !ergebnis <Spiel-Nr> <Heimtore> <Gasttore> (kein Unentschieden)", pl.id, COLORS.bad);
      Object.assign(f, { played: true, hs, as, ts: Date.now(), manual: true });
      save();
      say(`✍️ Ergebnis manuell eingetragen: ${fixtureLabel(f)} (ohne Elo)`, null, COLORS.gold);
    },
  };

  room.onPlayerChat = (player, message) => {
    const pend = pendingLogin.get(player.id);
    if (pend) player = { ...player, auth: pend.auth }; // Haxball liefert den Schlüssel nur beim Join mit
    if (pend && pend.type === "register") {
      const r = message.trim().match(/^!(?:passwort|password)\s+(.+)$/i);
      const pw = r ? r[1].trim().split(/\s+/).join(" ") : "";
      if (pw.length < 4) { say("🔒 Erst ein Passwort festlegen (mind. 4 Zeichen):  !passwort <geheim>", player.id, COLORS.bad); return false; }
      if (nameOwner(player.name, player.auth)) { room.kickPlayer(player.id, "Der Name wurde inzwischen von jemand anderem gesichert.", false); return false; }
      clearTimeout(pend.timer); pendingLogin.delete(player.id);
      const p = claimName(player.auth, player.name);
      p.pwSalt = crypto.randomBytes(16).toString("hex");
      p.pwHash = hashPw(p.pwSalt, pw);
      say(`✅ Passwort gespeichert – "${player.name}" gehört jetzt dir.`, player.id, COLORS.good);
      welcome(player);
      return false;
    }
    if (pend) {
      const m = message.trim().match(/^!login\s+(.+)$/i);
      if (!m) { say("🔒 Erst einloggen: !login <passwort>", player.id, COLORS.bad); return false; }
      const rec = db.players[pend.owner];
      if (!rec || hashPw(rec.pwSalt, m[1].trim().split(/\s+/).join(" ")) !== rec.pwHash) { say("❌ Falsches Passwort.", player.id, COLORS.bad); return false; }
      clearTimeout(pend.timer); pendingLogin.delete(player.id);
      if (onlineIdOf(pend.owner) !== null) { say("Dein alter Account ist gerade online.", player.id, COLORS.bad); return false; }
      const own = db.players[pend.auth];
      if (own && own.games > 0 && pend.auth !== pend.owner) {
        say("Dieser Browser hat schon eigene Stats unter anderem Namen – bitte einen Admin um Hilfe.", player.id, COLORS.bad);
        room.kickPlayer(player.id, "Login ok, aber Konto-Konflikt – bitte Admin fragen.", false);
        return false;
      }
      moveAccount(pend.owner, pend.auth);
      say("✅ Eingeloggt – deine Stats sind auf diesen Browser umgezogen.", player.id, COLORS.good);
      welcome(player);
      return false;
    }
    if (!message.startsWith("!")) return true;
    const [cmd, ...args] = message.slice(1).trim().split(/\s+/);
    if (/^[1-9]$/.test(cmd) && vote) { castVote(player, parseInt(cmd, 10)); return false; }
    const fn = commands[cmd.toLowerCase()];
    if (fn) {
      try { fn(player, args); } catch (e) { console.error(e); say("Fehler beim Befehl.", player.id, COLORS.bad); }
      return false; // Befehle nicht im Chat anzeigen (wichtig für !admin <pw>)
    }
    return true;
  };

  api.stats = () => ({ spieler: Object.keys(db.players).length, teams: db.teams.length, spiele: db.fixtures.length });
    return api;

};
