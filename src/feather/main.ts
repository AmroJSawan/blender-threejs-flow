import './feather.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/**
 * The feather study: the first eight petals, made from one rule and drawn live. Shapes only: no material work yet.
 *
 * The rule and the leaf were measured from the open pose of the reference (blender-side study, kept out of the repository):
 * every petal is the same leaf (a wide blade ending in a pointed tip, a narrow waist where it passes the axis, a round head
 * on the far side), and each next petal is turned by one fixed angle about the axis, moved one fixed step along it and
 * enlarged by one fixed ratio. The numbers below are that fit, unrounded.
 *
 * The opening is not measured yet. Here it is a first guess: the petals start as one small stack and take their turn and
 * their growth together, and each petal's own bend grows with them: straight and flat when shut, fully bent when open.
 */
const rule = {
  count: 8,
  /** Degrees each petal is turned from the last, and the turn of the first. */
  turn: -17.204564614885626,
  turn0: 40.590097647246466,
  /** How much larger each petal is than the last, and the step along the axis between petals. */
  grow: 1.1271470381152724,
  rise: 0.11548705678821217,
  /** The leaf: its round side's length (the pointed side is 1), the bend between the two sides, and how far each side lifts off the flat (degrees). */
  head: 0.7039552733165623,
  bend: -41.25822306672061,
  liftTip: 29.691215401584085,
  liftHead: 24.2894088329183,
  /** Half-widths at the blade's widest place, at the waist and at the head, and where along the blade the widest place is. */
  wide: { blade: 0.11277275230044731, waist: 0.054116708792519945, head: 0.08501464853662519, at: 0.563179898611515 },
  /** How pointed the tip is (lower is rounder), and how far each side bows sideways. */
  sharp: 0.8022332154704351,
  bow: { blade: -0.14557292544164283, head: 0.061672595216037185 },
}
/** The camera that matches the reference still (a 1920 × 1792 picture): where it stands, how it is rolled, its lens and where its centre falls on the picture. */
const still = { wide: 1920, tall: 1792, around: 99.9298248473354, above: 55.60168951388847, away: 11.914145910200672, roll: 32.05525737691998, lens: 5719.121754916604, centre: [579.0678957842042, 1177.3113536210367] }
const settings = {
  /** How much of the window the still's frame takes. */
  fills: 0.86,
  /** Stations along each petal. */
  fine: 72,
  /** The first-guess opening: the stack's size when shut, and one play's opening and holding times (s). */
  shut: 0.22,
  opens: 2.0,
  holds: 1.4,
  page: '#0e0f12',
  petal: '#cfe3ea',
  edge: '#ffffff',
}

/** A smooth curve through rising points that never overshoots them (monotone cubic). */
function through(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length
  const slope = xs.slice(0, -1).map((x, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - x))
  const tangent = ys.map((_, i) => {
    if (i === 0) return slope[0]
    if (i === n - 1) return slope[n - 2]
    return slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i])
  })
  return (x: number): number => {
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = Math.min(Math.max((x - xs[i]) / h, 0), 1)
    return (2 * t ** 3 - 3 * t ** 2 + 1) * ys[i] + (t ** 3 - 2 * t ** 2 + t) * h * tangent[i] + (-2 * t ** 3 + 3 * t ** 2) * ys[i + 1] + (t ** 3 - t ** 2) * h * tangent[i + 1]
  }
}

/** The two edges of petal number `index`, station by station, when the form is `open` (0 shut … 1 open). */
function petal(index: number, open: number): { left: THREE.Vector3[]; right: THREE.Vector3[] } {
  const size = (settings.shut + (1 - settings.shut) * open) * rule.grow ** (index * open)
  const angle = THREE.MathUtils.degToRad(rule.turn0 + rule.turn * index * open)
  // The petal's own bend opens with the form. Shut, it is straight and flat, lying square to the axis; as it grows it
  // takes its bend, its bow and its lift off the flat, all together.
  const back = angle + Math.PI - THREE.MathUtils.degToRad(rule.bend * open)
  const tip = new THREE.Vector3(Math.cos(angle), Math.sin(angle), Math.tan(THREE.MathUtils.degToRad(rule.liftTip * open))).multiplyScalar(size)
  const end = new THREE.Vector3(Math.cos(back), Math.sin(back), Math.tan(THREE.MathUtils.degToRad(rule.liftHead * open))).multiplyScalar(size * rule.head)
  // The petal's face: square to the axis when shut, turning steadily to the face it has when fully open (the plane of its
  // two fully bent sides, at the turn it has now).
  const fullBack = angle + Math.PI - THREE.MathUtils.degToRad(rule.bend)
  const fullTip = new THREE.Vector3(Math.cos(angle), Math.sin(angle), Math.tan(THREE.MathUtils.degToRad(rule.liftTip)))
  const fullEnd = new THREE.Vector3(Math.cos(fullBack), Math.sin(fullBack), Math.tan(THREE.MathUtils.degToRad(rule.liftHead)))
  const flat = new THREE.Vector3(0, 0, 1).lerp(fullTip.cross(fullEnd).normalize(), open).normalize()
  const sideOfBlade = flat.clone().cross(tip.clone().normalize())
  const sideOfHead = flat.clone().cross(end.clone().normalize())
  // The mid-line: from the tip to the axis, then on to the head's end, each side bowing a little.
  const half = settings.fine
  const mid: THREE.Vector3[] = []
  for (let i = 0; i < half; i++) {
    const u = i / (half - 1)
    mid.push(tip.clone().multiplyScalar(1 - u).addScaledVector(sideOfBlade, rule.bow.blade * open * size * Math.sin(Math.PI * u)))
  }
  for (let i = 1; i < half; i++) {
    const u = i / (half - 1)
    mid.push(end.clone().multiplyScalar(u).addScaledVector(sideOfHead, rule.bow.head * open * size * rule.head * Math.sin(Math.PI * u)))
  }
  // Round off the corner where the two sides meet at the axis.
  const reach = 7
  const eased = mid.map((point, i) => {
    const weight = Math.min(Math.max(1 - Math.abs(i - (half - 1)) / 22, 0), 1)
    if (weight === 0) return point
    const mean = new THREE.Vector3()
    for (let j = i - reach; j <= i + reach; j++) mean.add(mid[Math.min(Math.max(j, 0), mid.length - 1)])
    return point.clone().lerp(mean.divideScalar(2 * reach + 1), weight)
  })
  // How far along each station is (0 tip … 1 head end), and the half-width there.
  const along = [0]
  for (let i = 1; i < eased.length; i++) along.push(along[i - 1] + eased[i].distanceTo(eased[i - 1]))
  const whole = along[along.length - 1]
  const waist = along[half - 1] / whole
  const fullest = waist + 0.6 * (1 - waist)
  const width = through([0, rule.wide.at * waist, waist, fullest, 1], [rule.wide.blade * 0.75, rule.wide.blade, rule.wide.waist, rule.wide.head, rule.wide.head * 0.85])
  const cap = 0.5 * (1 - fullest) + 0.02
  const lift = new THREE.Vector3(0, 0, rule.rise * index)
  const left: THREE.Vector3[] = []
  const right: THREE.Vector3[] = []
  eased.forEach((point, i) => {
    const t = along[i] / whole
    const pointed = Math.min(t / 0.1, 1) ** rule.sharp
    const round = t > 1 - cap ? Math.sqrt(Math.max(1 - ((t - (1 - cap)) / cap) ** 2, 0)) : 1
    const tangent = eased[Math.min(i + 1, eased.length - 1)].clone().sub(eased[Math.max(i - 1, 0)]).normalize()
    const side = flat.clone().cross(tangent).normalize().multiplyScalar(width(t) * pointed * round * size)
    left.push(point.clone().add(side).add(lift))
    right.push(point.clone().sub(side).add(lift))
  })
  return { left, right }
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
const scene = new THREE.Scene()
scene.background = new THREE.Color(settings.page)
scene.add(new THREE.HemisphereLight('#ffffff', '#3a4650', 2.2))
const sun = new THREE.DirectionalLight('#ffffff', 1.6)
sun.position.set(-3, -2, 8)
scene.add(sun)

/** The still's camera. Its picture is wider than the window shows, and its centre is off the middle, so the window looks through a part of it. */
const FRAME = 4000
const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(FRAME / 2 / still.lens)), 1, 0.1, 100)
function stand(): void {
  const around = THREE.MathUtils.degToRad(still.around)
  const above = THREE.MathUtils.degToRad(still.above)
  camera.position.set(Math.cos(above) * Math.cos(around), Math.cos(above) * Math.sin(around), Math.sin(above)).multiplyScalar(still.away)
  const forward = camera.position.clone().negate().normalize()
  const across = forward.clone().cross(new THREE.Vector3(0, 0, 1)).normalize()
  const up = across.clone().cross(forward)
  const roll = THREE.MathUtils.degToRad(still.roll)
  camera.up.copy(up.multiplyScalar(Math.cos(roll)).addScaledVector(across, -Math.sin(roll)))
  camera.lookAt(0, 0, 0)
}
stand()
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.target.set(0, 0, 0)

const reference = document.querySelector<HTMLImageElement>('#reference')!
function fit(): void {
  const wide = window.innerWidth
  const tall = window.innerHeight
  renderer.setSize(wide, tall, false)
  // The still's frame, fitted in the window; the window then shows this much of the still's picture, in its pixels.
  const scale = Math.min(wide / still.wide, tall / still.tall) * settings.fills
  const shown = [wide / scale, tall / scale]
  const from = [still.wide / 2 - shown[0] / 2, still.tall / 2 - shown[1] / 2]
  camera.setViewOffset(FRAME, FRAME, from[0] - (still.centre[0] - FRAME / 2), from[1] - (still.centre[1] - FRAME / 2), shown[0], shown[1])
  Object.assign(reference.style, { left: `${-from[0] * scale}px`, top: `${-from[1] * scale}px`, width: `${still.wide * scale}px`, height: `${still.tall * scale}px` })
}
window.addEventListener('resize', fit)
fit()

/** The petals: one sheet and one outline each, rebuilt whenever the opening changes. */
const sheet = new THREE.MeshStandardMaterial({ color: settings.petal, roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.82, depthWrite: false })
const outline = new THREE.LineBasicMaterial({ color: settings.edge })
const petals = Array.from({ length: rule.count }, (_, index) => {
  const stations = 2 * settings.fine - 1
  const faces: number[] = []
  for (let i = 0; i < stations - 1; i++) faces.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
  const body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
  body.setIndex(faces)
  const rim = new THREE.BufferGeometry()
  rim.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
  const mesh = new THREE.Mesh(body, sheet)
  // The larger petals lie further along the axis, away from the camera: draw them first.
  mesh.renderOrder = rule.count - index
  const loop = new THREE.LineLoop(rim, outline)
  loop.renderOrder = rule.count + 1
  scene.add(mesh, loop)
  return { index, body, rim }
})
function shape(open: number): void {
  for (const { index, body, rim } of petals) {
    const { left, right } = petal(index, open)
    const faces = body.getAttribute('position') as THREE.BufferAttribute
    const edge = rim.getAttribute('position') as THREE.BufferAttribute
    left.forEach((point, i) => {
      faces.setXYZ(2 * i, point.x, point.y, point.z)
      faces.setXYZ(2 * i + 1, right[i].x, right[i].y, right[i].z)
      edge.setXYZ(i, point.x, point.y, point.z)
      edge.setXYZ(2 * left.length - 1 - i, right[i].x, right[i].y, right[i].z)
    })
    faces.needsUpdate = true
    edge.needsUpdate = true
    body.computeVertexNormals()
    body.computeBoundingSphere()
    rim.computeBoundingSphere()
  }
}

const slider = document.querySelector<HTMLInputElement>('#open')!
const amount = document.querySelector<HTMLOutputElement>('#amount')!
const bend = document.querySelector<HTMLOutputElement>('#bend')!
const play = document.querySelector<HTMLButtonElement>('#play')!
const lines = document.querySelector<HTMLButtonElement>('#lines')!
let playing = false
let began = 0
function set(open: number): void {
  slider.value = String(open)
  amount.value = `${Math.round(open * 100)}%`
  bend.value = `${Math.round(Math.abs(rule.bend) * open)}°`
  shape(open)
}
slider.addEventListener('input', () => {
  playing = false
  play.setAttribute('aria-pressed', 'false')
  set(Number(slider.value))
})
play.addEventListener('click', () => {
  playing = !playing
  began = performance.now()
  play.setAttribute('aria-pressed', String(playing))
})
document.querySelector<HTMLButtonElement>('#match')!.addEventListener('click', () => {
  controls.reset()
  stand()
})
// The reference's edge lines stay out of the repository and off the published page; on the study machine they can be laid over the view.
if (import.meta.env.DEV) {
  reference.addEventListener('load', () => (lines.hidden = false))
  reference.src = `${import.meta.env.BASE_URL}recordings/feather/study/still_lines.png`
}
lines.addEventListener('click', () => {
  reference.hidden = !reference.hidden
  lines.setAttribute('aria-pressed', String(!reference.hidden))
})
set(1)

renderer.setAnimationLoop((now) => {
  if (playing) {
    const time = ((now - began) / 1000) % (settings.opens + settings.holds)
    const part = Math.min(time / settings.opens, 1)
    set(1 - (1 - part) ** 3)
  }
  controls.update()
  renderer.render(scene, camera)
})
