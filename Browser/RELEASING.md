# Aether veröffentlichen

## 1. Version festlegen

Die einzige Versionsquelle ist `package.json`. Danach das Lockfile aktualisieren:

```powershell
npm version <version> --no-git-tag-version
```

Während der Alpha-Phase werden Versionen wie `0.2.0-alpha.2` verwendet. Neue Funktionen erhöhen
die Minor-Version, reine kompatible Alpha-Korrekturen die laufende Alpha-Nummer.

## 2. Änderungen dokumentieren

- Einträge aus `Unreleased` in `CHANGELOG.md` unter die neue Version verschieben
- Datum und Vergleichslinks aktualisieren
- sichtbare Versionsangaben in `README.md` aktualisieren

## 3. Sauber installieren und prüfen

```powershell
npm ci
npm run validate
npm run test:electron
npm run build
git diff --check
git status --short
```

`npm run build` erzeugt Setup, portable EXE und `SHA256SUMS.txt` in `dist/`. Der Build ist aktuell
nicht codesigniert; Windows kann deshalb eine SmartScreen-Warnung anzeigen. Strenge Windows-
Application-Control-/WDAC-Richtlinien können die EXE vollständig blockieren. In diesem Fall ist ein
von der Richtlinie akzeptiertes Code-Signing-Zertifikat erforderlich.

## 4. Commit und Tag

Den Diff vollständig prüfen. Erst danach committen und den Browser-spezifischen Tag setzen:

```powershell
git add --all .
git commit -m "Release Aether Browser <version>"
git tag -a aether-v<version> -m "Aether Browser <version>"
```

Setup, portable EXE und Prüfsummendatei werden als GitHub-Release-Artefakte hochgeladen, nicht in Git
committet. Tag und Release erst pushen, wenn der lokale Paket-Smoke-Test bestanden ist.
