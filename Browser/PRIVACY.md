# Privacy-Modell

## Standardverhalten

Aether verwendet für normale Fenster eine feste persistente Electron-Session, weil Electron Chromium-Erweiterungen nur dort laden kann. Bei aktiviertem „Purge website data on exit“ werden Cookies, HTTP-Cache, Local Storage, IndexedDB, Service Worker, Auth-Daten und Berechtigungsfreigaben beim App-Start und beim sauberen Beenden gelöscht. Dadurch werden auch Reste nach einem vorherigen Absturz beim nächsten Start entfernt. Ein manueller Löschvorgang bereinigt dieselben Websitedaten sofort.

Private Fenster verwenden weiterhin jeweils eine zufällige Session ohne `persist:`-Präfix. Ihre Websitedaten bleiben nur im Arbeitsspeicher und die Built-in-Erweiterungen sind dort deshalb technisch nicht verfügbar.

Dauerhaft gespeichert werden bewusst gewählte Aether-Einstellungen sowie lokale Konfiguration und Filterzustand von AdGuard, Privacy Badger und Dark Reader. Diese `chrome-extension://`-Origins sind vom Löschen der Website-Daten ausgenommen. Es gibt standardmäßig keine History und keine Session-Wiederherstellung.

## Netzwerk

Aether selbst enthält keine Telemetrie, Analytics, Remote-Fonts, Wetterabfragen, Suchvorschläge, Fehler-Uploads oder externen Favicon-Proxy. Eine Netzwerkverbindung entsteht durch:

- eine vom Nutzer gestartete URL oder Suche;
- Ressourcen, die die besuchte Webseite selbst lädt;
- einen bewusst gestarteten Download;
- Filterlisten- oder Update-Metadaten, die eine der drei ausdrücklich mitgelieferten Erweiterungen bei ihrem jeweiligen Anbieter abruft.

Die Build-Installation (`npm install`/Electron-Download) ist davon getrennt und kontaktiert npm beziehungsweise die Electron-Release-Infrastruktur.

## Aktive Schutzmaßnahmen

- Normale HTTP(S)-Navigationen werden soweit möglich auf HTTPS aktualisiert.
- In normalen Fenstern übernehmen die lokal gebündelten Erweiterungen AdGuard und Privacy Badger Request-Blocking und Third-Party-Schutz. Aethers eigener `webRequest`-Filter bleibt dort deaktiviert, da Electron nur einen solchen Handler unterstützt und er die Erweiterungen sonst wirkungslos machen würde.
- In privaten Fenstern, in denen Electron keine Erweiterungen laden kann, verwendet Aether weiterhin seine lokale Hostliste und entfernt Third-Party-`Cookie`-/`Set-Cookie`-Header.
- Bekannte Tracking-Parameter wie `utm_*`, `fbclid`, `gclid` und `msclkid` werden aus Navigationen entfernt.
- Privacy Badger verwaltet in normalen Fenstern Do Not Track und Global Privacy Control. Private Fenster senden Aethers lokale DNT-/GPC-Signale.
- Nicht-proxied WebRTC-UDP wird über die Chromium-Policy unterbunden.
- Kamera, Mikrofon und Geolocation benötigen eine Origin-sichtbare Einmalfreigabe. Andere sensible Geräte-/Clipboard-Berechtigungen werden abgelehnt.
- Externe Protokolle sind auf `mailto:` und `tel:` begrenzt und benötigen eine Bestätigung.

## Grenzen

Die kleine Fallback-Hostliste für private Fenster und einfache Same-Site-Erkennung sind ein MVP. Sie ersetzen keine Public-Suffix-basierte Cookie-Partitionierung. DNT/GPC sind Signale und erzwingen allein kein Verhalten der Gegenstelle. Electron garantiert außerdem keine vollständige Chrome-Extension-Kompatibilität; deshalb werden nur die fest geprüften Versionen geladen.

Aether versteckt die IP-Adresse nicht, ist kein VPN und kein Anonymitätsbrowser. Webseiten können weiterhin Fingerprinting betreiben. Electron bringt außerdem noch keinen gleichwertigen Ersatz für Firefox Total Cookie Protection, Tor Anti-Fingerprinting, Safe Browsing, Passwortmanager, Sync oder Container mit.

Malware im selben Windows-Benutzerkonto liegt außerhalb dieses Schutzmodells. Ebenso kann Aether nicht verhindern, dass eine bewusst besuchte Webseite die Daten verarbeitet, die der Nutzer ihr sendet.
