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
 */
export function layingTheCityOver(eyeFragment: string): string {
  const begins = 'vec3 roomSeenByEye(vec3 d, float soft) {\n';
  // The lower lid. The game's has a small swell under its lashes, as everybody's has. This eye's lid is a
  // full one: it stands out in a roll close under its own edge, round enough to have a lit side and a
  // side in shadow. (How far it stands, how far below the edge its crest is, and how broad it is.)
  const fullLid = swapped(
    eyeFragment,
    'float lies = (0.010 + 0.016 * uSquint) * exp(-pow((q - 0.17) / 0.10, 2.0));',
    'float lies = (0.010 + 0.016 * uSquint) * exp(-pow((q - 0.17) / 0.10, 2.0)) + uIntroLid.x * exp(-pow((q - uIntroLid.y) / uIntroLid.z, 2.0));',
    "the lower lid's swell",
  );
  const declared = swapped(
    fullLid,
    'float underLies(float q, float x) {',
    'uniform vec3 uIntroLid;\nfloat underLies(float q, float x) {',
    'how the skin under the eye lies',
  );
  // And on that lid's wet edge, a point of light or two: not the whole edge shining from end to end,
  // which a lid's does not, but a drop of water with a lamp in it, at a place along the edge. (Each: how
  // far across the face it is, how wide, and how bright.)
  const rimLine =
    'water += roomSeenByEye(reflect(vec3(0.0, 0.0, -1.0), nRim), 0.10) * fresnel(nRim.z) * (0.10 + 0.8 * uTears) * smoothstep(0.3, 0.75, wet);';
  const dropped = swapped(
    declared,
    rimLine,
    rimLine +
      '\n    for (int i = 0; i < 2; i++) { vec2 off = vec2((s.x - uIntroDrops[i].x) / uIntroDrops[i].y, (e - 0.5 * RIM_LO) / (0.5 * RIM_LO)); float drop = exp(-dot(off, off) * 2.5); water += vec3(0.9, 0.97, 1.0) * uIntroDrops[i].z * (drop * drop + 0.1 * drop); }',
    "the wet of the lower lid's edge",
  );
  const dropsDeclared = swapped(
    dropped,
    'uniform vec3 uIntroLid;\n',
    'uniform vec3 uIntroLid;\nuniform vec3 uIntroDrops[2];\n',
    'the lid of the opening',
  );
  // The lower lid's edge is held back. In the game it takes the lights at full strength where the skin
  // beside it is held down, and has two near-white lines of wet the length of it: lit from above, as
  // here, it comes out a bright band. (How much is kept of: the light on its flesh; the line of wet
  // along it; and the line of tears where it meets the eye.)
  const dimmer = swapped(
    swapped(
      swapped(
        dropsDeclared,
        'vec3 water = rimFlesh * lightDiffuse(nRim, 0.5, shade);',
        'vec3 water = rimFlesh * lightDiffuse(nRim, 0.5, shade) * uIntroRim.x;',
        "the light on the lid's edge",
      ),
      'water += glint * (0.26 + 0.5 * uTears) * smoothstep(0.012, 0.002, abs(e - 0.4 * RIM_LO)) * (0.3 + 0.7 * wet);',
      'water += uIntroRim.y * glint * (0.26 + 0.5 * uTears) * smoothstep(0.012, 0.002, abs(e - 0.4 * RIM_LO)) * (0.3 + 0.7 * wet);',
      "the line of wet along the lid's edge",
    ),
    'col += glint * (0.18 + 0.9 * uTears) * pool * (0.35 + 0.65 * wet) * (1.0 - b) * lidRun;',
    'col += uIntroRim.z * glint * (0.18 + 0.9 * uTears) * pool * (0.35 + 0.65 * wet) * (1.0 - b) * lidRun;',
    'the line of tears along the lower lid',
  );
  const rimDeclared = swapped(
    dimmer,
    'uniform vec3 uIntroDrops[2];\n',
    'uniform vec3 uIntroDrops[2];\nuniform vec3 uIntroRim;\n',
    'the drops',
  );
  // The lashes. The game draws every lash straight up the picture from its root (or straight down), dead
  // straight and tall, fanned only by how far from the middle of the eye it stands: which is how lashes
  // look that have been curled and painted. A lash as it grows leaves the lid at a low angle, leaning
  // along it, and turns up in a curve; and coming toward the lens as it does, it is seen shorter, and
  // stoutest near its root. One figure says which: 0 as they grow .. 1 curled, which is the game's drawing.
  let lashed = swapped(
    rimDeclared,
    'uniform float uLash;',
    'uniform float uLash;\nuniform float uIntroCurl;',
    "the lashes' paint",
  );
  lashed = swapped(
    lashed,
    'float lashWhich = 0.0;',
    '// How far a lash has leaned away from the middle by the time it has gone so far from its root: curled, a\n// steady lean; as it grows, most of its lean at once and then upright.\nfloat lashLeans(float far, float most, float soon, float steady) {\n  return mix(most * (1.0 - exp(-far / soon)), steady * far, uIntroCurl);\n}\nfloat lashWhich = 0.0;',
    'the lashes',
  );
  lashed = swapped(
    lashed,
    'float lxr = s.x / (1.0 + 0.6 * max(ld, 0.0));',
    'float lxr = s.x / (1.0 + lashLeans(max(ld, 0.0), 0.42, 0.3, 0.6));',
    "the upper lashes' fan",
  );
  lashed = swapped(
    lashed,
    'float lashLong = min(LASHES_LONG * (1.25 + 0.65 * uLash) * (0.72 + 0.6 * u) * uLashForm.y, 3.6) * FROM_BELOW.y;',
    'float lashLong = min(LASHES_LONG * (1.25 + 0.65 * uLash) * (0.72 + 0.6 * u) * uLashForm.y * mix(0.62, 1.0, uIntroCurl), 3.6) * FROM_BELOW.y;',
    "the upper lashes' length",
  );
  lashed = swapped(
    lashed,
    'float lowX = s.x / (1.0 + 0.7 * max(e - RIM_LO - 0.008, 0.0));',
    'float lowX = s.x / (1.0 + lashLeans(max(e - RIM_LO - 0.008, 0.0), 0.3, 0.14, 0.7));',
    "the lower lashes' fan",
  );
  lashed = swapped(
    lashed,
    '    float u = dl / len;\n    if (u > 1.0 || u < 0.0) continue;',
    '    float u = dl / len;\n    if (u > 1.0 || u < 0.0) continue;\n    u = pow(u, 1.0 / mix(1.7, 1.0, uIntroCurl));',
    'how far along a lash a point is',
  );
  // The pupil's edge. The iris is a ring with some thickness to it, and it rolls over into the pupil: its
  // inner margin is in the shade of that roll, darkening down to the ruff. (How far out the shade
  // reaches, as a share of the way to the root, and how deep it is at the very edge.)
  const lipped = swapped(
    swapped(
      lashed,
      'uniform float uIntroCurl;',
      'uniform float uIntroCurl;\nuniform vec2 uIntroLip;',
      "the lashes' curl",
    ),
    'iris = mix(iris, vec3(0.05, 0.025, 0.012) * light, (1.0 - smoothstep(0.0, 0.05, t)) * 0.8);',
    'iris *= mix(1.0, 1.0 - uIntroLip.y, pow(1.0 - smoothstep(0.0, uIntroLip.x, t), 1.3));\n      iris = mix(iris, vec3(0.05, 0.025, 0.012) * light, (1.0 - smoothstep(0.0, 0.05, t)) * 0.8);',
    "the pupil's ruff",
  );
  // The iris is softer than the game draws it. Its strands are not wires: the stuff of an iris lets light
  // into it and through it. So more of what is seen is light that has been about inside it (IRIS_BODY), and
  // its strands are read a little less sharply than the picture could hold them. And the roots of the
  // lower lashes are not all on one line: each starts a little above or below its neighbours.
  // (And the flat wet margin of the lower lid is wider, so that it can be seen as a margin: the lashes' roots
  // are along its front edge, with the wet of it between them and the eye.)
  const margined = swapped(
    lipped,
    'const float RIM_LO = 0.050;',
    'const float RIM_LO = 0.078;',
    "the lower lid's margin",
  );
  let softened = swapped(
    margined,
    'const float IRIS_BODY = 0.48;',
    'const float IRIS_BODY = 0.7;',
    'how much of the iris is its own glow',
  );
  softened = swapped(
    softened,
    'float lod = clamp(log2(uPx / 0.0009), 0.0, 7.0);',
    'float lod = clamp(log2(uPx / 0.0009) + uIntroIrisSoft, 0.0, 7.0);',
    "how finely the iris's strands are read",
  );
  softened = swapped(
    softened,
    'uniform vec2 uIntroLip;',
    'uniform vec2 uIntroLip;\nuniform float uIntroIrisSoft;',
    'the lip',
  );
  softened = swapped(
    softened,
    'vec4 lower = lashStroke(lowX + 0.11, e - RIM_LO,',
    'vec4 lower = lashStroke(lowX + 0.11, e - RIM_LO - 0.02 * (tn(vec2(lowX * 17.0, 7.3)) - 0.5),',
    "the lower lashes' roots",
  );
  return swapped(
    softened,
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

/**
 * The bake that draws the iris's strands, a little gentler: a strand's flanks are less dark against its
 * crest, and one strand is less unlike the next. (The game's are drawn to be read as separate wires.)
 *
 * And it knows a dark eye from a light one (uIntroPigment: 0 a blue or grey eye .. 1 a brown one). A light
 * iris is bare strands with next to nothing over them. A brown one has a thick layer of pigment lying over
 * its strands like felt: they show through it only as its lie, all of a colour, with a fine grain on it;
 * what is seen is its surface, the folds pressed into that as the pupil opens, and the crypts, which are
 * holes in it.
 */
export function gentlerStrands(bakeFragment: string): string {
  let shader = swapped(
    bakeFragment,
    'uniform vec3 uColOuter;',
    'uniform vec3 uColOuter;\nuniform float uIntroPigment;',
    "the iris's outer colour",
  );
  shader = swapped(
    shader,
    'col *= 0.62 + 0.38 * crown;',
    'col *= mix(0.84, 0.95, uIntroPigment) + mix(0.16, 0.05, uIntroPigment) * crown;',
    "a strand's flanks",
  );
  shader = swapped(
    shader,
    'col *= layer * mix(0.62, 1.45, vTint.x);',
    'col *= mix(layer, 1.0, 0.6 * uIntroPigment) * mix(mix(0.78, 1.3, vTint.x), mix(0.93, 1.1, vTint.x), uIntroPigment);\n  col *= 1.0 + 0.24 * uIntroPigment * (noise3(polar(a, 240.0, t * 200.0 + uSeed)) - 0.5);',
    "a strand's own brightness",
  );
  shader = swapped(
    shader,
    'col = mix(col, vec3(lum) * 1.15 + 0.03, 0.22);',
    'col = mix(col, vec3(lum) * 1.15 + 0.03, 0.22 * (1.0 - 0.85 * uIntroPigment));',
    'how pale the front cords are',
  );
  shader = swapped(
    shader,
    'h -= 0.11 * fold * fold * fold *',
    'h -= (0.11 + 0.15 * uIntroPigment) * fold * fold * fold *',
    'the folds of the iris',
  );
  return shader;
}

/** And what shows where no strand covers: in a brown eye that is not the dark back of the iris, but more of the same brown. */
export function pigmentedFloor(floorFragment: string): string {
  const shader = swapped(
    floorFragment,
    'uniform vec3 uColOuter;',
    'uniform vec3 uColOuter;\nuniform float uIntroPigment;',
    "the floor's colour",
  );
  return swapped(
    shader,
    '(uColOuter * 0.13 + vec3(0.014, 0.010, 0.009))',
    '(uColOuter * mix(0.13, 0.46, uIntroPigment) + vec3(0.014, 0.010, 0.009))',
    'the floor of the iris',
  );
}
