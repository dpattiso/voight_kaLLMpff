import type * as THREE from 'three';
import type { DepthOfFieldEffect } from 'postprocessing';

// The lens's blur, kept behind what is in front of it.
//
// The depth-of-field effect blurs what is far from the focus by gathering, for each place in the
// picture, the colours round it: the further out of focus, the wider it gathers. It does not ask
// how far off the things it gathers are. So a thing out among the towers (the advertising barge,
// say, or the nearer of two buildings) gathered the lamps of the city behind it, which are very
// bright and a long way out of focus, and they were seen all over it, as if it were glass. A real
// lens does not do that: what is in front hides what is behind it, blurred or not.
//
// So its gathering is told how far off each place is (the picture's own depth), and takes nothing
// from a place much further off than the one it is gathering for. The effect is somebody else's
// (the postprocessing library's): its shader's text is altered here, where it is built, and if a
// later version of it no longer has the lines that are altered, this says so at once.

/** How much further off than a place something has to be before none of it is gathered into that place: from, and wholly. */
export const HELD_BACK = { from: [1.25, 1.5], wholly: [1.7, 4] } as const;

const HELPERS = /* glsl */ `
#include <packing>
uniform highp sampler2D sceneDepth;
uniform float camNear;
uniform float camFar;
// how far off the picture is at a place, in the room's own measure
float farOff(vec2 uv) {
  #if DEPTH_PACKING == 3201
  float depth = unpackRGBAToDepth(texture2D(sceneDepth, uv));
  #else
  float depth = texture2D(sceneDepth, uv).r;
  #endif
  return -perspectiveDepthToViewZ(depth, camNear, camFar);
}
// how much of what is at a place is gathered into one that is so far off: all of it, unless it is well behind
float kept(vec2 uv, float here) {
  return 1.0 - smoothstep(here * ${HELD_BACK.from[0].toFixed(2)} + ${HELD_BACK.from[1].toFixed(1)}, here * ${HELD_BACK.wholly[0].toFixed(2)} + ${HELD_BACK.wholly[1].toFixed(1)}, farOff(uv));
}
`;

/** The library's blur shader, altered to gather nothing from far behind the place it gathers for. Throws if it is not the shader it was. */
export function heldBack(fragment: string): string {
  const swap = (text: string, was: string, is: string, times: number): string => {
    const parts = text.split(was);
    if (parts.length - 1 !== times)
      throw new Error(`lensBleed: the lens's blur shader has changed (wanted ${times} of "${was.slice(0, 40)}…")`);
    return parts.join(is);
  };
  let out = swap(fragment, 'varying vec2 vUv;void main(){', `varying vec2 vUv;${HELPERS}void main(){`, 1);
  // the wide gathering: each colour counted for as much as it is kept, and the sum shared among what was kept
  out = swap(
    out,
    'vec4 acc=vec4(0.0);for(int i=0;i<32;++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;acc+=texture2D(inputBuffer,uv);uv=step*kernel.zw+vUv;acc+=texture2D(inputBuffer,uv);}gl_FragColor=acc/64.0;',
    'vec4 acc=vec4(0.0);float got=0.0;float here=farOff(vUv);for(int i=0;i<32;++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;float k=kept(uv,here);acc+=k*texture2D(inputBuffer,uv);got+=k;uv=step*kernel.zw+vUv;k=kept(uv,here);acc+=k*texture2D(inputBuffer,uv);got+=k;}gl_FragColor=got>0.5?acc/got:texture2D(inputBuffer,vUv);',
    1,
  );
  // the filling-in, which takes the brightest of what is round a place: only of what is kept
  out = swap(
    out,
    'vec4 maxValue=texture2D(inputBuffer,vUv);',
    'vec4 maxValue=texture2D(inputBuffer,vUv);float here=farOff(vUv);',
    1,
  );
  out = swap(
    out,
    'maxValue=max(texture2D(inputBuffer,uv),maxValue);',
    'if(kept(uv,here)>0.5)maxValue=max(texture2D(inputBuffer,uv),maxValue);',
    2,
  );
  return out;
}

/**
 * Alter a depth-of-field effect so that what it blurs behind the focus is not gathered over what
 * stands in front of it. Returns what must be called before each picture is drawn: it gives the
 * altered blur the picture's depth, and the camera's reach.
 */
export function holdBackTheBackground(lens: DepthOfFieldEffect, camera: THREE.PerspectiveCamera): () => void {
  const parts = lens as unknown as {
    bokehFarBasePass: { fullscreenMaterial: THREE.ShaderMaterial };
    bokehFarFillPass: { fullscreenMaterial: THREE.ShaderMaterial };
    cocMaterial: THREE.ShaderMaterial;
  };
  const depth = { value: null as THREE.Texture | null };
  const near = { value: camera.near };
  const far = { value: camera.far };
  const blurs = [parts.bokehFarBasePass.fullscreenMaterial, parts.bokehFarFillPass.fullscreenMaterial];
  for (const blur of blurs) {
    blur.fragmentShader = heldBack(blur.fragmentShader);
    Object.assign(blur.uniforms, { sceneDepth: depth, camNear: near, camFar: far });
    blur.defines.DEPTH_PACKING = '3200';
    blur.needsUpdate = true;
  }
  return () => {
    depth.value = (parts.cocMaterial.uniforms.depthBuffer?.value as THREE.Texture | null) ?? null;
    near.value = camera.near;
    far.value = camera.far;
    // (the depth is kept the way the effect's own reading of it says it is)
    const packing = String(parts.cocMaterial.defines.DEPTH_PACKING ?? '3200');
    for (const blur of blurs)
      if (blur.defines.DEPTH_PACKING !== packing) {
        blur.defines.DEPTH_PACKING = packing;
        blur.needsUpdate = true;
      }
  };
}
