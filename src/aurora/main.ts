import './aurora.css'
import { createLight, type Look } from './light'

/**
 * Aurora light: an uneven band of colour lying inside the edge of whatever it is put on.
 * In Figma it is a shader effect. Here the same shader (light.ts, carried over line for line) draws it live:
 * - behind the top of a page, as its ground;
 * - over a card, each card with a seed and direction of its own;
 * - on a panel with a fill of its own, black or Cloud.
 * Every element marked data-look in aurora.html carries one light. Choosing one puts its settings in the small panel,
 * which has the same settings, with the same names and ranges, as the shader has in Figma.
 * At the moment the page opens (time 0) each light is the still that Figma exports: checked against an exported card, the
 * two differ by under 1% a pixel on average.
 */
const settings = {
  /** The looks an element can ask for by name. The numbers are the ones used in Figma. */
  looks: {
    /** Behind a large light area: the layer is see-through, so only the light is drawn. */
    ground: { surface: 1, energy: 0.7, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: null },
    /** Over a card: the same, a little shallower and quieter. */
    card: { surface: 1, energy: 0.55, depth: 0.4, direction: 143, seed: 12, speed: 1, fill: null },
    /** On a black panel, as the shader comes. */
    dark: { surface: 1, energy: 0.75, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: '#242422' },
    /** On a Cloud panel, with the surface set to Cloud. */
    cloud: { surface: 0, energy: 0.75, depth: 0.5, direction: 143, seed: 12, speed: 1, fill: '#f2f1ed' },
  } satisfies Record<string, Look>,
  /** An element's data-n moves its seed and direction on by this much for each step, so lights of one look differ. */
  step: { seed: 7, direction: 47 },
  /** Canvas pixels for each CSS pixel, at most. A light wider than `wide` CSS pixels is soft enough to be drawn at `sharpWide`. */
  sharp: 2,
  wide: 900,
  sharpWide: 1,
  /** Pictures a second. The light drifts slowly, so this is plenty. */
  rate: 30,
  /** The sliders, as in Figma. */
  dials: [
    { key: 'energy', words: 'Energy', min: 0, max: 1, step: 0.01 },
    { key: 'depth', words: 'Edge depth', min: 0, max: 1, step: 0.01 },
    { key: 'direction', words: 'Direction', min: 0, max: 360, step: 1 },
    { key: 'seed', words: 'Seed', min: 0, max: 100, step: 0.1 },
    { key: 'speed', words: 'Speed', min: 0, max: 3, step: 0.05 },
  ] as const,
  /** The two surfaces the colours can be worked out for, by the shader's own values. */
  surfaces: [{ value: 0, words: 'Cloud' }, { value: 1, words: 'Black' }],
}

/** A setting a slider can change. */
type Dial = (typeof settings.dials)[number]['key']

type Specimen = {
  box: HTMLElement
  words: string
  look: Look
  first: Look
  under: CanvasRenderingContext2D
  over: CanvasRenderingContext2D
  seen: boolean
}

const light = createLight()
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const specimens: Specimen[] = []
const dials = document.querySelector<HTMLElement>('#dials')!
let chosen: Specimen | undefined

function seconds(): number {
  return still ? 0 : performance.now() / 1000
}

function draw(specimen: Specimen): void {
  light?.paint(specimen.under, specimen.over, specimen.look, seconds())
}

function layer(name: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.className = name
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}

/** Give every marked element its two canvases and its look. */
function prepare(): void {
  for (const box of document.querySelectorAll<HTMLElement>('[data-look]')) {
    const base = settings.looks[box.dataset.look as keyof typeof settings.looks]
    const n = Number(box.dataset.n ?? 0)
    const first: Look = { ...base, seed: base.seed + n * settings.step.seed, direction: (base.direction + n * settings.step.direction) % 360 }
    const under = layer('under'), over = layer('over')
    if ('behind' in box.dataset) box.prepend(under, over)
    else box.append(under, over)
    const specimen: Specimen = { box, words: box.dataset.words ?? '', look: { ...first }, first, under: under.getContext('2d')!, over: over.getContext('2d')!, seen: false }
    specimens.push(specimen)
    box.tabIndex = 0
    box.setAttribute('role', 'button')
    box.setAttribute('aria-label', `${specimen.words}: change its settings`)
    box.addEventListener('click', () => choose(specimen))
    box.addEventListener('keydown', (event) => {
      if (event.target !== box || (event.key !== 'Enter' && event.key !== ' ')) return
      event.preventDefault()
      choose(specimen)
    })
  }
}

/** Keep each canvas the size of its element, and draw only the lights that are in view. */
function watch(): void {
  const of = new Map<Element, Specimen>(specimens.map((specimen) => [specimen.box, specimen]))
  const sized = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const specimen = of.get(target)!
      const ratio = Math.min(devicePixelRatio, target.clientWidth > settings.wide ? settings.sharpWide : settings.sharp)
      for (const { canvas } of [specimen.under, specimen.over]) {
        canvas.width = Math.round(target.clientWidth * ratio)
        canvas.height = Math.round(target.clientHeight * ratio)
      }
      draw(specimen)
    }
  })
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) of.get(entry.target)!.seen = entry.isIntersecting
  })
  for (const { box } of specimens) {
    sized.observe(box)
    seen.observe(box)
  }
}

/** The panel of settings: built once, then filled from whichever light is chosen. */
function panel(): void {
  dials.innerHTML = `<h3><span></span><button class="reset" type="button">Reset</button></h3>
    ${settings.dials.map((dial) => `<label>${dial.words}<output></output><input type="range" data-key="${dial.key}" min="${dial.min}" max="${dial.max}" step="${dial.step}" /></label>`).join('')}
    <div class="surface">Surface<span>${settings.surfaces.map((surface) => `<button type="button" data-surface="${surface.value}">${surface.words}</button>`).join('')}</span></div>`
  dials.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    if (!chosen || !input.dataset.key) return
    chosen.look[input.dataset.key as Dial] = Number(input.value)
    show()
  })
  dials.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button')
    if (!chosen || !button) return
    if (button.dataset.surface) chosen.look.surface = Number(button.dataset.surface)
    else chosen.look = { ...chosen.first }
    show()
  })
}

/** Put the chosen light's settings in the panel, and draw it as it now is. */
function show(): void {
  if (!chosen) return
  dials.querySelector('h3 span')!.textContent = chosen.words
  for (const input of dials.querySelectorAll<HTMLInputElement>('input[data-key]')) {
    const value = chosen.look[input.dataset.key as Dial]
    input.value = String(value)
    input.previousElementSibling!.textContent = String(Math.round(value * 100) / 100)
  }
  for (const button of dials.querySelectorAll<HTMLElement>('button[data-surface]')) button.setAttribute('aria-pressed', String(Number(button.dataset.surface) === chosen.look.surface))
  draw(chosen)
}

function choose(specimen: Specimen): void {
  chosen = specimen
  for (const each of specimens) each.box.setAttribute('aria-pressed', String(each === specimen))
  show()
}

function play(): void {
  let last = 0
  function frame(now: number): void {
    requestAnimationFrame(frame)
    if (now - last < 1000 / settings.rate) return
    last = now
    for (const specimen of specimens) if (specimen.seen) draw(specimen)
  }
  requestAnimationFrame(frame)
}

prepare()
if (light) {
  watch()
  panel()
  choose(specimens[0])
  if (!still) play()
} else {
  dials.hidden = true
  const message = document.querySelector<HTMLElement>('#message')!
  message.textContent = 'This browser cannot draw the light: it needs WebGL 2.'
  message.hidden = false
}
