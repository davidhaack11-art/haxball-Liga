# 🏆 Haxball Liga

Unser Haxball-Raum mit **Elo-Rangliste**, **offizieller 2v2-Liga** und **Dash**.

📊 **Statistik (immer aktuell):** https://davidhaack11-art.github.io/haxball-Liga/

---

## ⚽ Mitspielen

Einfach den Raum-Link aus dem Discord öffnen. Fertig.

### 💨 Dash

Jeder Spieler wählt selbst, wie er dasht – einfach im Raum-Chat schreiben:

| Befehl | Dash mit |
|---|---|
| `!dashmodus schuss` *(Standard)* | Schusstaste drücken, wenn du **nicht am Ball** bist |
| `!dashmodus doppeltipp` | Richtungstaste **doppelt tippen** (→ →); mit zweiter Richtung gehalten geht's schräg |
| `!dashmodus beide` | beides |

Die Wahl wird gespeichert. Auf deinem Spieler zeigt **⚡**, dass der Dash bereit ist – danach Countdown 3-2-1.
Am Ball schießt die Schusstaste immer ganz normal. Zusätzlich geht `!d` im Chat. Nichts zu installieren.

---

### 🗺️ Karten & Map-Voting

**Vor jedem Spiel** wird automatisch abgestimmt: Admin drückt Start → 15 Sekunden Voting → einfach die Nummer schreiben (`!1`, `!2` …) → das Spiel startet von selbst auf der Gewinner-Karte. Haben alle abgestimmt, geht's sofort los. Ligaspiele starten ohne Voting.

Karten: Classic · Small · Hockey · Futsal 1x1 2x2 · Futsal 3x3 4x4
`!maps` zeigt alle Karten, `!mapvote` startet ein Voting von Hand. Admins: `!map <Nr>` wechselt direkt, `!autovote aus` schaltet das automatische Voting ab.
**Eigene Karten hinzufügen:** `.hbs`-Datei (z. B. von haxmaps.com) neben `start.bat` legen – beim nächsten Start ist sie im Voting.

---

## 🖥️ Raum hosten (nur eine Person, wenn wir zocken)

**Einmalig:**
1. [Node.js](https://nodejs.org) installieren (die **LTS**-Version, einfach durchklicken).
2. Hier oben auf den grünen Button **„Code“ → „Download ZIP“**, ZIP entpacken (z. B. auf den Desktop).

**Jedes Mal:**
1. Im entpackten Ordner auf **`start.bat`** doppelklicken (Mac: `start.command`).
   – Beim ersten Mal lädt es kurz Dateien herunter.
   – Falls Windows „Der Computer wurde geschützt“ zeigt: **Weitere Informationen → Trotzdem ausführen**.
2. Es öffnet sich haxball.com/headlesstoken → **Captcha anklicken → Token kopieren** → ins schwarze Fenster einfügen (Rechtsklick) → Enter.
3. Der Raum-Link steht im Fenster und ist schon kopiert → in Discord posten.
4. **Fenster offen lassen.** Schließen = Raum zu. Selbst mitspielen ganz normal über den Link.

Das Admin-Passwort steht im Fenster (und in `einstellungen.json`, dort lassen sich auch Raumname und Raum-Passwort ändern).

**Elo und Liga** werden automatisch im Repo `haxball-liga-daten` gespeichert, wenn beim ersten Start der **Liga-Schlüssel** eingegeben wurde (steht angepinnt im Discord). Dann hat jeder Host automatisch den neuesten Stand und die Statistik-Seite aktualisiert sich selbst.
Ohne Schlüssel (einfach Enter drücken) bleibt alles nur in `liga-daten.json` auf deinem PC.
**Immer nur einer hostet gleichzeitig** – sonst überschreiben sich die Stände.

⚠️ `einstellungen.json` nicht hier ins Repo hochladen – da steht der Schlüssel drin.

---

## 📋 Befehle im Raum

| Für alle | |
|---|---|
| `!elo [name]` · `!stats [name]` · `!top` | Elo, Statistik, Top 10 |
| `!tabelle` · `!naechste` · `!spielplan` · `!teams` · `!meinteam` | Liga |
| `!dashmodus` | Dash-Art wählen (schuss / doppeltipp / beide) |
| `!mapvote` · `!1` `!2` … · `!maps` | Karte abstimmen / Karten anzeigen |
| `!passwort <geheim>` · `!login <geheim>` | Namen schützen / von anderem PC einloggen |
| `!d` | Dash per Chat |

| Admin | |
|---|---|
| `!admin <passwort>` | Admin werden (bleibt gespeichert) |
| `!ids` | Spieler-Nummern anzeigen |
| `!random` | Zufällige Teams (bei ungerader Zahl hat Rot einen weniger). `!random team` mischt nur, wer schon im Team ist |
| `!ligateam <Name> #id #id` | 2v2-Ligateam anlegen |
| `!spielplanerstellen` | Hin- und Rückrunde erzeugen |
| `!map <Nr>` | Karte direkt wechseln |
| `!uebertragen <alter Name> #id` | Stats nach PC-/Browser-Wechsel auf den neuen Account übertragen |
| `!namefrei <Name>` | Namen wieder freigeben (alte Stats heißen dann „Name (alt)“) |
| `!namenreset ja` | Alle Namen freigeben, alle Passwörter löschen (Elo bleibt) |
| `!ligaspiel <Nr>` | Ligaspiel starten (Teams werden automatisch gesetzt) |
| `!ergebnis <Nr> <Tore> <Tore>` | Ergebnis von Hand eintragen (ohne Elo) |
| `!ranked an\|aus` · `!dash an\|aus` | Elo für freie Spiele / Dash an- oder ausschalten |

**Namen & Passwort:** Beim ersten Join legst du einmal ein Passwort für deinen Namen fest (`!passwort <geheim>`, wird nicht angezeigt) – erst dann kannst du mitspielen. Danach gehört der Name nur dir.
Vom selben Browser musst du nichts mehr eingeben. Von einem anderen PC/Browser: mit deinem Namen joinen und `!login <geheim>` schreiben – deine Stats ziehen automatisch mit um.
Nimm kein Passwort, das du woanders benutzt.

**Elo:** Jedes Spiel mit gleich großen Teams zählt. Höhere Siege bringen mehr, neue Spieler schwanken in den ersten 10 Spielen stärker. Wer mitten im Spiel rausgeht oder wechselt, macht das Spiel ungewertet.
