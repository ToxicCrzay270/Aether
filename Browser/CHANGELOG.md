# Changelog

Alle relevanten Änderungen an Aether werden in dieser Datei dokumentiert. Das Projekt folgt
[Semantic Versioning](https://semver.org/lang/de/) und verwendet während der Alpha-Phase
Vorabversionen.

## [Unreleased]

## [0.2.0-alpha.3] - 2026-08-27

### Behoben

- Der komplette obere Browserbereich ist jetzt eine zusammenhängende Drag-Region, ohne dass ein
  separates Overlay die Bedienelemente überlagert.
- Icons, Tabs, Fensterknöpfe und andere interaktive Elemente bleiben durch explizite
  `no-drag`-Regionen anklickbar.
- Der Electron-Smoke-Test prüft neben den Drag-Regionen auch die tatsächlichen Hit-Targets aller
  aktiven Chrome-Buttons.

## [0.2.0-alpha.2] - 2026-08-26

### Behoben

- Die freie Fläche im oberen Browser-Chrome ist jetzt durchgehend ziehbar, sodass sich das
  rahmenlose Fenster auch außerhalb der kleinen UI-Inseln zuverlässig verschieben lässt.
- Der Electron-Smoke-Test validiert die Größe und die CSS-Region der neuen Drag-Ebene.
- Privacy Badgers First-Run-Seite wird beim Browserstart auch für bestehende Profile nicht mehr
  automatisch geöffnet.

## [0.2.0-alpha.1] - 2026-08-26

### Hinzugefügt

- Reproduzierbarer Windows-x64-Build als Setup und portable EXE
- Drei lokal gebündelte, versionsfeste Erweiterungen: AdGuard AdBlocker, Privacy Badger und Dark Reader
- Integritätsprüfung aller eingebetteten Erweiterungsdateien vor dem Laden
- Gemeinsames, beim Start und Beenden bereinigtes Normalprofil sowie vollständig flüchtige private Profile
- Einstellungs- und Statusoberfläche für die eingebetteten Erweiterungen

### Geändert

- Lizenz der kombinierten Distribution auf `GPL-3.0-only` angepasst
- Build-, Test- und Validierungsbefehle für lokale Entwicklung und Releases vereinheitlicht

### Sicherheit

- Erweiterungen werden ausschließlich aus geprüften lokalen Bundles geladen
- Erweiterungsseiten und Browser-Chrome bleiben von normalen Webseiten getrennt

[Unreleased]: https://github.com/ToxicCrzay270/Aether/compare/aether-v0.2.0-alpha.3...HEAD
[0.2.0-alpha.3]: https://github.com/ToxicCrzay270/Aether/compare/aether-v0.2.0-alpha.2...aether-v0.2.0-alpha.3
[0.2.0-alpha.2]: https://github.com/ToxicCrzay270/Aether/compare/aether-v0.2.0-alpha.1...aether-v0.2.0-alpha.2
[0.2.0-alpha.1]: https://github.com/ToxicCrzay270/Aether/releases/tag/aether-v0.2.0-alpha.1
