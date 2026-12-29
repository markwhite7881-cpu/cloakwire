// Offline smoke tests. Run after node website/build.mjs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { baseline, device, linksFor, platforms, releaseVersions } from '../docs/assets/releases.js'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const ids = Object.keys(platforms)
const defaults = Object.fromEntries(ids.map(id => [id, baseline]))
const major = Number(baseline.split('.')[0]) + 1
const v1 = major + '.9.0', v2 = major + '.10.0'
const asset = name => ({ name, state: 'uploaded', size: 1024 })
function release(version, targets) {
  const assets = [asset('SHA256SUMS.txt')]
  for (const id of targets) {
    for (const suffix of Object.values(platforms[id].files)) {
      const name = 'Cloakwire_' + version + '_' + suffix
      assets.push(asset(name), asset(name + '.sig'))
    }
  }
  return { tag_name: 'v' + version, assets }
}

const all = release(v1, ids)
const windows = release(v2, ['windows'])
const expected = { versions: { windows: v2, apple: v1, intel: v1, android: v1 }, latest: v2 }
assert.deepEqual(releaseVersions([windows, all]), expected)
assert.deepEqual(releaseVersions([all, windows]), expected)
const partial = release(v2, ['apple', 'android'])
partial.assets.at(-1).size = 0
assert.deepEqual(releaseVersions([partial]).versions, { ...defaults, apple: v2 })
const invalid = [
  null, { ...all, draft: true }, { ...all, prerelease: true },
  { ...all, tag_name: 'v' + v1 + '-beta' }, { ...all, assets: all.assets.slice(1) },
  { ...windows, assets: windows.assets.slice(0, -1) },
  { ...windows, assets: windows.assets.map(a => ({ ...a, state: 'new' })) },
]
for (const data of [undefined, { message: 'API rate limit exceeded' }, [], invalid]) {
  assert.deepEqual(releaseVersions(data), { versions: defaults, latest: baseline })
}
assert.equal(device('Windows NT 10.0'), 'windows')
assert.equal(device('Macintosh; Intel Mac OS X'), 'mac')
assert.equal(device('Macintosh; Mobile/15E148'), null)
assert.equal(device('Android 14'), 'android')
assert.equal(device('X11; Linux x86_64'), null)

for (const [lang, file] of Object.entries({ en: 'index.html', ru: 'ru.html', 'zh-CN': 'zh-CN.html' })) {
  const html = fs.readFileSync('docs/' + file, 'utf8')
  assert.ok(html.includes('<html lang="' + lang + '">'))
  assert.doesNotMatch(html, /{{|\/latest\/download\//)
  const anchors = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
  assert.equal(new Set(anchors).size, anchors.length, file + ' has duplicate IDs')
  for (const [, link] of html.matchAll(/ (?:src|href)="([^"]+)"/g)) {
    if (link.startsWith('https://')) continue
    if (link.startsWith('#')) assert.ok(anchors.includes(link.slice(1)), link)
    else assert.ok(fs.existsSync('docs/' + link), link)
  }
  for (const id of ids) {
    const { packages, notes, checksum } = linksFor(id, baseline)
    for (const link of [notes, checksum, ...packages.map(([, url]) => url)]) {
      assert.ok(html.includes('href="' + link + '"'), file + ' missing ' + link)
    }
  }
  const dir = 'screenshots/' + (lang === 'en' ? '' : lang + '/')
  const images = new Set([...html.matchAll(/<img [^>]*src="(screenshots\/[^"]+)"/g)].map(m => m[1]))
  assert.equal(images.size, 6)
  images.add(dir + 'hero-showcase.png')
  for (const image of images) {
    assert.ok(image.startsWith(dir) && html.includes(image), image)
    assert.ok(fs.readFileSync(image).equals(fs.readFileSync('docs/' + image)), 'Outdated ' + image)
  }
}
console.log('Passed release selection, platform detection, local links and screenshots for all three languages.')
