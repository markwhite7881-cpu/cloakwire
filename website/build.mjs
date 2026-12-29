// From the project root, run npm ci and node website/build.mjs.
// Only docs/ is served by GitHub Pages. The desktop and Android builds
// do not depend on this script. See website/README.md for the file layout.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as lucide from 'lucide-react'
import { geoGraticule, geoOrthographic, geoPath } from 'd3-geo'
import { mesh, merge } from 'topojson-client'
import { en, ru, zh } from './copy.mjs'
import { platforms, repo, baseline, linksFor } from '../docs/assets/releases.js'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const read = path => fs.readFileSync(path, 'utf8').replaceAll('\r\n', '\n').replace(/[ \t]+$/gm,'').trim()
const write = (name, text) => fs.writeFileSync('docs/' + name, text.trimEnd() + '\n')
const copy = (from, to) => fs.copyFileSync(from, 'docs/' + to)
const json = path => JSON.parse(read(path))
const site = 'https://markwhite7881-cpu.github.io/cloakwire/'
const files = { en: 'index.html', ru: 'ru.html', 'zh-CN': 'zh-CN.html' }
const languages = { en, ru, 'zh-CN': zh }
const address = l => site + (l === 'en' ? '' : files[l])
const pictures = ['01-home', '02-servers', '04-routing', '03-config', '05-android', '06-search']
const template = read('website/index.html')
const icon = key => `<svg class="i" aria-hidden="true"><use href="#i-${key}"/></svg>`
const art = json('website/brands.json')
const symbols = []
for (const key of ['globe','chevron-down','chevron-left','chevron-right','menu','x','arrow-up-right','arrow-down','download','maximize-2','plus','activity','server','route','palette','smartphone']) {
  const name = key.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join('')
  art[key] = renderToStaticMarkup(createElement(lucide[name])).replace(/^<svg[^>]*>|<\/svg>$/g,'')
}
for (const [name, body] of Object.entries(art)) {
  symbols.push(`<symbol id="i-${name}" viewBox="0 0 24 24">${body}</symbol>`)
}

function renderPage(lang, c) {
  const path = 'screenshots/' + (lang === 'en' ? '' : lang + '/')
  const shot = n => path + pictures[n] + '.png'
  fs.mkdirSync('docs/' + path, {recursive:true})
  for (let n=0; n<pictures.length; n++) copy(shot(n), shot(n))
  copy(path + 'hero-showcase.png', path + 'hero-showcase.png')
  const join = (array, map) => array.map(map).join('\n')
  const tabs = ['activity','server','route','palette','smartphone']
  const zoom = (n, alt) => `<a class="shot" href="${shot(n)}" aria-label="${c.zoom} · ${alt}">
              <img loading="lazy" decoding="async" src="${shot(n)}" alt="${alt}">
              <span>${icon('maximize-2')}</span></a>`
  const data = {
    ...c, lang, repo, url:address(lang), social:site + path + 'hero-showcase.png',
    version:baseline, release:repo + '/releases/tag/v' + baseline, firstCity:c.cities[0],
    readme:repo + '/blob/main/README' + (lang === 'en' ? '' : '.' + lang) + '.md',
    alternate:join(Object.keys(files), l=>`<link rel="alternate" hreflang="${l}" href="${address(l)}">`),
    languages:join(Object.entries(files), ([l,href]) =>
      `<a href="${href}" hreflang="${l}" lang="${l}"${lang === l ? ' aria-current="page"' : ''}>${languages[l].name}</a>`),
    symbols:symbols.join('\n'), cities:JSON.stringify(c.cities),
    tabs:join(c.topics, ([title, text], i) =>
      `<a href="${shot(i)}" id="topic-${i}" class="topic">
              ${icon(tabs[i])}<span>${title}</span><p>${text}</p></a>`),
    views:join(c.topics, ([, , alt, second], i) =>
      `<div class="view${second ? ' phones' : ''}" id="view-${i}"${i ? ' hidden' : ''}>
            ${zoom(i, alt)}${second ? zoom(5, second) : ''}
          </div>`),
    builds:join(Object.entries(platforms), ([id, {title, arch, logo}]) => {
      const links = linksFor(id, baseline)
      return `<div class="build" id="${id}" data-platform="${id}">
          <div class="os">${icon(logo)}<div><h3>${title}</h3><span>${arch}</span></div></div>
          <div class="verification">
            <a href="${links.notes}" data-notes aria-label="${title} ${arch} · ${c.notes}">v${baseline}</a>
            <a href="${links.checksum}" data-sum aria-label="${title} ${arch} · ${c.checksum}">SHA-256</a>
          </div>
          <div class="packages">${join(links.packages, ([name,href])=>
            `<a data-package="${name}" aria-label="${c.format} · ${title} ${arch} · ${name}" href="${href}">${icon('download')}${name}</a>`)}
          </div>
        </div>`
    }),
    choices:join(c.choices, ([title,text])=>`<div><dt>${title}</dt><dd>${text}</dd></div>`),
    answers:join(c.answers, ([question,answer,id])=>
      `<details${id ? ' id="'+id+'"' : ''}><summary>${question}${icon('plus')}</summary><p>${answer}</p></details>`),
  }
  const html = template.replace(/{{([\w:-]+)}}/g, (_,key)=>{
    if (key.startsWith('icon:')) return icon(key.slice(5))
    if (typeof data[key] !== 'string') throw new Error('Unknown page key ' + key)
    return data[key]
  })
  write(files[lang], '<!-- Generated by website/build.mjs from website/index.html and website/copy.mjs -->\n' + html)
}
for(const [lang,copy] of Object.entries(languages)) renderPage(lang,copy)

const root = 'src/components/atlas/'
const source = json(root + 'world-110m.json')
const features = source.objects.features
const projection = geoOrthographic().scale(199).translate([200,200]).rotate([-24.94,-45])
const path = geoPath(projection)
const map = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <circle cx="200" cy="200" r="199" fill="#334962"/>
  <path d="${path(merge(source,features.geometries))}" fill="#a9bbcf"/>
  <path d="${path(mesh(source,features,(a,b)=>a!==b))}" fill="none" stroke="#435870" stroke-width=".6"/>
  <path d="${path(geoGraticule().step([20,20])())}" fill="none" stroke="#effaff" stroke-opacity=".3" stroke-width=".6"/>
</svg>`
write('assets/earth.svg',map)

// Server-render the real Atlas hood once. Keep React out of the public page.
const component = await build({
  stdin:{contents:`import { renderToStaticMarkup } from "react-dom/server.browser"; import { GlobeHood } from "./${root}GlobeHood.tsx";
    export default renderToStaticMarkup(<GlobeHood running statusKnown />)`,resolveDir:process.cwd(),loader:'tsx'},
  platform:'browser', define:{'process.env.NODE_ENV':'"production"'}, format:'esm',jsx:'automatic',bundle:true,write:false,
})
const moduleURL = 'data:text/javascript;base64,' + Buffer.from(component.outputFiles[0].contents).toString('base64')
const {default: hood} = await import(moduleURL)
const svgs = [...hood.matchAll(/<svg [\s\S]*?<\/svg>/g)]
if(svgs.length!==2) throw new Error('Atlas hood SVG layers have changed')
for(const [i, layer] of svgs.entries()) {
  const svg = layer[0].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace('opacity="0"', 'opacity="1"')
    .replace(/<g class="atlas-seam-sparks".*?<\/g>/s, '')
  write(i ? 'assets/hood.svg' : 'assets/lining.svg',svg)
}
for (const code of ['fi','jp','au','ca','gb']) copy('node_modules/circle-flags/flags/' + code + '.svg','assets/'+code+'.svg')
await build({entryPoints:['website/globe.js'],format:'esm',target:'es2020',bundle:true,minify:true,
  outfile:'docs/assets/atlas.js',banner:{js:'// Generated from website/globe.js by website/build.mjs. See NOTICE.txt for credits.'}})
const packages = ['circle-flags','lucide-react','topojson-client','d3-geo','d3-array','internmap']
const licenses = packages.map(name => {
  const file = name === 'circle-flags' ? 'LICENSE.md' : 'LICENSE'
  return name + '\n' + read('node_modules/' + name + '/' + file)
})
write('assets/NOTICE.txt',['CloakWire · https://github.com/markwhite7881-cpu/cloakwire', read('LICENSE'),
  'Manrope · https://fontsource.org/fonts/manrope\n' + read('docs/assets/Manrope-OFL.txt'), 'Atlas map\n'+read(root+'ATLAS-LICENSE'), ...licenses].join('\n\n'))
