import './feather.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/**
 * The feather study: both halves of the form, made from one leaf and one rule and drawn live. Shapes only: no material work yet.
 *
 * The rule and the leaf were measured from the open pose of the reference (blender-side study, kept out of the repository):
 * every petal is the same leaf (a wide blade ending in a pointed tip, a narrow waist where it passes the axis, a round head
 * on the far side, its mid-line one arc of the golden spiral), and each next petal is turned by one fixed angle about the axis, moved one fixed step along it and
 * enlarged by one fixed ratio. The numbers below are that fit, unrounded.
 *
 * The opening is not measured yet. Here it is a first guess: the petals start as one small stack and take their turn and
 * their growth together, and each petal's own bend grows with them: straight and flat when shut, fully bent when open.
 */
/**
 * The leaf every petal of a half is made from. Its pointed side has length 1.
 * Its mid-line is an arc of the golden spiral (which grows by the golden ratio every quarter turn), its tight end at the round head.
 * Its outline is one smooth swell from tip to head end, with no other turning points.
 */
type Leaf = {
  /** The length of the round side, the bend between the two sides, and how far each side lifts off the flat (degrees). */
  head: number
  bend: number
  liftTip: number
  liftHead: number
  /** The half-width at the fullest place, and how the outline closes at the tip and at the head end (0.5 is round; higher is more pointed). */
  blade: number
  tip: number
  end: number
  /** The angle the golden arc spans when the petal is fully open, and the side it curves to. */
  span: number
  side: number
  /** How much of the leaf is shown, from the tip (1 or left out: all of it). Where it is cut short it closes in a round end. */
  shown?: number
}
/** One half of the form: which petals of its series it has, how the series runs, and its leaf. */
type Half = {
  /** The first and last petal's number in the series (number 0 has size 1). */
  first: number
  last: number
  /** Degrees each petal is turned from the last, and the turn of petal 0. */
  turn: number
  turn0: number
  /** How much larger each petal is than the last, and the step along the axis between petals. */
  grow: number
  rise: number
  leaf: Leaf
}
/**
 * The first half. Its numbers are fitted to the reference's open pose: to the eight petals marked on it, to its outer
 * outline, and to its edge lines where this half is in clear view (blender-side study, kept out of the repository).
 * Its petals meet almost at one point, so that no blade crosses another: each sits one small, even step along the axis
 * from the last (`rise`), enough to show them as a spaced stack where they meet. The reference's own petals are stepped
 * about five times further apart, so this costs some closeness to it: blade tips are about 22 px off on the 1920-wide still.
 */
const near: Half = {
  first: 0,
  last: 7,
  turn: -16.973311548867148,
  turn0: 34.83594302154003,
  grow: 1.1269074560037258,
  rise: 0.03,
  leaf: { head: 0.5872488981146203, bend: -56.23566976690514, liftTip: 34.3740548430892, liftHead: 19.68182118433167, blade: 0.16578505659239653, tip: 0.5109555255084729, end: 0.4916957231318486, span: 95.97325883795857, side: 1 },
}
/** Where the first half sits when the form is open: its meeting point moved, its axis tilted, a little enlarged. Shut, it sits at the middle, untilted. */
const settled = { at: [-0.26040621039305006, -0.2124852296249861, 0.0], tilt: [-8.954222489685808, 15.596267689169785], size: 1.1140442629373815 }
/**
 * The second half: the first half's own leaf, mirrored, running the other way round. Only the run of its series and where it
 * sits are its own, fitted so that its blades land on the reference's other wing (tips about 33 px off on the 1920-wide still).
 * Each of its petals is shown from the tip to just past the place where they all meet, which is held behind the first half.
 * The reference's blades on this side are wider than the first half's, so the two halves cover 81% of its shape.
 */
const far: Half = {
  first: -4,
  last: 7,
  turn: -18.243460640646532,
  turn0: 34.83594302154003,
  grow: 1.0317562080503497,
  rise: -0.04714461852939026,
  leaf: { ...near.leaf, shown: 0.6978759018266191 },
}
/** Where the mirrored half sits when the form is open: turned about its own axis, enlarged, its pivot moved, its axis tilted. Shut, it lies in the first half's stack. */
const mirror = { spin: 175.3015422262033, size: 1.8949751420303786, at: [-0.5511391230995617, -1.3187166915324164, -1.1582643142309823], tilt: [-23.979407241147488, 21.847380094614895] }
/** The camera that matches the reference still (a 1920 × 1792 picture): where it stands, how it is rolled, its lens and where its centre falls on the picture. */
const still = { wide: 1920, tall: 1792, around: 99.9298248473354, above: 55.60168951388847, away: 11.914145910200672, roll: 32.05525737691998, lens: 5719.121754916604, centre: [579.0678957842042, 1177.3113536210367] }
const settings = {
  /** How much of the window the still's frame takes. */
  fills: 0.86,
  /** Stations along each petal. */
  fine: 33,
  /** The first-guess opening: the stack's size when shut, and one play's opening and holding times (s). */
  shut: 0.22,
  /** Shut, the petals are stacked this far apart along the axis (the open form's steps are in each half's `rise`). */
  stacked: 0.004,
  /** Play shows the stroke this many times slower than life, then holds the open form (s) before the next. */
  slower: 6,
  holds: 1.6,
  page: '#0e0f12',
  petal: '#cfe3ea',
  edge: '#ffffff',
}

/** How fast the golden spiral's radius grows with its angle: by the golden ratio every quarter turn. */
const GOLDEN = Math.log((1 + Math.sqrt(5)) / 2) / (Math.PI / 2)
/**
 * A point on a golden-spiral arc that spans `span` radians, with the arc laid so that it runs from (0, 0) to (1, 0) and
 * its tight end is at (1, 0). `t` is how far along the arc's length the point is (0 … 1).
 */
function golden(t: number, span: number): [number, number] {
  if (span < 1e-5) return [t, 0]
  const reach = Math.exp(GOLDEN * span)
  const angle = Math.log(1 + (1 - t) * (reach - 1)) / GOLDEN
  const radius = Math.exp(GOLDEN * angle)
  // The spiral's own points for the arc's two ends, then the turn-and-scale that lays them on (0, 0) and (1, 0).
  const from = [reach * Math.cos(span), reach * Math.sin(span)]
  const to = [1 - from[0], -from[1]]
  const point = [radius * Math.cos(angle) - from[0], radius * Math.sin(angle) - from[1]]
  const size = to[0] ** 2 + to[1] ** 2
  return [(point[0] * to[0] + point[1] * to[1]) / size, (point[1] * to[0] - point[0] * to[1]) / size]
}

/**
 * The two edges of one petal of a half, station by station, in the half's own space.
 * `reached` is how far along the series the petal has come: 0 while shut, its own number once open (it sets the petal's
 * turn and growth). `open` is how open the form is (it sets every petal's size, lift and face alike, so that neighbours
 * stay alike and only the gaps between them differ), and `curl` how far the petals' own bend and curve have come, which
 * may run a little behind `open` as a feather's bend follows the wing. `lift` is how far along the axis the petal sits.
 */
function petal(half: Half, reached: number, open: number, curl: number, lift: number): { left: THREE.Vector3[]; right: THREE.Vector3[] } {
  const size = (settings.shut + (1 - settings.shut) * open) * half.grow ** reached
  const angle = THREE.MathUtils.degToRad(half.turn0 + half.turn * reached)
  const leaf = half.leaf
  // The petal's own bend opens with the form. Shut, it is straight and flat, lying square to the axis; as it grows it
  // takes its bend, its curve and its lift off the flat, all together.
  const back = angle + Math.PI - THREE.MathUtils.degToRad(leaf.bend * curl)
  const tip = new THREE.Vector3(Math.cos(angle), Math.sin(angle), Math.tan(THREE.MathUtils.degToRad(leaf.liftTip * open))).multiplyScalar(size)
  const end = new THREE.Vector3(Math.cos(back), Math.sin(back), Math.tan(THREE.MathUtils.degToRad(leaf.liftHead * open))).multiplyScalar(size * leaf.head)
  // The petal's face: square to the axis when shut, turning steadily to the face it has when fully open (the plane of its
  // two fully bent sides, at the turn it has now).
  const fullBack = angle + Math.PI - THREE.MathUtils.degToRad(leaf.bend)
  const fullTip = new THREE.Vector3(Math.cos(angle), Math.sin(angle), Math.tan(THREE.MathUtils.degToRad(leaf.liftTip)))
  const fullEnd = new THREE.Vector3(Math.cos(fullBack), Math.sin(fullBack), Math.tan(THREE.MathUtils.degToRad(leaf.liftHead)))
  const flat = new THREE.Vector3(0, 0, 1).lerp(fullTip.cross(fullEnd).normalize(), open).normalize()
  // The mid-line: one arc of the golden spiral from the tip to the head's end, its tight end at the head. Shut, the arc
  // has no span and is a straight line; open, it spans its full angle. Stations are evenly spaced along it.
  const chord = end.clone().sub(tip)
  const across = flat.clone().cross(chord).normalize()
  const span = THREE.MathUtils.degToRad(leaf.span * curl)
  const mid: THREE.Vector3[] = []
  // Stations crowd towards both ends, where the outline turns fastest, so few are needed.
  // A leaf that is cut short when open is whole when shut, so that every petal in the stack is the same.
  const shown = 1 - (1 - (leaf.shown ?? 1)) * Math.min(open, 1)
  const places = Array.from({ length: stations }, (_, i) => (shown * (1 - Math.cos((Math.PI * i) / (stations - 1)))) / 2)
  for (const t of places) {
    const [x, y] = golden(t, span)
    mid.push(tip.clone().addScaledVector(chord, x).addScaledVector(across, y * leaf.side * chord.length()))
  }
  // The half-width along it is one smooth swell, t^tip · (1 - t)^end, scaled so that its fullest place is `blade`.
  const peak = leaf.tip / (leaf.tip + leaf.end)
  const fullest = peak ** leaf.tip * (1 - peak) ** leaf.end
  const closing = 0.12 * shown
  const along = new THREE.Vector3(0, 0, lift)
  const left: THREE.Vector3[] = []
  const right: THREE.Vector3[] = []
  mid.forEach((point, i) => {
    const t = places[i]
    const closed = shown < 1 && t > shown - closing ? Math.sqrt(Math.max(1 - ((t - (shown - closing)) / closing) ** 2, 0)) : 1
    const wide = ((leaf.blade * t ** leaf.tip * (1 - t) ** leaf.end) / fullest) * closed
    const tangent = mid[Math.min(i + 1, stations - 1)].clone().sub(mid[Math.max(i - 1, 0)]).normalize()
    const side = flat.clone().cross(tangent).normalize().multiplyScalar(wide * size)
    left.push(point.clone().add(side).add(along))
    right.push(point.clone().sub(side).add(along))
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

/** The petals: one sheet and one outline each, rebuilt whenever the opening changes. The far half is drawn first, under the near one. */
const sheet = new THREE.MeshStandardMaterial({ color: settings.petal, roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: false })
const outline = new THREE.LineBasicMaterial({ color: settings.edge })
const stations = 2 * settings.fine - 1
const faces: number[] = []
for (let i = 0; i < stations - 1; i++) faces.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
const petals = [far, near].flatMap((half, layer) =>
  Array.from({ length: half.last - half.first + 1 }, (_, place) => {
    const index = half.first + place
    const body = new THREE.BufferGeometry()
    body.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
    body.setIndex(faces)
    const rim = new THREE.BufferGeometry()
    rim.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
    const mesh = new THREE.Mesh(body, sheet)
    // The petals are solid and are laid one over another in drawing order: the far half first, and within a half the
    // larger petals first. Each petal's outline is drawn straight after its own sheet, so later petals cover it.
    mesh.renderOrder = layer * 100 + (half.last - index)
    const loop = new THREE.LineLoop(rim, outline)
    loop.renderOrder = mesh.renderOrder + 0.5
    scene.add(mesh, loop)
    return { half, index, place, body, rim }
  }),
)
/** The mirrored half's placing when the form is `open`: from lying in the first half's stack to its own place. */
function placing(open: number): THREE.Matrix4 {
  // Shut, the mirror image of a straight leaf is turned back onto the first half's leaf.
  const spin = THREE.MathUtils.lerp(near.turn0 + far.turn0, mirror.spin, open)
  const turned = new THREE.Matrix4()
    .makeRotationX(THREE.MathUtils.degToRad(mirror.tilt[0] * open))
    .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(mirror.tilt[1] * open)))
    .multiply(new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(spin)))
    .multiply(new THREE.Matrix4().makeScale(1, -1, 1))
  const size = 1 + (mirror.size - 1) * open
  return new THREE.Matrix4()
    .makeTranslation(mirror.at[0] * open, mirror.at[1] * open, mirror.at[2] * open)
    .multiply(new THREE.Matrix4().makeScale(size, size, size))
    .multiply(turned)
}
/**
 * One wing stroke, as a model for the opening. A wing spreads at the turn from upstroke to downstroke and then sweeps down;
 * the sweep's angle runs as half a cosine wave, so its speed rises and falls like a sine, fastest in mid-stroke.
 * Measured: how often the bird beats, and the downstroke's share of a beat. Chosen here, not measured: the rest.
 */
type Stroke = {
  /** Wingbeats a second, and the share of one beat that the downstroke takes. */
  beats: number
  down: number
  /** How long the opening takes to pass from the first gap between petals to the last, as feathers fan from the wrist outward (in beats). */
  spread: number
  /** How far the petals' curl runs behind the opening, as a feather's bend follows the wing (in beats). */
  follow: number
  /** How far a petal swings past open before it settles, and how fast that dies away (in beats). */
  over: number
  settles: number
}
const strokes: Record<'eagle' | 'owl', Stroke> = {
  // Eagles in free flight flap at about 2.2 to 2.8 beats a second (from body-worn accelerometers). Stiff, heavy stroke: a clear swing past open.
  eagle: { beats: 2.5, down: 0.53, spread: 0.45, follow: 0.12, over: 0.07, settles: 0.9 },
  // A small owl (a boobook, in a wind tunnel) beats about 6 times a second. Soft, flexible feathers: more lag from petal to petal, hardly any swing.
  owl: { beats: 6, down: 0.53, spread: 0.7, follow: 0.25, over: 0.025, settles: 0.5 },
}
let bird: keyof typeof strokes = 'eagle'
/** How open a petal is `time` seconds (life speed) after its own stroke began: the sweep, then a small swing past open that dies away. */
function opened(stroke: Stroke, time: number): number {
  if (time <= 0) return 0
  const beat = 1 / stroke.beats
  const sweep = stroke.down * beat
  if (time < sweep) return (1 - Math.cos((Math.PI * time) / sweep)) / 2
  const after = time - sweep
  return 1 + stroke.over * Math.exp(-after / (stroke.settles * beat)) * Math.sin((2 * Math.PI * after) / beat)
}
/**
 * Rebuilds every petal. `whole` is how open the form is and `curl` how far the petals' own bend has come. `openAt` gives how
 * far the gap before each petal has opened, from the petal's place in its half (0 the first … 1 the last), so that the
 * petals can fan out one after another.
 */
/** The first half's placing when the form is `open`: from the middle, untilted, to where it sits when open. */
function settling(open: number): THREE.Matrix4 {
  const size = 1 + (settled.size - 1) * open
  return new THREE.Matrix4()
    .makeTranslation(settled.at[0] * open, settled.at[1] * open, settled.at[2] * open)
    .multiply(new THREE.Matrix4().makeScale(size, size, size))
    .multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(settled.tilt[0] * open)))
    .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(settled.tilt[1] * open)))
}
function shape(whole: number, openAt: (place: number) => number = () => whole, curl: number = whole): void {
  const placed = placing(whole)
  const settledNow = settling(whole)
  // How far along its series each petal has come. The gaps between neighbours open one after another, and a petal's place is
  // the sum of the gaps before it: a gap can only open, so no petal ever passes its neighbour, whatever the timing.
  const reached = new Map<Half, number[]>()
  for (const half of [near, far]) {
    const count = half.last - half.first
    const places = [half.first * openAt(0)]
    for (let place = 1; place <= count; place++) places.push(places[place - 1] + openAt(place / count))
    reached.set(half, places)
  }
  for (const { half, index, place, body, rim } of petals) {
    const along = place / (half.last - half.first)
    const open = openAt(along)
    const at = reached.get(half)![place]
    // Shut, all the petals lie in one close stack, the mirrored half's under the first half's; each takes its own step
    // along the axis only as it opens.
    const mirrored = half === far
    const lift = half.rise * at + settings.stacked * (mirrored ? -(place + 1) : index) * (1 - open)
    const { left, right } = petal(half, at, whole, curl, lift)
    for (const point of [...left, ...right]) point.applyMatrix4(mirrored ? placed : settledNow)
    const sides = body.getAttribute('position') as THREE.BufferAttribute
    const edge = rim.getAttribute('position') as THREE.BufferAttribute
    left.forEach((point, i) => {
      sides.setXYZ(2 * i, point.x, point.y, point.z)
      sides.setXYZ(2 * i + 1, right[i].x, right[i].y, right[i].z)
      edge.setXYZ(i, point.x, point.y, point.z)
      edge.setXYZ(2 * left.length - 1 - i, right[i].x, right[i].y, right[i].z)
    })
    sides.needsUpdate = true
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
  bend.value = `${Math.round(near.leaf.span * open)}°`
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
for (const name of ['eagle', 'owl'] as const) {
  document.querySelector<HTMLButtonElement>(`#${name}`)!.addEventListener('click', () => {
    bird = name
    for (const other of ['eagle', 'owl']) document.querySelector(`#${other}`)!.setAttribute('aria-pressed', String(other === name))
    playing = true
    began = performance.now()
    play.setAttribute('aria-pressed', 'true')
  })
}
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
    // Life-speed seconds into the stroke. The gap before each petal starts to open a little after the one before it, and the petals' curl follows the opening.
    const stroke = strokes[bird]
    const beat = 1 / stroke.beats
    // one stroke: the last petal's start, its sweep and curl, and a little over a beat for the swing to die away
    const length = (stroke.spread + stroke.follow + stroke.down + 1.2) * beat
    const time = (((now - began) / 1000) % (length * settings.slower + settings.holds)) / settings.slower
    const whole = Math.min(opened(stroke, time - (stroke.spread * beat) / 2), 1)
    slider.value = String(whole)
    amount.value = `${Math.round(whole * 100)}%`
    bend.value = `${Math.round(near.leaf.span * Math.min(opened(stroke, time - (stroke.spread / 2 + stroke.follow) * beat), 1))}°`
    shape(whole, (place) => opened(stroke, time - place * stroke.spread * beat), opened(stroke, time - (stroke.spread / 2 + stroke.follow) * beat))
  }
  controls.update()
  renderer.render(scene, camera)
})
