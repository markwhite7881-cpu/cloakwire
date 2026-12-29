<div align="center">

<img src="src-tauri/icons/icon.png" alt="CloakWire" width="84" />

# CloakWire

**VPN-клиент с открытым исходным кодом для Windows, macOS и Android на базе sing-box и Xray.**

[![Релиз](https://img.shields.io/github/v/release/markwhite7881-cpu/cloakwire?style=flat-square&color=10b981&label=%D0%A0%D0%B5%D0%BB%D0%B8%D0%B7)](https://github.com/markwhite7881-cpu/cloakwire/releases/latest) [![Загрузки](https://img.shields.io/github/downloads/markwhite7881-cpu/cloakwire/total?style=flat-square&color=3882c8&label=%D0%97%D0%B0%D0%B3%D1%80%D1%83%D0%B7%D0%BA%D0%B8)](https://github.com/markwhite7881-cpu/cloakwire/releases) [![Лицензия](https://img.shields.io/github/license/markwhite7881-cpu/cloakwire?style=flat-square&color=64748b&label=%D0%9B%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F)](LICENSE)

[English](README.md) · **Русский** · [简体中文](README.zh-CN.md)

<p align="center">
<a href="screenshots/ru/hero-showcase.png">
<picture>
  <source media="(max-width: 600px)" srcset="screenshots/ru/01-home.png" />
  <img src="screenshots/ru/hero-showcase.png" alt="Главный экран CloakWire 1.6.0 с глобусом, недавними серверами, графиком трафика и сводкой маршрутизации" width="100%" />
</picture>
</a>
</p>

</div>

## Скачать CloakWire 1.6.0

| Платформа | Скачать |
| --- | --- |
| **Windows** · x64 (Intel / AMD) | [EXE](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64-setup.exe) · [MSI](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64_en-US.msi) |
| **macOS** · Apple Silicon (arm64) | [DMG](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_aarch64.dmg) · [ZIP](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_aarch64.app.zip) |
| **macOS** · Intel (x86_64) | [DMG](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64.dmg) · [ZIP](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_x64.app.zip) |
| **Android 7.0+** · arm64-v8a | [APK](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/Cloakwire_1.6.0_arm64-v8a.apk) |

[Все файлы и подписи](https://github.com/markwhite7881-cpu/cloakwire/releases/tag/v1.6.0) · [SHA-256](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/SHA256SUMS.txt) · [История изменений](CHANGELOG.md)

## Что нового в 1.6.0

- Обновили интерфейс Atlas и анимации переходов на компьютере и Android. В меню выбора сервера теперь можно искать по названию сервера, стране, её двухбуквенному коду или названию подписки.
- Обновили ядра до [sing-box-lx 1.14.12-lx.63](scripts/sing-box-core-assets.json) и [Xray 26.12.22](scripts/xray-core-assets.json). Улучшили проверку серверов и импорт подписок Clash/Mihomo в формате YAML, ссылок Shadowsocks и конфигураций XHTTP.

<details>
<summary><strong>Посмотреть шесть скриншотов CloakWire 1.6.0</strong></summary>

На снимках для компьютера и Android показаны тестовые серверы и смоделированный трафик. Нажмите на снимок, чтобы открыть его в полном размере.

<p align="center">
  <a href="screenshots/ru/01-home.png"><img src="screenshots/ru/01-home.png" alt="Подключение к Токио, последние серверы, трафик и маршрутизация на компьютере" width="380" /></a>
  <a href="screenshots/ru/02-servers.png"><img src="screenshots/ru/02-servers.png" alt="Подписка и четыре сервера, добавленных вручную" width="380" /></a>
</p>

<p align="center">
  <a href="screenshots/ru/03-config.png"><img src="screenshots/ru/03-config.png" alt="Светлая тема, язык, цветовой акцент и режим подключения" width="380" /></a>
  <a href="screenshots/ru/04-routing.png"><img src="screenshots/ru/04-routing.png" alt="Режим «Только выбранные» для Firefox и Telegram" width="380" /></a>
</p>

<p align="center">
  <a href="screenshots/ru/05-android.png"><img src="screenshots/ru/05-android.png" alt="Подключение к Хельсинки на Android с таймером и графиком трафика" width="255" /></a>
  <a href="screenshots/ru/06-search.png"><img src="screenshots/ru/06-search.png" alt="Поиск по коду JP среди пользовательских серверов и серверов подписки на Android" width="255" /></a>
</p>

</details>

## Первое подключение

Для работы CloakWire понадобится ссылка на собственный сервер или подписка провайдера. Приложение не предоставляет VPN-серверы.

1. Установите сборку для своего устройства. На Mac выберите вариант для Apple Silicon или Intel в зависимости от процессора.
2. Откройте **«Серверы» → «Добавить»** и вставьте ссылку на сервер или подписку. CloakWire сам определит формат.
3. На вкладке **«Главная»** откройте список серверов, выберите локацию и нажмите **«Подключить»**. Для быстрого поиска можно ввести код страны, например `JP` для Японии.
4. При первом подключении система может запросить разрешение на создание VPN. В режиме TUN на macOS могут понадобиться права администратора.

## Подключение и маршрутизация

- **На главной** видны три последних сервера, задержка, время сеанса и трафик. Рядом с графиком можно запустить тест скорости, а в общем списке — проверить отдельный сервер.
- **На Windows и macOS** доступны TUN, системный прокси и режим «Оба». Управлять подключением можно из системного трея. Для маршрутизации по приложениям используйте **sing-box** в режиме **TUN** или **«Оба»**. В настольной версии Xray правила по процессам недоступны.
- **На Android** подключением управляет системная служба VPN. В разделе «Маршрутизация» можно направить через VPN все приложения, только выбранные или все, кроме выбранных. Ссылки можно импортировать из буфера обмена, а состояние подключения видно на виджете рабочего стола.
- **В правилах маршрутизации** можно указать домены и IP-адреса. На компьютере есть готовые правила GeoIP, включая Bypass RU. На итоговый маршрут также могут влиять правила из профиля провайдера.
- **В настройках** можно включить автовосстановление VPN и выбрать язык интерфейса. Поддерживаются русский, английский и упрощённый китайский. Доступны системная, светлая, тёмная и OLED-темы, а также 11 цветовых акцентов.

### Профили и ссылки

| Протокол | Формат ссылки | Совместимые ядра |
| --- | --- | --- |
| VLESS | `vless://` | sing-box / Xray |
| VMess | `vmess://` | sing-box / Xray |
| Trojan | `trojan://` | sing-box / Xray |
| Shadowsocks | `ss://` · `shadowsocks://` | sing-box / Xray |
| Hysteria 2 | `hy2://` · `hysteria2://` | sing-box |
| TUIC | `tuic://` | sing-box |

CloakWire принимает списки ссылок в виде текста или Base64, совместимые подписки Clash/Mihomo в формате YAML и готовые JSON-профили sing-box и Xray. Поддержка VLESS с REALITY, XHTTP и HTTPUpgrade зависит от ядра и параметров профиля. Перед сменой подключения CloakWire проверяет готовый профиль. Если проверка не пройдёт, в карточке ошибки появятся причина и подсказка.

## Конфиденциальность и обновления

- CloakWire хранит настройки и профили на устройстве. В приложении нет встроенной аналитики и автоматической отправки отчётов о сбоях.
- При запросе подписки провайдер получает идентификатор устройства в заголовке `X-HWID`. По умолчанию CloakWire создаёт отдельный UUID для каждой установки.
- Если страну сервера определить не удалось, CloakWire может отправить его IPv4-адрес сервису `ip-api.com` по HTTP. Работа DNS зависит от настроек и профиля провайдера.

### Как проверить скачанный файл

Встроенный механизм обновления проверяет подписи Minisign. Для каждого пакета опубликован файл `.sig`. APK подписан релизным сертификатом Android. Установщики Windows распространяются без подписи Authenticode. В сборках macOS используется подпись ad hoc без нотариального заверения Apple.

Если вы скачали файл вручную, сравните его SHA-256 со строкой для этого файла в [SHA256SUMS.txt](https://github.com/markwhite7881-cpu/cloakwire/releases/download/v1.6.0/SHA256SUMS.txt). Для проверки EXE откройте PowerShell в папке с установщиком и выполните команду.

```powershell
(Get-FileHash .\Cloakwire_1.6.0_x64-setup.exe -Algorithm SHA256).Hash.ToLowerInvariant()
```

## Сборка из исходников

Интерфейс написан на React и TypeScript. Чтобы запустить тесты и собрать интерфейс, установите Node.js 24 и npm, затем выполните команды ниже.

```sh
git clone https://github.com/markwhite7881-cpu/cloakwire.git
cd cloakwire
npm ci
npm test
npm run build
```

<details>
<summary><strong>Сборка приложений с Rust и Tauri</strong></summary>

Для релизных сборок используется Rust 1.96.0. Перед локальной сборкой проверьте пути в [настройках Cargo](src-tauri/.cargo/config.toml) и при необходимости замените их на свои.

- Для [Windows](.github/workflows/release-windows.yml) нужны Visual Studio C++ Build Tools, WebView2 и файл `wintun.dll` для x64 в папке `src-tauri/binaries`.
- Для [macOS](.github/workflows/release-macos.yml) установите Xcode Command Line Tools и добавьте в Rust целевую платформу `aarch64-apple-darwin` или `x86_64-apple-darwin`. Используйте конфигурацию из сценария сборки, чтобы исключить DLL для Windows.
- Для [Android](.github/workflows/release-android.yml) используются JDK 17, SDK 36, NDK `28.0.13004108` и целевая платформа `aarch64-linux-android`. Сценарий готовит libbox, Xray, библиотеку туннеля HEV и базы GeoIP и GeoSite.

[Скрипт подготовки ядер](scripts/prepare_core.py) скачивает и проверяет файлы для нужной платформы. Для Windows x64 выполните обе команды.

```sh
python scripts/prepare_core.py --engine sing-box --target x86_64-pc-windows-msvc
python scripts/prepare_core.py --engine xray --target x86_64-pc-windows-msvc
```

После подготовки зависимостей используйте `npm run tauri:dev` для запуска настольной версии в режиме разработки и `npm run tauri:build` для сборки. На macOS передайте целевую платформу и конфигурацию из сценария сборки.

</details>

### Выпуск через GitHub Actions

[Сценарий релиза](.github/workflows/release.yml) собирает все платформы из ветки `main` при `scope=all`. Режим по умолчанию `mode=rehearsal` проверяет сборку и подпись без публикации. Для подготовки релиза выполните `npm run release:version -- set X.Y.Z`, обновите [CHANGELOG.md](CHANGELOG.md) и запустите `npm run release:check`. После отправки изменений в `main` выберите `mode=publish` и укажите точную версию. Настройка подписи и локальная сборка описаны в [руководстве по выпуску](docs/RELEASE_WORKFLOW.md).

## Лицензия

Исходный код CloakWire распространяется по [лицензии MIT](LICENSE). Для встроенных ядер и сторонних библиотек действуют их собственные лицензии.
