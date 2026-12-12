import './aurora.css'
import './moodboard.css'
import { createLight, type Entrance, type Look } from './light'

/**
 * Aurora light: a motion moodboard for the entrance.
 * Every tile is one shape carrying the light, playing one mood of the same entrance again and again, so that moods and
 * shapes can be compared side by side. The entrance is the chosen one, the first way in of light.ts: the light spreads
 * outward from a point, on one clock, with a soft, warm, deep front. Nothing here is a different animation; a mood is
 * three numbers. It spreads by plain distance from its point, so it suits any shape, and the standing light it leaves
 * follows the shape because the shader is told how round it is.
 */
const settings = {
  /**
   * A mood: seconds the light takes to arrive everywhere; how it is eased (1 is an even pace, higher leaves faster and
   * arrives more gently); how strong its front is (1 is the chosen strength).
   */
  moods: {
    calm: { words: 'Calm', seconds: 3.6, ease: 1.4, strong: 0.5 },
    first: { words: 'First, as chosen', seconds: 2.6, ease: 1.7, strong: 1 },
    fast: { words: 'Fast', seconds: 1.6, ease: 1.7, strong: 1 },
    snap: { words: 'Snap', seconds: 1.0, ease: 2.2, strong: 0.8 },
    expressive: { words: 'Expressive', seconds: 2.2, ease: 2.6, strong: 1.3 },
    bloom: { words: 'Bloom', seconds: 4.0, ease: 1.2, strong: 1.2 },
  },
  /** A shape: its CSS class (which gives it its size) and how round it is, 0 (rectangle) to 1 (shorter side a half circle). */
  shapes: {
    wide: { words: 'Panel', round: 0 },
    card: { words: 'Card', round: 0.3 },
    circle: { words: 'Circle', round: 1 },
    pill: { words: 'Pill', round: 1 },
    phone: { words: 'Phone', round: 0.5 },
    squircle: { words: 'Rounded square', round: 0.55 },
    banner: { words: 'Banner', round: 0.4 },
  },
  /** Where the light can come in, as fractions of the shape from its top left. */
  doors: {
    'top right': { x: 1, y: 0 },
    'top left': { x: 0, y: 0 },
    top: { x: 0.5, y: 0 },
    left: { x: 0, y: 0.5 },
    right: { x: 1, y: 0.5 },
    bottom: { x: 0.5, y: 1 },
  },
  tiles: [
    { shape: 'wide', mood: 'first', ground: 'cloud', door: 'top right' },
    { shape: 'wide', mood: 'fast', ground: 'black', door: 'left' },
    { shape: 'card', mood: 'expressive', ground: 'cloud', door: 'top left' },
    { shape: 'card', mood: 'calm', ground: 'black', door: 'bottom' },
    { shape: 'circle', mood: 'fast', ground: 'cloud', door: 'top' },
    { shape: 'circle', mood: 'expressive', ground: 'black', door: 'left' },
    { shape: 'pill', mood: 'snap', ground: 'black', door: 'left' },
    { shape: 'pill', mood: 'first', ground: 'cloud', door: 'right' },
    { shape: 'phone', mood: 'expressive', ground: 'cloud', door: 'top' },
    { shape: 'squircle', mood: 'bloom', ground: 'black', door: 'top right' },
    { shape: 'banner', mood: 'fast', ground: 'cloud', door: 'left' },
    { shape: 'squircle', mood: 'snap', ground: 'cloud', door: 'bottom' },
  ] as const,
  /** The two grounds, with the numbers used in Figma. Each tile's seed and direction are moved on, so no two are alike. */
  grounds: {
    cloud: { surface: 1, energy: 0.7, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: null },
    black: { surface: 1, energy: 0.75, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: '#242422' },
  } satisfies Record<string, Look>,
  step: { seed: 7, direction: 47 },
  /** The front reaches full strength after this share of the way, then fades until the light has arrived. */
  rise: 0.12,
  /** A tile's round: after the light has settled it stands for `stands` seconds, fades out over `leaves`, and comes in again. */
  stands: 1.8,
  leaves: 0.45,
  /** Each tile starts this many seconds after the one before it, so the board does not move as one. */
  apart: 0.3,
  /** Canvas pixels for each CSS pixel, at most; and the most canvas pixels one shape is drawn with. */
  sharp: 2,
  budget: 70_000,
  /** Pictures a second. */
  rate: 60,
}

type Tile = {
  box: HTMLElement
  look: Look
  mood: (typeof settings.moods)[keyof typeof settings.moods]
  from: { x: number; y: number }
  under: CanvasRenderingContext2D
  over: CanvasRenderingContext2D
  /** The moment, on the board's clock, at which its light last started to come in. */
  began: number
  seen: boolean
}

const light = createLight()
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
/** With ?keep in the address the board draws only when asked (window.board.at), for taking pictures of exact moments. */
const kept = new URLSearchParams(location.search).has('keep')
const holder = document.querySelector<HTMLElement>('#tiles')!
const tiles: Tile[] = []

function layer(name: string): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.className = name
  canvas.setAttribute('aria-hidden', 'true')
  return canvas.getContext('2d')!
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

/** Build the tiles: a plinth, the shape on it, and the tile's settings in words. */
function prepare(): void {
  settings.tiles.forEach((spec, n) => {
    const mood = settings.moods[spec.mood], shape = settings.shapes[spec.shape]
    const base = settings.grounds[spec.ground]
    const look: Look = { ...base, seed: base.seed + n * settings.step.seed, direction: (base.direction + n * settings.step.direction) % 360, round: shape.round }
    const figure = document.createElement('figure')
    figure.className = 'tile'
    figure.innerHTML = `<div class="plinth"><div class="shape ${spec.shape} ${spec.ground}" tabindex="0" role="button" aria-label="${mood.words} on a ${shape.words.toLowerCase()}: play again"></div></div>
      <figcaption><strong>${mood.words}</strong>${shape.words} · ${mood.seconds.toFixed(1)} s · ease ${mood.ease} · front ${percent(mood.strong)} · from the ${spec.door}</figcaption>`
    holder.append(figure)
    const box = figure.querySelector<HTMLElement>('.shape')!
    const under = layer('under'), over = layer('over')
    box.append(under.canvas, over.canvas)
    const tile: Tile = { box, look, mood, from: { ...settings.doors[spec.door] }, under, over, began: n * settings.apart, seen: false }
    tiles.push(tile)
    box.addEventListener('click', (event) => {
      const rect = box.getBoundingClientRect()
      tile.from = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }
      tile.began = clock()
    })
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      tile.began = clock()
    })
  })
}

/** Keep each shape's canvases and corner radius in step with its size, and note which shapes are in view. */
function watch(): void {
  const of = new Map<Element, Tile>(tiles.map((tile) => [tile.box, tile]))
  const sized = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const tile = of.get(target)!
      const wide = target.clientWidth, tall = target.clientHeight
      const ratio = Math.min(devicePixelRatio, settings.sharp, Math.sqrt(settings.budget / (wide * tall)))
      for (const { canvas } of [tile.under, tile.over]) {
        canvas.width = Math.round(wide * ratio)
        canvas.height = Math.round(tall * ratio)
      }
      tile.box.style.borderRadius = `${((tile.look.round ?? 0) * Math.min(wide, tall)) / 2}px`
      if (!kept) draw(tile, clock())
    }
  })
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) of.get(entry.target)!.seen = entry.isIntersecting
  })
  for (const { box } of tiles) {
    sized.observe(box)
    seen.observe(box)
  }
}

let started = performance.now() / 1000
/** Seconds on the board's clock. */
function clock(): number {
  return performance.now() / 1000 - started
}

/** Draw one tile as it is at `now` on the board's clock, and move it on to its next round when this one is over. */
function draw(tile: Tile, now: number): void {
  if (still) {
    light?.paint(tile.under, tile.over, tile.look, 0)
    return
  }
  const settled = tile.mood.seconds
  let since = now - tile.began
  if (since >= settled + settings.stands + settings.leaves) {
    tile.began = now
    since = 0
  }
  let entrance: Entrance | undefined
  if (since < settled) {
    const part = Math.max(0, since) / settled
    entrance = { kind: 'spread', x: tile.from.x, y: tile.from.y, travel: 1 - (1 - part) ** tile.mood.ease, surge: tile.mood.strong * Math.min(1, part / settings.rise) * (1 - part) ** 1.2 }
  }
  light?.paint(tile.under, tile.over, tile.look, now, entrance)
  // At the end of its round the light fades out, so that it never cuts to nothing before it comes in again.
  const leaving = Math.min(1, Math.max(0, (since - settled - settings.stands) / settings.leaves))
  const shown = String(1 - leaving * leaving * (3 - 2 * leaving))
  tile.under.canvas.style.opacity = shown
  tile.over.canvas.style.opacity = shown
}

function play(): void {
  let last = 0
  function frame(time: number): void {
    requestAnimationFrame(frame)
    if (time - last < 1000 / settings.rate - 2) return
    last = time
    const now = clock()
    for (const tile of tiles) if (tile.seen) draw(tile, now)
  }
  requestAnimationFrame(frame)
}

/** Start every tile again, one after the other. */
function again(): void {
  started = performance.now() / 1000
  tiles.forEach((tile, n) => (tile.began = n * settings.apart))
}

prepare()
if (light) {
  watch()
  document.querySelector('#all')!.addEventListener('click', again)
  if (kept) {
    /** Draw every tile as it is `at` seconds after the board started. */
    const hook = {
      at(at: number): void {
        tiles.forEach((tile, n) => (tile.began = n * settings.apart))
        // Walk the rounds forward so that a tile already in a later round is drawn in that round.
        for (const tile of tiles) {
          const round = tile.mood.seconds + settings.stands + settings.leaves
          tile.began += Math.max(0, Math.floor((at - tile.began) / round)) * round
          draw(tile, at)
        }
      },
    }
    Object.assign(window, { board: hook })
  } else if (still) {
    for (const tile of tiles) draw(tile, 0)
  } else play()
} else {
  const message = document.querySelector<HTMLElement>('#message')!
  message.textContent = 'This browser cannot draw the light: it needs WebGL 2.'
  message.hidden = false
}
