# Aether Browser

**Privacy-first Desktop-Browser mit schwebender Glass-UI für Windows.**

Aether ist ein experimenteller Electron-Browser, der echte Webseiten in getrennten, sandboxed Chromium-Prozessen rendert. Websitedaten werden standardmäßig beim Start und beim Beenden bereinigt; private Fenster verwenden vollständig flüchtige, voneinander isolierte Sessions.

> [!IMPORTANT]
> Aether befindet sich im Alpha-Stadium. Die zentralen Schutzgrenzen sind implementiert, aber Aether ersetzt noch keinen über Jahre gehärteten Firefox-, Chromium- oder Tor-Browser.

Aktuelle Version: **0.2.0-alpha.1**

## Highlights

- Echte Tabs, drei Workspaces, Sidebar, Command Palette und Tab-Übersicht
- Dark-, Light- und Automatic-Theme mit anpassbarer Glass-Oberfläche
- Eigener, abgeschotteter `aether://`-Bereich für New Tab, Einstellungen und Browser-Chrome
- Flüchtige private Sessions und automatische Bereinigung normaler Websitedaten
- Lokal gebündelte Versionen von AdGuard AdBlocker, Privacy Badger und Dark Reader
- HTTPS-Upgrade, Tracking-Parameter-Entfernung sowie `DNT`- und `GPC`-Signale
- Berechtigungen standardmäßig blockiert; sensible Zugriffe nur nach sichtbarer Origin-Abfrage
- Keine Telemetrie, Analytics, CDN-Schriften oder Suchvorschläge

## Schnellstart

Voraussetzungen: **Windows x64**, **Node.js 24 oder neuer** und npm.

```powershell
git clone https://github.com/ToxicCrzay270/Aether.git
cd Aether\Browser
npm install
npm start
```

Falls npm das Electron-Paket, aber noch nicht das passende Windows-Binary geladen hat:

```powershell
npx install-electron --no
```

## Prüfen und bauen

```powershell
cd Browser
npm run validate
npm run test:electron
```

Ein vollständiger Windows-Build wird mit folgendem Befehl erzeugt:

```powershell
npm ci
npm run build
```

Die nicht signierten Windows-x64-Artefakte werden unter `Browser/dist/` abgelegt:

- `Aether-Browser-Setup-<version>-x64.exe`
- `Aether-Browser-Portable-<version>-x64.exe`
- `SHA256SUMS.txt`

## Sicherheitsarchitektur

Browser-Chrome und Remote-Webseiten laufen in getrennten `WebContentsView`s. Remote-Tabs erhalten kein Preload-Skript, kein Node.js, keine Electron-API und keinen Zugriff auf die UI-IPC. `contextIsolation`, Chromium-Sandbox, Same-Origin-Schutz und Mixed-Content-Schutz bleiben aktiv.

Kleine UI-Inseln verhindern, dass unsichtbare Browser-Chrome Eingaben der Webseite abfängt. Nur modale Overlays erhalten vorübergehend eine Vollbild-View.

## Bekannte Alpha-Grenzen

- Kein Passwortmanager, Sync, Profilimport oder allgemeiner Extension-Web-Store
- Keine Firefox-ähnliche Total Cookie Protection oder Container-Isolation
- Keine ausgereifte Anti-Fingerprinting- oder Anonymitätsgarantie
- Kein verifiziertes internes DoH-Control in Electron
- Noch kein signierter Installer, Auto-Updater oder produktionsgehärteter Fuse-Build
- Electron/Chromium müssen für Sicherheitsupdates regelmäßig aktualisiert werden

Für Anonymität ist Tor Browser die passende Wahl. Aether versteckt weder die IP-Adresse noch verhindert es zuverlässig Fingerprinting.

## Dokumentation

- [Vollständige Projektdokumentation](./Browser/README.md)
- [Datenschutzmodell](./Browser/PRIVACY.md)
- [Sicherheitsmodell](./Browser/SECURITY.md)
- [Changelog](./Browser/CHANGELOG.md)
- [Release-Prozess](./Browser/RELEASING.md)
- [Drittanbieter-Komponenten](./Browser/THIRD_PARTY_NOTICES.md)

## Lizenz

Die kombinierte Aether-Distribution steht unter `GPL-3.0-only`. Für die eigenständig von Aether verfassten Bestandteile bleibt zusätzlich die MIT-Freigabe erhalten. Details stehen in der [Lizenzdatei](./Browser/LICENSE).

