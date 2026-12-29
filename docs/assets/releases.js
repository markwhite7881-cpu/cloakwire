// Keep the last known complete set when GitHub is offline, rate limited or
// serving a newer release for just one platform.
export const repo = 'https://github.com/markwhite7881-cpu/cloakwire'
export const baseline = '1.6.0'
export const platforms = {
  windows: { title: 'Windows', arch: 'x64 · Intel / AMD', logo: 'windows', files: { EXE: 'x64-setup.exe', MSI: 'x64_en-US.msi' } },
  apple: { title: 'macOS', arch: 'Apple Silicon · arm64', logo: 'apple', files: { DMG: 'aarch64.dmg', ZIP: 'aarch64.app.zip' } },
  intel: { title: 'macOS', arch: 'Intel · x86_64', logo: 'apple', files: { DMG: 'x64.dmg', ZIP: 'x64.app.zip' } },
  android: { title: 'Android', arch: '7.0+ · arm64-v8a', logo: 'android', files: { APK: 'arm64-v8a.apk' } },
}

export function linksFor(platform, version) {
  const root = repo + '/releases/download/v' + version + '/'
  const packages = Object.entries(platforms[platform].files).map(([label, suffix]) =>
    [label, root + 'Cloakwire_' + version + '_' + suffix])
  return { packages, checksum: root + 'SHA256SUMS.txt', notes: repo + '/releases/tag/v' + version }
}

function newer(a, b) {
  const left = a.split('.'), right = b.split('.')
  for (let i = 0; i < 3; i++) {
    if (Number(left[i]) !== Number(right[i])) return Number(left[i]) > Number(right[i])
  }
  return false
}

export function releaseVersions(releases) {
  const versions = Object.fromEntries(Object.keys(platforms).map(id => [id, baseline]))
  let latest = baseline
  if (!Array.isArray(releases)) return { versions, latest }
  for (const release of releases) {
    if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) continue
    const match = /^v(\d{1,8}\.\d{1,8}\.\d{1,8})$/.exec(release.tag_name)
    if (!match) continue
    const version = match[1]
    if (!newer(version, baseline)) continue
    const names = new Set(release.assets.filter(a => a?.state === 'uploaded' && a.size > 0).map(a => a.name))
    if (!names.has('SHA256SUMS.txt')) continue
    for (const [id, platform] of Object.entries(platforms)) {
      if (!newer(version, versions[id])) continue
      const complete = Object.values(platform.files).every(suffix => {
        const name = 'Cloakwire_' + version + '_' + suffix
        return names.has(name) && names.has(name + '.sig')
      })
      if (!complete) continue
      versions[id] = version
      if (newer(version, latest)) latest = version
    }
  }
  return { versions, latest }
}

export function device(ua) {
  // iPadOS may report Macintosh. A Mac user chooses the chip explicitly.
  if (/Android/i.test(ua)) return 'android'
  if (/Windows NT/i.test(ua)) return 'windows'
  if (/Macintosh/i.test(ua) && !/Mobile/i.test(ua)) return 'mac'
  return null
}
