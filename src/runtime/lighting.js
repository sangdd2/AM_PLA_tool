// Scene lighting from the Unity scene (scene graph `environment`, read from Map1_Long.unity RenderSettings + Light).
// Unity built-in pipeline, Linear colour space, Mobile/Diffuse (Lambert) shading:
//   out = albedo * (lightColor * intensity * max(0, N·L) + ShadeSH9(N))
// three (physically based units, r155+): Lambert out = albedo * (I * N·L + probeIrradiance(N)) / π, so
//   DirectionalLight.intensity = π * Unity light (gamma-converted, see below); LightProbe intensity π with Unity's SH
//   coefficients (ShadeSH9 evaluates them without 1/π).
// Ambient: m_AmbientMode 0 (Skybox) -> RenderSettings.ambientProbe (27 SH L2 coefficients, channel-major, Unity basis
//   order = three's); z-odd terms (2: z, 5: yz, 7: xz) change sign for the z mirror. Trilight/flat modes -> hemisphere.
// Shadows: the scene light has m_Shadows.m_Type 0 (none) -> no shadow map. Fog: m_Fog 0 -> none. No post-processing
// (no PostProcess volume / layer in the scene) -> renderer.toneMapping stays NoToneMapping, output sRGB.
import * as THREE from 'three';

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); // Unity GammaToLinearSpace

// Pixel-fitted to the Unity Scene-view reference (docs: color2 shots; sand/rock/palm S,V within ~8 %): the nominal values
// (sun 1, trilight ambient 1 with a blue sky) clip blue and wash sand/rock out; Unity's trilight is SH-projected, weaker.
const SUN_GAIN = 1.2, TRILIGHT_GAIN = 0.5;

export function createLighting(environment) {
  const group = new THREE.Group();
  group.name = 'lighting';
  const env = environment || {};
  const info = { directional: 0, probe: false, hemisphere: false, fog: null };
  for (const l of env.lights || []) {
    if (!l.enabled || l.type !== 1) continue; // directional only (the scene has one)
    // Unity Linear space with GraphicsSettings.lightsUseLinearIntensity = false (the project default): the light colour
    // is (color * intensity) converted gamma -> linear (sRGB curve), e.g. intensity 1.25 -> 1.666 linear.
    const linearIntensity = env.lightsUseLinearIntensity !== false && env.lightsUseLinearIntensity !== undefined;
    const col = linearIntensity ? new THREE.Color().setRGB(...l.color, THREE.SRGBColorSpace)
      : new THREE.Color(...l.color.map((c) => srgbToLinear(c * l.intensity)));
    const light = new THREE.DirectionalLight(col, Math.PI * SUN_GAIN * (linearIntensity ? l.intensity : 1));
    const q = new THREE.Quaternion(...l.world.rot);
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); // Unity forward = direction the light travels
    const dir = new THREE.Vector3(f.x, f.y, -f.z).normalize();
    light.position.copy(dir).multiplyScalar(-500);
    light.target.position.set(0, 0, 0);
    light.castShadow = false;
    light.name = l.name || 'Directional Light';
    group.add(light, light.target);
    info.directional++;
  }
  if (!info.directional) { // no light in the data: neutral key light
    const light = new THREE.DirectionalLight(0xffffff, Math.PI);
    light.position.set(150, 300, -200);
    group.add(light);
  }
  const a = env.ambient || {};
  if (a.mode === 0 && Array.isArray(a.probe) && a.probe.length === 27) {
    const sh = new THREE.SphericalHarmonics3();
    const odd = new Set([2, 5, 7]);
    for (let i = 0; i < 9; i++) {
      const s = odd.has(i) ? -1 : 1;
      sh.coefficients[i].set(a.probe[i] * s, a.probe[9 + i] * s, a.probe[18 + i] * s);
    }
    // Unity's stored ambient probe evaluates to ShadeSH9 directly (no 1/π): three divides probe irradiance by π in
    // Lambert, so the probe intensity is π (matches the current Luna build of the scene within 1-2 %, docs/FIDELITY.md)
    group.add(new THREE.LightProbe(sh, Math.PI * (a.intensity ?? 1)));
    info.probe = true;
  } else {
    const c = (v) => new THREE.Color().setRGB(...(v || [0.2, 0.2, 0.2]), THREE.SRGBColorSpace);
    // ambient colours are irradiance/π in Unity terms -> * π for three
    group.add(new THREE.HemisphereLight(c(a.sky), c(a.ground), Math.PI * TRILIGHT_GAIN * (a.intensity ?? 1)));
    info.hemisphere = true;
  }
  const fog = env.fog?.enabled ? env.fog : null;
  if (fog) info.fog = fog.mode === 1 ? new THREE.Fog(new THREE.Color().setRGB(...fog.color, THREE.SRGBColorSpace), fog.start, fog.end)
    : new THREE.FogExp2(new THREE.Color().setRGB(...fog.color, THREE.SRGBColorSpace), fog.density);
  group.userData.info = info;
  return { group, info, fog: info.fog };
}
