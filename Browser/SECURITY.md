# Security

## Implementierte Grenzen

- Remote-Inhalte laufen in eigenen `WebContentsView`s ohne Preload, Node.js oder Electron-Bridge.
- `sandbox`, `contextIsolation` und `webSecurity` sind aktiv; Mixed Content und unsichere experimentelle Features werden nicht freigeschaltet.
- Das lokale `aether://`-Protokoll besitzt eine feste Dateirouten-Allowlist, `nosniff`, Same-Origin Resource Policy und eine restriktive CSP.
- IPC prüft sowohl die registrierte `webContents`-ID als auch die aktuelle interne Sender-URL.
- `<webview>` wird global abgelehnt; Popups werden in validierte Tabs umgeleitet.
- `file:`, `data:`, `javascript:`, `vbscript:` und unbekannte Top-Level-Schemes werden nicht in Tabs geladen.
- `chrome-extension:`-Navigationen werden nur für IDs zugelassen, deren kompletter gepinnter Bundle-Inhalt der Built-in-Loader geprüft und in der aktuellen Session tatsächlich geladen hat; Management-Pfade kommen aus einem festen Katalog.
- Externe Welcome-/First-run-Tabs der Built-in-Erweiterungen werden beim automatischen Start unterdrückt.
- Zertifikatsfehler werden nicht überschrieben oder stillschweigend akzeptiert.

## Noch vor einem Production-Release nötig

- Signierter Installer und signierte Updates mit kurzer Chromium/Electron-Patch-SLA
- Electron-Fuses: `RunAsNode`, `NODE_OPTIONS`, CLI-Inspect und zusätzliche `file://`-Rechte deaktivieren; Cookie Encryption, ASAR Integrity und OnlyLoadAppFromAsar aktivieren
- Vollständige Dependency-/Lizenzprüfung, SBOM und reproduzierbarer Build
- Lokale HTTP/HTTPS-E2E-Tests für Sandbox, IPC, TLS, Berechtigungen und Session-Löschung
- Wiederholbare Funktionstests für Blocking, Content-Script-Injektion und Neustartverhalten aller drei gepinnten Erweiterungen
- Gepflegte Filterlisten-Engine, Public-Suffix-basierte Site-Erkennung und Ausnahmeregeln
- Download-Reputation/Dateityp-Warnungen und verifizierte sichere Update-Infrastruktur

Dieses Repository ist ein Alpha. Es sollte nicht für hochriskante Konten oder als alleiniger Schutz gegen gezielte Angriffe verwendet werden.
