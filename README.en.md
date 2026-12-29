<div align="center">

<img src="src-tauri/icons/icon.png" alt="CloakWire" width="84" />

# CloakWire

**An open-source VPN client for Windows, macOS and Android, powered by sing-box and Xray.**

[![Release](https://img.shields.io/github/v/release/markwhite7881-cpu/cloakwire?style=flat-square&color=10b981&label=Release)](https://github.com/markwhite7881-cpu/cloakwire/releases/latest) [![Downloads](https://img.shields.io/github/downloads/markwhite7881-cpu/cloakwire/total?style=flat-square&color=3882c8&label=Downloads)](https://github.com/markwhite7881-cpu/cloakwire/releases) [![License](https://img.shields.io/github/license/markwhite7881-cpu/cloakwire?style=flat-square&color=64748b&label=License)](LICENSE)

**English** · [Русский](README.ru.md) · [简体中文](README.zh-CN.md)

<p align="center">
<a href="screenshots/hero-showcase.png">
<picture>
  <source media="(max-width: 600px)" srcset="screenshots/01-home.png" />
  <img src="screenshots/hero-showcase.png" alt="CloakWire 1.6.0 in Atlas with the connection globe, recent servers, live traffic and app routing" width="100%" />
</picture>
</a>
</p>

</div>

## Download CloakWire 1.6.0

| Platform | Download |
| --- | --- |
| **Windows** · x64 (Intel / AMD) | [EXE](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64-setup.exe) · [MSI](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64_en-US.msi) |
| **macOS** · Apple Silicon (arm64) | [DMG](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_aarch64.dmg) · [ZIP](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_aarch64.app.zip) |
| **macOS** · Intel (x86_64) | [DMG](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64.dmg) · [ZIP](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64.app.zip) |
| **Android 7.0+** · arm64-v8a | [APK](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_arm64-v8a.apk) |

[All packages and signatures](https://github.com/markwhite7881-cpu/cloakwire/releases/tag/v1.6.0) · [SHA-256](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/SHA256SUMS.txt) · [Changelog](CHANGELOG.md)

## What’s new in 1.6.0

- Atlas has new layouts and transitions on desktop and Android. Open the server picker and search by name, country, two-letter country code or subscription name.
- The bundled engines are now [sing-box-lx 1.14.12-lx.63](scripts/sing-box-core-assets.json) and [Xray 26.12.22](scripts/xray-core-assets.json). This release improves server checks and imports more Clash/Mihomo YAML profiles, Shadowsocks links and XHTTP configurations.

<details>
<summary><strong>View six screenshots of CloakWire 1.6.0</strong></summary>

The desktop and Android screens use sample servers and simulated traffic. Select an image to open it at full size.

<p align="center">
  <a href="screenshots/01-home.png"><img src="screenshots/01-home.png" alt="Desktop connected to Tokyo with recent servers, traffic and the app routing summary" width="380" /></a>
  <a href="screenshots/02-servers.png"><img src="screenshots/02-servers.png" alt="A subscription alongside four manually added servers" width="380" /></a>
</p>

<p align="center">
  <a href="screenshots/03-config.png"><img src="screenshots/03-config.png" alt="Light theme, language, accent color and tunnel settings" width="380" /></a>
  <a href="screenshots/04-routing.png"><img src="screenshots/04-routing.png" alt="Only Firefox and Telegram are selected for the VPN" width="380" /></a>
</p>

<p align="center">
  <a href="screenshots/05-android.png"><img src="screenshots/05-android.png" alt="Android connected to Helsinki with live traffic and the session timer" width="255" /></a>
  <a href="screenshots/06-search.png"><img src="screenshots/06-search.png" alt="Android search results for JP across manual servers and a subscription" width="255" /></a>
</p>

</details>

## Quick start

You need a server link or a subscription from your provider. CloakWire does not include VPN service.

1. Install the package for your device. On macOS, choose the build that matches your Mac’s processor.
2. Open **Servers → Add** and paste a server link or subscription URL. CloakWire detects the format automatically.
3. On **Home**, open the server picker and choose a location. You can search for `JP` to find servers in Japan. Select **Connect**.
4. If the system requests permission to create a VPN connection, review the prompt. On macOS, TUN may require administrator approval.

## Connections and routing

- **Home** shows the last three servers, latency, session time and traffic. Start a speed test from the chart or check a single server in the full list.
- **Windows and macOS** support TUN, system proxy and both together. Use the tray icon to connect or disconnect. For per-app routing, use **sing-box** with **TUN** or **Both**. Desktop Xray profiles do not support process rules.
- **Android** uses the system VPN service. In **Routing**, send all apps, only selected apps or all except selected apps through the VPN. Import links from the clipboard and check connection status with home screen widgets.
- **Routing** also supports domain and IP rules. Desktop presets include GeoIP lists such as Bypass RU. Rules in a provider profile can affect the final route.
- **Settings** lets you enable automatic VPN recovery and switch between English, Russian and Simplified Chinese. Choose the system, light, dark or OLED theme and one of 11 accent colors.

### Profiles and share links

| Protocol | Link format | Compatible engines |
| --- | --- | --- |
| VLESS | `vless://` | sing-box / Xray |
| VMess | `vmess://` | sing-box / Xray |
| Trojan | `trojan://` | sing-box / Xray |
| Shadowsocks | `ss://` · `shadowsocks://` | sing-box / Xray |
| Hysteria 2 | `hy2://` · `hysteria2://` | sing-box |
| TUIC | `tuic://` | sing-box |

CloakWire accepts plain and Base64-encoded link lists, compatible Clash/Mihomo YAML subscriptions and ready-made sing-box or Xray JSON profiles. Support for options such as VLESS with REALITY, XHTTP and HTTPUpgrade depends on the engine and profile. CloakWire validates ready-made profiles before replacing a connection. If a check fails, the error card explains what to try next.

## Privacy and updates

- CloakWire stores profiles and settings locally. It has no built-in analytics or automatic crash reporting.
- Subscription requests send the provider a device identifier (`X-HWID`). By default, CloakWire generates a separate UUID for each installation.
- When the server’s country is unknown, CloakWire may send its IPv4 address to `ip-api.com` over HTTP. DNS behavior depends on the settings and the provider profile.

### Verify a download

The in-app updater verifies Minisign signatures. Each package has a matching `.sig` file. The Android APK is signed with the release certificate. Windows installers lack Authenticode signatures. The macOS builds use ad hoc signing without Apple notarization.

For a manual download, compare the file’s SHA-256 hash with the matching entry in [SHA256SUMS.txt](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/SHA256SUMS.txt). On Windows, run this command in the folder containing the EXE.

```powershell
(Get-FileHash .\Cloakwire_1.6.0_x64-setup.exe -Algorithm SHA256).Hash.ToLowerInvariant()
```

## Build from source

The interface uses React and TypeScript. To test and build it with Node.js 24 and npm, run the following commands.

```sh
git clone https://github.com/markwhite7881-cpu/cloakwire.git
cd cloakwire
npm ci
npm test
npm run build
```

<details>
<summary><strong>Native builds with Rust and Tauri</strong></summary>

Release builds use Rust 1.96.0. Review the machine-specific paths in [Cargo configuration](src-tauri/.cargo/config.toml) before building locally.

- [Windows](.github/workflows/release-windows.yml) requires Visual Studio C++ Build Tools, WebView2 and the x64 `wintun.dll` in `src-tauri/binaries`.
- [macOS](.github/workflows/release-macos.yml) requires Xcode Command Line Tools and the Rust target `aarch64-apple-darwin` or `x86_64-apple-darwin`. Use the workflow’s bundle configuration to exclude the Windows DLL.
- [Android](.github/workflows/release-android.yml) uses JDK 17, SDK 36, NDK `28.0.13004108` and `aarch64-linux-android`. The workflow prepares libbox, Xray, the HEV tunnel library and the GeoIP and GeoSite databases.

The [core preparation script](scripts/prepare_core.py) downloads and checks the binaries for each target. For Windows x64, run both commands.

```sh
python scripts/prepare_core.py --engine sing-box --target x86_64-pc-windows-msvc
python scripts/prepare_core.py --engine xray --target x86_64-pc-windows-msvc
```

Once the native dependencies are in place, use `npm run tauri:dev` for desktop development and `npm run tauri:build` for packaging. For macOS, pass the target and configuration from the workflow.

</details>

### Releases via GitHub Actions

The [release workflow](.github/workflows/release.yml) builds all platforms from `main` with `scope=all`. Its default `mode=rehearsal` checks packaging and signing without publishing. To prepare a release, run `npm run release:version -- set X.Y.Z`, update [CHANGELOG.md](CHANGELOG.md) and run `npm run release:check`. After the changes land on `main`, use `mode=publish` with the exact version. The [release guide](docs/RELEASE_WORKFLOW.md) covers signing and the local build option in Russian.

## License

CloakWire’s source code is available under the [MIT License](LICENSE). Bundled engines and libraries retain their own licenses.
