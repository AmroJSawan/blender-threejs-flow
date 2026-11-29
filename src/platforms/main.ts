import './platforms.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

/**
 * The platform objects, drawn live.
 *
 * Blender (blender/make_platforms.py --models) writes each object as a glTF model holding only its shapes and the names of
 * its materials. The materials themselves are made here, by name, as physically based ones: anodised and brushed metal, dark
 * glass, frosted glass that light really passes through, and parts that are lit.
 *
 * The light itself is baked in Blender, as on the 3D switches page: for each object one picture (light.jpg) of the light that
 * falls on every part (the studio's light with its soft shadows, light bounced between parts, and the light of the object's own
 * lit parts) and one of its shadow on the ground (shadow.png). Here that light is laid on each part, and only what depends on
 * where you look from is worked out live: the shine of metal, glass, the flowing screens, and a low, wide bloom on what is lit.
 */
const settings = {
  folder: `${import.meta.env.BASE_URL}platforms/`,
  /** The camera, as in the stills: 25° to the side and 20° above, through a long lens. */
  side: 25,
  above: 20,
  lens: 22.6,
  /** How much of the view's shorter side an object takes. */
  fills: 0.62,
  /** The baked light: how strongly it shows. Live beside it: a key light (top left) and one from behind, which only add shine, and the room, for reflections. */
  baked: 0.68,
  key: 0.7,
  rim: 1.4,
  room: { dark: 0.42, light: 0.5 },
  /** How dark the baked shadow on the ground is, on each page. */
  shadow: { dark: 0.55, light: 0.5 },
  /** How much of a metal is metal to the eye (the rest takes the baked light as a matt surface would). */
  metal: 0.85,
  /** Very bright baked light is eased off, so a strongly lit colour stays a colour (0 = not at all). */
  knee: 0.16,
  /** The baked light also shades what a metal reflects: the light that counts as fully lit, and how strongly it shades. */
  shade: { full: 0.75, strength: 0.9 },
  /** Bloom on lit parts: kept low and wide. */
  bloom: { strength: { dark: 0.12, light: 0.04 }, radius: 0.9, threshold: 1.0 },
  /** Frosted glass: how rough (0 clear … 1 milky), how thick it counts as, how much light passes straight through it, and how much it glows of itself, as frosting does when lit. */
  frost: 0.5,
  thick: 0.35,
  through: 0.7,
  milk: 0.1,
  /** How much a lit part inside or under frosted glass lights the glass itself. */
  glows: 0.36,
  /** The lit screens: how bright, and how fast their colour flows (0 = still). */
  screen: { bright: 1.0, flows: 1 },
  /** Soft shading where parts meet. */
  nooks: { radius: 0.16, strength: 0.4 },
  /** The idle sway: how far (degrees) and how long one swing takes (s). */
  sway: [10, 7],
  page: { dark: '#0e0f12', light: '#f1f2f5' },
  titles: { websitehub: 'WebsiteHub', surveyhub: 'SurveyHub', translationhub: 'TranslationHub', correspondencehub: 'CorrespondenceHub', aderp: 'ADERP', committeehub: 'CommitteeHub', onehub: 'OneHub', servicehub: 'ServiceHub', onebot: 'OneBot', knowledge: 'Knowledge base', askbar: 'Ask bar', empty: 'Empty state', home: 'Home' } as Record<string, string>,
}

/** One object, as models.json lists it: its platform's colour, the run of colours on its screens, the brightest light its baked picture holds, and how wide its piece of ground is. */
type About = { name: string; colour: string; field: string[]; most: number; ground: number }
type Page = 'dark' | 'light'
type Whole = THREE.Group & { userData: { size: THREE.Vector3 } }

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.toneMapping = THREE.NeutralToneMapping

const scene = new THREE.Scene()
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture

const camera = new THREE.PerspectiveCamera(settings.lens, 1, 0.1, 100)
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.enablePan = false
controls.minPolarAngle = Math.PI * 0.2
controls.maxPolarAngle = Math.PI * 0.52

const key = new THREE.DirectionalLight('#ffffff', settings.key)
key.position.set(-4.5, 8, 3.2)
const rim = new THREE.DirectionalLight('#ffffff', settings.rim)
rim.position.set(2, 4, -6)
scene.add(key, rim)

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }))
composer.addPass(new RenderPass(scene, camera))
const nooks = new GTAOPass(scene, camera, 1, 1)
nooks.updateGtaoMaterial({ radius: settings.nooks.radius, distanceExponent: 1.4, thickness: 1, scale: 1, samples: 16 })
nooks.blendIntensity = settings.nooks.strength
composer.addPass(nooks)
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), settings.bloom.strength.dark, settings.bloom.radius, settings.bloom.threshold)
composer.addPass(bloom)
composer.addPass(new OutputPass())

// ---- materials, by the names Blender gave them ----
/** A screen showing no page, only colour in motion: the object's own run of colours carried along by slow currents, with a long wave travelling through it corner to corner. */
const flowing: THREE.ShaderMaterial[] = []
function field(colours: string[]) {
  const made = new THREE.ShaderMaterial({
    uniforms: { colours: { value: colours.map((colour) => new THREE.Color(colour)) }, time: { value: 0 }, bright: { value: settings.screen.bright } },
    vertexShader: /* glsl */ `
      varying vec2 at;
      void main() {
        at = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 colours[5];
      uniform float time;
      uniform float bright;
      varying vec2 at;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float cloud(vec2 p) {
        vec2 cell = floor(p), part = fract(p);
        part = part * part * (3.0 - 2.0 * part);
        return mix(mix(grain(cell), grain(cell + vec2(1.0, 0.0)), part.x), mix(grain(cell + vec2(0.0, 1.0)), grain(cell + vec2(1.0, 1.0)), part.x), part.y);
      }
      void main() {
        float t = time * 0.22;
        // The colour is carried along: every point is pushed by two slow currents, a wide one and a finer one that rides on it.
        vec2 carried = at + 0.42 * (vec2(cloud(at * 1.3 + vec2(t, 0.35 * t)), cloud(at * 1.3 + vec2(-0.45 * t, t) + 7.3)) - 0.5);
        carried += 0.2 * (vec2(cloud(carried * 2.7 - vec2(0.8 * t, 0.0)), cloud(carried * 2.7 + vec2(0.0, 0.6 * t) + 3.1)) - 0.5);
        // … and a long wave travels across it, corner to corner, so the bands of colour are seen to go somewhere.
        float wave = sin(carried.x * 3.4 - carried.y * 2.2 - t * 2.4) * 0.5 + sin(carried.x * 1.3 + carried.y * 2.9 + t * 1.5) * 0.5;
        float along = clamp(carried.x * 0.56 + carried.y * 0.47 + wave * 0.24 + 0.08, 0.0, 1.0) * 4.0;
        vec3 colour = colours[0];
        for (int step = 0; step < 4; step++) colour = mix(colour, colours[step + 1], smoothstep(0.0, 1.0, along - float(step)));
        // A soft light slides along the crest of the wave.
        colour += 0.1 * smoothstep(0.55, 1.0, wave) * vec3(1.0);
        gl_FragColor = vec4(colour * bright, 1.0);
      }`,
  })
  flowing.push(made)
  return made
}

/** Lays the baked light on a material, with its brightest parts eased off. */
function baked(made: THREE.MeshPhysicalMaterial) {
  made.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      THREE.ShaderChunk.lights_fragment_maps.replace(
        'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;',
        `vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
         lightMapIrradiance /= 1.0 + max(lightMapIrradiance.r, max(lightMapIrradiance.g, lightMapIrradiance.b)) * ${settings.knee.toFixed(3)};`,
      ),
    )
  }
  return made
}

/** The baked light as plain shade (white where fully lit), for what a metal reflects. */
function shade(light: THREE.Texture, most: number) {
  const picture = light.image as HTMLImageElement
  const sheet = document.createElement('canvas')
  sheet.width = picture.width
  sheet.height = picture.height
  const pen = sheet.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(picture, 0, 0)
  const all = pen.getImageData(0, 0, sheet.width, sheet.height)
  const bytes = all.data
  for (let index = 0; index < bytes.length; index += 4) {
    const lum = (0.2126 * (bytes[index] / 255) ** 2.2 + 0.7152 * (bytes[index + 1] / 255) ** 2.2 + 0.0722 * (bytes[index + 2] / 255) ** 2.2) * most
    bytes[index] = bytes[index + 1] = bytes[index + 2] = Math.min(255, (lum / settings.shade.full) * 255)
  }
  pen.putImageData(all, 0, 0)
  const made = new THREE.CanvasTexture(sheet)
  made.flipY = false
  made.channel = 0
  return made
}

function material(from: THREE.MeshStandardMaterial, about: About, light: THREE.Texture, shaded: THREE.Texture): THREE.Material {
  const name = from.name
  const lightMap = { lightMap: light, lightMapIntensity: about.most * Math.PI * settings.baked }
  const shadeMap = { aoMap: shaded, aoMapIntensity: settings.shade.strength }
  const metal = (colour: THREE.ColorRepresentation, rough: number, extra: THREE.MeshPhysicalMaterialParameters = {}) => baked(new THREE.MeshPhysicalMaterial({ color: colour, metalness: settings.metal, roughness: rough, ...lightMap, ...shadeMap, ...extra }))
  const lit = (strength: number) => new THREE.MeshStandardMaterial({ color: '#050506', emissive: from.emissive, emissiveIntensity: strength, roughness: 0.5 })
  if (name.startsWith('Frosted Glass'))
    return new THREE.MeshPhysicalMaterial({ color: from.color, roughness: settings.frost, transmission: settings.through, thickness: settings.thick, ior: 1.46, clearcoat: 0.85, clearcoatRoughness: 0.16, emissive: from.color, emissiveIntensity: settings.milk })
  if (name === 'Anodised') return metal(from.color, 0.34, { clearcoat: 0.25, clearcoatRoughness: 0.4 })
  if (name === 'Aluminium' || name === 'Brushed') return metal('#c3c6cc', 0.42)
  if (name === 'Steel') return metal(from.color, 0.45)
  if (name === 'Black') return baked(new THREE.MeshPhysicalMaterial({ color: '#08080a', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, ...lightMap }))
  if (name === 'Field') return field(about.field)
  if (name === 'Lit White') return lit(1.1)
  if (name === 'Lit Dim') return lit(0.4)
  if (name === 'Glow') return lit(1.15)
  if (name.startsWith('Lit') || name.startsWith('Stud')) return lit(1.35)
  return baked(new THREE.MeshPhysicalMaterial({ color: from.color, roughness: 0.42, clearcoat: 0.2, ...lightMap, ...shadeMap }))
}

/** A lit screen is given a map from its own outline, corner to corner, so its colour runs across it. */
function mapped(mesh: THREE.Mesh) {
  const shape = mesh.geometry
  shape.computeBoundingBox()
  const { min, max } = shape.boundingBox!
  const size = new THREE.Vector3().subVectors(max, min)
  // The sheet's two long directions: whichever axis it is thinnest along is left out.
  const axes: ('x' | 'y' | 'z')[] = ['x', 'y', 'z']
  const [first, second] = axes.sort((a, b) => size[b] - size[a]).slice(0, 2).sort()
  const at = shape.getAttribute('position')
  const point = new THREE.Vector3()
  const uv = new Float32Array(at.count * 2)
  for (let index = 0; index < at.count; index++) {
    point.fromBufferAttribute(at, index)
    uv[index * 2] = (point[first] - min[first]) / size[first]
    uv[index * 2 + 1] = (point[second] - min[second]) / size[second]
  }
  shape.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** A lit part inside or just under a piece of frosted glass shines through it: that glass takes the light's colour, as strongly as the light fills it. */
function lightGlass(model: THREE.Object3D) {
  model.updateMatrixWorld(true)
  const parts: { part: THREE.Mesh; box: THREE.Box3; name: string }[] = []
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) parts.push({ part, box: new THREE.Box3().setFromObject(part), name: part.userData.made })
  })
  const span = (box: THREE.Box3) => box.getSize(new THREE.Vector3()).toArray().sort((a, b) => b - a)
  const lights = parts.filter((one) => /^(Lit|Stud|Glow)/.test(one.name) && one.name !== 'Lit White')
  for (const glass of parts.filter((one) => one.name.startsWith('Frosted Glass'))) {
    const [wide, deep] = span(glass.box)
    const middle = glass.box.getCenter(new THREE.Vector3())
    let best: { light: (typeof parts)[number]; fills: number } | undefined
    for (const light of lights) {
      const [across, along] = span(light.box)
      const fills = Math.min(1, ((across * along) / (wide * deep)) * 2.5)
      const near = light.box.getCenter(new THREE.Vector3()).distanceTo(middle) < wide * 0.375 + 0.06
      if (near && fills > 0.12 && (!best || fills > best.fills)) best = { light, fills }
    }
    if (!best) continue
    const own = (glass.part.material as THREE.MeshPhysicalMaterial).clone()
    own.emissive.copy((best.light.part.material as THREE.MeshStandardMaterial).emissive)
    own.emissiveIntensity = settings.glows * best.fills
    glass.part.material = own
  }
}

// ---- the objects ----
const loader = new GLTFLoader()
const pictures = new THREE.TextureLoader()
const grounds: THREE.MeshBasicMaterial[] = []
const holder = new THREE.Group()
scene.add(holder)
const kept = new Map<string, Whole>()
let shown: Whole | undefined

/** Loads an object once: its model, its baked light and its baked shadow. */
async function load(about: About) {
  const had = kept.get(about.name)
  if (had) return had
  const folder = `${settings.folder}${about.name}/`
  const [file, light, shadow] = await Promise.all([loader.loadAsync(`${folder}${about.name}.glb`), pictures.loadAsync(`${folder}light.jpg`), pictures.loadAsync(`${folder}shadow.png`)])
  light.flipY = false // as the model's own layout has it
  light.colorSpace = THREE.SRGBColorSpace
  light.channel = 0
  const shaded = shade(light, about.most)
  const made = new Map<string, THREE.Material>()
  file.scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const from = part.material as THREE.MeshStandardMaterial
    if (!made.has(from.name)) made.set(from.name, material(from, about, light, shaded))
    if (from.name === 'Field') mapped(part)
    part.material = made.get(from.name)!
    part.userData.made = from.name
  })
  lightGlass(file.scene)
  // Set down on the ground, its middle over the middle of the ground.
  const box = new THREE.Box3().setFromObject(file.scene)
  const middle = box.getCenter(new THREE.Vector3())
  file.scene.position.set(-middle.x, -box.min.y, -middle.z)
  const whole = new THREE.Group() as Whole
  whole.add(file.scene)
  // Its baked shadow, on the ground under it.
  const fallen = new THREE.Mesh(new THREE.PlaneGeometry(about.ground, about.ground), new THREE.MeshBasicMaterial({ color: '#000000', map: shadow, transparent: true, depthWrite: false }))
  fallen.rotation.x = -Math.PI / 2
  fallen.position.y = 0.002
  whole.add(fallen)
  grounds.push(fallen.material)
  whole.userData.size = box.getSize(new THREE.Vector3())
  kept.set(about.name, whole)
  return whole
}

/** Puts the camera where the stills' camera stood, far enough away for the object shown. */
function frame() {
  if (!shown) return
  const size = shown.userData.size
  const reach = Math.max(size.x, size.y, size.z)
  const shorter = Math.min(1, camera.aspect)
  const away = reach / settings.fills / (2 * Math.tan(THREE.MathUtils.degToRad(settings.lens / 2)) * shorter)
  const side = THREE.MathUtils.degToRad(settings.side)
  const above = THREE.MathUtils.degToRad(settings.above)
  controls.target.set(0, size.y * 0.46, 0)
  camera.position.set(Math.sin(side) * Math.cos(above), Math.sin(above), Math.cos(side) * Math.cos(above)).multiplyScalar(away).add(controls.target)
  controls.minDistance = away * 0.55
  controls.maxDistance = away * 1.6
  controls.update()
}

const list = document.querySelector<HTMLElement>('#objects')!
const title = document.querySelector<HTMLElement>('#title')!
async function show(about: About) {
  for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.name === about.name))
  const next = await load(about)
  holder.clear()
  holder.add(next)
  shown = next
  paint()
  title.textContent = settings.titles[about.name] ?? about.name
  history.replaceState(null, '', `?object=${about.name}`)
  frame()
}

// ---- the page ----
const theme = document.querySelector<HTMLButtonElement>('#theme')!
const turning = document.querySelector<HTMLButtonElement>('#turning')!
let page: Page = 'dark'
function paint() {
  document.body.classList.toggle('light', page === 'light')
  scene.background = new THREE.Color(settings.page[page])
  scene.environmentIntensity = settings.room[page]
  for (const ground of grounds) ground.opacity = settings.shadow[page]
  bloom.strength = settings.bloom.strength[page]
  theme.setAttribute('aria-pressed', String(page === 'light'))
}
theme.addEventListener('click', () => {
  page = page === 'dark' ? 'light' : 'dark'
  paint()
})
let swaying = true
turning.addEventListener('click', () => {
  swaying = !swaying
  turning.setAttribute('aria-pressed', String(swaying))
})

function fit() {
  const wide = window.innerWidth
  const tall = window.innerHeight
  renderer.setSize(wide, tall, false)
  composer.setPixelRatio(renderer.getPixelRatio())
  composer.setSize(wide, tall)
  camera.aspect = wide / tall
  camera.updateProjectionMatrix()
  frame()
}
window.addEventListener('resize', fit)

const still = window.matchMedia('(prefers-reduced-motion: reduce)')
const clock = new THREE.Clock()
let turned = 0
renderer.setAnimationLoop(() => {
  const passed = still.matches ? 0 : clock.getDelta()
  if (swaying) turned += passed
  for (const screen of flowing) screen.uniforms.time.value += passed * settings.screen.flows
  holder.rotation.y = Math.sin((turned / settings.sway[1]) * Math.PI * 2) * THREE.MathUtils.degToRad(settings.sway[0])
  controls.update()
  composer.render()
})

async function start() {
  const objects: About[] = await (await fetch(`${settings.folder}models.json`)).json()
  for (const about of objects) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = settings.titles[about.name] ?? about.name
    button.dataset.name = about.name
    button.addEventListener('click', () => void show(about))
    list.append(button)
  }
  paint()
  fit()
  const asked = new URLSearchParams(location.search).get('object')
  await show(objects.find((about) => about.name === asked) ?? objects[0])
}
void start()
