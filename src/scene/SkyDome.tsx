import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { AtmosphereState } from './journeySpline';

export interface SkyDomeHandle {
  step: (cameraPos: THREE.Vector3, atmo: AtmosphereState) => void;
}

const VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlow;
  uniform float uMeadow;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.2, 1.0);

    // Smooth 3-stop atmospheric daylight sky gradient
    float lowMix = smoothstep(-0.04, 0.28, h);
    float highMix = smoothstep(0.22, 0.76, h);
    vec3 col = mix(uHorizon, uMid, lowMix);
    col = mix(col, uZenith, highMix);

    // Clean sunlit sky halo & subtle solar disc (zero orange in final sunny sky)
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float wideHalo = pow(sunDot, 7.0) * (0.24 + uMeadow * 0.14);
    float tightGlow = pow(sunDot, 54.0) * 0.42;
    float sunDisc = smoothstep(0.9985, 0.9994, sunDot) * 0.85;

    col += uSunGlow * (wideHalo + tightGlow);
    col = mix(col, vec3(1.0, 0.99, 0.96), sunDisc);

    // Soft airy sunlit horizon mist band
    float horizonBand = exp(-pow(h / 0.12, 2.0)) * (0.14 + uMeadow * 0.1);
    col = mix(col, uHorizon * 1.03, horizonBand);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Lightweight 3-stop gradient sky dome updated synchronously inside JourneyRig.
 */
export const SkyDome = forwardRef<SkyDomeHandle>(function SkyDome(_, ref) {
  const meshRef = useRef<THREE.Mesh>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: { value: new THREE.Color('#6f9dc2') },
          uMid: { value: new THREE.Color('#d9be92') },
          uHorizon: { value: new THREE.Color('#f7e2bc') },
          uSunDir: { value: new THREE.Vector3(0.62, 0.44, -0.65).normalize() },
          uSunGlow: { value: new THREE.Color('#ffe0a3') },
          uMeadow: { value: 0 },
        },
      }),
    []
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useImperativeHandle(
    ref,
    () => ({
      step(cameraPos, atmo) {
        if (meshRef.current) {
          meshRef.current.position.copy(cameraPos);
        }
        material.uniforms.uZenith.value.copy(atmo.skyZenith);
        material.uniforms.uMid.value.copy(atmo.skyMid);
        material.uniforms.uHorizon.value.copy(atmo.skyHorizon);
        material.uniforms.uSunDir.value.copy(atmo.sunDir);
        material.uniforms.uSunGlow.value.copy(atmo.sunGlow);
        material.uniforms.uMeadow.value = atmo.meadowFactor;
      },
    }),
    [material]
  );

  return (
    <mesh ref={meshRef} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[340, 28, 18]} />
    </mesh>
  );
});
