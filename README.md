# 🏆 Haxball Liga

Unser Haxball-Raum mit **Elo-Rangliste**, **offizieller 2v2-Liga** und **Dash auf Shift**.

---

## ⚽ Mitspielen

Einfach den Raum-Link aus dem Discord öffnen. Fertig.

### 💨 Dash auf Shift (einmalig einrichten, 1 Minute)

1. **Tampermonkey** installieren – eine Browser-Erweiterung, die kleine Skripte auf Webseiten ausführt:
   [Chrome](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) ·
   [Firefox](https://addons.mozilla.org/firefox/addon/tampermonkey/) ·
   [Edge](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd)
2. Oben in der Dateiliste auf **`haxliga-dash.user.js`** klicken, dann rechts auf **„Raw“** (das Symbol bzw. der Button über dem Code).
3. Tampermonkey fragt, ob es das Skript installieren soll → **Installieren**.

Im Spiel dann einfach **Shift** drücken. Ohne Skript geht der Dash auch mit `!d` im Chat.

> Tipp: Shift ist in Haxball standardmäßig auch Schuss. Wer das nicht will: Haxball → Settings → Controls → Shift bei „Kick“ entfernen.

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
| `!d` | Dash (ohne Skript) |

| Admin | |
|---|---|
| `!admin <passwort>` | Admin werden (bleibt gespeichert) |
| `!ids` | Spieler-Nummern anzeigen |
| `!ligateam <Name> #id #id` | 2v2-Ligateam anlegen |
| `!spielplanerstellen` | Hin- und Rückrunde erzeugen |
| `!ligaspiel <Nr>` | Ligaspiel starten (Teams werden automatisch gesetzt) |
| `!ergebnis <Nr> <Tore> <Tore>` | Ergebnis von Hand eintragen (ohne Elo) |
| `!ranked an\|aus` · `!dash an\|aus` | Elo für freie Spiele / Dash an- oder ausschalten |

**Elo:** Jedes Spiel mit gleich großen Teams zählt. Höhere Siege bringen mehr, neue Spieler schwanken in den ersten 10 Spielen stärker. Wer mitten im Spiel rausgeht oder wechselt, macht das Spiel ungewertet.
