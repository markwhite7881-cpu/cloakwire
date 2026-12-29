import { device, linksFor, releaseVersions } from './releases.js'

const find = s => document.querySelector(s)
const all = s => [...document.querySelectorAll(s)]
const menu = find('#menu')
const languages = find('#languages')
const menuLinks = find('#sections')
menu.hidden = false

function setOpen(open) {
  menu.setAttribute('aria-expanded', String(open))
  if (open) languages.open = false
}
menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'))
languages.addEventListener('toggle', () => { if (languages.open) setOpen(false) })
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setOpen(false)
  if (!languages.contains(event.target)) languages.open = false
})
document.addEventListener('focusin', event => {
  if (!menu.contains(event.target) && !menuLinks.contains(event.target)) setOpen(false)
  if (!languages.contains(event.target)) languages.open = false
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (languages.open) {
      languages.open = false
      languages.querySelector('summary').focus()
    }
    if (menu.getAttribute('aria-expanded') === 'true') {
      setOpen(false)
      menu.focus()
    }
  } else if (e.key === 'Tab' && !e.shiftKey && e.target === menu && menu.getAttribute('aria-expanded') === 'true') {
    e.preventDefault()
    menuLinks.querySelector('a').focus()
  }
})
function anchorChanged() {
  for (const link of languages.querySelectorAll('a')) link.hash = location.hash
  if (location.hash === '#checks') find('#checks').open = true
}
window.addEventListener('hashchange', anchorChanged)
find('a[href="#checks"]').addEventListener('click', () => { find('#checks').open = true })
anchorChanged()

// Follow the browser's platform hint without guessing which Mac chip it uses.
const platform = device(navigator.userAgent)
const primary = find('#download')
const secondary = find('#other')
const setIcon = (button, id) => button.querySelector('use').setAttribute('href','#i-' + id)
if (platform) {
  const key = platform === 'windows' ? 'win' : platform
  primary.querySelector('span').textContent = primary.dataset[key]
  setIcon(primary, platform === 'mac' ? 'apple' : platform)
  if (platform === 'mac') primary.href = '#apple'
  secondary.href = '#downloads'
  secondary.querySelector('span').textContent = secondary.dataset.other
}

function applyReleases(data) {
  const { versions, latest } = releaseVersions(data)
  find('[data-version]').textContent = 'v' + latest
  find('[data-release]').href = linksFor('windows',latest).notes
  for (const row of all('[data-platform]')) {
    const id = row.dataset.platform
    const version = versions[id]
    const files = linksFor(id,version)
    const notes = row.querySelector('[data-notes]')
    notes.textContent = 'v' + version
    notes.href = files.notes
    row.querySelector('[data-sum]').href = files.checksum
    for (const [label,href] of files.packages) {
      row.querySelector('[data-package="' + label + '"]').href = href
    }
    if (id === platform) primary.href = files.packages[0][1]
  }
}
applyReleases([])
async function refreshReleases() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const result = await fetch('https://api.github.com/repos/markwhite7881-cpu/cloakwire/releases?per_page=15', {
      signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
    })
    if (result.ok) applyReleases(await result.json())
  } catch {
    // The versioned links in the document remain usable without API access.
  } finally {
    clearTimeout(timeout)
  }
}
refreshReleases()

// Keep the links to individual PNGs useful when scripting is disabled.
const list = find('.tabs')
const tabs = all('.topic')
const panels = all('.view')
const caption = document.createElement('p')
caption.className = 'caption'
list.after(caption)
list.setAttribute('role', 'tablist')
list.setAttribute('aria-labelledby', 'tour-title')
const compact = matchMedia('(max-width: 800px)')
function resizeList() {
  list.setAttribute('aria-orientation', compact.matches ? 'horizontal' : 'vertical')
}
resizeList()
compact.addEventListener('change',resizeList)

function selectTab(index,focus=false) {
  const active = tabs[index]
  tabs.forEach((tab,i)=>{
    tab.tabIndex = i === index ? 0 : -1
    tab.setAttribute('aria-selected',String(index === i))
    panels[i].hidden = index !== i
  })
  caption.textContent = active.querySelector('p').textContent
  if (focus) active.focus({preventScroll:true})
  if (compact.matches) {
    const offset = active.getBoundingClientRect().left - list.getBoundingClientRect().left
    list.scrollLeft += offset - (list.clientWidth - active.offsetWidth) / 2
  }
}
tabs.forEach((tab,i)=>{
  tab.setAttribute('role','tab')
  tab.setAttribute('aria-controls',panels[i].id)
  tab.setAttribute('aria-label',tab.querySelector('span').textContent)
  tab.setAttribute('aria-describedby','description-' + i)
  tab.querySelector('p').id = 'description-' + i
  panels[i].setAttribute('role','tabpanel')
  panels[i].setAttribute('aria-labelledby',tab.id)
  tab.addEventListener('click', e=>{
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    e.preventDefault()
    selectTab(i)
  })
  tab.addEventListener('keydown', e=>{
    const keys = {ArrowLeft:i-1, ArrowUp:i-1, ArrowRight:i+1, ArrowDown:i+1, Home:0, End:tabs.length-1, ' ':i}
    if (!Object.hasOwn(keys,e.key)) return
    e.preventDefault()
    selectTab((keys[e.key]+tabs.length)%tabs.length,true)
  })
})
selectTab(0)

const viewer = find('#viewer')
const full = find('#full')
const enlarge = find('.enlarge')
if (typeof viewer.showModal === 'function') {
  for (const link of all('.shot')) link.addEventListener('click', e=>{
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    e.preventDefault()
    full.alt = link.querySelector('img').alt
    full.src = link.href
    viewer.showModal()
  })
  viewer.addEventListener('click', e=>{
    if (e.target === viewer) viewer.close()
    if (enlarge.contains(e.target)) enlarge.setAttribute('aria-pressed', String(viewer.classList.toggle('expanded')))
  })
  viewer.addEventListener('close', ()=>{
    viewer.classList.remove('expanded')
    enlarge.setAttribute('aria-pressed','false')
    full.removeAttribute('src')
  })
}
