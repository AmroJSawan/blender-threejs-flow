/**
 * The Aurora light, drawn in the browser by the same sums that draw it in Figma.
 *
 * In Figma it is a shader effect written in WGSL. This is that shader carried over to WebGL line for line: the same noise,
 * the same colour map, the same edge, the same numbers. Nothing here is tuned by eye. Two things differ, and only in form:
 * - In Figma the shader reads the layer it lies on as a picture. Here the layer is one flat fill (or nothing), so the 96 samples
 *   that measure the layer's content all read the same value, and that value is used directly.
 * - Figma takes the result as colour already multiplied by its cover, and the light is allowed to be brighter than its cover.
 *   A web page cannot show that in one picture, so it is drawn as two: the part that fits under the cover (laid on as usual)
 *   and what is left over (added on top as pure light). Together they give the same picture.
 */

/** One light: the shader's own settings, named as in Figma, and the fill of the layer it lies on. */
export type Look = {
  /** The surface the colours are worked out for: 0 for Cloud, 1 for Black. On a see-through layer, 1 gives the rich colour. */
  surface: number
  /** How strong the light is, 0 to 1. */
  energy: number
  /** How far in from the edge it reaches, 0 to 1. */
  depth: number
  /** Which way the colours run across it, in degrees. */
  direction: number
  /** Which pattern it has, 0 to 100. */
  seed: number
  /** How fast it drifts; 1 is its own pace, 0 is still. */
  speed: number
  /** The layer's own fill as #rrggbb, or null for a see-through layer, which is what leaves only the light. */
  fill: string | null
}

const vertex = `#version 300 es
in vec2 p;
out vec2 uv;
void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`

const fragment = `#version 300 es
precision highp float;
uniform vec4 ua; // width, height, time in seconds, energy
uniform vec4 ub; // dark surface, edge depth, soften size as a fraction of height, melt strength
uniform vec4 uc; // seed x, seed y, direction in radians, speed
uniform vec4 fill; // the layer under the light, colour multiplied by cover
uniform int part; // 1: the part that fits under its cover. 2: the light left over.
in vec2 uv;
out vec4 o;

// Simplex noise (Ashima Arts / Ian McEwan, MIT).
vec3 m289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 m289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 perm(vec3 x) { return m289(((x * 34.0) + 1.0) * x); }
float sn(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = x0.x > x0.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 xa = x0.xyxy + C.xxzz;
  vec4 x12 = vec4(xa.xy - i1, xa.zw);
  i = m289(i);
  vec3 p = perm(perm(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(vec3(0.5) - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), vec3(0.0));
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m = m * (1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h));
  vec3 g = vec3(a0.x * x0.x + h.x * x0.y, a0.y * x12.x + h.y * x12.y, a0.z * x12.z + h.z * x12.w);
  return 130.0 * dot(m, g);
}

float flow(vec2 w0, float t) {
  vec2 w = w0 + 0.22 * sin(w0.yx * 1.3 + vec2(t, -t * 0.8));
  vec2 r = w + 0.70 * vec2(sn(w * 0.32 + vec2(0.0, t)), sn(w * 0.32 + vec2(5.2, -t)));
  float f = 0.60 * sn(r * 0.42 + vec2(t * 0.25)) + 0.34 * sn(r * 0.66 + vec2(3.1)) + 0.06 * sn(r * 1.7 - vec2(t * 0.4));
  return clamp(0.5 + 0.60 * f, 0.0, 1.0);
}

vec3 s2l(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + vec3(0.055)) / 1.055, vec3(2.4));
  return mix(hi, lo, vec3(lessThanEqual(c, vec3(0.04045))));
}
vec3 l2s(vec3 c0) {
  vec3 c = max(c0, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - vec3(0.055);
  return clamp(mix(hi, lo, vec3(lessThanEqual(c, vec3(0.0031308)))), vec3(0.0), vec3(1.0));
}
vec3 toOk(vec3 srgb) {
  vec3 c = s2l(srgb);
  vec3 lms = vec3(
    dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)),
    dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)),
    dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)));
  vec3 q = pow(max(lms, vec3(0.0)), vec3(1.0 / 3.0));
  return vec3(
    dot(q, vec3(0.2104542553, 0.7936177850, -0.0040720468)),
    dot(q, vec3(1.9779984951, -2.4285922050, 0.4505937099)),
    dot(q, vec3(0.0259040371, 0.7827717662, -0.8086757660)));
}
vec3 fromOk(vec3 k) {
  vec3 q = vec3(
    k.x + 0.3963377774 * k.y + 0.2158037573 * k.z,
    k.x - 0.1055613458 * k.y - 0.0638541728 * k.z,
    k.x - 0.0894841775 * k.y - 1.2914855480 * k.z);
  vec3 lms = q * q * q;
  return l2s(vec3(
    dot(lms, vec3(4.0767416621, -3.3077115913, 0.2309699292)),
    dot(lms, vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
    dot(lms, vec3(-0.0041960863, -0.7034186147, 1.7076147010))));
}
vec3 omix(vec3 x, vec3 y, float t) { return fromOk(mix(toOk(x), toOk(y), clamp(t, 0.0, 1.0))); }

// Fine per-pixel grain, centred on zero.
float grain(vec2 px) { return fract(sin(dot(floor(px), vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }

// The Aurora map, heat profile. Hot core to cool edge: warm yellow, orange, hot pink, one luminous seam,
// saturated violet, deep violet, a pale cool edge. Each stop is mixed in Oklab from the surface colour.
vec3 gmap(float h, float e, float w, float dark, float gr) {
  const vec3 CLOUD = vec3(0.949, 0.945, 0.929);
  const vec3 VIOLET = vec3(0.490, 0.227, 0.890);
  const vec3 VLIGHT = vec3(0.776, 0.686, 0.965);
  const vec3 PINK = vec3(0.98, 0.33, 0.60);
  const vec3 WARM = vec3(1.0, 0.93, 0.55);
  const vec3 HOT = vec3(1.0, 0.43, 0.26);
  const vec3 VDEEP = vec3(0.357, 0.169, 0.651);
  const vec3 CYAN = vec3(0.30, 0.92, 0.93);
  const vec3 ROSE = vec3(1.0, 0.50, 0.76);
  const vec3 dk = vec3(0.085, 0.075, 0.13);
  vec3 base = mix(CLOUD, dk, dark);
  vec3 core = omix(base, WARM, mix(0.55 + 0.40 * e, 0.80 + 0.18 * e, dark));
  vec3 org = omix(base, HOT, mix(0.72 + 0.26 * e, 0.82 + 0.16 * e, dark));
  vec3 pink = omix(base, PINK, mix(0.66 + 0.30 * e, 0.78 + 0.18 * e, dark));
  vec3 vio = omix(base, VIOLET, mix(0.70 + 0.28 * e, 0.80 + 0.18 * e, dark));
  vec3 deep = omix(vio, VDEEP, 0.45);
  vec3 cool = mix(omix(CLOUD, VLIGHT, 0.55 + 0.35 * e), omix(dk, VDEEP, 0.55), dark);
  vec3 g = omix(core, org, smoothstep(0.06, 0.28, h));
  g = omix(g, pink, smoothstep(0.24, 0.46, h));
  g = omix(g, vio, smoothstep(0.50, 0.70, h));
  g = omix(g, deep, smoothstep(0.68, 0.86, h) * 0.8);
  g = omix(g, cool, smoothstep(0.84, 1.0, h));
  vec3 halo = mix(vec3(1.0, 0.97, 0.95), vec3(1.0, 0.86, 0.90), dark);
  float dh = (h - 0.49) / (w * 2.0);
  g = omix(g, halo, exp(-dh * dh) * 0.34);
  // Residues of the advancing layer: a pink trace on the warm side of the seam and a cyan trace on the cool side,
  // plus a faint cyan film near the cool edge.
  float dp = (h - (0.49 - w * 2.7)) / (w * 1.25);
  g = omix(g, ROSE, exp(-dp * dp) * (0.34 + 0.26 * e));
  float dc = (h - (0.49 + w * 2.7)) / (w * 1.25);
  g = omix(g, CYAN, exp(-dc * dc) * (0.40 + 0.30 * e));
  g = omix(g, CYAN, smoothstep(0.80, 0.92, h) * (1.0 - smoothstep(0.92, 1.0, h)) * (0.14 + 0.16 * e));
  float dr = (h - 0.49) / w;
  g = omix(g, vec3(1.0, 0.97, 0.98), exp(-dr * dr) * 0.62);
  return g + vec3(gr * 0.035);
}

// How much content is at a pixel: anything that stands out from the surface counts, even faint shapes.
float cover(vec4 s, float dark) {
  vec3 rgb = s.rgb / max(s.a, 0.0001);
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float onDark = clamp((luma - 0.165) / 0.07, 0.0, 1.0);
  float onLight = clamp((0.905 - luma) / 0.07, 0.0, 1.0);
  return mix(onLight, onDark, dark) * s.a;
}

void main() {
  vec2 res = ua.xy;
  float time = ua.z;
  float t = time * 0.045 * uc.w;
  float energy = ua.w;
  float dark = ub.x;
  float depth = ub.y;
  float asp = res.x / max(res.y, 1.0);
  vec2 c = vec2((uv.x - 0.5) * asp, 0.5 - uv.y);

  // Where the light is: held to the edge, uneven, slowly drifting. The centre stays clear.
  float ex = asp * 0.5 - abs(c.x);
  float ey = 0.5 - abs(c.y);
  float n1 = flow(c * 1.05 + vec2(t * 0.9, 0.3) + uc.yx, t);
  float w = mix(0.05, 0.17, depth) * (0.35 + 1.10 * n1);
  float al = 1.0 - (1.0 - exp(-ex / w)) * (1.0 - exp(-ey / w));
  al = pow(clamp(al, 0.0, 1.0), 1.6) * (0.65 + 0.55 * energy);
  al = clamp(al * (1.0 - smoothstep(0.14, 0.38, min(ex, ey))), 0.0, 1.0);
  float k = 1.0 - (1.0 - exp(-ex / 0.05)) * (1.0 - exp(-ey / 0.05));

  // How strongly the content here is taken by the light.
  float m = smoothstep(0.10, 0.75, al) * ub.w;

  // The layer is one flat fill, so its cover is the same wherever it is measured.
  vec2 px = uv * res;
  vec4 src = fill;
  float sharp = cover(src, dark);
  float a1 = sharp;
  float a2 = sharp;

  // The light itself: the Aurora field through the Aurora map, pale and soft at the rim.
  float ang = uc.z + 0.22 * sin(time * 0.07 * uc.w);
  vec2 dir = vec2(cos(ang), sin(ang));
  float f = flow(c * 0.66 + vec2(0.3, 0.1) + uc.xy, t);
  float h = clamp(0.50 + 0.44 * dot(c, dir) + 0.50 * (f - 0.5), 0.0, 1.0);
  // The grain is scaled by the local light strength, so pixels the light does not reach stay untouched.
  vec3 fc = gmap(h, energy, mix(0.045, 0.11, k), dark, grain(px) * al);
  vec3 hot = vec3(1.0, 0.97, 0.90);
  const vec3 VLIGHT = vec3(0.776, 0.686, 0.965);
  const vec3 VIOLET = vec3(0.490, 0.227, 0.890);
  fc = mix(fc, mix(hot, omix(VLIGHT, VIOLET, 0.25), dark), k * mix(0.30, 0.28, dark));

  vec3 rgb = omix(src.rgb, fc, al);
  rgb = rgb + dark * fc * al * (0.35 + 0.45 * k);

  // The content keeps its shape. Where the light reaches it, it swells a little, softens at the edge,
  // turns pale and cool, and gains a white halo. Where the light does not reach, it is untouched.
  float swollen = smoothstep(0.05, 0.24, a1);
  float body = mix(sharp, swollen, smoothstep(0.0, 0.12, m));
  vec3 cool = mix(vec3(0.24, 0.50, 0.99), vec3(0.42, 0.66, 1.0), dark);
  vec3 lit = mix(cool, hot, 0.35 + 0.35 * m);
  vec3 own = src.rgb / max(src.a, 0.0001);
  rgb = mix(rgb, mix(own, lit, m), body);
  float halo = clamp(a2 * 2.4, 0.0, 1.0) * (1.0 - body) * m;
  rgb = mix(rgb, vec3(1.0, 0.99, 0.97), halo * 0.75);

  vec4 whole = vec4(clamp(rgb, vec3(0.0), vec3(1.0)), max(src.a, al));
  vec3 under = min(whole.rgb, vec3(whole.a));
  vec3 over = whole.rgb - under;
  o = part == 2 ? vec4(over, max(over.r, max(over.g, over.b))) : vec4(under, whole.a);
}`

/** Soften size (1%) and melt (1) are left as Figma has them; they only act on content inside the layer. */
const soften = 0.01
const melt = 1

function fillOf(colour: string | null): [number, number, number, number] {
  if (!colour) return [0, 0, 0, 0]
  const n = parseInt(colour.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1]
}

export type Light = {
  /**
   * Draw one light at a moment, the size of `under`. `under` takes the part laid on as usual; `over` takes the light left
   * over, to be added on top (mix-blend-mode: plus-lighter). On an opaque fill nothing is left over and `over` stays clear.
   */
  paint(under: CanvasRenderingContext2D, over: CanvasRenderingContext2D, look: Look, seconds: number): void
}

/** One hidden WebGL canvas draws every light on the page, however many there are. Returns null where WebGL 2 is missing. */
export function createLight(): Light | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false })
  if (!gl) return null

  const program = gl.createProgram()
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'The light shader did not compile')
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(p)
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  const at = (name: string) => gl.getUniformLocation(program, name)
  const ua = at('ua'), ub = at('ub'), uc = at('uc'), fill = at('fill'), part = at('part')

  return {
    paint(under, over, look, seconds) {
      const width = under.canvas.width, height = under.canvas.height
      if (!width || !height) return
      // The hidden canvas only ever grows; each light is drawn in its top left corner.
      if (canvas.width < width || canvas.height < height) {
        canvas.width = Math.max(canvas.width, width)
        canvas.height = Math.max(canvas.height, height)
      }
      gl.viewport(0, canvas.height - height, width, height)
      gl.uniform4f(ua, width, height, seconds, look.energy)
      gl.uniform4f(ub, look.surface, look.depth, soften, melt)
      gl.uniform4f(uc, look.seed * 0.37, look.seed * 0.23, (look.direction * Math.PI) / 180, look.speed)
      gl.uniform4fv(fill, fillOf(look.fill))
      for (const [which, target] of [[1, under], [2, over]] as const) {
        target.clearRect(0, 0, width, height)
        if (which === 2 && look.fill) continue
        gl.uniform1i(part, which)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        target.drawImage(canvas, 0, 0, width, height, 0, 0, width, height)
      }
    },
  }
}
