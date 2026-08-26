# Aether Browser

Aether ist ein **Privacy-first Desktop-Browser-Alpha** mit der schwebenden Glass-UI aus dem bereitgestellten Design-Handoff. Er rendert echte Webseiten in separaten, sandboxed Chromium-Prozessen, löscht Websitedaten standardmäßig beim Start und Beenden und hält private Fenster vollständig im Arbeitsspeicher.

> Alpha bedeutet hier bewusst: Aether ist benutzbar und die zentralen Schutzgrenzen sind implementiert, aber er ersetzt noch keinen über Jahre gehärteten Firefox-, Chromium- oder Tor-Browser.

Aktuelle Version: **0.2.0-alpha.2**

## Enthalten

- Echte Tabs mit Zurück, Vor, Neu laden, Audio-Mute und Developer Tools
- Drei getrennte Workspaces
- Spotlight-Adressfeld, Command Palette, Tab-Übersicht und Sidebar
- Dark/Light/Automatic Theme, vier Akzentfarben und Glass-Regler
- Ein eigener, abgeschotteter `aether://`-Bereich für New Tab, Settings und Browser-Chrome
- Ein normales, geteiltes Browserprofil, dessen Websitedaten beim Start und Beenden bereinigt werden
- Vollständig flüchtige, voneinander isolierte Sessions für private Fenster
- AdGuard AdBlocker 5.5.1.0, Privacy Badger 2026.8.7 und Dark Reader 4.9.129 als lokale, versionsfeste Built-ins
- HTTPS-Upgrade für normale Navigationen
- Lokale Tracker-Domainliste, Third-Party-Cookie-Header-Filter und Tracking-Parameter-Entfernung
- `DNT: 1` und `Sec-GPC: 1`, ohne deren Wirkung zu übertreiben
- Berechtigungen standardmäßig blockiert; Kamera, Mikrofon und Standort nur nach sichtbarer Origin-Abfrage
- Keine Telemetrie, keine Analytics, keine CDN-Schriften und keine Suchvorschläge
- Downloads werden angezeigt und nie automatisch geöffnet

## Starten

Voraussetzung: Node.js 24 oder neuer.

```powershell
npm install
npm start
```

Falls npm nur das Electron-JavaScript-Paket, aber noch nicht das passende Windows-Binary geladen hat:

```powershell
npx install-electron --no
```

Prüfen:

```powershell
npm run validate
npm run test:electron
```

## Windows-Build

Der reproduzierbare Release-Build verwendet die im Lockfile festgeschriebenen Abhängigkeiten:

```powershell
npm ci
npm run build
```

Die fertigen, nicht signierten Windows-x64-Artefakte landen in `dist/`:

- `Aether-Browser-Setup-<version>-x64.exe` als Setup
- `Aether-Browser-Portable-<version>-x64.exe` als portable Variante
- `SHA256SUMS.txt` mit den SHA-256-Prüfsummen beider Release-Dateien

Für einen schnellen, entpackten Test-Build genügt:

```powershell
npm run pack
```

`dist/`, `node_modules/`, Testabdeckung, Logs, lokale Umgebungsdateien und Signatur-Schlüssel sind absichtlich von Git ausgeschlossen. Releases sollten als Git-Tag `aether-v<version>` markiert und die erzeugten Binärdateien zusammen mit `SHA256SUMS.txt` an den GitHub-Release gehängt werden. Private Signaturschlüssel gehören niemals ins Repository.

## Versionierung

Aether folgt [Semantic Versioning](https://semver.org/lang/de/):

- `0.2.0-alpha.2` für den nächsten kompatiblen Alpha-Fix
- `0.3.0-alpha.1` für den nächsten größeren Alpha-Funktionsstand
- `0.2.0` erst, wenn dieser Funktionsstand ohne Alpha-Kennzeichnung freigegeben wird
- `1.0.0` erst, wenn Schnittstellen und Sicherheitsversprechen als stabil gelten

Die Versionsnummer wird in `package.json` gepflegt und von dort automatisch in Dateinamen und Windows-Metadaten übernommen. Änderungen werden in [CHANGELOG.md](./CHANGELOG.md) dokumentiert.

## Tastatur

| Taste | Aktion |
| --- | --- |
| `Ctrl+L` | Adresse oder Suche |
| `Ctrl+T` / `Ctrl+W` | Tab öffnen / schließen |
| `Ctrl+Shift+T` | Geschlossenen Tab wiederherstellen |
| `Ctrl+Tab` | Tab-Übersicht |
| `Ctrl+Shift+P` | Command Palette |
| `Ctrl+B` | Sidebar |
| `Ctrl+J` | Downloads |
| `Ctrl+1…3` | Workspace wechseln |
| `Alt+Left/Right` | Zurück / Vor |
| `F11` | Fullscreen |
| `F12` | Developer Tools |

## Sicherheitsarchitektur

Die sichtbare Browser-Chrome und jede Remote-Webseite sind getrennte `WebContentsView`s. Remote-Tabs erhalten **kein Preload-Skript**, kein Node.js, kein Electron-API und keinen Zugriff auf die UI-IPC. `contextIsolation`, Chromium-Sandbox, Same-Origin-Schutz und Mixed-Content-Schutz bleiben aktiv.

Kleine UI-Inseln statt einer transparenten Vollbild-Chrome sorgen dafür, dass unsichtbare Browser-UI keine Eingaben der Webseite abfängt. Nur modale Overlays erhalten vorübergehend eine Vollbild-View.

Der mitgelieferte Design-Prototyp wird nicht ausgeführt oder ausgeliefert: Er lädt Laufzeitcode und Fonts aus dem Netz und wertet Code dynamisch aus. Aether übernimmt ausschließlich die visuelle Sprache als Referenz.

## Was Aether lokal speichert

Standardmäßig bleiben die UI-/Privacy-Einstellungen in `aether-settings.json` und die lokalen Einstellungen sowie Filterzustände der drei Built-in-Erweiterungen im Electron-`userData`-Ordner erhalten. Cookies, Cache, Berechtigungen und Website-Storage des normalen Profils werden beim App-Start und beim sauberen Beenden gelöscht; nach einem Absturz erfolgt die Bereinigung beim nächsten Start. Private Fenster schreiben diese Websitedaten gar nicht erst in ein persistentes Profil.

Details und Grenzen stehen in [PRIVACY.md](./PRIVACY.md) und [SECURITY.md](./SECURITY.md).

## Bekannte Alpha-Grenzen

- Kein Passwortmanager, Sync, Profilimport oder allgemeiner Web-Store; unterstützt werden nur die drei geprüften Built-ins
- Kein Firefox-ähnlicher Total Cookie Protection-/Container-Unterbau
- Keine ausgereifte Anti-Fingerprinting- oder Anonymitätsgarantie
- Die eingebaute Tracker-Liste ist bewusst klein und ersetzt noch keine gepflegte Filterlisten-Engine
- Kein verifiziertes internes DoH-Control in Electron
- Noch kein signierter Installer, Auto-Updater oder produktionsgehärteter Fuse-Build
- Noch kein eigenes Release-Icon; der Alpha-Build verwendet das Electron-Standardicon
- Chromium/Electron müssen für Sicherheitsupdates schnell aktualisiert werden

## Erweiterungen und Lizenz

Die Erweiterungen werden ausschließlich aus den mitgelieferten, entpackten Verzeichnissen geladen. Aether lädt beim Start keine CRX-Datei und installiert nichts aus einem Web Store. Versionen, Quellen, Release-Hashes und Lizenzkopien sind in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) dokumentiert.

Wegen der GPL-lizenzierten Extension-Kompatibilitätsschicht wird die kombinierte Aether-Distribution unter `GPL-3.0-only` ausgeliefert. Die MIT-Freigabe der eigenständig von Aether verfassten Bestandteile bleibt zusätzlich erhalten; siehe [LICENSE](./LICENSE).

Für Anonymität ist Tor Browser die passende Wahl. Für maximale Extension- und Browser-Kompatibilität bleibt Firefox/Gecko langfristig der stärkere Unterbau.
