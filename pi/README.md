# Opa-Checkin – Raspberry Pi Befehlsübersicht

Alle Befehle werden **per SSH auf dem Pi** ausgeführt, nicht auf eurem eigenen Rechner (außer wo explizit anders vermerkt).

---

## 1. Verbindung zum Pi herstellen

**Pi im Netzwerk finden:**
```bash
ping raspberrypi.local
```
Falls das nicht klappt (z.B. bei Handy-Hotspots): IP-Adresse über den Router/Hotspot-Einstellungen nachschauen ("Verbundene Geräte"), dann:
```bash
ping 192.168.X.X
```

**Per SSH verbinden:**
```bash
ssh haensi@raspberrypi.local
```
oder mit IP-Adresse statt Name:
```bash
ssh haensi@192.168.X.X
```

---

## 2. WLAN verwalten

**Verfügbare Netzwerke anzeigen:**
```bash
sudo nmcli dev wifi list
```

**Aktuell verbundenes Netzwerk anzeigen:**
```bash
nmcli connection show --active
```

**Mit einem Netzwerk verbinden:**
```bash
sudo nmcli dev wifi connect "NETZWERKNAME" password "PASSWORT"
```

**Alle gespeicherten Netzwerk-Profile anzeigen:**
```bash
nmcli connection show
```

**Ein gespeichertes (evtl. kaputtes) Profil löschen:**
```bash
sudo nmcli connection delete "NETZWERKNAME"
```

⚠️ **Wichtig:** Nach dem Wechsel bricht die aktuelle SSH-Verbindung sofort ab (normal!). Danach im neuen Netzwerk neu verbinden (Schritt 1). Der Pi 3 kann nur **2,4 GHz**-WLAN, kein 5 GHz.

**Mehrere WLANs priorisieren** (z.B. erst eigenes Zuhause-WLAN, dann Handy-Hotspot, dann Opas WLAN):
```bash
nmcli connection modify "NETZWERKNAME" connection.autoconnect-priority ZAHL
```
Höhere Zahl = wird bevorzugt, wenn mehrere Netzwerke gleichzeitig in Reichweite sind. Kontrolle:
```bash
nmcli -f NAME,AUTOCONNECT,AUTOCONNECT-PRIORITY connection show
```
Wichtig: Wirkt nur, wenn wirklich mehrere der Netzwerke gleichzeitig sichtbar sind – ist nur eins in Reichweite, verbindet sich der Pi damit, unabhängig von der Priorität.

---

## 3. Der App-Dienst (opa-checkin.service)

Das ist das Programm, das dauerhaft im Hintergrund läuft (Button mit Ding-Dong und Heartbeat). Seit Version 2.5.0 gibt es kein Erinnerungs-Piepen mehr.

**Status prüfen:**
```bash
sudo systemctl status opa-checkin.service
```

**Neu starten** (z.B. nach Code-Änderungen):
```bash
sudo systemctl restart opa-checkin.service
```

**Stoppen / Starten:**
```bash
sudo systemctl stop opa-checkin.service
sudo systemctl start opa-checkin.service
```

**Konfiguration des Dienstes ansehen** (zeigt, welche Datei gestartet wird):
```bash
sudo systemctl cat opa-checkin.service
```

**Konfiguration des Dienstes bearbeiten:**
```bash
sudo systemctl edit --full opa-checkin.service
```
Danach immer nötig:
```bash
sudo systemctl daemon-reload
sudo systemctl restart opa-checkin.service
```

---

## 3a. Automatischer nächtlicher Neustart

Ursprünglich eingeführt, weil der (seit v2.5.0 entfernte) Erinnerungs-Thread
zweimal lautlos hängengeblieben war. Bleibt trotzdem aktiv: Ein frischer Start
pro Nacht schadet nicht und fängt auch andere seltene Hänger ab. Statt darauf zu warten, dass es jemandem aus der Familie
auffällt, startet ein systemd-Timer den Dienst automatisch jede Nacht um
3 Uhr neu (lange nach dem Abend-Alarm, lange vor "Guten Morgen").

**Einmalig einrichten** (nach `git pull`, siehe Abschnitt 6):
```bash
sudo cp ~/opa-checkin/pi/opa-checkin-restart.service /etc/systemd/system/
sudo cp ~/opa-checkin/pi/opa-checkin-restart.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now opa-checkin-restart.timer
```

**Prüfen, wann der nächste Neustart geplant ist:**
```bash
systemctl list-timers opa-checkin-restart.timer
```

**Testweise sofort einmal auslösen** (statt bis 3 Uhr zu warten):
```bash
sudo systemctl start opa-checkin-restart.service
sudo systemctl status opa-checkin.service
```

---

## 3b. Selbstheilung bei Pi-Hänger (Watchdog + dauerhafte Logs)

Problem: Der Pi war wochenlang offline und kam erst nach Aus-/Einstecken des
Netzteils zurück. Zwei Maßnahmen dagegen (einmalig einrichten):

**1. Hardware-Watchdog:** Hängt sich das ganze System auf, startet der Pi sich
nach ca. 15 Sekunden selbst neu.
```bash
sudo mkdir -p /etc/systemd/system.conf.d
sudo cp ~/opa-checkin/pi/watchdog.conf /etc/systemd/system.conf.d/watchdog.conf
sudo systemctl daemon-reexec
```

**2. Logs dauerhaft speichern:** Standardmäßig liegt das Journal nur im RAM und
ist nach einem Neustart weg - dann sieht man die Ausfallursache nie.
```bash
sudo mkdir -p /var/log/journal
sudo systemctl restart systemd-journald
```

**Nach einem Ausfall die Ursache ansehen** (Log des vorherigen Starts):
```bash
journalctl --list-boots | tail -5
journalctl -b -1 -n 60 --no-pager
```

**Prüfen, ob es aktiv ist:**
```bash
systemctl show -p RuntimeWatchdogUSec
```
Ausgabe `RuntimeWatchdogUSec=15s` = aktiv.

**Alles auf einmal prüfen** (Hardware-Watchdog, Logs, Internet-Watchdog):
```bash
systemctl show -p RuntimeWatchdogUSec          # soll 15s zeigen
ls -d /var/log/journal                         # Ordner muss existieren
systemctl list-timers opa-internet-watchdog.timer   # Timer mit Termin bei NEXT
systemctl status opa-internet-watchdog.timer --no-pager   # "active (waiting)" = gut
journalctl -t opa-internet-watchdog -n 10 --no-pager     # leer = Internet war da
```

Weitere Hinweise: `vcgencmd get_throttled` sollte `throttled=0x0` zeigen
(Unterspannung = schwaches Netzteil/Kabel). Zeigt der Pi immer wieder Hänger,
Netzteil (Original 5 V / 3 A beim Pi 4) und SD-Karte tauschen.

---

## 3c. Internet-Watchdog (Selbstreparatur bei fehlendem Internet)

Der Hardware-Watchdog (3b) greift nur, wenn der ganze Pi hängt. Läuft er, hat
aber kein Internet mehr, übernimmt dieser Check. Alle 5 Minuten wird
`opa-bert-check-in.vercel.app` angefragt. Schlägt das fehl:
- nach **2 Fehlversuchen (~10 Min):** WLAN/NetworkManager wird neu gestartet
- nach **6 Fehlversuchen (~30 Min):** der Pi startet komplett neu

Ein erfolgreicher Check setzt den Zähler auf 0 zurück.

**Einmalig einrichten:**
```bash
sudo cp ~/opa-checkin/pi/opa-internet-watchdog.service /etc/systemd/system/
sudo cp ~/opa-checkin/pi/opa-internet-watchdog.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now opa-internet-watchdog.timer
```

**Prüfen, ob er läuft / was er getan hat:**
```bash
systemctl list-timers opa-internet-watchdog.timer
journalctl -t opa-internet-watchdog -n 30 --no-pager
```

**Testen** (Check einmal sofort auslösen, bei Internet passiert nichts):
```bash
sudo systemctl start opa-internet-watchdog.service
```

---

## 4. Logs (Protokolle) ansehen

**Letzte 30 Zeilen anzeigen:**
```bash
journalctl -u opa-checkin.service -n 30 --no-pager
```

**Live mitlesen** (läuft weiter, bis Strg+C):
```bash
journalctl -u opa-checkin.service -f
```

**Nach einem Begriff filtern** (z.B. nur Heartbeat-Zeilen):
```bash
journalctl -u opa-checkin.service -n 100 --no-pager | grep -i heartbeat
```

---

## 5. Dateien ansehen / bearbeiten

**Datei-Inhalt anzeigen:**
```bash
cat /home/haensi/opa-checkin/pi/press_sender.py
```

**Nur bestimmte Zeilen anzeigen** (hier: 175 bis 235):
```bash
sed -n '175,235p' /home/haensi/opa-checkin/pi/press_sender.py
```

**Nach einem Begriff in einer Datei suchen (mit Zeilennummer):**
```bash
grep -n "confirm_beep" /home/haensi/opa-checkin/pi/press_sender.py
```

**Datei bearbeiten** (öffnet den Editor "nano"):
```bash
nano /home/haensi/opa-checkin/pi/press_sender.py
```
Speichern & schließen: **Strg+O**, dann **Enter**, dann **Strg+X**.

**.env-Datei ansehen** (enthält Zugangsdaten, nicht einfach so weitergeben):
```bash
cat /home/haensi/opa-checkin/pi/.env
```

---

## 6. Code-Updates vom GitHub-Repo holen

Im Projektordner auf dem Pi:
```bash
cd ~/opa-checkin
git pull
```
Danach den Dienst neu starten, damit die Änderung aktiv wird:
```bash
sudo systemctl restart opa-checkin.service
```

---

## 7. Manuelle Testskripte

Sind zum Ausprobieren gedacht (laufen NICHT automatisch, nur wenn ihr sie startet):

```bash
python3 ~/opa-checkin/pi/test_buzzer.py       # Einfacher Piepton-Test: prüft, ob der Summer fürs Ding-Dong funktioniert
python3 ~/opa-checkin/test_button.py          # Button-Erkennung testen
python3 ~/opa-checkin/test_buzzer_scan.py     # 10 Frequenzen durchtesten
python3 ~/opa-checkin/test_buzzer_volume.py   # 10 Lautstärken durchtesten
```
Beenden mit **Strg+C**.

> Hinweis: `test_buzzer.py` ist seit 24.9. Teil des Git-Repos (`pi/test_buzzer.py`),
> damit es beim nächsten Pi-Wechsel nicht wieder verloren geht - die anderen drei
> (`test_button.py`, `test_buzzer_scan.py`, `test_buzzer_volume.py`) waren nur
> lokal auf dem alten Pi3 und müssten bei Bedarf neu geschrieben werden.

---

## 8. Backend direkt testen (ohne den Pi)

Vom Pi ODER eurem eigenen Rechner aus (Secret aus der `.env`-Datei, Schritt 5):
```bash
curl https://opa-bert-check-in.vercel.app/api/buzzer-status -H "x-api-key: EUER-SECRET"
```
Antwortet seit v2.5.0 immer mit `{"shouldBuzz":false}` - zeigt nur, ob Adresse und
Secret stimmen. (Die frühere Route `buzzer-trigger` gibt es nicht mehr.)

---

## 9. Verkabelung (Hardware-Referenz)

Pin-Zählung: Pin 1 = Ecke direkt bei der SD-Karte. Reihe entlangzählen: 1, 3, 5, 7, 9, 11, 13 (obere Reihe), 2, 4, 6, 8, 10, 12, 14 (untere Reihe, direkt darunter).

| Bauteil | Anschluss 1 | Anschluss 2 | Hinweis |
|---|---|---|---|
| **Roter Button** | Physischer Pin 11 (GPIO17) | Physischer Pin 9 (GND) | Egal welches Bein wohin, keine Polung |
| **Piezo-Summer** (nur noch fürs Ding-Dong) | Physischer Pin 13 (GPIO27) | Physischer Pin 14 (GND) | Egal welches Bein wohin, keine Polung |

Beide Bauteile hängen also in benachbarten Pin-Paaren (11+9, dann 13+14) – so bleibt es übersichtlich und nichts wird verwechselt.

## Wichtige Eckdaten dieses Projekts (zum Nachschlagen)

| Was | Wert |
|---|---|
| Pi-Benutzername | haensi |
| Projektordner auf dem Pi | `/home/haensi/opa-checkin/pi/` |
| Haupt-Skript | `press_sender.py` |
| systemd-Dienst-Name | `opa-checkin.service` |
| Button | GPIO17 (physischer Pin 11) / GND (Pin 9), `bounce_time=0.5` |
| Piezo-Summer | GPIO27 (physischer Pin 13) / GND (Pin 14), nur Ding-Dong beim Drücken (1000 + 1500 Hz), Lautstärke 0,3 |
| Vercel-Domain | opa-bert-check-in.vercel.app |
