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
 *
 * Two things here are not in Figma. Both leave a rectangle's standing light as Figma draws it:
 * - an entrance (see Entrance): the light coming in, in one of two ways;
 * - rounded shapes (see Look.round): the light following a rounded edge, from a rectangle to a circle or a pill.
 * Since they were added, a rectangle's standing light is no longer the first version of this file to the last digit: in a
 * few pixels in a hundred thousand it is one level in 255 away, because the graphics compiler now orders its sums differently.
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
  /**
   * How round the layer's corners are, 0 to 1: 0 is a rectangle, 1 rounds the shorter side into a half circle (so a square
   * becomes a circle and a wide box a pill). Figma's shader knows only the rectangle; left out or 0, the light is Figma's
   * to the number. Above 0 the light follows the rounded edge. Round the element itself to match, with CSS.
   */
  round?: number
}

/**
 * The light coming in. Figma's shader does not have this. There are two ways in, and with either, once the light has
 * arrived the picture is the Figma light again, to the number: draw it without an entrance from then on.
 */
export type Entrance = Spread | Arms

/** The first way in: the light spreads outward from one point, on one clock. */
export type Spread = {
  kind: 'spread'
  /** Where the light comes in, as fractions of the layer's width and height from its top left. It may lie outside the layer. */
  x: number
  y: number
  /** How far the light has spread, 0 (not yet in) to 1 (arrived everywhere). */
  travel: number
  /** How strong the front of the light is, 0 to 1: at the front it reaches deeper, and is warmer and brighter. */
  surge: number
}

/**
 * The second way in: the light gathers at the edge point nearest (x, y), and two arms run round the edge from there, one
 * each way, to meet at the edge point nearest (toX, toY). Each arm is paced to its own length, so both arrive together.
 * The shader keeps separate time for each thing that changes:
 * - the fronts travel as a spring with no bounce, fastest early and landing softly;
 * - the front is as warm, bright and deep as it is fast, and at each place it rises quickly and fades slowly;
 * - the standing light comes up at each place after the front has passed, and never goes above its standing level;
 * - the colour relaxes from warm to its own last of all.
 */
export type Arms = {
  kind: 'arms'
  x: number
  y: number
  toX: number
  toY: number
  /** Seconds since the light started to come in. */
  since: number
  /** Seconds the fronts take to travel. Brightness and colour settle for about two seconds more. */
  seconds: number
  /** How strong the front is, 0 to 1: how much warmer and deeper than the standing light. At 0 the light only arrives. */
  strong: number
  /** How much deeper than the standing light the front reaches at its fastest and strongest: 0.5 is half as deep again. */
  deeper: number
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
uniform int how; // the entrance: 0 none (the light stands), 1 spread from a point, 2 two arms round the edge
uniform vec4 ud; // where the light comes in (x, y as fractions, y down); then, for 1: how far it has spread and the strength of its front; for 2: where the arms meet (x, y)
uniform vec4 ue; // for 2: seconds since the light started, seconds the fronts take, how strong the front is, how much deeper it reaches
uniform vec4 uf; // the layer's shape: the radius of its corners in heights (0 is the rectangle Figma draws)
in vec2 uv;
layout(location = 0) out vec4 o;  // the part of the light that fits under its cover
layout(location = 1) out vec4 o2; // the light left over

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

// A step from 0 to 1 between a and b that starts and ends with no slope and no bend (smoothstep still has a bend at its
// ends, and the eye draws a faint line wherever the bend of a gradient changes abruptly).
float ease(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

// The light's strength on a rounded shape, at a place that is inward from the nearest edge and second from the next
// nearest side, for a band of width w. It is a mix of two sums, by how round the shape is. On a rectangle (round 0) it is
// Figma's own, 1 - (1 - e^(-ex/w)) (1 - e^(-ey/w)), in which both sides count, written here by nearest and next. On a
// circle or a pill (round 1) only the nearer counts, taken as a smooth greater-of-two, so the light is as round as the
// shape. Neither sum minds which of the two is called nearest, so neither creases where the two sides are equally near.
float band(float inward, float second, float roundness, float w) {
  float a = exp(-max(inward, 0.0) / w);
  float b = exp(-max(second, 0.0) / w);
  float a4 = a * a * a * a;
  float b4 = b * b * b * b;
  return mix(a + b * (1.0 - a), pow(a4 * a4 + b4 * b4, 0.125), roundness);
}

// The point of the shape's edge nearest to p. The shape is the layer's rectangle with its corners rounded by rho.
vec2 toEdge(vec2 p, vec2 hs, float rho) {
  vec2 side = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  vec2 a = abs(p);
  vec2 q = a - (hs - rho);
  if (q.x > 0.0 && q.y > 0.0) return side * (hs - rho + rho * normalize(q));
  a = min(a, hs);
  vec2 gap = hs - a;
  if (gap.x < gap.y) a.x = hs.x; else a.y = hs.y;
  return side * a;
}

// How far round the edge a place lies: clockwise from the top left corner, in heights. Along the two longer sides it is
// the place's own position along the side. Round each corner, and so along the whole of the two shorter sides, it turns
// like the hand of a clock about a point inside the layer, so a front crossing a corner sweeps round it without a crease.
float along(vec2 q, vec2 hs) {
  float r = min(hs.x, hs.y);
  vec2 d = max(hs - abs(q), vec2(0.0));
  float wide = 2.0 * hs.x;
  float tall = 2.0 * hs.y;
  bool right = q.x > 0.0;
  bool top = q.y > 0.0;
  float corner = top ? (right ? wide : 2.0 * wide + 2.0 * tall) : (right ? wide + tall : 2.0 * wide + tall);
  float turn = top == right ? 1.0 : -1.0;
  // Distance past the corner: below zero on the top or bottom side, above zero on the left or right side.
  float past = d.x >= r ? -d.x : d.y >= r ? d.y : r * (atan(r - d.x, r - d.y) / 0.7854 - 1.0);
  return mod(corner + turn * past, 2.0 * wide + 2.0 * tall);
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
  // A rounded shape (not in Figma). In its corners the light is measured from the rounded edge. The eye draws a line
  // wherever a gradient bends abruptly, so every measure here joins its neighbour with the same slope:
  // - Where the left and right (or top and bottom) sides are equally near, down the middle of a narrow shape, the measure
  //   to them is rounded off instead of meeting in a point.
  // - In a corner, the measure to the next nearest side joins the measure outside the corner with the same slope, and
  //   then stays level with the corner's radius.
  // - How far in the light may reach is judged by a smooth lesser-of-two of the two measures.
  float rho = uf.x;
  float inward = min(ex, ey);
  float second = max(ex, ey);
  float reach = inward;
  float roundness = 0.0;
  if (rho > 0.0) {
    vec2 box = vec2(asp * 0.5, 0.5);
    vec2 soft = max(min(0.3 * box, box - rho), vec2(0.0001));
    vec2 near = 1.0 - clamp(abs(c) / soft, 0.0, 1.0);
    vec2 sides = box - abs(c) - 0.5 * soft * near * near;
    inward = min(sides.x, sides.y);
    second = max(sides.x, sides.y);
    vec2 q = abs(c) - (box - rho);
    if (q.x > 0.0 && q.y > 0.0) {
      float p = q.x * q.y / (q.x + q.y);
      inward = rho - length(q);
      second = rho - p + 4.0 * p * p / (q.x + q.y);
    }
    reach = -0.03 * log(exp(-inward / 0.03) + exp(-second / 0.03));
    roundness = rho / min(box.x, box.y);
  }
  float n1 = flow(c * 1.05 + vec2(t * 0.9, 0.3) + uc.yx, t);

  // The entrance (not in Figma). Four things change while the light comes in, and all four are back to nothing once it
  // has arrived: shown (how much of the standing light is on here; above 1 at the front), deep (how much wider the band
  // is), far (how much further in it may reach) and warm (how far the colour is pulled toward the hot core).
  float shown = 1.0;
  float deep = 0.0;
  float far = 0.0;
  float warm = 0.0;
  // The second way in uses two more: fade (how much of the finished light is here yet, laid over what is under it) and
  // tint (how far the light's colour is warmed). Fading the finished light in, where the first way scaled the light's
  // own strength, keeps it from passing through grey on its way; warming by a tint, where the first way slid the whole
  // colour map, keeps the map's bright seam from sweeping across the band, which the eye reads as a flash.
  float fade = 1.0;
  float tint = 0.0;
  if (how == 1) {
    // The first way in. The light spreads from one point: arrived is 0 ahead of its front and 1 behind it, and head
    // marks the front itself. The front is soft and uneven, as the light is.
    const float SOFT = 0.34;
    const float RAGGED = 0.30;
    vec2 from = vec2((ud.x - 0.5) * asp, 0.5 - ud.y);
    float span = length(abs(from) + vec2(asp * 0.5, 0.5));
    float behind = ud.z * (1.0 + SOFT * 2.0 + RAGGED * 0.5) - length(c - from) / span - RAGGED * (flow(c * 0.9 + uc.xy + vec2(4.1, 1.7), t) - 0.5);
    float dh = (behind - SOFT * 0.5) / (SOFT * 0.6);
    float head = ud.w * exp(-dh * dh);
    shown = smoothstep(0.0, SOFT, behind) * (1.0 + 0.5 * head);
    deep = 1.6 * head;
    far = 1.5 * head;
    warm = head;
  } else if (how == 2) {
    // The second way in. Two arms run round the edge from where the light comes in, and meet.
    const float GATHER = 0.24; // seconds for the glow to gather where the light comes in
    const float GLOW = 0.7;    // how much of the standing light that glow brings up; the rest comes with the fronts
    const float LEAVE = 0.25;  // seconds for that glow to fade as the fronts leave
    const float SPOT = 0.30;   // how far that glow reaches from where the light comes in, in heights
    const float ROUND = 0.9;   // within this many heights of where it comes in, and of where the arms meet, the light spreads in a circle, not along the edge
    const float RISE = 0.30;   // seconds for the front's warmth and reach to rise at a place, where the front was at its fastest; up to twice that where it was slow
    const float WAKE = 0.45;   // seconds for the front to fade there
    const float BODY = 0.45;   // seconds for the standing light to come up there, where the front was at its fastest; up to twice that where it was slow
    const float COOL = 1.2;    // seconds for the colour to relax there
    const float RAGGED = 0.08; // seconds by which the front is early or late from place to place, so that it is never a straight line
    float strong = ue.z;       // how strong the front is, 0 (none: the light only arrives) to 1
    vec2 hs = vec2(asp * 0.5, 0.5);
    float whole = 4.0 * (hs.x + hs.y);
    // Where the light comes in and where the arms meet, each moved to the nearest point of the shape's edge.
    vec2 door = toEdge(vec2((ud.x - 0.5) * asp, 0.5 - ud.y), hs, rho);
    vec2 meet = toEdge(vec2((ud.z - 0.5) * asp, 0.5 - ud.w), hs, rho);
    float s0 = along(door, hs);
    float arm = mod(along(meet, hs) - s0, whole);
    // A meeting place too close to where the light comes in leaves one arm with nowhere to go: meet opposite instead,
    // which on these shapes is the same point seen through the centre.
    if (arm < 0.15 * whole || arm > 0.85 * whole) {
      arm = 0.5 * whole;
      meet = -door;
    }
    float d = mod(along(c, hs) - s0, whole);
    float len = d <= arm ? arm : whole - arm; // the length of the arm this place is on
    float gone = d <= arm ? d : whole - d;    // how far along it this place is
    // How far along its arm the place counts as being, 0 to 1. Measured along the edge, the two arms would join with a
    // crease at both ends, because each is paced to its own length. So near where the light comes in the measure is the
    // straight distance from that point, against one length for both arms, and likewise near where they meet: the light
    // opens as a circle, runs as two fronts, and closes as a circle.
    float edgeA = ease(0.0, ROUND, gone);
    float a = mix(length(c - door), gone, edgeA) / mix(0.5 * whole, len, edgeA);
    float edgeB = ease(0.0, ROUND, len - gone);
    float b = 1.0 - mix(length(c - meet), len - gone, edgeB) / mix(0.5 * whole, len, edgeB);
    float u = clamp(mix(a, b, ease(0.3, 0.7, gone / len)), 0.0, 1.0);
    // Deep inside the layer that measure breaks: places side by side there belong to opposite sides of the edge, and
    // would be lit at different times, with a hard line between them. (On a wide layer the light never reaches so far
    // in; on a tall one it does.) So toward the middle the measure gives way to one that is smooth everywhere: how far
    // the place is from where the light comes in, against how far it is from where the arms meet.
    float middle = ease(0.35, 0.8, inward / min(hs.x, hs.y));
    float toDoor = length(c - door);
    u = mix(u, toDoor / (toDoor + length(c - meet)), middle);
    // When the front passed here. It travels as a spring with no bounce, 1 - (1 + x) e^-x with x = time * 2 pi / seconds.
    // The two fronts meet when the spring is 90% of the way (x = 3.89), while they still have a fifth of their top
    // speed: the spring's last part is so slow that fronts made to wait for it crawl, and a crawling front has a hard edge.
    float lo = 0.0;
    float hi = 3.89;
    for (int i = 0; i < 12; i++) {
      float mid = 0.5 * (lo + hi);
      if (1.0 - (1.0 + mid) * exp(-mid) < u * 0.90) lo = mid; else hi = mid;
    }
    float x = 0.5 * (lo + hi);
    float since = ue.x - x * ue.y / 6.2832 - RAGGED * (2.0 * n1 - 1.0 + 0.6 * sn(c * 2.6 + uc.xy)) * ease(0.0, 0.125, u);
    float speed = x * exp(1.0 - x); // how fast the front was when it passed: 1 at its fastest
    float crest = 0.0;
    float body = 0.0;
    float heat = 0.0;
    if (since > 0.0) {
      // A front that switched its reach on at once drew a line just behind its leading edge, so it rises as gently as the light does.
      float rise = RISE * (2.0 - speed);
      crest = strong * speed * ease(0.0, rise, since) * exp(-max(since - rise, 0.0) / WAKE);
      // A slow front is a narrow one, so where the front was slow the light comes up more slowly, to keep its edge soft.
      float q = since * 6.2832 / (BODY * (2.0 - speed));
      body = 1.0 - (1.0 + q) * exp(-q);
      q = since * 6.2832 / COOL;
      heat = strong * mix(0.25, 1.0, speed) * (1.0 + q) * exp(-q);
    }
    float off = length(c - door) / SPOT;
    float glow = GLOW * ease(0.0, GATHER, ue.x) * exp(-max(ue.x - GATHER, 0.0) / LEAVE) * exp(-off * off);
    // The glow and the front are joined as two lights are, not by taking the greater, which would leave a crease.
    fade = 1.0 - (1.0 - body) * (1.0 - glow);
    deep = ue.w * (1.0 - (1.0 - crest) * (1.0 - strong * glow));
    far = deep;
    tint = 1.0 - (1.0 - heat) * (1.0 - strong * glow);
  }

  float w = mix(0.05, 0.17, depth) * (0.35 + 1.10 * n1) * (1.0 + deep);
  float al = rho > 0.0 ? band(inward, second, roundness, w) : 1.0 - (1.0 - exp(-ex / w)) * (1.0 - exp(-ey / w));
  al = pow(clamp(al, 0.0, 1.0), 1.6) * (0.65 + 0.55 * energy);
  al = clamp(al * (1.0 - smoothstep(0.14, 0.38, (rho > 0.0 ? reach : min(ex, ey)) / (1.0 + far))) * shown, 0.0, 1.0);
  float k = rho > 0.0 ? band(inward, second, roundness, 0.05) : 1.0 - (1.0 - exp(-ex / 0.05)) * (1.0 - exp(-ey / 0.05));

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
  float h = clamp(0.50 + 0.44 * dot(c, dir) + 0.50 * (f - 0.5) - 0.30 * warm, 0.0, 1.0);
  // The grain is scaled by the local light strength, so pixels the light does not reach stay untouched.
  vec3 fc = gmap(h, energy, mix(0.045, 0.11, k), dark, grain(px) * al);
  vec3 hot = vec3(1.0, 0.97, 0.90);
  if (tint > 0.0) fc = omix(fc, vec3(1.0, 0.74, 0.45), 0.55 * tint);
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
  if (fade < 1.0) whole = mix(src, whole, fade);
  vec3 under = min(whole.rgb, vec3(whole.a));
  vec3 over = whole.rgb - under;
  o = vec4(under, whole.a);
  o2 = vec4(over, max(over.r, max(over.g, over.b)));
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
   * With an `entrance` the light is drawn part of the way in; without one it stands, as in Figma.
   */
  paint(under: CanvasRenderingContext2D, over: CanvasRenderingContext2D, look: Look, seconds: number, entrance?: Entrance): void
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
  const ua = at('ua'), ub = at('ub'), uc = at('uc'), fill = at('fill'), how = at('how'), ud = at('ud'), ue = at('ue'), uf = at('uf')

  // One pass of the shader draws both parts, each onto a sheet of its own; each sheet is then copied out.
  const sheets = gl.createFramebuffer()
  const sheet = [gl.createTexture(), gl.createTexture()]
  let made = false
  /** Make the hidden canvas and the two sheets at least this big. They only ever grow. */
  function hold(width: number, height: number): void {
    if (made && canvas.width >= width && canvas.height >= height) return
    canvas.width = Math.max(canvas.width, width)
    canvas.height = Math.max(canvas.height, height)
    made = true
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, sheets)
    sheet.forEach((one, n) => {
      gl!.bindTexture(gl!.TEXTURE_2D, one)
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, canvas.width, canvas.height, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null)
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST)
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0 + n, gl!.TEXTURE_2D, one, 0)
    })
    gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1])
  }

  return {
    paint(under, over, look, seconds, entrance) {
      const width = under.canvas.width, height = under.canvas.height
      if (!width || !height) return
      hold(width, height)
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheets)
      gl.viewport(0, 0, width, height)
      gl.uniform4f(ua, width, height, seconds, look.energy)
      gl.uniform4f(ub, look.surface, look.depth, soften, melt)
      gl.uniform4f(uc, look.seed * 0.37, look.seed * 0.23, (look.direction * Math.PI) / 180, look.speed)
      gl.uniform4fv(fill, fillOf(look.fill))
      // The corner radius in heights: at round 1 it is half the shorter side.
      gl.uniform4f(uf, (look.round ?? 0) * 0.5 * Math.min(width / height, 1), 0, 0, 0)
      if (!entrance) gl.uniform1i(how, 0)
      else if (entrance.kind === 'spread') {
        gl.uniform1i(how, 1)
        gl.uniform4f(ud, entrance.x, entrance.y, entrance.travel, entrance.surge)
      } else {
        gl.uniform1i(how, 2)
        gl.uniform4f(ud, entrance.x, entrance.y, entrance.toX, entrance.toY)
        gl.uniform4f(ue, entrance.since, entrance.seconds, entrance.strong, entrance.deeper)
      }
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      // Copy each sheet to the top left corner of the hidden canvas, and from there to its own canvas on the page.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sheets)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      for (const [n, target] of [[0, under], [1, over]] as const) {
        target.clearRect(0, 0, width, height)
        if (n === 1 && look.fill) continue
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + n)
        gl.blitFramebuffer(0, 0, width, height, 0, canvas.height - height, width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
        target.drawImage(canvas, 0, 0, width, height, 0, 0, width, height)
      }
    },
  }
}
