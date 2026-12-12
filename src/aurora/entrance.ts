import './aurora.css'
import './entrance.css'
import { createLight, type Entrance, type Look } from './light'

/**
 * Aurora light, expression 01: the entrance. Two ways in, to compare.
 *
 * "First" is the chosen one (the user's choice, 13 Dec 2026): one clock. The light spreads outward from a point, eased,
 * and everything about it follows that one number: its front is soft and uneven, and warmer, brighter and deeper than
 * the standing light. Because it spreads by plain distance from its point, it works in any shape.
 *
 * "Proactive" was built from the motion research (reports/Mature UI motion design.md in the website folder): the light
 * gathers where it comes in, two fronts run round the edge as a spring and meet by the page's button, the words answer
 * as they meet, and the drift comes to rest. It is kept here to compare against, not as the direction.
 *
 * With either, the Front slider sets how strong the front is, and for someone who has asked for reduced motion the
 * light does not travel: it fades up where it stands, still. With Proactive, a key press or scroll hurries the light along.
 *
 * The light is soft, so the stage is drawn with a fixed budget of pixels and stretched: at full size one frame took
 * longer to draw than a screen shows it for, and the entrance stuttered.
 */
const settings = {
  /** The two grounds, with the numbers used in Figma. */
  grounds: {
    cloud: { surface: 1, energy: 0.7, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: null },
    black: { surface: 1, energy: 0.75, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: '#242422' },
  } satisfies Record<string, Look>,
  /** Places the light can come in from, as fractions of the stage from its top left. The first is used when the page opens. */
  doors: [
    { words: 'Top right', x: 1.04, y: -0.06 },
    { words: 'Top', x: 0.5, y: -0.06 },
    { words: 'Left', x: -0.04, y: 0.5 },
    { words: 'Bottom', x: 0.5, y: 1.06 },
    { words: 'Centre', x: 0.5, y: 0.5 },
  ],
  /** The first way in. */
  spread: {
    words: 'First',
    /** Seconds the light takes to arrive everywhere. */
    seconds: 2.6,
    /** How the spread is eased: 1 is an even pace; higher leaves faster and arrives more gently. */
    ease: 1.7,
    /** The front reaches full strength after this share of the way, then fades until the light has arrived. */
    rise: 0.12,
  },
  /** The second way in. */
  arms: {
    words: 'Proactive',
    /** Seconds the fronts take to travel, by the width of the stage in CSS pixels: longer on a wider stage. */
    seconds: [{ under: 600, seconds: 0.9 }, { under: 1600, seconds: 1.1 }, { under: Infinity, seconds: 1.3 }],
    /** The fronts meet at this share of their seconds (where the spring is 90% of the way); the words answer `answers` seconds later. */
    meets: 0.619,
    answers: 0.06,
    /** Seconds after the fronts meet until brightness and colour have settled everywhere; from then the shader draws the standing light. */
    settles: 1.9,
    /**
     * How strong the front is when the page opens, 0 to 1 (see the Front slider). Measured on this page: up to about 0.5
     * no place gets more than a tenth of full brightness brighter than the standing light would be there; above that a
     * few do, for a moment. It opens above that line, at the fast, expressive setting asked for.
     */
    front: 0.7,
    /** How much deeper than the standing light the front reaches at its fastest and strongest. */
    deeper: 0.8,
    /** A key press or scroll while the light comes in runs the entrance this many times faster. */
    hurry: 3,
    /**
     * The drift of the standing light. It keeps its pace for `holds` seconds, then slows to rest over `slows` seconds.
     * Moving the pointer wakes it: back to pace within `wakes` seconds, and held for `stays` seconds after the last move.
     */
    drift: { holds: 3.5, slows: 1.5, wakes: 0.6, stays: 2.5 },
  },
  /** The range the seconds slider gives. */
  range: { min: 0.8, max: 6, step: 0.1 },
  /** Reduced motion: seconds for the standing light to fade up. */
  fade: 0.6,
  /** Canvas pixels for each CSS pixel, at most; and the most canvas pixels the stage is drawn with, whatever its size. */
  sharp: 2,
  budget: 450_000,
  /** Pictures a second once the light stands. While it comes in, every frame is drawn. */
  rate: 30,
}

type Ground = keyof typeof settings.grounds
type Way = 'arms' | 'spread'
type Point = { x: number; y: number }

const light = createLight()
/** Reduced motion: as the visitor has asked for it, or as chosen in the panel to see it. */
let still = matchMedia('(prefers-reduced-motion: reduce)').matches
/** With ?keep in the address the page draws only when asked (window.entrance.at), for taking pictures of exact moments. */
const kept = new URLSearchParams(location.search).has('keep')
const stage = document.querySelector<HTMLElement>('#stage')!
const again = document.querySelector<HTMLElement>('#again')!
const dials = document.querySelector<HTMLElement>('#dials')!
const under = layer('under'), over = layer('over')

let ground: Ground = 'cloud'
let way: Way = 'spread'
let from: Point = { x: settings.doors[0].x, y: settings.doors[0].y }
/** Seconds chosen with the slider for each way in; until one is chosen, the way's own. */
const chosen: Partial<Record<Way, number>> = {}
/** How strong the front is with each way in, 0 to 1. First opens at full strength, as it was chosen. */
const fronts: Record<Way, number> = { spread: 1, arms: settings.arms.front }
/** Seconds since the light started to come in, on the entrance's own clock (which a key press can hurry). */
let since = 0
let hurried = false
/** The clock the standing light drifts by, and how fast it is running: 1 is its pace, 0 is at rest. */
let drift = 0
let pace = 1
/** When the pointer last moved, in seconds on the page's clock. */
let touched = -Infinity

function layer(name: string): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.className = name
  canvas.setAttribute('aria-hidden', 'true')
  return canvas.getContext('2d')!
}

function now(): number {
  return performance.now() / 1000
}

/** Seconds the light takes with the way in now chosen. */
function seconds(): number {
  const own = chosen[way]
  if (own) return own
  if (way === 'spread') return settings.spread.seconds
  return settings.arms.seconds.find((step) => stage.clientWidth < step.under)!.seconds
}

/** The edge point nearest the button: where the two arms meet. */
function meeting(): Point {
  const box = stage.getBoundingClientRect(), button = again.getBoundingClientRect()
  const x = (button.left + button.width / 2 - box.left) / box.width
  const y = (button.top + button.height / 2 - box.top) / box.height
  const edges = [
    { gap: y * box.height, at: { x, y: 0 } },
    { gap: (1 - y) * box.height, at: { x, y: 1 } },
    { gap: x * box.width, at: { x: 0, y } },
    { gap: (1 - x) * box.width, at: { x: 1, y } },
  ]
  return edges.reduce((nearest, edge) => (edge.gap < nearest.gap ? edge : nearest)).at
}

/** Where the light is on its way in. Nothing once it has arrived and settled. */
function entrance(): Entrance | undefined {
  if (still) return undefined
  const whole = seconds()
  if (way === 'spread') {
    const part = since / whole
    if (part >= 1) return undefined
    return { kind: 'spread', ...from, travel: 1 - (1 - part) ** settings.spread.ease, surge: fronts.spread * Math.min(1, part / settings.spread.rise) * (1 - part) ** 1.2 }
  }
  if (since >= whole * settings.arms.meets + settings.arms.settles) return undefined
  const to = meeting()
  return { kind: 'arms', ...from, toX: to.x, toY: to.y, since, seconds: whole, strong: fronts.arms, deeper: settings.arms.deeper }
}

/** Have the fronts met, so that the words answer? With the first way in, and with reduced motion, the words never wait. */
function met(): boolean {
  return still || way === 'spread' || since >= seconds() * settings.arms.meets + settings.arms.answers
}

/** Move both clocks on by `dt` seconds. */
function step(dt: number): void {
  since += dt * (hurried ? settings.arms.hurry : 1)
  if (way === 'spread') {
    pace = 1
    drift += dt
    return
  }
  const { holds, slows, wakes, stays } = settings.arms.drift
  const awake = since < holds || now() - touched < stays
  pace = awake ? Math.min(1, pace + dt / wakes) : Math.max(0, pace - dt / slows)
  drift += dt * pace * pace * (3 - 2 * pace)
}

function draw(): void {
  light?.paint(under, over, settings.grounds[ground], still ? 0 : drift, entrance())
  stage.classList.toggle('met', met())
}

/** Let the light in again, from the point given or from where it last came in. */
function enter(point?: Point, marked = false): void {
  if (point) from = point
  since = 0
  hurried = false
  pace = 1
  stage.classList.remove('fading')
  if (still) {
    void stage.offsetWidth
    stage.classList.add('fading')
  }
  if (marked) mark()
  show()
  if (!kept) draw()
}

/** A small ring where the light was let in, if that is on the stage. */
function mark(): void {
  stage.querySelector('.mark')?.remove()
  if (from.x < 0 || from.x > 1 || from.y < 0 || from.y > 1) return
  const ring = document.createElement('span')
  ring.className = 'mark'
  ring.style.left = `${from.x * 100}%`
  ring.style.top = `${from.y * 100}%`
  ring.addEventListener('animationend', () => ring.remove())
  stage.append(ring)
}

function choices(words: string, key: string, each: { value: string; words: string }[]): string {
  return `<div class="surface">${words}<span>${each.map((one) => `<button type="button" data-${key}="${one.value}">${one.words}</button>`).join('')}</span></div>`
}

function panel(): void {
  const { range } = settings
  dials.innerHTML = `<h3><span>Entrance</span><button class="reset" type="button">Replay</button></h3>
    ${choices('Way in', 'way', [{ value: 'spread', words: settings.spread.words }, { value: 'arms', words: settings.arms.words }])}
    <label>Seconds<output></output><input type="range" data-key="seconds" min="${range.min}" max="${range.max}" step="${range.step}" /></label>
    <label>Front<output></output><input type="range" data-key="front" min="0" max="1" step="0.05" /></label>
    ${choices('From', 'door', settings.doors.map((door, n) => ({ value: String(n), words: door.words })))}
    ${choices('Ground', 'ground', [{ value: 'cloud', words: 'Cloud' }, { value: 'black', words: 'Black' }])}
    ${choices('Motion', 'motion', [{ value: 'full', words: 'Full' }, { value: 'reduced', words: 'Reduced' }])}`
  dials.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    if (input.dataset.key === 'front') fronts[way] = Number(input.value)
    else chosen[way] = Number(input.value)
    enter()
  })
  dials.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button')
    if (!button) return
    if (button.dataset.way) way = button.dataset.way as Way
    if (button.dataset.motion) still = button.dataset.motion === 'reduced'
    if (button.dataset.ground) {
      ground = button.dataset.ground as Ground
      stage.classList.toggle('black', ground === 'black')
    }
    const door = button.dataset.door ? settings.doors[Number(button.dataset.door)] : undefined
    enter(door && { x: door.x, y: door.y })
  })
}

/** Put the current choices in the panel. */
function show(): void {
  for (const input of dials.querySelectorAll<HTMLInputElement>('input')) {
    const isFront = input.dataset.key === 'front'
    input.value = String(isFront ? fronts[way] : seconds())
    input.previousElementSibling!.textContent = isFront ? `${Math.round(fronts[way] * 100)}%` : seconds().toFixed(1)
  }
  for (const button of dials.querySelectorAll<HTMLElement>('.surface button')) {
    const { way: itsWay, ground: itsGround, motion, door } = button.dataset
    const its = door ? settings.doors[Number(door)] : undefined
    button.setAttribute('aria-pressed', String(itsWay === way || itsGround === ground || motion === (still ? 'reduced' : 'full') || (!!its && its.x === from.x && its.y === from.y)))
  }
}

/** Keep the canvases the size of the stage. */
function watch(): void {
  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, settings.sharp, Math.sqrt(settings.budget / (stage.clientWidth * stage.clientHeight)))
    for (const { canvas } of [under, over]) {
      canvas.width = Math.round(stage.clientWidth * ratio)
      canvas.height = Math.round(stage.clientHeight * ratio)
    }
    if (!kept) {
      show()
      draw()
    }
  }).observe(stage)
}

function play(): void {
  let before = now(), drawn = 0, coming = true
  function frame(time: number): void {
    requestAnimationFrame(frame)
    const at = time / 1000
    const dt = Math.min(0.1, Math.max(0, at - before))
    before = at
    if (still) return
    step(dt)
    const was = coming
    coming = entrance() !== undefined
    // While the light comes in every frame is drawn, and one more as it lands. After that, fewer; at rest, none.
    if (!coming && !was && (pace === 0 || at - drawn < 1 / settings.rate)) return
    drawn = at
    draw()
  }
  requestAnimationFrame(frame)
}

stage.style.setProperty('--fade', `${settings.fade}s`)
stage.prepend(under.canvas, over.canvas)
if (light) {
  watch()
  panel()
  stage.addEventListener('click', (event) => {
    const box = stage.getBoundingClientRect()
    enter({ x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }, true)
  })
  again.addEventListener('click', (event) => {
    event.stopPropagation()
    enter()
  })
  addEventListener('pointermove', () => (touched = now()))
  for (const kind of ['keydown', 'wheel'] as const) addEventListener(kind, () => (hurried = way === 'arms'), { passive: true })
  enter()
  if (kept) {
    /** Draw the moment `at` seconds after the light started, optionally let in from another point. Says whether the words have answered. */
    const hook = {
      at(at: number, x = from.x, y = from.y): boolean {
        from = { x, y }
        since = 0
        drift = 0
        pace = 1
        hurried = false
        touched = -Infinity
        for (let done = 0; done < at; done += 1 / 60) step(Math.min(1 / 60, at - done))
        draw()
        return met()
      },
      /** Draw the standing light as it would be at that same moment had it always been there, to measure the entrance against. */
      stand(at: number): void {
        hook.at(at)
        light?.paint(under, over, settings.grounds[ground], drift)
      },
      /** Set how strong the front is, 0 to 1. */
      front(strong: number): void {
        fronts[way] = strong
      },
    }
    Object.assign(window, { entrance: hook })
  } else play()
} else {
  dials.hidden = true
  const message = document.querySelector<HTMLElement>('#message')!
  message.textContent = 'This browser cannot draw the light: it needs WebGL 2.'
  message.hidden = false
}
