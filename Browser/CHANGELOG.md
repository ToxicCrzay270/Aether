# Changelog

Alle relevanten Änderungen an Aether werden in dieser Datei dokumentiert. Das Projekt folgt
[Semantic Versioning](https://semver.org/lang/de/) und verwendet während der Alpha-Phase
Vorabversionen.

## [Unreleased]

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

[Unreleased]: https://github.com/ToxicCrzay270/CodexWorkspace/compare/aether-v0.2.0-alpha.1...HEAD
[0.2.0-alpha.1]: https://github.com/ToxicCrzay270/CodexWorkspace/releases/tag/aether-v0.2.0-alpha.1
