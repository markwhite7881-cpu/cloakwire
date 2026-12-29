// An interactive preview only. No device coordinates or VPN API are used.
import { geoGraticule, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo'
import { merge, mesh } from 'topojson-client'
import world from '../src/components/atlas/world-110m.json'

const places = [
  ['fi', 24.94, 60.17], ['jp', 139.69, 35.68], ['au', 151.21, -33.87],
  ['ca', -79.38, 43.65], ['gb', -0.13, 51.51],
]
const atlas = document.querySelector('.atlas')
const canvas = atlas.querySelector('canvas')
const context = canvas.getContext('2d')
const names = JSON.parse(document.querySelector('#places').textContent)
const motion = matchMedia('(prefers-reduced-motion: reduce)')

function degree(value, directions) {
  const minutes = Math.round(Math.abs(value) * 60)
  return Math.floor(minutes/60) + '°' + String(minutes%60).padStart(2, '0')
    + '′ ' + directions[value < 0 ? 1 : 0]
}

function mount() {
  const label = atlas.querySelector('.city span')
  const flag = atlas.querySelector('.city img')
  const coords = atlas.querySelector('.coordinates')
  const topology = world.objects.features
  const continents = merge(world, topology.geometries)
  const countries = mesh(world, topology, (a, b) => a !== b)
  const graticule = geoGraticule().step([20,20])()
  const sphere = geoOrthographic().clipAngle(90).precision(.55).scale(199).translate([200,200])
  const path = geoPath(sphere, context)
  const gradient = stops => {
    const shade = context.createRadialGradient(115,86,4,200,200,200)
    for (const [t,color] of stops) shade.addColorStop(t, color)
    return shade
  }
  context.scale(canvas.width / 400, canvas.height / 400)
  const ocean = gradient([[0,'#6986a0'], [.55,'#364f6b'], [.94,'#172b43'], [1,'#324d65']])
  const land = gradient([[0,'#e6edf3'], [.46,'#beccda'], [.90,'#6d849b'], [1,'#95adbe']])

  function render(center) {
    sphere.rotate([-center[0], -center[1]])
    context.clearRect(0,0,400,400)
    context.save()
    context.beginPath()
    context.arc(200,200,199,0,Math.PI*2)
    context.clip()
    context.fillStyle = ocean
    context.fillRect(0,0,400,400)
    context.beginPath()
    path(continents)
    context.fillStyle = land
    context.fill()
    context.lineWidth = .72
    context.strokeStyle = 'rgba(20,41,62,.68)'
    context.stroke()
    context.beginPath()
    path(countries)
    context.strokeStyle = 'rgba(32,57,78,.56)'
    context.stroke()
    context.beginPath()
    path(graticule)
    context.lineWidth = .6
    context.strokeStyle = 'rgba(233,247,255,.38)'
    context.stroke()
    context.restore()
  }

  let index = 0, center = null, frame = 0
  function move(by) {
    cancelAnimationFrame(frame)
    index = (index + by + places.length) % places.length
    const [code, lon, lat] = places[index]
    // Hold each marker the same distance above the centre of the globe.
    const target = [lon, lat - 15]
    const end = () => {
      center = target
      render(center)
      flag.src = 'assets/' + code + '.svg'
      label.textContent = names[index]
      coords.textContent = degree(lat,'NS') + '   ' + degree(lon,'EW')
      atlas.classList.remove('flying')
    }
    if (!center || motion.matches) return end()
    atlas.classList.add('flying')
    const journey = geoInterpolate(center, target)
    const start = performance.now()
    function draw(time) {
      const t = Math.max(0, (time-start)/680)
      if (t >= 1 || motion.matches) return end()
      center = journey(t*t*(3-2*t))
      render(center)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
  }

  move(0)
  atlas.classList.add('ready')
  for(const button of atlas.querySelectorAll('button')) {
    button.hidden = false
    button.addEventListener('click', () => move(button.classList.contains('next') ? 1 : -1))
  }
  atlas.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      move(e.key === 'ArrowLeft' ? -1 : 1)
    }
  })
  const hood = atlas.querySelector('.hood')
  let touch
  hood.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    touch = e.clientX
    hood.setPointerCapture(e.pointerId)
  })
  hood.addEventListener('pointercancel', () => { touch = null })
  hood.addEventListener('pointerup', e => {
    if (!e.isPrimary || touch == null) return
    const delta = e.clientX - touch
    touch = null
    if (Math.abs(delta) > 32) move(delta > 0 ? -1 : 1)
  })
}

if (context) mount()
