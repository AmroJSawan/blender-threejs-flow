import './concepts.css'

/**
 * Concepts. Five photoreal stills rendered in Blender (blender/make_concepts.py): one machined dial in five material worlds,
 * each lit by the Aurora. This page only shows them: one large, the others under it, and the rules they share.
 */
const settings = {
  folder: 'concepts/',
  /** The worlds, in the order they are shown. `name` is the picture's file name. */
  worlds: [
    { name: 'plinth', title: 'Cast stone', about: 'On a block of pale stone in a dark room, with the Aurora falling through a gap.' },
    { name: 'sand', title: 'Raked sand', about: 'Pressed into pale sand, with the light raking low across the furrows.' },
    { name: 'rock', title: 'Raw rock', about: 'On a flat milled into black rock, against a dusk in the Aurora’s colours.' },
    { name: 'satin', title: 'Satin', about: 'Sunk into violet satin, between a hot lamp and a violet one.' },
    { name: 'glass', title: 'Glass', about: 'On a slab of clear glass, lifted on a rail of Aurora light.' },
  ],
  /** Which world the page opens on (the address can say otherwise: ?world=sand). */
  world: 'plinth',
  /** How long the large picture takes to change (ms); the same as its fade in the stylesheet. */
  change: 250,
}

type World = (typeof settings.worlds)[number]
const base = import.meta.env.BASE_URL + settings.folder
const asked = new URLSearchParams(location.search).get('world')
let chosen = settings.worlds.find((world) => world.name === asked) ?? settings.worlds.find((world) => world.name === settings.world)!

const big = document.querySelector<HTMLImageElement>('#big')!
const set = document.querySelector('#set')!
const title = document.querySelector('#title')!
const about = document.querySelector('#about')!
const still = matchMedia('(prefers-reduced-motion: reduce)')

function picture(world: World): string {
  return `${base}${world.name}.webp`
}

function show(): void {
  big.src = picture(chosen)
  big.alt = `${chosen.title}: ${chosen.about}`
  title.textContent = chosen.title
  about.textContent = chosen.about
  for (const button of set.querySelectorAll('button')) button.setAttribute('aria-selected', String(button.dataset.world === chosen.name))
}

function choose(world: World): void {
  if (world === chosen) return
  chosen = world
  history.replaceState(null, '', `?world=${world.name}`)
  if (still.matches) return show()
  big.classList.add('changing')
  setTimeout(() => {
    show()
    big.addEventListener('load', () => big.classList.remove('changing'), { once: true })
  }, settings.change)
}

for (const world of settings.worlds) {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.world = world.name
  button.setAttribute('role', 'option')
  button.setAttribute('aria-label', world.title)
  const small = document.createElement('img')
  small.src = picture(world)
  small.alt = ''
  small.loading = 'lazy'
  button.append(small)
  button.addEventListener('click', () => choose(world))
  set.append(button)
}
show()
