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
  /** If given, a petal's length is not set by the series' growth: it is as long as this says for the direction it points in (radians). */
  reach?: (angle: number) => number
  /**
   * If set, the half opens as a stack of cards fanned out, and nothing more: each petal only turns about the axis to its
   * place, one after another. Its size, its bend and curve, its lift and its face are all through as they are when open,
   * and it does not swing past its place.
   */
  fans?: boolean
  /** If given, a petal starts at this share of its length and grows to all of it as its own gap in the fan opens. */
  starts?: number
  /** If given, the open fan is never quite still: each petal sways this many degrees either way, slowly, one a little after the next. */
  breathes?: number
  /** If given, a fanning half settles like a spring: it keeps this share of the stroke's small swing past open, and no more. */
  springs?: number
  /** If given, the petals part a little where they are touched: those beside the touch lean this many degrees away from it. */
  parts?: number
}
/** One petal's own particulars at a moment, where they are not the series': the way it points (degrees), and what its length is multiplied by. */
type Own = { angle: number; long: number }
/**
 * The first half. Its numbers are fitted to the reference's open pose: to the eight petals marked on it, to its outer
 * outline, and to its edge lines where this half is in clear view (blender-side study, kept out of the repository).
 */
const near: Half = {
  first: 0,
  last: 7,
  turn: -17.101658719488455,
  turn0: 39.928457720916825,
  grow: 1.1270509820412484,
  rise: 0.14202327505937706,
  leaf: { head: 0.7015864484485795, bend: -41.30343979716103, liftTip: 25.76710190061517, liftHead: 20.805329964457254, blade: 0.16578505843331126, tip: 0.5109554289840152, end: 0.4916957337358929, span: 95.97325876791137, side: 1 },
}
/**
 * The first half's petals in order of depth. As fitted, their sheets cut through one another and lie the wrong way round:
 * a larger petal's sheet stands in front of a smaller one's in places, though the smaller is the one drawn on top. So each
 * petal is brought nearer to the reference's eye along its own lines of sight, which changes nothing in the reference
 * view: nearer than the next larger petal by `apart` times its own size, as a share of its distance from the eye. That is
 * the least that puts every pair in clean order when the form is open (found in the blender-side study); turned to the
 * side, the set is then a stack about 3 units deep.
 * The spacing is all there once the form is `by` open, and is half as much again (`mid`) half-way through the opening,
 * where the petals need more room to stay in order.
 */
const ordered = { apart: 0.025, by: 0.1, mid: 0.5 }
/**
 * The second half: the first half's own leaf, mirrored, running the other way round. Only the run of its series and where it
 * sits are its own, fitted so that its blades land on the reference's other wing (tips about 23 px off on the 1920-wide still).
 * Each of its petals is shown from the tip to just past the place where they all meet, which is held behind the first half.
 * The reference's blades on this side are wider than the first half's, so the two halves now cover 80% of its shape.
 */
const far: Half = {
  first: -4,
  last: 7,
  turn: -17.704513829567915,
  turn0: 39.928457720916825,
  grow: 1.0399047580636283,
  rise: -0.04069088710717354,
  leaf: { ...near.leaf, shown: 0.5665409148899472 },
}
/** Where the mirrored half sits when the form is open: turned about its own axis, enlarged, its pivot moved, its axis tilted. Shut, it lies in the first half's stack. */
const mirror = { spin: 181.61838467467302, size: 1.9781534112123764, at: [-0.32799090559376665, -1.206448106708635, -1.1374084076753053], tilt: [-18.112420523209614, 23.171208800875934] }
/** The camera that matches the reference still (a 1920 × 1792 picture): where it stands, how it is rolled, its lens and where its centre falls on the picture. */
const still = { wide: 1920, tall: 1792, around: 99.9298248473354, above: 55.60168951388847, away: 11.914145910200672, roll: 32.05525737691998, lens: 5719.121754916604, centre: [579.0678957842042, 1177.3113536210367] }
const settings = {
  /** How much of the window the still's frame takes. */
  fills: 0.8,
  /**
   * The art's stance: how far the picture is turned from the reference's, anticlockwise (degrees). Only the eye rolls about
   * its own line of sight, so nothing in the form changes. At 30° the gap between the two wings stands upright and the two
   * sides are most alike (mirrored, they share 79% of their shape; 66% as the reference stands).
   * Turned, the form stands taller, so the window is moved a little over it (in the still's pixels) to keep it in the middle.
   */
  turned: 30,
  moved: [10, -75],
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
  /** Monochrome: the whole form as one flat shape in one colour on a plain page, with no shading and no outlines. */
  mono: { page: '#f4f4f4', form: '#6e6e6e' },
  /**
   * Glass, the second form's look: each petal a thin sheet of light that the ones behind show through, so that where
   * many overlap, towards the centre, the form is densest and brightest. A petal is warm at the centre (`heart`), pearl
   * along its length (`body`) and tinted at its outer tip, the tint running from the top petal's (`high`) to the lowest
   * one's (`low`). `thin` and `dense` are how much of what is behind a petal it hides at its tip and at the centre.
   * A soft warm light stands behind the centre (`halo`: how strong), and every few seconds a faint light runs out along
   * each petal, one after another (`sheen`: how strong; `sweeps`: a second). All of it is kept low and diffused.
   * The glass answers a touch: it lights up softly under the pointer (`touch`), and a click sends one ring of light out
   * from the centre (`ring`). A petal does not pop into being: it gathers its light as it grows.
   */
  glass: { heart: '#ff9a5c', body: '#e9eeff', high: '#b7a6ff', low: '#7fdcf5', thin: 0.34, dense: 0.46, rim: 0.3, halo: 0.42, sheen: 0.16, sweeps: 0.11, touch: 0.42, ring: 0.5 },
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
function petal(half: Half, reached: number, open: number, curl: number, lift: number, own?: Own): { left: THREE.Vector3[]; right: THREE.Vector3[] } {
  const angle = THREE.MathUtils.degToRad(own?.angle ?? half.turn0 + half.turn * reached)
  const size = (settings.shut + (1 - settings.shut) * open) * (half.reach ? half.reach(angle) : half.grow ** reached) * (own?.long ?? 1)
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
const sky = new THREE.HemisphereLight('#ffffff', '#3a4650', 2.2)
scene.add(sky)
const sun = new THREE.DirectionalLight('#ffffff', 1.6)
sun.position.set(-3, -2, 8)
scene.add(sun)

/** The still's camera. Its picture is wider than the window shows, and its centre is off the middle, so the window looks through a part of it. */
const FRAME = 4000
const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(FRAME / 2 / still.lens)), 1, 0.1, 100)
/** Where the reference's eye stands. */
function standpoint(): THREE.Vector3 {
  const around = THREE.MathUtils.degToRad(still.around)
  const above = THREE.MathUtils.degToRad(still.above)
  return new THREE.Vector3(Math.cos(above) * Math.cos(around), Math.cos(above) * Math.sin(around), Math.sin(above)).multiplyScalar(still.away)
}
const eye = standpoint()
function stand(): void {
  camera.position.copy(eye)
  const forward = camera.position.clone().negate().normalize()
  const across = forward.clone().cross(new THREE.Vector3(0, 0, 1)).normalize()
  const up = across.clone().cross(forward)
  const roll = THREE.MathUtils.degToRad(still.roll - settings.turned)
  camera.up.copy(up.multiplyScalar(Math.cos(roll)).addScaledVector(across, -Math.sin(roll)))
  camera.lookAt(0, 0, 0)
}
stand()
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.target.set(0, 0, 0)

/**
 * The place in the eye's picture (in the still's pixels) that the middle of the window shows.
 * The picture is turned about the eye's own centre, so the middle of the still's frame has moved: the window follows it.
 */
function middle(): [number, number] {
  const turn = THREE.MathUtils.degToRad(settings.turned)
  const out = [still.wide / 2 - still.centre[0], still.tall / 2 - still.centre[1]]
  return [still.centre[0] + out[0] * Math.cos(turn) + out[1] * Math.sin(turn) + settings.moved[0], still.centre[1] - out[0] * Math.sin(turn) + out[1] * Math.cos(turn) + settings.moved[1]]
}
const reference = document.querySelector<HTMLImageElement>('#reference')!
function fit(): void {
  const wide = window.innerWidth
  const tall = window.innerHeight
  renderer.setSize(wide, tall, false)
  // The still's frame, fitted in the window; the window then shows this much of the still's picture, in its pixels.
  const scale = Math.min(wide / still.wide, tall / still.tall) * settings.fills
  const shown = [wide / scale, tall / scale]
  const [across, down] = middle()
  const from = [across - shown[0] / 2, down - shown[1] / 2]
  camera.setViewOffset(FRAME, FRAME, from[0] - (still.centre[0] - FRAME / 2), from[1] - (still.centre[1] - FRAME / 2), shown[0], shown[1])
  Object.assign(reference.style, { left: `${-from[0] * scale}px`, top: `${-from[1] * scale}px`, width: `${still.wide * scale}px`, height: `${still.tall * scale}px`, transformOrigin: `${still.centre[0] * scale}px ${still.centre[1] * scale}px`, transform: `rotate(${-settings.turned}deg)` })
}
window.addEventListener('resize', fit)
fit()

/**
 * The second form, V2: one wing of the same leaf, and its exact mirror image beside it, standing face on to the eye.
 * The tips of its petals end on a boundary that is not drawn and has the outline of a shield: nearly flat across the top,
 * round at the shoulders, then curving in to a point at the foot. Each petal is as long as it takes for its tip, as the
 * eye sees it, to touch that boundary in the direction the petal points; so the tips trace the shield, and go on touching
 * it as the wing fans open. The shoulders are round so that the lengths change smoothly from one petal to the next.
 */
const shield = {
  /** Half its width; the heights of its top, of its widest place, and of its foot; and how full its curves are below that place and above it. */
  wide: 1.5,
  top: 1.55,
  straight: 0.5,
  foot: -1.6,
  full: 2.2,
  square: 3.5,
}
/** Whether a place in the shield's own flat (across, up from its middle) lies inside it. */
function inside(across: number, up: number): boolean {
  if (up > shield.top || up < shield.foot) return false
  // Above its widest place the outline is a squared-off arch: flat on top, round at the shoulders.
  if (up > shield.straight) return Math.abs(across) <= shield.wide * (1 - ((up - shield.straight) / (shield.top - shield.straight)) ** shield.square) ** (1 / shield.square)
  const down = (shield.straight - up) / (shield.straight - shield.foot)
  return Math.abs(across) <= shield.wide * (1 - down ** shield.full)
}
/**
 * The wing. Its petals fan about one centre on the shield's middle line (`centre`, up from the shield's middle), the first
 * pointing up beside the middle line and each next turned downward from the last by one fixed step; the upper ones lie
 * over the lower ones. So the fan opens from that top petal, downward. The mirror image fans about the same centre, so
 * every petal of both wings has its inner tip there and turns about that one point.
 * Like the first form, the wing is one leaf under one rule: every petal is the same leaf with the same curve, and they
 * differ only in the way they point and in their length, which the shield sets. Neighbours overlap, so the wing reads
 * as one surface.
 * Its petals stand `apart` in depth, in clean order (see `ordered`).
 *
 * The pair is not shown as an exact mirror, which reads as stiff: it is drawn as if seen a little from one side
 * (`turned`). The whole leans (`lean`, degrees); the wing nearer the eye is a little larger (`near`: across and up),
 * and the further one narrower (`far`). The further wing stands wholly behind the nearer one (`behind`: how many times
 * further from the eye, along the same lines of sight), so the nearer lies over it where they meet at the centre.
 * The larger wing makes the pair heavier on its side, so the centre is moved a little the other way (`aside`).
 * The wings' lengths are still set by the shield as for an exact mirror, so the tips keep to it only nearly.
 */
const wing = { centre: -0.32, apart: 0.034, turned: { lean: 6, near: [1.08, 1.03], far: [0.78, 0.96], behind: 3, aside: 0.15 } }
/**
 * The shield's own flat: across, up, and towards the eye. Its middle is where the middle of the window looks, and it faces
 * the eye square on from there, upright in the picture. `heart` is its middle.
 */
function upright(): { flat: THREE.Matrix4; away: number; heart: THREE.Vector3 } {
  camera.updateMatrixWorld()
  const seen = new THREE.Matrix4().extractRotation(camera.matrixWorld)
  const [across, down] = middle()
  const heart = new THREE.Vector3(((across - still.centre[0]) * still.away) / still.lens, (-(down - still.centre[1]) * still.away) / still.lens, 0).applyMatrix4(seen)
  const toEye = eye.clone().sub(heart)
  const forward = toEye.clone().normalize()
  const side = new THREE.Vector3(0, 1, 0).transformDirection(seen).cross(forward).normalize()
  return { flat: new THREE.Matrix4().makeBasis(side, forward.clone().cross(side), forward).setPosition(heart), away: toEye.length(), heart }
}
const facing = upright()
const feathered: Half = {
  first: 0,
  last: 11,
  turn: 15,
  turn0: 97,
  grow: 1,
  rise: 0,
  // The first half's leaf, but ending at the centre: its round side is left out, so its inner end is a tip on the axis;
  // and it is fullest nearer that end, as a feather is.
  leaf: { ...near.leaf, head: 0.001, end: 0.2 },
  fans: true,
  starts: 0.3,
  breathes: 1.1,
  springs: 0.5,
  parts: 2.4,
  reach: (angle) => {
    // The petal's tip stands off the flat, towards the eye, so it is seen a little further out than it is: the length
    // is found by trying, until the tip as seen just touches the boundary.
    const lift = Math.tan(THREE.MathUtils.degToRad(near.leaf.liftTip))
    const seen = (long: number): boolean => {
      const wider = facing.away / (facing.away - long * lift)
      return inside(long * Math.cos(angle) * wider, (wing.centre + long * Math.sin(angle)) * wider)
    }
    let [short, long] = [0, 4]
    for (let step = 0; step < 30; step++) {
      const tried = (short + long) / 2
      if (seen(tried)) short = tried
      else long = tried
    }
    return short
  },
}
/**
 * The wing abstracted: the same wing brought down to what it takes to read it. It keeps the centre, the shield, the even
 * step and the way it opens, and has half as many petals, each one plain part: a point at the centre, fullest towards
 * its outer end and round there, with less curve. They are narrow enough to stand clear of one another, so the gaps
 * between them are part of the drawing, and the eye closes the shield from six tips a side.
 */
const reduced: Half = {
  ...feathered,
  last: 5,
  turn: 32,
  leaf: { ...feathered.leaf, blade: 0.135, tip: 0.5, end: 0.85, span: near.leaf.span * 0.6 },
}
/**
 * Where the nearer wing stands, and where the further one does: the mirror image, left and right changed over, each with
 * its own size and both leaning alike. `mirroredFlat` is the further wing on the shield's own flat; `mirrored` is the
 * same, set behind the nearer wing by enlarging it about the eye, which the eye cannot see.
 */
const leaning = facing.flat.clone().multiply(new THREE.Matrix4().makeTranslation(wing.turned.aside, wing.centre, 0)).multiply(new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(wing.turned.lean)))
const standing = leaning.clone().multiply(new THREE.Matrix4().makeScale(wing.turned.near[0], wing.turned.near[1], 1))
const mirroredFlat = leaning.clone().multiply(new THREE.Matrix4().makeScale(-wing.turned.far[0], wing.turned.far[1], 1))
const mirrored = new THREE.Matrix4()
  .makeTranslation(eye.x, eye.y, eye.z)
  .multiply(new THREE.Matrix4().makeScale(wing.turned.behind, wing.turned.behind, wing.turned.behind))
  .multiply(new THREE.Matrix4().makeTranslation(-eye.x, -eye.y, -eye.z))
  .multiply(mirroredFlat)

/**
 * A form is made of parts, each a half with its place: where it is put when the form is `open` (nothing: where it is made),
 * how far its petals are set apart in depth to stand in clean order (see `ordered`; 0: not at all), whether, shut,
 * its stack lies under the first half's, whether it has the glass look, and, for a part that answers a touch, where
 * it lies on the shield's flat as the eye sees it (which for a part set behind is not where it is put).
 */
type Part = { form: 'v1' | 'v2' | 'v2 abstract'; half: Half; placed: (open: number) => THREE.Matrix4 | undefined; apart: number; under: boolean; glass?: boolean; seen?: THREE.Matrix4 }
const parts: Part[] = [
  { form: 'v1', half: far, placed: placing, apart: 0, under: true },
  { form: 'v1', half: near, placed: () => undefined, apart: ordered.apart, under: false },
  { form: 'v2', half: feathered, placed: () => mirrored, apart: wing.apart, under: false, glass: true, seen: mirroredFlat },
  { form: 'v2', half: feathered, placed: () => standing, apart: wing.apart, under: false, glass: true, seen: standing },
  { form: 'v2 abstract', half: reduced, placed: () => mirrored, apart: wing.apart, under: false, glass: true, seen: mirroredFlat },
  { form: 'v2 abstract', half: reduced, placed: () => standing, apart: wing.apart, under: false, glass: true, seen: standing },
]
let form: Part['form'] = 'v1'

/** The petals of both forms: one sheet and one outline each, rebuilt whenever the opening changes; only the chosen form's are shown. A form's first part is drawn first, under the next. */
const sheet = new THREE.MeshStandardMaterial({ color: settings.petal, roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: false })
const outline = new THREE.LineBasicMaterial({ color: settings.edge })
const flat = new THREE.MeshBasicMaterial({ color: settings.mono.form, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: false })
/** What the glass look is told as time passes: the seconds gone by, and how open the form is. One pair for all its sheets. */
const passing = {
  time: { value: 0 },
  open: { value: 1 },
  // where the eye stands and how the shield's flat lies, so that every point can be found on that flat as the eye sees it
  eyeAt: { value: eye },
  toward: { value: new THREE.Vector3().setFromMatrixColumn(facing.flat, 2) },
  heartAt: { value: facing.heart },
  // the fan's centre on the flat; where the flat is touched, and how much (0 … 1); and the seconds since the last click
  hub: { value: new THREE.Vector3(wing.turned.aside, wing.centre, 0).applyMatrix4(facing.flat) },
  touch: { value: new THREE.Vector3() },
  touched: { value: 0 },
  rung: { value: 99 },
}
/** The glass look: a sheet of light. */
function glass(): THREE.ShaderMaterial {
  const look = settings.glass
  return new THREE.ShaderMaterial({
    uniforms: {
      ...passing,
      heart: { value: new THREE.Color(look.heart) },
      body: { value: new THREE.Color(look.body) },
      high: { value: new THREE.Color(look.high) },
      low: { value: new THREE.Color(look.low) },
      hides: { value: new THREE.Vector2(look.thin, look.dense) },
      lights: { value: new THREE.Vector3(look.rim, look.sheen, look.sweeps) },
      answers: { value: new THREE.Vector2(look.touch, look.ring) },
    },
    vertexShader: /* glsl */ `
      attribute float order;
      attribute float grown;
      uniform vec3 eyeAt;
      uniform vec3 toward;
      uniform vec3 heartAt;
      varying vec2 at;
      varying float which;
      varying float facing;
      varying float grew;
      varying vec3 onFlat;
      void main() {
        at = uv;
        which = order;
        grew = grown;
        facing = abs(normalize(normalMatrix * normal).z);
        // The same point as the eye sees it on the shield's flat, whatever its depth.
        vec3 sight = position - eyeAt;
        onFlat = eyeAt + sight * (dot(heartAt - eyeAt, toward) / dot(sight, toward));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 heart;
      uniform vec3 body;
      uniform vec3 high;
      uniform vec3 low;
      uniform vec2 hides;
      uniform vec3 lights;
      uniform vec2 answers;
      uniform vec3 hub;
      uniform vec3 touch;
      uniform float touched;
      uniform float rung;
      varying vec2 at;
      varying float which;
      varying float facing;
      varying float grew;
      varying vec3 onFlat;
      void main() {
        float inward = at.y;                       // 0 at the outer tip, 1 at the centre
        float edge = abs(at.x * 2.0 - 1.0);        // 0 down the middle of the petal, 1 at its edges
        // Tinted at the tip, pearl along the length, warm at the centre.
        vec3 colour = mix(mix(high, low, which), body, smoothstep(0.0, 0.5, inward));
        colour = mix(colour, heart, smoothstep(0.38, 1.0, inward) * 0.9);
        // Each sheet's own facing shows a little, as diffused light would show it.
        colour *= 0.84 + 0.16 * facing;
        // A light edge, and a faint light running out along the petal, each petal a little after the one above it.
        float rim = pow(edge, 3.0) * lights.x;
        float runs = fract(time * lights.z - which * 0.3);
        float sheen = smoothstep(0.16, 0.0, abs((1.0 - inward) - (runs * 1.6 - 0.3))) * lights.y;
        // The glass lights up softly where it is touched, and a click sends one ring of light out from the centre.
        float near = distance(onFlat, touch);
        float lit = exp(-near * near * 3.2) * touched * answers.x;
        float out1 = distance(onFlat, hub) - rung * 2.4;
        float ring = exp(-out1 * out1 * 9.0) * exp(-rung * 1.5) * answers.y;
        colour += vec3(rim + sheen + lit + ring);
        float covers = mix(hides.x, hides.y, smoothstep(0.0, 1.0, inward)) + rim + sheen * 0.6 + lit * 0.5 + ring * 0.4;
        // A petal gathers its light as it grows.
        gl_FragColor = vec4(colour, clamp(covers, 0.0, 0.94) * smoothstep(0.0, 0.75, grew));
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  })
}
/** The soft light behind the glass form's centre: wide and low, warm in the middle and cooler outward, slowly rising and falling. */
const halo = new THREE.Mesh(
  new THREE.PlaneGeometry(9, 9),
  new THREE.ShaderMaterial({
    uniforms: { ...passing, strong: { value: settings.glass.halo }, heart: { value: new THREE.Color(settings.glass.heart) }, cool: { value: new THREE.Color(settings.glass.high) } },
    vertexShader: /* glsl */ `
      varying vec2 at;
      void main() {
        at = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float open;
      uniform float strong;
      uniform vec3 heart;
      uniform vec3 cool;
      varying vec2 at;
      void main() {
        float out2 = dot(at, at);
        float glow = exp(-out2 * 7.0) * strong * open * (0.9 + 0.1 * sin(time * 0.6));
        gl_FragColor = vec4(mix(heart, cool, smoothstep(0.0, 0.5, out2)) * glow, glow);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  }),
)
halo.matrixAutoUpdate = false
halo.matrix.copy(standing).multiply(new THREE.Matrix4().makeTranslation(0, 0.25, -0.6))
halo.renderOrder = -1
halo.visible = false
scene.add(halo)
const glassy = glass()
const faint = Object.assign(outline.clone(), { transparent: true, opacity: 0.22 })
const stations = 2 * settings.fine - 1
const faces: number[] = []
for (let i = 0; i < stations - 1; i++) faces.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
const petals = parts.flatMap((part, layer) => {
  const half = part.half
  // The glass look has no drawn outline of its own to speak of: its edge is the light at the sheet's rim.
  const looks = part.glass
    ? { shaded: glassy, plain: flat, edge: faint }
    : { shaded: sheet, plain: flat, edge: outline }
  const count = half.last - half.first
  const turned = (index: number): number => THREE.MathUtils.degToRad(half.turn0 + half.turn * index)
  const long = (index: number): number => (half.reach ? half.reach(turned(index)) : half.grow ** index)
  return Array.from({ length: half.last - half.first + 1 }, (_, place) => {
    const index = half.first + place
    // How much petal there is behind this one in its half: the lengths of all the later petals but the last.
    let behind = 0
    for (let later = index; later < half.last; later++) behind += long(later)
    const body = new THREE.BufferGeometry()
    body.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
    body.setIndex(faces)
    // For the looks that need them: where each point is across the petal and along it from the tip, and the petal's place in its half.
    const across = new Float32Array(stations * 4)
    for (let i = 0; i < stations; i++) across.set([0, i / (stations - 1), 1, i / (stations - 1)], i * 4)
    body.setAttribute('uv', new THREE.BufferAttribute(across, 2))
    body.setAttribute('order', new THREE.BufferAttribute(new Float32Array(stations * 2).fill(count ? place / count : 0), 1))
    body.setAttribute('grown', new THREE.BufferAttribute(new Float32Array(stations * 2).fill(1), 1))
    const rim = new THREE.BufferGeometry()
    rim.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3))
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(body, looks.shaded)
    // The petals are solid and are laid one over another in drawing order: the far half first, and within a half the
    // larger petals first. Each petal's outline is drawn straight after its own sheet, so later petals cover it.
    mesh.renderOrder = layer * 100 + (half.last - index)
    const loop = new THREE.LineLoop(rim, looks.edge)
    loop.renderOrder = mesh.renderOrder + 0.5
    mesh.visible = loop.visible = part.form === form
    scene.add(mesh, loop)
    return { part, half, index, place, behind, body, rim, mesh, loop, looks }
  })
})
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
/** Where a part is touched, in its own half's flat: the direction of the touch from the centre (degrees), and how much it counts (0 … 1). */
function touching(part: Part): { way: number; much: number } {
  if (!part.seen) return { way: 0, much: 0 }
  const at = passing.touch.value.clone().applyMatrix4(part.seen.clone().invert())
  const out = Math.hypot(at.x, at.y)
  // A touch right at the centre, or well outside the form, parts nothing.
  const reach = THREE.MathUtils.smoothstep(out, 0.2, 0.7) * (1 - THREE.MathUtils.smoothstep(out, 2.3, 3))
  return { way: THREE.MathUtils.radToDeg(Math.atan2(at.y, at.x)), much: passing.touched.value * reach }
}
/**
 * Rebuilds every petal. `whole` is how open the form is and `curl` how far the petals' own bend has come. `openAt` gives how
 * far the gap before each petal has opened, from the petal's place in its half (0 the first … 1 the last), so that the
 * petals can fan out one after another.
 */
function shape(whole: number, openAt: (place: number) => number = () => whole, curl: number = whole): void {
  const opening = THREE.MathUtils.clamp(whole, 0, 1)
  const share = Math.min(opening / ordered.by, 1) * (1 + ordered.mid * 4 * opening * (1 - opening))
  for (const part of parts) {
    if (part.form !== form) continue
    const half = part.half
    const placed = part.placed(whole)
    // How far along its series each petal has come. The gaps between neighbours open one after another, and a petal's place is
    // the sum of the gaps before it: a gap can only open, so no petal ever passes its neighbour, whatever the timing.
    const count = half.last - half.first
    // A half that only fans keeps every gap between shut and open, but for a share of the swing past open if it settles
    // like a spring; the others swing as the stroke has it.
    const gap = (place: number): number => {
      const opens = openAt(place / count)
      if (!half.fans) return opens
      return opens > 1 ? 1 + (half.springs ?? 0) * (opens - 1) : Math.max(opens, 0)
    }
    // Where this part is touched, in its own half's flat: the way from the centre (degrees), and how strongly it counts.
    const felt = touching(part)
    let at = half.first * gap(0)
    for (const { part: its, index, place, behind, body, rim } of petals) {
      if (its !== part) continue
      if (place > 0) at += gap(place)
      const open = gap(place)
      // Shut, all the petals lie in one close stack, the mirrored half's under the first half's; each takes its own step
      // along the axis only as it opens.
      const lift = half.rise * at + settings.stacked * (part.under ? -(place + 1) : index) * (1 - open)
      let own: Own | undefined
      if (half.starts !== undefined) {
        // The petal turns from the first one's direction to its own, as far as its place in the fan has opened, and
        // grows from a start to its whole length as its own gap opens.
        const along = place > 0 ? at / place : 1
        const grown = THREE.MathUtils.smoothstep(open, 0, 1)
        // Open, it sways a very little, one petal after another: the fan breathes.
        const sway = (half.breathes ?? 0) * Math.sin(passing.time.value * 0.9 - place * 0.45) * grown
        const points = half.turn0 + half.turn * index * along
        // Touched, the petals part: those to either side of the touch lean away from it, most at a little distance.
        const aside = (((points - felt.way + 540) % 360) - 180) / 14
        const leans = (half.parts ?? 0) * felt.much * aside * Math.exp(0.5 - 0.5 * aside * aside) * grown
        own = { angle: points + sway + leans, long: half.starts + (1 - half.starts) * grown }
        ;(body.getAttribute('grown') as THREE.BufferAttribute).array.fill(grown)
        body.getAttribute('grown').needsUpdate = true
      }
      const { left, right } = half.fans ? petal(half, at, 1, 1, lift, own) : petal(half, at, whole, curl, lift, own)
      for (const point of [...left, ...right]) {
        if (placed) point.applyMatrix4(placed)
        // The petals stand in order of depth: each is brought towards the eye along its lines of sight, by the lengths
        // of the later petals behind it (see `ordered`).
        if (part.apart) point.sub(eye).multiplyScalar(1 - part.apart * behind * (half.fans ? 1 : share)).add(eye)
      }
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
  bend.value = `${Math.round(parts.find((part) => part.form === form)!.half.leaf.span * (form === 'v1' ? open : 1))}°`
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
/**
 * V1 or V2. V2 is lit from straight ahead and above, so that its two wings are shaded alike; V1 keeps its own light.
 */
const about = document.querySelector<HTMLElement>('#about')!
const words = {
  v1: about.textContent ?? '',
  v2: 'V2: one wing of that same leaf and its mirror image, drawn as if seen a little from one side, so the nearer wing is larger and lies over the further one. Every petal of both wings has its inner tip on one centre and turns about it by one even step, and is as long as it takes for its outer tip to end on an unseen boundary shaped like a shield, so the tips trace the shield, very nearly. It is drawn as thin sheets of light that show one another through, warm at the centre. It breathes a little when open, lights up and parts where you touch it, and a click sends a ring of light through it. Play fans it open from the top like a stack of cards, each petal growing as it goes, petal after petal, at an eagle\u2019s or an owl\u2019s pace, six times slower than life.',  'v2 abstract': 'V2, abstracted: the same wing and its mirror image brought down to what it takes to read them. Six petals a side, each one plain part with a point at the centre and a round outer end, standing clear of one another, so the gaps between them are part of the drawing and the eye closes the shield from their tips. Same centre, same even step, same glass and the same opening as V2.',
}
/** Shows the chosen form: V1, V2, or V2 abstracted. */
let abstracted = false
function choose(version: 'v1' | 'v2'): void {
  form = version === 'v1' ? 'v1' : abstracted ? 'v2 abstract' : 'v2'
  const second = form !== 'v1'
  for (const other of ['v1', 'v2']) document.querySelector(`#${other}`)!.setAttribute('aria-pressed', String(other === version))
  abstract.setAttribute('aria-pressed', String(second && abstracted))
  for (const { part, mesh, loop } of petals) mesh.visible = loop.visible = part.form === form
  halo.visible = second && mono.getAttribute('aria-pressed') !== 'true'
  about.textContent = words[form]
  sun.position.copy(second ? new THREE.Vector3(0, 3, 8).transformDirection(facing.flat).multiplyScalar(8) : new THREE.Vector3(-3, -2, 8))
  sky.position.copy(second ? new THREE.Vector3(0, 1, 0).transformDirection(facing.flat) : new THREE.Vector3(0, 1, 0))
  set(Number(slider.value))
}
for (const name of ['v1', 'v2'] as const) document.querySelector<HTMLButtonElement>(`#${name}`)!.addEventListener('click', () => choose(name))
/** Abstract on or off. It is a way of drawing the second form, so turning it on shows that form. */
const abstract = document.querySelector<HTMLButtonElement>('#abstract')!
abstract.addEventListener('click', () => {
  abstracted = form === 'v1' ? true : !abstracted
  choose('v2')
})
/** Monochrome on or off: one flat colour for every petal and no outlines, on a plain page; or the shaded, outlined form. */
const mono = document.querySelector<HTMLButtonElement>('#mono')!
mono.addEventListener('click', () => {
  const on = mono.getAttribute('aria-pressed') !== 'true'
  mono.setAttribute('aria-pressed', String(on))
  document.body.classList.toggle('mono', on)
  scene.background = new THREE.Color(on ? settings.mono.page : settings.page)
  halo.visible = form !== 'v1' && !on
  for (const { mesh, looks } of petals) {
    mesh.material = on ? looks.plain : looks.shaded
    looks.edge.visible = !on
  }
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

/** Those who ask for less motion get the form without its breathing, its running light and its answer to a touch. */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
/** The pointer on the shield's flat: where it is, whether it is over the page, and when the form was last clicked. */
const pointer = { over: false, clicked: -99, ray: new THREE.Raycaster(), flat: new THREE.Plane().setFromNormalAndCoplanarPoint(passing.toward.value, facing.heart) }
canvas.addEventListener('pointermove', (event) => {
  pointer.ray.setFromCamera(new THREE.Vector2((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2), camera)
  pointer.over = pointer.ray.ray.intersectPlane(pointer.flat, passing.touch.value) !== null
})
canvas.addEventListener('pointerleave', () => (pointer.over = false))
canvas.addEventListener('click', () => (pointer.clicked = performance.now() / 1000))
let before = 0
renderer.setAnimationLoop((now) => {
  const passed = Math.min((now - before) / 1000, 0.1)
  before = now
  passing.time.value = calm.matches ? 0 : now / 1000
  passing.open.value = Number(slider.value)
  // The touch comes on and goes off softly.
  passing.touched.value += ((pointer.over && !calm.matches ? 1 : 0) - passing.touched.value) * (1 - Math.exp(-passed * 7))
  passing.rung.value = calm.matches ? 99 : now / 1000 - pointer.clicked
  // A form that breathes is rebuilt every frame, also when it is only standing open.
  if (!playing && !calm.matches && parts.some((part) => part.form === form && part.half.breathes)) shape(Number(slider.value))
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
    bend.value = `${Math.round(parts.find((part) => part.form === form)!.half.leaf.span * (form === 'v1' ? Math.min(opened(stroke, time - (stroke.spread / 2 + stroke.follow) * beat), 1) : 1))}°`
    shape(whole, (place) => opened(stroke, time - place * stroke.spread * beat), opened(stroke, time - (stroke.spread / 2 + stroke.follow) * beat))
  }
  controls.update()
  renderer.render(scene, camera)
})
