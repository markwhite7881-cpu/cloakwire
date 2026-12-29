# CloakWire landing page

GitHub Pages serves `docs/` from `main`. The public pages are [English](https://markwhite7881-cpu.github.io/cloakwire/), [Русский](https://markwhite7881-cpu.github.io/cloakwire/ru.html) and [简体中文](https://markwhite7881-cpu.github.io/cloakwire/zh-CN.html).

## Build and preview

Run these commands from the repository root with the project's Node version. Skip `npm ci` if the locked dependencies are already installed.

```sh
npm ci
node website/build.mjs
node website/check.mjs
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open [the local site](http://127.0.0.1:8080/). Check the language switcher, narrow and wide layouts, globe controls, screenshot zoom and downloads. Commit the source and generated Pages files together. Publishing this site does not require an app release.

## Editing

- `website/index.html` is the template. Edit all three translations in `website/copy.mjs`.
- Edit `docs/assets/site.css`, `docs/assets/site.js` and `docs/assets/releases.js` directly. The build leaves these files intact.
- `website/globe.js` uses the same map as Atlas. The build bundles the globe, renders the two hood layers from the app, generates the static map and copies the localized README images from `screenshots/`.
- The build collects third-party notices in `docs/assets/NOTICE.txt`. The local Manrope WOFF2 files are the Latin and Cyrillic normal variable subsets from `@fontsource-variable/manrope` 6.0.0, distributed with `Manrope-OFL.txt`.

## Releases

The page checks the 15 most recent GitHub releases. For each platform and architecture, it uses the newest stable version with a complete set of packages, matching `.sig` files and `SHA256SUMS.txt`. It builds links under this repository using the known filenames. This check only confirms the presence of files.

After checking a full release on GitHub, update `baseline` in `docs/assets/releases.js` and rebuild. The static pages use that version when scripting is disabled or the API is unavailable. Keep the previous baseline for platform-specific releases.
