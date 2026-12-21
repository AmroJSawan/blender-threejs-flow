import './aurora.css'
import './field.css'
import { createLight, type Look } from './light'

/**
 * Aurora light, expression 02: the field. The same uneven edge light as everywhere else in this study, and one thing
 * more: what the light reaches is diffused. Whatever is on the plate, words or pictures alike, is read as a heat picture
 * in the light's own colours and truly blurred: most where the light first touches it, nearly sharp again deeper inside
 * the light, and untouched past it, with no line anywhere.
 * The words and the picture stay real elements on the page, for reading and for a browser that cannot draw the light.
 * A page cannot give a shader its own pixels, so the page draws a picture of them (trace) and hands it to the shader
 * (light.ts, Look.field), which draws the whole plate: its fill, its content and the light.
 */
const settings = {
  /** The light on the plate: the shader's own settings, deep and strong so that it reaches the content, and the field on top of them. */
  look: { surface: 0, energy: 0.85, depth: 0.9, direction: 143, seed: 12, speed: 1, fill: '#f2f1ed', round: 0.14, field: 0.6, soften: 0.01 } satisfies Look,
  /** Canvas pixels for each CSS pixel, at most. The canvas draws the content too, so it is as sharp as the screen. */
  sharp: 2,
  /** Pictures a second. The light drifts slowly, so this is plenty. */
  rate: 30,
  /** The sliders: the light's own, as in Figma, and the two that belong to the field. */
  dials: [
    { key: 'field', words: 'Field', min: 0, max: 1, step: 0.01 },
    { key: 'soften', words: 'Soften size', min: 0.002, max: 0.04, step: 0.001 },
    { key: 'energy', words: 'Energy', min: 0, max: 1, step: 0.01 },
    { key: 'depth', words: 'Edge depth', min: 0, max: 1, step: 0.01 },
    { key: 'direction', words: 'Direction', min: 0, max: 360, step: 1 },
    { key: 'seed', words: 'Seed', min: 0, max: 100, step: 0.1 },
    { key: 'speed', words: 'Speed', min: 0, max: 3, step: 0.05 },
  ] as const,
  /** What the plate itself is: its fill, and the surface the light's colours are worked out for. */
  grounds: [{ value: 'cloud', words: 'Cloud', surface: 0, fill: '#f2f1ed' }, { value: 'black', words: 'Black', surface: 1, fill: '#242422' }],
}

/** A setting a slider can change. */
type Dial = (typeof settings.dials)[number]['key']

function layer(name: string): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.className = name
  canvas.setAttribute('aria-hidden', 'true')
  plate.append(canvas)
  return canvas.getContext('2d')!
}

const plate = document.querySelector<HTMLElement>('#plate')!
const dials = document.querySelector<HTMLElement>('#dials')!
const under = layer('under'), over = layer('over')
const light = createLight()
/** The picture of the plate's content that the shader reads. */
const sheet = document.createElement('canvas')
const pen = sheet.getContext('2d')!
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
let look: Look & Record<Dial, number> = { ...settings.look }
let ground = settings.grounds[0].value

function draw(): void {
  light?.paint(under, over, look, still ? 0 : performance.now() / 1000, undefined, sheet)
}

/** Draw the content's picture again, and the light with it: for whenever the content has moved or changed. */
function retrace(): void {
  trace()
  draw()
}

/**
 * Draw a picture of the plate's content onto the sheet: every element marked data-subject, where the page has put it.
 * A picture is drawn as the page crops and rounds it; words are drawn one by one, each placed by the page's own measure
 * of it, in the page's own colour, so the picture matches the page.
 */
function trace(): void {
  const box = plate.getBoundingClientRect()
  const scale = under.canvas.width / box.width
  sheet.width = under.canvas.width
  sheet.height = under.canvas.height
  if (!sheet.width || !sheet.height) return
  pen.setTransform(scale, 0, 0, scale, 0, 0)
  const word = document.createRange()
  for (const element of plate.querySelectorAll<HTMLElement>('[data-subject]')) {
    const style = getComputedStyle(element)
    if (element instanceof HTMLImageElement) {
      if (!element.complete || !element.naturalWidth) continue
      const place = element.getBoundingClientRect()
      // As object-fit: cover crops it: the middle of the picture, scaled to fill the element.
      const fit = Math.max(place.width / element.naturalWidth, place.height / element.naturalHeight)
      const wide = place.width / fit, high = place.height / fit
      pen.save()
      pen.beginPath()
      pen.roundRect(place.left - box.left, place.top - box.top, place.width, place.height, parseFloat(style.borderTopLeftRadius) || 0)
      pen.clip()
      pen.drawImage(element, (element.naturalWidth - wide) / 2, (element.naturalHeight - high) / 2, wide, high, place.left - box.left, place.top - box.top, place.width, place.height)
      pen.restore()
      continue
    }
    pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    pen.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
    pen.fillStyle = style.color
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      for (const found of (text.textContent ?? '').matchAll(/\S+/g)) {
        word.setStart(text, found.index)
        word.setEnd(text, found.index + found[0].length)
        const place = word.getBoundingClientRect()
        pen.fillText(found[0], place.left - box.left, place.top - box.top + pen.measureText(found[0]).fontBoundingBoxAscent)
      }
    }
  }
  light?.read(sheet)
}

/**
 * Keep the canvases the size of the plate, its corners as round as the light is told they are, and the sheet true to the
 * words: it is drawn again whenever the plate or any of its subjects changes size, which is when words move.
 */
function watch(): void {
  const sized = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, settings.sharp)
    for (const { canvas } of [under, over]) {
      canvas.width = Math.round(plate.clientWidth * ratio)
      canvas.height = Math.round(plate.clientHeight * ratio)
    }
    plate.style.borderRadius = `${settings.look.round * 0.5 * Math.min(plate.clientWidth, plate.clientHeight)}px`
    retrace()
  })
  sized.observe(plate)
  for (const element of plate.querySelectorAll<HTMLElement>('[data-subject]')) {
    sized.observe(element)
    // A picture can only be drawn once it has arrived.
    if (element instanceof HTMLImageElement && !element.complete) element.addEventListener('load', retrace, { once: true })
  }
  void document.fonts.ready.then(retrace)
}

/** The panel of settings: built once. */
function panel(): void {
  dials.innerHTML = `<h3><span>Field</span><button class="reset" type="button">Reset</button></h3>
    ${settings.dials.map((dial) => `<label>${dial.words}<output></output><input type="range" data-key="${dial.key}" min="${dial.min}" max="${dial.max}" step="${dial.step}" /></label>`).join('')}
    <div class="surface">Ground<span>${settings.grounds.map((one) => `<button type="button" data-ground="${one.value}">${one.words}</button>`).join('')}</span></div>`
  dials.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    if (!input.dataset.key) return
    look[input.dataset.key as Dial] = Number(input.value)
    show()
  })
  dials.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button')
    if (!button) return
    if (button.dataset.ground) ground = button.dataset.ground
    else look = { ...settings.look }
    show()
  })
}

/** Put the settings in the panel, and draw the light as it now is. */
function show(): void {
  for (const input of dials.querySelectorAll<HTMLInputElement>('input[data-key]')) {
    const value = look[input.dataset.key as Dial]
    input.value = String(value)
    input.previousElementSibling!.textContent = String(Math.round(value * 1000) / 1000)
  }
  for (const button of dials.querySelectorAll<HTMLElement>('button[data-ground]')) button.setAttribute('aria-pressed', String(button.dataset.ground === ground))
  const { surface, fill } = settings.grounds.find((one) => one.value === ground)!
  look = { ...look, surface, fill }
  // The words change colour with the ground, so their picture is drawn again once the page has restyled them.
  const black = ground === 'black'
  if (plate.classList.contains('black') !== black) {
    plate.classList.toggle('black', black)
    requestAnimationFrame(retrace)
  }
  draw()
}

function play(): void {
  let last = 0
  function frame(now: number): void {
    requestAnimationFrame(frame)
    if (now - last < 1000 / settings.rate) return
    last = now
    draw()
  }
  requestAnimationFrame(frame)
}

if (light) {
  watch()
  panel()
  show()
  if (!still) play()
} else {
  dials.hidden = true
  const message = document.querySelector<HTMLElement>('#message')!
  message.textContent = 'This browser cannot draw the light: it needs WebGL 2.'
  message.hidden = false
}
