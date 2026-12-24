// The game's own shaders, with what the opening needs changed in them. Nothing in the game is
// touched: its shaders are taken as written, and a few lines of each are put in or swapped as the
// page starts. (If the game's shaders come to be written differently, these say so and stop.)

/** Put one thing for another in a shader: which must be there, and only once. */
function swapped(shader: string, was: string, is: string, what: string): string {
  const found = shader.split(was).length - 1;
  if (found !== 1) throw new Error(`the opening cannot find ${what} in the game's shader (found ${found} times)`);
  return shader.replace(was, is);
}

/**
 * The eye's shader, with the city laid over it.
 *
 * In the game the eye mirrors the interview room. Here there is no room. Over the cornea is laid
 * the picture of everything round the flight (city.ts), and it is not a true mirror's picture. A
 * true one would have the whole of what is ahead crowded into the middle of the pupil. This one is
 * drawn out, as the film's is: what is straight ahead is in the middle, and it is some way out
 * across the iris before the picture has turned far to the side; only then, near the cornea's edge,
 * does it go quickly round to what is abreast, and behind. So the city ahead is large and plain
 * across the eye, and a thing going by slides out and is bent round the rim. And it is laid over at
 * one strength all across, not faint in the middle and bright at the edge as a mirror on glass is.
 *
 * Elsewhere on the eye (the wet of the white, the lids' edges) the city is mirrored truly, and faintly.
 * And three lamps show in the eye, wherever they are put: the bright ovals that say it is wet and round.
 *
 * (The eye itself, its iris, lids and lashes, is the game's own as it stands: it was worked out here, and
 * has been taken into the game.)
 */
export function layingTheCityOver(eyeFragment: string): string {
  const begins = 'vec3 roomSeenByEye(vec3 d, float soft) {\n';
  return swapped(
    eyeFragment,
    begins,
    /* glsl */ `uniform samplerCube tIntroCity;
uniform float uIntroGain;     // how bright the city is laid over the eye
uniform float uIntroDown;     // how far below level the middle of the picture looks, as an angle (above level, if less than nought)
uniform vec4 uIntroBends;     // how the picture is drawn out: the angle it would reach at the edge if it went on as it begins; the angle it does reach; how late it turns; and how far a cornea's face leans at its edge
uniform vec2 uIntroAxis;      // which way the middle of the cornea faces
uniform vec3 uIntroTakes;     // how soft the picture is laid over; how much of it is mirrored elsewhere; and whether to show how it is drawn out, in place of it
uniform vec4 uIntroGlints[3]; // the lamps that show in the eye: which way each is from it, and how big across (as an angle)
uniform vec3 uIntroGlintCol[3];
uniform vec2 uIntroShine;     // how brightly those lamps show in what is wet but is not the cornea; and how brightly the light overhead shows in the wet rims of the lids
vec3 cityToward(vec3 d, float soft) {
  float s = sin(uIntroDown), c = cos(uIntroDown);
  d = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
  return textureLod(tIntroCity, d, soft).rgb;
}
vec3 flightSeenByEye(vec3 d, float soft) {
  vec3 c = uAmbient * (0.55 + 0.45 * smoothstep(-0.7, 0.5, d.y));
  // (which way the eye's face is turned here: it is what was mirrored in)
  vec3 n = normalize(d + vec3(0.0, 0.0, 1.0001));
  bool cornea = abs(soft - CORNEA_BLURS) < 1e-5;
  // The lamps that show in the eye: each an upright oval of light, soft at its edge, with a little glow
  // round it. (On the cornea they are as bright in the middle of it as at its edge, like the city.)
  for (int i = 0; i < 3; i++) {
    vec3 off = (d - uIntroGlints[i].xyz) * vec3(1.0, 0.7, 1.0);
    float away = length(off) / max(uIntroGlints[i].w, 1e-4);
    float lamp = smoothstep(1.0 + 6.0 * soft, 0.55, away) + 0.12 * exp(-away * away / 5.0);
    c += uIntroGlintCol[i] * lamp * (cornea ? 1.0 / fresnel(n.z) : uIntroShine.x);
  }
  // (The light overhead shows in the wet along the lids' edges, which face up to it: a broad soft light,
  // so that the rim of the lower lid has a bright line of wet along it and glints where it is uneven.)
  if (!cornea && soft > 0.055) c += uTopCol * uIntroShine.y * smoothstep(cos(0.6), cos(0.12), dot(d, uTopDir));
  if (cornea) {
    vec2 off = n.xy - uIntroAxis;
    float leans = length(off);
    float out_ = clamp(leans / uIntroBends.w, 0.0, 1.0);
    float turned = uIntroBends.x * out_ + (uIntroBends.y - uIntroBends.x) * pow(out_, uIntroBends.z);
    vec3 seen = vec3(sin(turned) * off / max(leans, 1e-5), cos(turned));
    vec3 city = cityToward(seen, uIntroTakes.x);
    if (uIntroTakes.z > 0.5) city = vec3(out_, step(0.5, fract(out_ * 5.0)), step(0.985, out_));
    // (laid over, not mirrored: as strong in the middle as at the edge)
    // (and gone by the cornea's edge: past it there is no more of the picture to lay)
    c += uIntroGain * city * smoothstep(1.0, 0.93, leans / uIntroBends.w) / fresnel(n.z);
  } else {
    c += uIntroTakes.y * cityToward(d, 2.0 + soft * 30.0);
  }
  return c;
}
${begins}  if (uIntroGain >= 0.0) return flightSeenByEye(d, soft);
`,
    'the room the eye mirrors',
  );
}

/**
 * The scope's shader, for a picture with nothing of the machine's round it. In the game the
 * eyepiece stands up and to one side of the screen, clear of the examiner's panels, and closes in
 * to a dark surround well before the screen's edge. Here the picture is the whole of the shot: the
 * lens is in its middle, and it darkens only a little, and only into the corners.
 */
export function centredForTheOpening(scopeFragment: string): string {
  let shader = scopeFragment;
  shader = swapped(
    shader,
    'uniform float uExposure;',
    'uniform float uExposure;\nuniform vec2 uIntroEdge;\nuniform vec4 uIntroSoft;\nuniform float uIntroFlesh;\nuniform vec4 uIntroCast;\nuniform float uIntroWash;\nfloat introSide = 0.0;',
    'the exposure',
  );
  // The lens is sharp on the iris and nowhere else: away from it, toward the corners of the eye, the
  // picture goes soft, more than the depth of things there would make it by itself.
  shader = swapped(
    shader,
    'return min(abs(depth - uFocus) * uBlur, 26.0);',
    'return min(abs(depth - uFocus) * uBlur * uIntroSoft.z + introSide, 26.0);',
    'how the lens blurs',
  );
  shader = swapped(
    shader,
    'vec4 lensed = focused(vUv);',
    'introSide = uIntroSoft.x * smoothstep(uIntroSoft.y, uIntroSoft.w, length(v - uIrisAt.xy - uCentre) / max(uIrisAt.z, 1e-3));\n  vec4 lensed = focused(vUv);',
    'where the lens forms its picture',
  );
  shader = swapped(
    shader,
    'vec2 v = (vUv * 2.0 - 1.0) * half_ - uCentre;',
    'vec2 v = (vUv * 2.0 - 1.0) * half_;',
    "the eyepiece's place",
  );
  shader = swapped(shader, 'vec2 c0 = 0.5 + 0.5 * uCentre / half_;', 'vec2 c0 = vec2(0.5);', "the eyepiece's middle");
  shader = swapped(
    shader,
    'col *= mix(0.02, 1.0, smoothstep(1.32, 0.52, r));',
    // (After that, the print's own cast: its shadows and its middle tones are green-blue, as the film's
    // are, and only its lights are left white; and it can be washed out, its blacks lifted.)
    // (and the skin: lit as dimly as this, the game's skin comes out a deep red, all of it the light that
    // goes through flesh. What is dark and red in the picture is taken back toward the colour of skin.)
    'col *= mix(0.02, 1.0, smoothstep(uIntroEdge.x, uIntroEdge.y, length(v / half_)));\n  { float lum = dot(col, vec3(0.3, 0.55, 0.15)); float red = clamp((col.r - max(col.g, col.b)) / max(col.r, 1e-3), 0.0, 1.0); col = mix(col, lum * vec3(1.3, 0.94, 0.78), uIntroFlesh * red * (1.0 - smoothstep(0.3, 0.6, lum))); }\n  { float lum = dot(col, vec3(0.3, 0.55, 0.15)); col *= mix(vec3(1.0), uIntroCast.rgb, uIntroCast.a * (1.0 - smoothstep(0.35, 0.9, lum))); col = mix(col, 0.86 * col + vec3(0.028, 0.05, 0.047), uIntroWash); }',
    "the eyepiece's dark surround",
  );
  return shader;
}
