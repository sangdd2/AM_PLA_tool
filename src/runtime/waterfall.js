// Map_04 (Map8.unity; Map7 m7_* kept) water + waterfall. Meshes with the Unity "Warter" material in an m7_*/m8_* model:
//  - flat sheet (pool / sea): clear pale-turquoise tint, shallow shelf from the waterline texture, ripples + rings from every fall foot;
//  - the river mesh (flat channel + steep fall tiers in ONE mesh): steep faces (|n.y| small) get a scrolling streak sheet, flat faces the same
//    clear water. Fall tiers = connected steep-triangle components; the foot of each tier is the ripple / foam / mist source.
// Particles (mist, spray, foam bubbles of every foot) are ONE Points draw call animated fully in the vertex shader. No render targets.
import * as THREE from 'three';
import { waterline, shoreTexture } from './coastal_water.js';

const MAX = 4;
const isWarter = (h) => /^m[78]_/.test(h.def.model || '') && h.def.materials?.some(m => m === 'Warter');

// Steep triangles -> tiers {x,y,z,w,h} in world space (union-find over quantised vertex positions).
function tiers(meshes) {
  const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index, n = idx?.count ?? pos.count;
    const key = new Map(), parent = [], P = [];
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const vid = (v) => {
      const k = `${Math.round(v.x * 20)},${Math.round(v.y * 20)},${Math.round(v.z * 20)}`;
      let i = key.get(k);
      if (i === undefined) { i = parent.length; key.set(k, i); parent.push(i); P.push(v.clone()); }
      return i;
    };
    for (let i = 0; i + 2 < n; i += 3) {
      const g = (j) => idx ? idx.getX(i + j) : i + j;
      a.fromBufferAttribute(pos, g(0)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, g(1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, g(2)).applyMatrix4(mesh.matrixWorld);
      nrm.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      if (!(Math.abs(nrm.y) < .6)) continue;
      const ia = vid(a), ib = vid(b), ic = vid(c);
      parent[find(ib)] = find(ia); parent[find(ic)] = find(ia);
    }
    const groups = new Map();
    for (let i = 0; i < parent.length; i++) { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(P[i]); }
    for (const vs of groups.values()) {
      let lo = 1e9, hi = -1e9;
      for (const v of vs) { lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
      const h = hi - lo;
      if (h < 1) continue;
      const foot = vs.filter(v => v.y < lo + .12 * h);
      const cx = foot.reduce((s, v) => s + v.x, 0) / foot.length, cz = foot.reduce((s, v) => s + v.z, 0) / foot.length;
      const w = Math.max(...foot.map(v => Math.hypot(v.x - cx, v.z - cz))) * 2;
      out.push({ x: cx, y: lo, z: cz, w: Math.max(w, h * .3), h });
    }
  }
  return out.sort((p, q) => q.w * q.h - p.w * p.h).slice(0, MAX);
}

const vertex = `
varying vec3 vW;
void main() {
  vec4 world = modelMatrix * vec4(position,1.);
  vW = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const fragment = `
uniform sampler2D shore;
uniform vec4 rect;
uniform float time, useShore, fallH;
uniform vec4 imp[${MAX}];   // x, y, z, width of a fall foot (width 0 = unused)
varying vec3 vW;
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise2(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  float steep = 1. - smoothstep(.5,.78,abs(n.y));
  vec3 col; float alpha;
  if (steep > .5) {
    // falling sheet: streaks scroll down the face; whiter on the lip and at the foot
    vec2 nh = normalize(n.xz + 1e-5);
    float lat = dot(vW.xz, vec2(-nh.y, nh.x)), k = 6./max(fallH,1.);
    float s1 = noise2(vec2(lat*k*2.6, vW.y*k*.55 + time*2.3));
    float s2 = noise2(vec2(lat*k*5.8 + 7., vW.y*k*1.1 + time*3.4));
    float streak = smoothstep(.35,.9,.6*s1+.5*s2);
    float foot = 0.;
    for (int i=0;i<${MAX};i++) if (imp[i].w > 0.) foot = max(foot, (1.-smoothstep(0.,.22*imp[i].w + .1*fallH,vW.y-imp[i].y))*(1.-smoothstep(.6*imp[i].w,1.5*imp[i].w,distance(vW.xz,imp[i].xz))));
    col = mix(vec3(.62,.93,.97),vec3(1.),clamp(.25+.75*streak+foot,0.,1.));
    alpha = clamp(.55+.35*streak+.4*foot,0.,.97);
  } else {
    vec2 sea = vW.xz;
    float d = 16., shelf = 1.;
    if (useShore > .5) { d = (1.-texture2D(shore,(sea-rect.xy)/rect.zw).r)*16.; shelf = exp(-d*.14); }
    vec2 p = sea + vec2(2.4*sin(sea.y*.075-time*.32),1.6*sin(sea.x*.09+time*.24));
    float drift = noise2(sea*.044+vec2(time*.032,-time*.021));
    float swell = sin(dot(p,vec2(.18,.11))-time*1.2 + drift*6.);
    float rip = sin(dot(p,vec2(-.25,.58))+time*1.45 + swell*.9 + 3.8*noise2(sea*.095));
    // clear: pale turquoise, shallower = lighter and more see-through
    vec3 deep = vec3(.20,.66,.78), shal = vec3(.66,.97,.94);
    float sh = useShore > .5 ? shelf : .8;
    col = mix(deep, shal, clamp(sh*.85+.2*drift,0.,1.));
    alpha = mix(.64,.30,sh);
    float glint = smoothstep(.62,.98,.56*swell+.44*rip);
    col += vec3(.10,.12,.1)*glint*smoothstep(.15,.7,drift);
    float caustic = abs(sin(p.x*.46 + sin(p.y*.38-time*.62)) + sin(p.y*.53+time*.41 + swell*.55));
    col += vec3(.09,.10,.08)*sh*(1.-smoothstep(.025,.19,caustic));
    float foam = 0., ring = 0.;
    for (int i=0;i<${MAX};i++) {
      if (imp[i].w <= 0.) continue;
      float lvl = 1. - smoothstep(.15*fallH,.4*fallH,abs(vW.y-imp[i].y));
      float R = imp[i].w, dd = distance(sea,imp[i].xz), bend = noise2(sea*(1.2/R*6.)+time*.4);
      // ripple rings: radiate from the foot, fade with distance (period ~ R/3)
      float ph = dd*6.2832/(R*.55) - time*3.2 + 1.4*bend;
      float env = exp(-dd/(R*3.2))*smoothstep(R*.3,R*.9,dd);
      ring += lvl*env*pow(.5+.5*sin(ph),3.);
      // splash foam band + bubbles around the foot
      float fr = R*(.8+.08*sin(time*4.+bend*6.));
      float band = 1.-smoothstep(fr*.55,fr*1.15,dd+bend*R*.35);
      vec2 cell = sea*(5./R) + vec2(time*.2,time*.15), id = floor(cell);
      vec2 bb = fract(cell)-.5-vec2(hash(id)-.5,hash(id+4.)-.5)*.4;
      float rim = 1.-smoothstep(.03,.1,abs(length(bb)-(.12+.12*hash(id+9.))));
      float bub = rim*(1.-smoothstep(fr*.9,fr*2.6,dd))*step(.45,bend);
      foam = max(foam, lvl*clamp(band*(.7+.3*bend)+bub*.8,0.,1.));
    }
    col += vec3(.18,.2,.2)*ring - vec3(.04,.05,.04)*ring*ring;
    alpha += .22*ring;
    col = mix(col, vec3(.97,1.,1.), clamp(foam,0.,.96));
    alpha = clamp(alpha + .5*foam, 0., 1.);
  }
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const pv = `
uniform float time, vh;
attribute vec4 aSeed;   // phase, angle, radial, kind (0 mist, 1 spray, 2 bubble)
attribute vec4 aFoot;   // foot x, y, z, width
attribute float aH;
varying float vA; varying float vK;
void main() {
  float kind = aSeed.w, life = fract(time*(kind<.5?.16:kind<1.5?.7:.28) + aSeed.x);
  float R = aFoot.w, a = aSeed.y;
  vec3 p = aFoot.xyz; float size, alpha;
  if (kind < .5) {          // mist: soft plume rising and drifting off the foot
    float r = R*(.15+.6*aSeed.z+.5*life);
    p += vec3(cos(a)*r, life*aH*.55 + .05*R, sin(a)*r);
    size = R*(.6+1.1*life); alpha = sin(3.1416*life)*.7;
  } else if (kind < 1.5) {  // spray: ballistic droplets
    float t = life*1.6, vy = .55*aH*(.6+.5*aSeed.z), r = R*.25*(.5+aSeed.z)*(.4+life*2.);
    p += vec3(cos(a)*r, max(0., vy*t - .5*vy*1.6*t*t*1.1), sin(a)*r);
    size = R*.055; alpha = 1.-life;
  } else {                  // bubbles floating outward on the surface
    float r = R*(.2+aSeed.z*.7+life*1.6);
    p += vec3(cos(a)*r, .04*R, sin(a)*r);
    size = R*(.028+.03*aSeed.z); alpha = .7*(1.-life)*smoothstep(0.,.1,life);
  }
  vec4 mv = viewMatrix * vec4(p,1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * projectionMatrix[1][1] * vh * .5 / max(gl_Position.w,.01), 1., 400.);
  vA = alpha; vK = kind;
}`;
const pf = `
varying float vA; varying float vK;
void main() {
  float r = length(gl_PointCoord-.5)*2.;
  if (r > 1.) discard;
  float a = vK < .5 ? (1.-r)*(1.-r) : vK < 1.5 ? 1.-smoothstep(.6,1.,r)
    : clamp(smoothstep(.5,.8,r)*(1.-smoothstep(.8,1.,r))*1.4+.15*(1.-r),0.,1.); // bubble = ring + faint fill
  gl_FragColor = vec4(1.,1.,1.,a*vA);
}`;

export function createMap4Water(root, nodes) {
  const handles = [...nodes.values()].filter(h => h.meshes.length && isWarter(h));
  const meshes = handles.flatMap(h => h.meshes);
  if (!meshes.length) return null;
  const mk = (useShore) => new THREE.ShaderMaterial({ name: 'Map4 clear water', vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { time: { value: 0 }, shore: { value: null }, rect: { value: new THREE.Vector4() }, useShore: { value: useShore }, fallH: { value: 1 },
      imp: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) } } });
  const sea = mk(1), river = mk(0);
  const points = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ name: 'Map4 mist', vertexShader: pv, fragmentShader: pf,
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, vh: { value: 900 } } }));
  points.frustumCulled = false; points.renderOrder = 5; points.userData.marker = true;
  const sz = new THREE.Vector2();
  points.onBeforeRender = (r) => { r.getDrawingBufferSize(sz); points.material.uniforms.vh.value = sz.y; };
  root.add(points);
  let steep = [];
  function build() {
    root.updateWorldMatrix(true, true);
    // the largest-footprint sheet is the sea/pool; any mesh holding steep faces is the river
    const flatSea = (m) => !tiers([m]).length;
    steep = tiers(meshes);
    const fallH = steep.reduce((m, t) => Math.max(m, t.h), 1);
    for (const m of meshes) m.material = flatSea(m) ? sea : river;
    for (const mat of [sea, river]) {
      mat.uniforms.fallH.value = fallH;
      steep.forEach((t, i) => mat.uniforms.imp.value[i].set(t.x, t.y, t.z, t.w));
    }
    const m0 = meshes.find(m => m.material === sea);
    if (m0) {
      const q = new THREE.Vector3().fromBufferAttribute(m0.geometry.attributes.position, 0).applyMatrix4(m0.matrixWorld);
      const { texture, rect } = shoreTexture(waterline(root, meshes, q.y));
      sea.uniforms.shore.value?.dispose();
      sea.uniforms.shore.value = texture; sea.uniforms.rect.value.copy(rect);
    }
    const counts = [70, 36, 40], seed = [], foot = [], hh = [], pos = [];
    for (const t of steep) for (let k = 0; k < 3; k++) for (let i = 0; i < counts[k]; i++) {
      pos.push(0, 0, 0); seed.push(Math.random(), Math.random() * 6.2832, Math.random(), k);
      foot.push(t.x, t.y, t.z, t.w); hh.push(t.h);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
    g.setAttribute('aFoot', new THREE.Float32BufferAttribute(foot, 4));
    g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1));
    points.geometry.dispose(); points.geometry = g;
  }
  build();
  return {
    refresh: build, tiers: () => steep,
    update(t) { sea.uniforms.time.value = river.uniforms.time.value = points.material.uniforms.time.value = t; },
    dispose() { sea.uniforms.shore.value?.dispose(); sea.dispose(); river.dispose(); points.geometry.dispose(); points.material.dispose(); points.removeFromParent(); },
  };
}
