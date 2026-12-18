# 🏆 Haxball Liga

Unser Haxball-Raum mit **Elo-Rangliste**, **offizieller 2v2-Liga** und **Dash auf Shift**.

---

## ⚽ Mitspielen

Einfach den Raum-Link aus dem Discord öffnen. Fertig.

### 💨 Dash

**Richtungstaste doppelt tippen** (z. B. → →) = kurzer Sprint in diese Richtung. Hältst du dabei eine zweite Richtung, geht der Dash schräg.
Auf deinem Spieler zeigt **⚡**, dass der Dash bereit ist – danach läuft ein Countdown 3-2-1.
Nichts zu installieren. Die Leertaste bleibt ganz normal Schuss.

<details><summary>Optional: Dash zusätzlich auf Shift (mit Browser-Skript)</summary>

1. **Tampermonkey** installieren: https://www.tampermonkey.net (Chrome/Edge: in den Erweiterungs-Details „Nutzerskripts zulassen“ einschalten)
2. In der Dateiliste **`haxliga-dash.user.js`** → **„Raw“** → **„Installieren“**
3. Haxball → Settings → Controls → bei **Kick** Shift entfernen

Ohne Skript geht der Dash auch mit `!d` im Chat.
</details>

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

**Elo und Liga** stehen in `liga-daten.json` im selben Ordner. Wenn jemand anderes hostet: diese Datei im Discord teilen und beim neuen Host in den Ordner neben `start.bat` legen.

---

## 📋 Befehle im Raum

| Für alle | |
|---|---|
| `!elo [name]` · `!stats [name]` · `!top` | Elo, Statistik, Top 10 |
| `!tabelle` · `!naechste` · `!spielplan` · `!teams` · `!meinteam` | Liga |
| `!d` | Dash per Chat |

| Admin | |
|---|---|
| `!admin <passwort>` | Admin werden (bleibt gespeichert) |
| `!ids` | Spieler-Nummern anzeigen |
| `!ligateam <Name> #id #id` | 2v2-Ligateam anlegen |
| `!spielplanerstellen` | Hin- und Rückrunde erzeugen |
| `!ligaspiel <Nr>` | Ligaspiel starten (Teams werden automatisch gesetzt) |
| `!ergebnis <Nr> <Tore> <Tore>` | Ergebnis von Hand eintragen (ohne Elo) |
| `!ranked an\|aus` · `!dash an\|aus` | Elo für freie Spiele / Dash an- oder ausschalten |
| `!doppeltipp an\|aus` | Dash per Doppeltipp an/aus |
| `!kickdash an\|aus` | Dash zusätzlich über die Schusstaste (wenn man nicht am Ball ist) |

**Elo:** Jedes Spiel mit gleich großen Teams zählt. Höhere Siege bringen mehr, neue Spieler schwanken in den ersten 10 Spielen stärker. Wer mitten im Spiel rausgeht oder wechselt, macht das Spiel ungewertet.
