#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$ROOT"
version="$(node -p "require('./package.json').version")"

python3 scripts/prepare_core.py --engine sing-box --target aarch64-apple-darwin
python3 scripts/prepare_core.py --engine sing-box --target x86_64-apple-darwin
python3 scripts/prepare-xray-sidecar.py --target aarch64-apple-darwin
python3 scripts/prepare-xray-sidecar.py --target x86_64-apple-darwin
file src-tauri/binaries/xray-aarch64-apple-darwin
file src-tauri/binaries/xray-x86_64-apple-darwin
src-tauri/binaries/sing-box-aarch64-apple-darwin version
src-tauri/binaries/xray-aarch64-apple-darwin version

npm ci
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
CLOAKWIRE_TEST_MANIFEST=1 cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo check --manifest-path src-tauri/Cargo.toml --target x86_64-apple-darwin

mkdir -p dist-release
for target in aarch64-apple-darwin x86_64-apple-darwin; do
  NO_STRIP=true npm run tauri:build -- --target "$target" --bundles app
  if [ "$target" = "aarch64-apple-darwin" ]; then label="aarch64"; else label="x64"; fi
  app="$(find "src-tauri/target/$target/release/bundle/macos" -maxdepth 1 -type d -name '*.app' -print -quit)"
  test -n "$app"
  dmg="dist-release/Cloakwire_${version}_${label}.dmg"
  stage="$(mktemp -d)"
  ditto "$app" "$stage/Cloakwire.app"
  ln -s /Applications "$stage/Applications"
  rm -f "$dmg"
  hdiutil create -quiet -ov -volname "Cloakwire" -srcfolder "$stage" -format UDZO "$dmg"
  rm -rf "$stage"
  rm -f "dist-release/Cloakwire_${version}_${label}.app.zip"
  ditto -c -k --sequesterRsrc --keepParent "$app" "dist-release/Cloakwire_${version}_${label}.app.zip"
done
shasum -a 256 dist-release/Cloakwire_${version}_*.dmg dist-release/Cloakwire_${version}_*.app.zip > dist-release/SHA256SUMS-macos.txt
cat dist-release/SHA256SUMS-macos.txt
