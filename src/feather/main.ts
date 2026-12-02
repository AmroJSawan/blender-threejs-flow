import './feather.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/**
 * The feather study: both halves of the form, made from one leaf and one rule and drawn live. Shapes only: no material work yet.
 *
 * The rule and the leaf were measured from the open pose of the reference (blender-side study, kept out of the repository):
 * every petal is the same leaf (a wide blade ending in a pointed tip, a round head on the far side of the axis, its mid-line
 * one arc of the golden spiral), and each next petal is turned by one fixed angle about the axis, enlarged by one fixed
 * ratio and set one fixed step further down the axis. The numbers below are that fit, unrounded.
 *
 * The petals are a true stack. Each is laid on a bowl about the axis (`bowl` below), and a larger petal's bowl lies below
 * a smaller one's everywhere, so no petal can cut through another: they sit in one another like bowls of growing size,
 * one even step apart. Nothing is hidden by drawing order; nearer petals simply cover farther ones.
 *
 * The opening is not measured yet. Here it is a first guess: the petals start as one small flat stack and take their turn,
 * their growth and their lift together, and each petal's own bend grows with them: straight and flat when shut, fully bent when open.
 */
/**
 * The leaf every petal is made from, as it lies flat. Its pointed side has length 1.
 * Its mid-line is an arc of the golden spiral (which grows by the golden ratio every quarter turn), its tight end at the round head.
 * Its outline is one smooth swell from tip to head end, with no other turning points.
 */
type Leaf = {
  /** The length of the round side, and the bend between the two sides (degrees). */
  head: number
  bend: number
  /** The half-width at the fullest place, and how the outline closes at the tip and at the head end (0.5 is round; higher is more pointed). */
  blade: number
  tip: number
  end: number
  /** The angle the golden arc spans when the petal is fully open, and the side it curves to. */
  span: number
  side: number
  /** Where the leaf sits from the axis when open: along its pointed side and across it. The axis runs near one edge of the leaf, not down its middle. */
  off: [number, number]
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
  /** How much larger each petal is than the last, and how far below the last it sits along the axis. */
  grow: number
  step: number
  leaf: Leaf
}
/**
 * The bowl every petal of a half is lifted onto when the form is open, about the half's axis. At a distance r from the
 * axis, in the direction `angle` from it, a petal of size s stands at
 *     slope x (sqrt(r^2 + soft^2) - soft)  +  dish x r^2 / s,      slope = tan(cone) + lean x cos(angle - its side) + fold x cos(2 x angle - its side)
 * above its own place in the stack. The first part is one surface shared by every petal of the half: a cone that leans to
 * one side and folds a little, rounded at its point. Being shared, it lifts all petals alike at any one place, so it
 * cannot bring two together. The second is a dish of one shape, enlarged with the petal: at any one place a larger
 * petal's dish is lower. With the steps down the stack, that keeps every larger petal below every smaller one wherever
 * both are, whatever their turn. `dish` must not be negative, and a half's `step` must be above zero.
 */
const bowl = { cone: 44.40108137061081, lean: [0.7132691993668184, -114.39420176961575], fold: [0.11815047431567416, -27.1178387480343], dish: 0.8003656330808806, soft: 0.08 }
/**
 * The first half. Its numbers are fitted to the reference's open pose: to the eight petals marked on it, to its outer
 * outline, and to its edge lines where this half is in clear view (blender-side study, kept out of the repository).
 * On the 1920-wide still its petal outlines lie about 11 px from the marked loops, its blade tips about 38 px from the
 * reference's and its round ends about 30 px.
 */
const near: Half = {
  first: 0,
  last: 7,
  turn: -16.37568824390947,
  turn0: 60.99440144157775,
  grow: 1.0896811507773208,
  step: 0.07613228189570692,
  leaf: { head: 0.6497097847172127, bend: -23.58611159918872, blade: 0.11942491128610637, tip: 0.5637727638538261, end: 0.6441983592546775, span: 70.05005783052971, side: 1, off: [-0.05056736535043385, -0.007176096185890657] },
}
/** Where the first half sits when the form is open: its axis moved and tilted, a little enlarged. Shut, it sits at the middle, untilted. */
const settled = { at: [0.2828211170200856, 0.9933767937820368, 0.0], tilt: [34.033369234212785, -12.560411934237706], size: 1.1120543201019548 }
/**
 * The second half: the first half's own leaf, mirrored, running the other way round, on the same bowl. Only the run of its
 * series and where it sits are its own, fitted so that its petals land on the reference's other wing and lower petals, and
 * so that no petal of one half passes through a petal of the other, also when the form swings a little past open.
 * Each of its petals is shown from the tip to just past the place where they all meet, which is held behind the first half.
 */
const far: Half = {
  first: -4,
  last: 7,
  turn: -20.216062605591436,
  turn0: 60.99440144157775,
  grow: 1.0000700316498758,
  step: 0.051837067569842146,
  leaf: { ...near.leaf, shown: 0.5667001480159464 },
}
/**
 * Where the mirrored half sits when the form is open: turned about its own axis, enlarged, its axis moved and tilted. Shut, it lies under the first half's stack.
 * It stands 6% further from the reference's eye than it was fitted, enlarged by as much, along the same lines of sight: the
 * reference view is unchanged by that, and the two halves have room between them for the stroke's swing.
 */
const mirror = { spin: 197.6860637850202, size: 2.110207972841567, at: [0.4559613362381254, -2.937791708468038, -3.041555994664197], tilt: [-31.262988073344772, -15.351119207901839] }
/** The camera that matches the reference still (a 1920 × 1792 picture): where it stands, how it is rolled, its lens and where its centre falls on the picture. */
const still = { wide: 1920, tall: 1792, around: 99.9298248473354, above: 55.60168951388847, away: 11.914145910200672, roll: 32.05525737691998, lens: 5719.121754916604, centre: [579.0678957842042, 1177.3113536210367] }
const settings = {
  /** How much of the window the still's frame takes. */
  fills: 0.86,
  /** Stations along each petal, and across it. */
  fine: 33,
  across: 7,
  /** The first-guess opening: the stack's size when shut, and one play's opening and holding times (s). */
  shut: 0.22,
  /** Shut, the petals are stacked this far apart along the axis (the open form's steps are in each half's `step`). */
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
 * One petal of a half as a sheet of points, station by station from the tip, each station a row from one edge to the other,
 * in the half's own space.
 * `reached` is how far along the series the petal has come: 0 while shut, its own number once open (it sets the petal's
 * turn and growth). `open` is how open the form is (it sets every petal's size and lift alike, so that neighbours stay
 * alike and only the gaps between them differ), and `curl` how far the petals' own bend and curve have come, which may run
 * a little behind `open` as a feather's bend follows the wing. `drop` is how far down the axis the petal sits.
 */
function petal(half: Half, reached: number, open: number, curl: number, drop: number): THREE.Vector3[][] {
  const size = (settings.shut + (1 - settings.shut) * open) * half.grow ** reached
  const angle = THREE.MathUtils.degToRad(half.turn0 + half.turn * reached)
  const leaf = half.leaf
  // The leaf lies flat, square to the axis. Its own bend opens with the form: shut, it is straight; as it grows it takes
  // its bend and its curve together.
  const back = angle + Math.PI - THREE.MathUtils.degToRad(leaf.bend * curl)
  const tip = new THREE.Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(size)
  const end = new THREE.Vector2(Math.cos(back), Math.sin(back)).multiplyScalar(size * leaf.head)
  // The mid-line: one arc of the golden spiral from the tip to the head's end, its tight end at the head. Shut, the arc
  // has no span and is a straight line; open, it spans its full angle.
  const chord = end.clone().sub(tip)
  const across = new THREE.Vector2(-chord.y, chord.x).normalize()
  const span = THREE.MathUtils.degToRad(leaf.span * curl)
  // Stations crowd towards both ends, where the outline turns fastest, so few are needed.
  // A leaf that is cut short when open is whole when shut, so that every petal in the stack is the same.
  const shown = 1 - (1 - (leaf.shown ?? 1)) * Math.min(open, 1)
  const places = Array.from({ length: stations }, (_, i) => (shown * (1 - Math.cos((Math.PI * i) / (stations - 1)))) / 2)
  const mid = places.map((t) => {
    const [x, y] = golden(t, span)
    return tip.clone().addScaledVector(chord, x).addScaledVector(across, y * leaf.side * chord.length())
  })
  // Shut, the axis runs down the leaf's middle; as the form opens the leaf moves off it, to where it sits when open.
  const off = new THREE.Vector2(leaf.off[0], leaf.off[1]).rotateAround(new THREE.Vector2(), angle).multiplyScalar(size * open)
  // The half-width along it is one smooth swell, t^tip · (1 - t)^end, scaled so that its fullest place is `blade`.
  const peak = leaf.tip / (leaf.tip + leaf.end)
  const fullest = peak ** leaf.tip * (1 - peak) ** leaf.end
  const closing = 0.12 * shown
  const steep = Math.tan(THREE.MathUtils.degToRad(bowl.cone))
  const [leanTo, foldTo] = [THREE.MathUtils.degToRad(bowl.lean[1]), THREE.MathUtils.degToRad(bowl.fold[1])]
  return mid.map((point, i) => {
    const t = places[i]
    const closed = shown < 1 && t > shown - closing ? Math.sqrt(Math.max(1 - ((t - (shown - closing)) / closing) ** 2, 0)) : 1
    const wide = ((leaf.blade * t ** leaf.tip * (1 - t) ** leaf.end) / fullest) * closed
    const tangent = mid[Math.min(i + 1, stations - 1)].clone().sub(mid[Math.max(i - 1, 0)]).normalize()
    const side = new THREE.Vector2(-tangent.y, tangent.x).multiplyScalar(wide * size)
    return Array.from({ length: settings.across }, (_, column) => {
      const flat = point.clone().addScaledVector(side, 1 - (2 * column) / (settings.across - 1)).add(off)
      // Lifted onto the bowl, which rises out of the flat as the form opens.
      const far2 = flat.lengthSq()
      const round = Math.atan2(flat.y, flat.x)
      const slope = steep + bowl.lean[0] * Math.cos(round - leanTo) + bowl.fold[0] * Math.cos(2 * round - foldTo)
      const high = open * (slope * (Math.sqrt(far2 + bowl.soft ** 2) - bowl.soft) + (bowl.dish * far2) / size)
      return new THREE.Vector3(flat.x, flat.y, high - drop)
    })
  })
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
const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(FRAME / 2 / still.lens)), 1, 0.5, 60)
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

/**
 * The petals: one sheet and one outline each, rebuilt whenever the opening changes. They are solid, and nearer ones cover
 * farther ones by their true depth. Each sheet is drawn a hair behind its own outline, so the outline is not lost in it.
 */
const sheet = new THREE.MeshStandardMaterial({ color: settings.petal, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
const outline = new THREE.LineBasicMaterial({ color: settings.edge })
const stations = 2 * settings.fine - 1
const faces: number[] = []
for (let i = 0; i < stations - 1; i++) {
  for (let column = 0; column < settings.across - 1; column++) {
    const corner = i * settings.across + column
    faces.push(corner, corner + settings.across, corner + 1, corner + settings.across, corner + settings.across + 1, corner + 1)
  }
}
const petals = [far, near].flatMap((half) =>
  Array.from({ length: half.last - half.first + 1 }, (_, place) => {
    const body = new THREE.BufferGeometry()
    body.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * settings.across * 3), 3))
    body.setIndex(faces)
    const rim = new THREE.BufferGeometry()
    rim.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
    scene.add(new THREE.Mesh(body, sheet), new THREE.LineLoop(rim, outline))
    return { half, place, body, rim }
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
/** The first half's placing when the form is `open`: from the middle, untilted, to where it sits when open. */
function settling(open: number): THREE.Matrix4 {
  const size = 1 + (settled.size - 1) * open
  return new THREE.Matrix4()
    .makeTranslation(settled.at[0] * open, settled.at[1] * open, settled.at[2] * open)
    .multiply(new THREE.Matrix4().makeScale(size, size, size))
    .multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(settled.tilt[0] * open)))
    .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(settled.tilt[1] * open)))
}
/**
 * Rebuilds every petal. `whole` is how open the form is and `curl` how far the petals' own bend has come. `openAt` gives how
 * far the gap before each petal has opened, from the petal's place in its half (0 the first … 1 the last), so that the
 * petals can fan out one after another.
 */
function shape(whole: number, openAt: (place: number) => number = () => whole, curl: number = whole): void {
  for (const half of [near, far]) {
    const mirrored = half === far
    const placed = mirrored ? placing(whole) : settling(whole)
    const count = half.last - half.first
    // The gaps between neighbours open one after another, and a petal's place in its series is the sum of the gaps before
    // it: so a later petal is never smaller than an earlier one. The steps down the axis open with the form as a whole,
    // from the close stack's to the half's own: so a later petal is always below an earlier one. Together that keeps
    // them from cutting through each other, whatever the timing.
    // A half's first petal is the foot of its fan: it comes to its place and holds there, and the others swing from
    // it. The mirrored half's stack starts under the first half's.
    const settledIn = THREE.MathUtils.clamp(whole, 0, 1)
    const step = half.step * settledIn + settings.stacked * (1 - settledIn)
    const foot = half.step * half.first * settledIn + settings.stacked * (mirrored ? near.last - near.first + 1 : 0) * (1 - settledIn)
    let reached = half.first * THREE.MathUtils.clamp(openAt(0), 0, 1)
    for (const { half: its, place, body, rim } of petals) {
      if (its !== half) continue
      if (place > 0) reached += openAt(place / count)
      const drop = foot + step * place
      const rows = petal(half, reached, whole, curl, drop)
      const sides = body.getAttribute('position') as THREE.BufferAttribute
      const edge = rim.getAttribute('position') as THREE.BufferAttribute
      rows.forEach((row, i) => {
        row.forEach((point, column) => {
          point.applyMatrix4(placed)
          sides.setXYZ(i * settings.across + column, point.x, point.y, point.z)
        })
        const [left, right] = [row[0], row[settings.across - 1]]
        edge.setXYZ(i, left.x, left.y, left.z)
        edge.setXYZ(2 * stations - 1 - i, right.x, right.y, right.z)
      })
      sides.needsUpdate = true
      edge.needsUpdate = true
      body.computeVertexNormals()
      body.computeBoundingSphere()
      rim.computeBoundingSphere()
    }
  }
}

/** How long one stroke lasts (s, life speed): the last petal's start, its sweep and curl, and a little over a beat for the swing to die away. */
function lasts(stroke: Stroke): number {
  return (stroke.spread + stroke.follow + stroke.down + 1.2) / stroke.beats
}
/**
 * Sets the form as it is `time` seconds (life speed) into a stroke, and gives how open it is and how far the curl has come.
 * The gap before each petal starts to open a little after the one before it, and the petals' curl follows the opening.
 */
function pose(stroke: Stroke, time: number): { whole: number; curl: number } {
  const beat = 1 / stroke.beats
  const whole = Math.min(opened(stroke, time - (stroke.spread * beat) / 2), 1)
  const curl = opened(stroke, time - (stroke.spread / 2 + stroke.follow) * beat)
  shape(whole, (place) => opened(stroke, time - place * stroke.spread * beat), curl)
  return { whole, curl }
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
  // There, too, the sheets can be read back in any pose, to check that no two cut through each other.
  Object.assign(window, { feather: { shape, pose, lasts, strokes, faces, sheets: () => petals.map((one) => ({ half: one.half === near ? 'near' : 'far', place: one.place, points: Array.from(one.body.getAttribute('position').array) })) } })
}
lines.addEventListener('click', () => {
  reference.hidden = !reference.hidden
  lines.setAttribute('aria-pressed', String(!reference.hidden))
})
set(1)

renderer.setAnimationLoop((now) => {
  if (playing) {
    const stroke = strokes[bird]
    const time = (((now - began) / 1000) % (lasts(stroke) * settings.slower + settings.holds)) / settings.slower
    const { whole, curl } = pose(stroke, time)
    slider.value = String(whole)
    amount.value = `${Math.round(whole * 100)}%`
    bend.value = `${Math.round(near.leaf.span * Math.min(curl, 1))}°`
  }
  controls.update()
  renderer.render(scene, camera)
})
