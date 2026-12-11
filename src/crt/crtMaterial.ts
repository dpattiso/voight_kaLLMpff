import * as THREE from 'three';

const vertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewPos;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}
`;

export const crtFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vViewPos;
varying vec3 vNormal;
uniform sampler2D tMap;
uniform float uTime;
uniform float uLines;
uniform float uGain;
uniform float uCurve;
uniform float uNoise;
uniform float uSoft;
uniform float uContrast;
uniform float uBleach;   // 0 clean .. 1 a washed-out, overdriven picture
uniform float uStatic;   // 0 clean .. 1 snow, rolling interference and line dropouts
uniform float uSignal;   // 1 a picture .. 0 nothing coming down the cable: snow only
uniform float uRoll;     // 0 a steady picture .. 1 the scan seen crawling down it, as a tube looks to a camera
uniform vec3 uTint;
// The set's own knobs, as whoever owns it has them turned (x brightness, y contrast, z colour: 0 a grey
// picture .. 1 as it comes .. more, w black level: how far the dark of the picture is lifted), and the
// cast of the whole picture. All at rest, they change nothing.
uniform vec4 uSet;
uniform vec3 uCast;
uniform sampler2D envMap; // the room, as the machine's shiny parts see it (set when the room has been built)
uniform float uMirror;   // how strongly the glass mirrors it
#include <cube_uv_reflection_fragment>
uniform float uPhosphor; // 0 an ideal picture .. 1 a real tube: a broadcast picture drawn on stripes of coloured phosphor
uniform float uTriads;   // how many groups of three stripes the tube has across its width

// The face of a colour tube. It has no pixels: it is a sheet of phosphor in
// upright stripes, red, green, blue, over and over, cut into short slots with
// dark between them, each column of slots set half a slot down from the one
// beside it. The picture is whatever the beam lights of that.
//
// The stripes are the tube's own: so many to the tube, wherever it is seen
// from. A pixel of the view takes in whatever of them lies under it, and that
// is worked out exactly (not sampled), so that close to they are seen one by
// one, across the room they merge into plain light, and in between, where a
// stripe and a pixel are much of a size, the two grids beat against each other
// in slow bands and whorls that swim as the view moves: the moire that a tube
// always shows to a camera.

// How much of the stretch of line from x - h to x + h is lit, when the line is lit from
// start to start + width in every unit of its length.
float lit(float x, float h, float start, float width) {
  float a = x - h - start, b = x + h - start;
  float upTo = floor(b) * width + min(fract(b), width) - floor(a) * width - min(fract(a), width);
  return upTo / (2.0 * h);
}

// p: a point on the picture, 0..1 each way. Returns how much red, green and blue
// phosphor the pixel there takes in, 1 being the tube's average.
vec3 phosphor(vec2 p) {
  vec2 cell = p * vec2(uTriads, uTriads * 0.75);              // slots as tall as a group of three is wide, on a 4:3 tube
  vec2 h = max(0.5 * fwidth(cell), vec2(1e-4));                // half of what one pixel of the view takes in
  const float STRIPE = 0.27, SLOT = 0.84;
  vec3 stripes = vec3(lit(cell.x, h.x, 0.03, STRIPE), lit(cell.x, h.x, 0.3633, STRIPE), lit(cell.x, h.x, 0.6967, STRIPE));
  // every other column of slots sits half a slot down
  float even = lit(cell.x * 0.5, h.x * 0.5, 0.0, 0.5) ;
  float slots = mix(lit(cell.y + 0.5, h.y, 0.08, SLOT), lit(cell.y, h.y, 0.08, SLOT), even);
  return stripes * slots / (STRIPE * SLOT);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  // tube curvature: the picture bulges toward the viewer
  vec2 d = c * (1.0 + uCurve * dot(c, c)) / (1.0 + uCurve);
  vec2 uv = d * 0.5 + 0.5;

  // rounded picture mask
  vec2 q = abs(c) - vec2(0.90);
  float corner = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float mask = smoothstep(0.085, 0.060, corner);

  // line jitter and colour misconvergence
  float line = floor(uv.y * uLines);
  float jit = (hash(vec2(line, floor(uTime * 30.0))) - 0.5) * 0.0012;
  float tear = smoothstep(0.985, 1.0, sin(uv.y * 2.3 + uTime * 0.9)) * 0.004;
  // interference: a band of trouble that rolls slowly up the picture, dragging lines sideways
  float fromBand = (fract(uv.y + uTime * 0.043) - 0.5) / 0.045;
  float band = exp(-fromBand * fromBand) * uStatic;
  float drag = (hash(vec2(line, floor(uTime * 60.0)) + 3.1) - 0.5) * 0.012 * band;
  vec2 o = vec2(jit + tear + drag, 0.0);
  float ab = 0.0016 + 0.002 * dot(c, c);
  // A broadcast picture (PAL): 576 lines, and along each line only so much detail as the
  // signal can carry, about 700 points' worth. So the picture is taken a line at a time and
  // smeared along the line. That softness, more than anything, is what a tube looks like.
  vec2 at = uv + o;
  float pal = (floor(at.y * 576.0) + 0.5) / 576.0;
  at.y = mix(at.y, mix(pal, at.y, 0.25), uPhosphor);            // (the beam's spot is a little taller than its line)
  float reach = uSoft + uPhosphor * 0.0017;
  vec3 col = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float wgt = i == 0 ? 0.34 : (i == 1 || i == -1) ? 0.24 : 0.09;
    vec2 b = vec2(float(i) * reach * 0.75, 0.0);
    col.r += wgt * texture2D(tMap, at + b + vec2(ab, 0.0)).r;
    col.g += wgt * texture2D(tMap, at + b).g;
    col.b += wgt * texture2D(tMap, at + b - vec2(ab, 0.0)).b;
  }
  // a video camera's steep response: deep shadows, hot highlights
  col = pow(max(col, 0.0), vec3(uContrast)) * (1.0 + 0.35 * (uContrast - 1.0));
  // a tired tube and a cheap camera: colour drains toward grey, blacks lift to a
  // milky green, and the highlights crowd up toward white
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(luma), 0.42 * uBleach);
  col = mix(col, 1.0 - exp(-col * 1.7), 0.65 * uBleach);
  col = col * (1.0 - 0.16 * uBleach) + vec3(0.075, 0.095, 0.078) * uBleach;

  // Scan lines: on a real tube, the 576 of the broadcast picture. Like the stripes they are
  // the tube's own and are taken in exactly by each pixel of the view, so they too fade into
  // plain light with distance and beat against the view's pixels on the way.
  // With roll they creep slowly down the tube.
  float lines = mix(uLines, 576.0, uPhosphor);
  float sy = uv.y * lines + uTime * 2.2 * uRoll * (1.0 - uPhosphor);
  float sh = max(3.14159265 * fwidth(uv.y * lines), 1e-4);
  float sl = 0.5 - 0.5 * cos(6.2831853 * sy) * sin(sh) / sh;
  col *= 0.66 + 0.40 * sl;

  // The scan itself: a camera never quite keeps step with a tube, so the line
  // being drawn shows as a soft bright bar travelling slowly down the picture,
  // with the phosphor fading behind it and at its dimmest just ahead of it.
  float drawn = fract(uv.y + uTime * 0.085);                 // 0 just drawn .. 1 about to be drawn again
  col *= 1.0 + uRoll * (0.20 * exp(-drawn * 9.0) - 0.10 * drawn);
  // mains hum bar and frame flicker
  col *= 0.93 + 0.07 * sin(uv.y * 5.0 - uTime * 1.7);
  col *= 0.97 + 0.03 * sin(uTime * 53.0);
  // static: coarse snow at the tube's own resolution over a finer grain, heavier in the dark
  vec2 cell = floor(uv * vec2(uLines * 1.3, uLines));
  float snow = hash(cell + floor(uTime * 30.0) * 17.0);
  // with nothing coming down the cable the picture goes and the tube shows only its own noise
  col = col * uSignal + (1.0 - uSignal) * (0.035 + 0.30 * snow * snow * snow);
  float grain = hash(uv * vec2(733.0, 517.0) + fract(uTime) * 91.0);
  col += ((snow - 0.5) * 0.65 * uStatic + (grain - 0.5)) * uNoise * (1.0 + uStatic) * (1.25 - 0.5 * min(luma, 1.0));
  col += step(0.9988, snow) * 0.45 * uStatic;                                            // the odd white speck
  col += (hash(vec2(line * 1.7, floor(uTime * 60.0))) - 0.35) * 0.22 * band;             // the rolling band
  float drop = step(0.9972, hash(vec2(line * 0.37, floor(uTime * 12.0))));                // a line drops out
  col += drop * (0.12 + 0.4 * hash(vec2(floor(uv.x * 46.0) + floor(uTime * 12.0), line))) * uStatic;

  // The phosphor. Everything above is the signal, noise and all, and the tube can only show
  // it as light from its stripes: so this comes last, over the lot. Where the stripes are too
  // fine to be told apart (the screen seen from across the room) they merge into plain light.
  if (uPhosphor > 0.0) {
    // (not quite down to black between the stripes: the glass scatters a little of their light)
    col *= mix(vec3(1.0), 0.06 + 0.94 * phosphor(uv), uPhosphor);
  }

  // tube vignette and phosphor colour
  col *= 1.0 - 0.42 * pow(length(c * vec2(0.92, 1.0)), 3.0);
  col = col * uTint * uGain + vec3(0.010, 0.016, 0.018);
  col *= uSet.x;
  col = max((col - 0.18) * uSet.y + 0.18, 0.0);                  // contrast, about a middle grey
  col = max(mix(vec3(dot(col, vec3(0.30, 0.59, 0.11))), col, uSet.z), 0.0);
  col = col * uCast + uSet.w;
  col *= mask;

  // The glass. A tube's face is a mirror, weakly: it shows the room in front of it, which here
  // is the dim wall behind the examiner and the table with the window's light lying on it. And
  // the face bulges, so toward each edge it is turned a little outward and shows the room off
  // to that side: the reflection is of more of the room than a flat pane would hold.
  vec3 n = normalize(vNormal);
  vec3 v = normalize(-vViewPos);
  vec3 bulged = normalize(n + 0.32 * (c.x * normalize(dFdx(vViewPos)) + c.y * normalize(dFdy(vViewPos))));
  float glance = 0.045 + 0.955 * pow(clamp(1.0 - dot(bulged, v), 0.0, 1.0), 5.0);
#ifdef ENVMAP_TYPE_CUBE_UV
  vec3 into = (vec4(reflect(-v, bulged), 0.0) * viewMatrix).xyz;
  col += textureCubeUV(envMap, into, 0.07).rgb * uMirror * glance * mask;
#endif
  col += vec3(1.0, 0.93, 0.80) * 0.08 * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 3.0);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

export interface CrtOptions {
  lines?: number;
  gain?: number;
  curve?: number;
  noise?: number;
  soft?: number;
  contrast?: number;
  bleach?: number;
  static?: number;
  /** 0 a steady picture .. 1 the scan seen crawling slowly down it. */
  roll?: number;
  tint?: THREE.ColorRepresentation;
  /** How many groups of three phosphor stripes the tube has across it: a small tube has fewer. */
  triads?: number;
}

/** Whether the tubes are drawn as real ones, with a broadcast picture on stripes of phosphor, or as ideal screens. */
export type TubeStyle = 'crt' | 'sharp';
const TUBE_KEY = 'vk-tube';

export function loadTubeStyle(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): TubeStyle {
  try {
    return storage?.getItem(TUBE_KEY) === 'sharp' ? 'sharp' : 'crt';
  } catch {
    return 'crt';
  }
}

export function saveTubeStyle(
  style: TubeStyle,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(TUBE_KEY, style);
  } catch {
    /* not persisted */
  }
}

/**
 * Give a tube's glass the room to mirror. room: the room as the machine's shiny parts see it
 * (the scene's own surroundings); strength: how bright it is just now.
 */
export function mirrorRoom(material: THREE.ShaderMaterial, room: THREE.Texture | null, strength: number): void {
  const glass = material as THREE.ShaderMaterial & { envMap?: THREE.Texture | null };
  if (glass.envMap !== room) {
    // (the renderer builds the means of reading this kind of picture into the shader only when it is told there is one)
    glass.envMap = room;
    glass.uniforms.envMap.value = room;
    glass.needsUpdate = true;
  }
  glass.uniforms.uMirror.value = room ? strength : 0;
}

export function createCrtMaterial(map: THREE.Texture, opts: CrtOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: crtFragment,
    uniforms: {
      tMap: { value: map },
      uTime: { value: 0 },
      uLines: { value: opts.lines ?? 300 },
      uGain: { value: opts.gain ?? 1.5 },
      uCurve: { value: opts.curve ?? 0.07 },
      uNoise: { value: opts.noise ?? 0.05 },
      uSoft: { value: opts.soft ?? 0.0012 },
      uContrast: { value: opts.contrast ?? 1 },
      uBleach: { value: opts.bleach ?? 0 },
      uStatic: { value: opts.static ?? 0 },
      uSignal: { value: 1 },
      uRoll: { value: opts.roll ?? 0 },
      uTint: { value: new THREE.Color(opts.tint ?? 0xffffff) },
      uSet: { value: new THREE.Vector4(1, 1, 1, 0) },
      uCast: { value: new THREE.Vector3(1, 1, 1) },
      uPhosphor: { value: 1 },
      envMap: { value: null },
      uMirror: { value: 0 },
      uTriads: { value: opts.triads ?? 420 },
    },
  });
}
