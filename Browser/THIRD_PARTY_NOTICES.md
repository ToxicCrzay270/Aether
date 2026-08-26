# Third-party components

The browser loads only the pinned, unpacked components listed here. It does not download extensions from a Web Store at runtime.
At startup Aether verifies a deterministic SHA-256 digest over every file in each extracted bundle before Electron is allowed to load it.

## AdGuard Browser Extension

- Version: `5.5.1.0` (Manifest V2 Chromium build)
- Source: <https://github.com/AdguardTeam/AdguardBrowserExtension/releases/tag/v5.5.1.0>
- Release archive SHA-256: `df9541b944dee481c7d5b850f4e58074bb61c7c986fd05233d56f1dcf2d8351e`
- License: GPL-3.0; full copy at `resources/extensions/adguard/LICENSE`
- Aether modification: the automatic vendor onboarding/telemetry-consent tab is suppressed; filtering initialization and the upstream default settings remain intact.

## Privacy Badger

- Version: `2026.8.7`
- Source: <https://github.com/EFForg/privacybadger/releases/tag/release-2026.8.7>
- Signed release tag object: `0f1124b8f789dd43ab48a882cd63a596dbe9952d`
- Signed release commit: `d4f19785c6b95a14e1ecac905c73d0d4d3027195`
- License: GPL-3.0-or-later; full copy at `resources/extensions/privacybadger/LICENSE`

## Dark Reader

- Version: `4.9.129` (Manifest V2 Chromium build)
- Source: <https://github.com/darkreader/darkreader/releases/tag/v4.9.129>
- Release archive SHA-256: `62e860a31a7931181530411b39a42f46c563627fe268185c1ee8e2a415f9ad41`
- License: MIT; full copy at `resources/extensions/darkreader/LICENSE`
- Aether modification: its options page receives a centered, responsive wide-tab layout; extension behaviour is unchanged.

## electron-chrome-extensions

- Version: `4.9.0`
- Source: <https://www.npmjs.com/package/electron-chrome-extensions/v/4.9.0>
- License selected for this distribution: GPL-3.0
- The installed source package contains its `LICENSE-GPL` copy.

The Aether package is marked `GPL-3.0-only` so the combined distribution is compatible with the GPL-covered compatibility layer. Aether-authored portions retain the additional MIT grant stated in `LICENSE`.
