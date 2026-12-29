<div align="center">

<img src="src-tauri/icons/icon.png" alt="CloakWire" width="84" />

# CloakWire

**适用于 Windows、macOS 和 Android 的开源 VPN 客户端，内置 sing-box 和 Xray 双内核。**

[![最新版本](https://img.shields.io/github/v/release/markwhite7881-cpu/cloakwire?style=flat-square&color=10b981&label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC)](https://github.com/markwhite7881-cpu/cloakwire/releases/latest) [![下载量](https://img.shields.io/github/downloads/markwhite7881-cpu/cloakwire/total?style=flat-square&color=3882c8&label=%E4%B8%8B%E8%BD%BD%E9%87%8F)](https://github.com/markwhite7881-cpu/cloakwire/releases) [![许可证](https://img.shields.io/github/license/markwhite7881-cpu/cloakwire?style=flat-square&color=64748b&label=%E8%AE%B8%E5%8F%AF%E8%AF%81)](LICENSE)

[English](README.md) · [Русский](README.ru.md) · **简体中文**

<p align="center">
<a href="screenshots/zh-CN/hero-showcase.png">
<picture>
  <source media="(max-width: 600px)" srcset="screenshots/zh-CN/01-home.png" />
  <img src="screenshots/zh-CN/hero-showcase.png" alt="CloakWire 1.6.0 的 Atlas 首页，显示连接位置、最近使用的节点、实时流量和应用路由" width="100%" />
</picture>
</a>
</p>

</div>

## 下载 CloakWire 1.6.0

| 平台 | 下载 |
| --- | --- |
| **Windows** · x64 (Intel / AMD) | [EXE](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64-setup.exe) · [MSI](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64_en-US.msi) |
| **macOS** · Apple Silicon (arm64) | [DMG](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_aarch64.dmg) · [ZIP](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_aarch64.app.zip) |
| **macOS** · Intel (x86_64) | [DMG](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64.dmg) · [ZIP](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64.app.zip) |
| **Android 7.0+** · arm64-v8a | [APK](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_arm64-v8a.apk) |

[全部安装包及签名](https://github.com/markwhite7881-cpu/cloakwire/releases/tag/v1.6.0) · [SHA-256](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/SHA256SUMS.txt) · [更新日志](CHANGELOG.md)

## 1.6.0 版本亮点

- 桌面版和 Android 版更新了 Atlas 布局和过渡动画。打开节点选择器，即可按节点名称、国家或地区、两位字母代码或订阅名称搜索。
- 内核升级至 [sing-box-lx 1.14.12-lx.63](scripts/sing-box-core-assets.json) 和 [Xray 26.12.22](scripts/xray-core-assets.json)。改进了节点检测，提高了导入 Clash/Mihomo YAML 订阅、Shadowsocks 链接和 XHTTP 配置时的兼容性。

<details>
<summary><strong>查看 CloakWire 1.6.0 的六张界面截图</strong></summary>

桌面版和 Android 版截图使用示例节点和模拟流量数据。点击图片可查看原图。

<p align="center">
  <a href="screenshots/zh-CN/01-home.png"><img src="screenshots/zh-CN/01-home.png" alt="桌面版已连接东京节点，显示最近使用的节点、实时流量和应用路由" width="380" /></a>
  <a href="screenshots/zh-CN/02-servers.png"><img src="screenshots/zh-CN/02-servers.png" alt="订阅列表和四个手动添加的节点" width="380" /></a>
</p>

<p align="center">
  <a href="screenshots/zh-CN/03-config.png"><img src="screenshots/zh-CN/03-config.png" alt="浅色主题下的语言、主题强调色和隧道模式设置" width="380" /></a>
  <a href="screenshots/zh-CN/04-routing.png"><img src="screenshots/zh-CN/04-routing.png" alt="仅 Firefox 和 Telegram 通过 VPN 连接" width="380" /></a>
</p>

<p align="center">
  <a href="screenshots/zh-CN/05-android.png"><img src="screenshots/zh-CN/05-android.png" alt="Android 版已连接赫尔辛基节点，显示连接时长和流量图" width="255" /></a>
  <a href="screenshots/zh-CN/06-search.png"><img src="screenshots/zh-CN/06-search.png" alt="在 Android 上输入 JP，同时搜索自定义节点和订阅中的日本节点" width="255" /></a>
</p>

</details>

## 首次连接

请先准备自己的服务器或服务商提供的订阅。CloakWire 本身不提供 VPN 节点。

1. 下载并安装适用于设备的版本。Mac 用户请根据处理器选择 Apple Silicon 或 Intel 版本。
2. 打开 **节点 → 添加**，粘贴节点链接或订阅地址。CloakWire 会自动识别格式。
3. 在 **首页** 打开节点选择器，选中节点并点击 **连接**。要查找日本节点，可在搜索框中输入 `JP`。
4. 首次连接时，系统可能会请求创建 VPN 连接的权限。在 macOS 上使用 TUN 模式时，可能需要管理员授权。

## 连接与路由

- **首页** 显示最近使用的三个节点、延迟、连接时长和流量。可以在流量图旁启动测速，也可以在完整列表中单独检测节点。
- **Windows 和 macOS** 支持 TUN、系统代理和两者同时启用。可以通过系统托盘图标连接或断开 VPN。要按应用分流，请使用 **sing-box** 并选择 **TUN** 或 **两者**。桌面版 Xray 不支持按进程分流。
- **Android** 使用系统 VPN 服务。在“路由”中，可以让所有应用、仅所选应用或除所选应用以外的应用通过 VPN。支持从剪贴板导入链接，也可以通过桌面小组件查看连接状态。
- **路由规则** 支持按域名和 IP 地址分流。桌面版提供 Bypass RU 等 GeoIP 预设规则。服务商配置中的规则也可能影响最终路由。
- **设置** 中可启用 VPN 自动恢复，在简体中文、英语和俄语之间切换界面语言，选择跟随系统、浅色、深色或 OLED 主题，并从 11 种强调色中选择一种。

### 配置与分享链接

| 协议 | 链接格式 | 兼容内核 |
| --- | --- | --- |
| VLESS | `vless://` | sing-box / Xray |
| VMess | `vmess://` | sing-box / Xray |
| Trojan | `trojan://` | sing-box / Xray |
| Shadowsocks | `ss://` · `shadowsocks://` | sing-box / Xray |
| Hysteria 2 | `hy2://` · `hysteria2://` | sing-box |
| TUIC | `tuic://` | sing-box |

CloakWire 支持纯文本或 Base64 编码的节点列表、兼容的 Clash/Mihomo YAML 订阅，以及 sing-box 和 Xray 的完整 JSON 配置。VLESS 搭配 REALITY、XHTTP 和 HTTPUpgrade 等功能的可用性取决于内核及具体配置。切换连接前，CloakWire 会先校验完整配置。如果校验失败，错误卡片会显示原因和处理建议。

## 隐私与更新

- CloakWire 将配置和设置保存在本地，不内置用户行为分析工具，也不会自动上传崩溃报告。
- 请求订阅时，客户端会通过 `X-HWID` 请求头向服务商发送设备标识符。默认情况下，每次安装都会生成一个独立的 UUID。
- 如果无法判断节点所在的国家或地区，CloakWire 可能会通过 HTTP 将节点的 IPv4 地址发送至 `ip-api.com` 查询。DNS 解析方式取决于本地设置和服务商配置。

### 校验下载文件

内置更新程序会验证 Minisign 签名。每个安装包都有对应的 `.sig` 文件。Android APK 使用正式发布证书签名。Windows 安装包没有 Authenticode 签名。macOS 版本使用 ad hoc 签名，未经 Apple 公证。

手动下载时，请将文件的 SHA-256 哈希值与 [SHA256SUMS.txt](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/SHA256SUMS.txt) 中对应的条目进行比对。在 Windows 上，可在 EXE 安装包所在目录打开 PowerShell，运行以下命令。

```powershell
(Get-FileHash .\Cloakwire_1.6.0_x64-setup.exe -Algorithm SHA256).Hash.ToLowerInvariant()
```

## 从源码构建

界面使用 React 和 TypeScript 开发。安装 Node.js 24 和 npm 后，运行以下命令测试并构建前端。

```sh
git clone https://github.com/markwhite7881-cpu/cloakwire.git
cd cloakwire
npm ci
npm test
npm run build
```

<details>
<summary><strong>使用 Rust 和 Tauri 构建原生应用</strong></summary>

发布版本使用 Rust 1.96.0。本地构建前，请检查 [Cargo 配置](src-tauri/.cargo/config.toml)，根据本机环境调整路径。

- [Windows](.github/workflows/release-windows.yml) 需要 Visual Studio C++ 生成工具、WebView2 和 x64 版 `wintun.dll`。请将 DLL 放在 `src-tauri/binaries` 目录中。
- [macOS](.github/workflows/release-macos.yml) 需要 Xcode 命令行工具和对应的 Rust 编译目标 `aarch64-apple-darwin` 或 `x86_64-apple-darwin`。使用工作流中的打包配置排除 Windows DLL。
- [Android](.github/workflows/release-android.yml) 使用 JDK 17、SDK 36、NDK `28.0.13004108` 和 `aarch64-linux-android` 编译目标。工作流会准备 libbox、Xray、HEV 隧道库以及 GeoIP 和 GeoSite 数据库。

[内核准备脚本](scripts/prepare_core.py) 会下载并校验目标平台的二进制文件。以 Windows x64 为例，请依次执行以下两条命令。

```sh
python scripts/prepare_core.py --engine sing-box --target x86_64-pc-windows-msvc
python scripts/prepare_core.py --engine xray --target x86_64-pc-windows-msvc
```

准备好依赖后，运行 `npm run tauri:dev` 启动桌面开发环境，运行 `npm run tauri:build` 打包应用。在 macOS 上，请使用工作流中指定的编译目标和打包配置。

</details>

### 通过 GitHub Actions 发布

[发布工作流](.github/workflows/release.yml) 使用 `main` 分支的代码。设置 `scope=all` 可构建所有平台的版本。默认的 `mode=rehearsal` 会检查构建和签名流程，且不会公开发布。准备新版本时，先运行 `npm run release:version -- set X.Y.Z`，更新 [CHANGELOG.md](CHANGELOG.md)，再运行 `npm run release:check`。将更改合入 `main` 后，选择 `mode=publish` 并填写准确的版本号。签名和本地构建步骤见[俄文发布指南](docs/RELEASE_WORKFLOW.md)。

## 许可证

CloakWire 源码采用 [MIT 许可证](LICENSE)。随附的内核和第三方库分别遵循各自的许可证。
