// Distance to the real waterline, baked once from the transformed Map4 meshes.
// The same texture drives the shallow shelf, breakers and bubbles around rocks.
import * as THREE from 'three';

const REACH = 16;
export function waterline(root, water, height) {
  const segments = [];
  const box = new THREE.Box3();
  const corners = Array.from({ length: 3 }, () => new THREE.Vector3());
  const hits = [new THREE.Vector3(), new THREE.Vector3()];
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || water.includes(mesh) || mesh.userData.marker) return;
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (box.min.y > height || box.max.y < height) return;
    const pos = geo.attributes.position, idx = geo.index;
    for (let i = 0, n = idx?.count ?? pos.count; i + 2 < n; i += 3) {
      for (let j = 0; j < 3; j++) corners[j].fromBufferAttribute(pos, idx ? idx.getX(i+j) : i+j).applyMatrix4(mesh.matrixWorld);
      let count = 0;
      for (let j = 0; j < 3; j++) {
        const a = corners[j], b = corners[(j+1)%3];
        if ((a.y > height) === (b.y > height)) continue;
        hits[count++].lerpVectors(a, b, (height-a.y)/(b.y-a.y));
      }
      if (count === 2 && hits[0].distanceToSquared(hits[1]) > 1e-8) segments.push([hits[0].x, hits[0].z, hits[1].x, hits[1].z]);
    }
  });
  return segments;
}

export function shoreTexture(segments) {
  const bounds = new THREE.Box2(), p = new THREE.Vector2();
  for (const [x,z,xx,zz] of segments) {
    bounds.expandByPoint(p.set(x,z));
    bounds.expandByPoint(p.set(xx,zz));
  }
  if (bounds.isEmpty()) bounds.expandByPoint(p.set(0,0));
  bounds.expandByScalar(REACH + 2);
  const size = bounds.getSize(p);
  const unit = Math.max(0.5, size.x / 1536, size.y / 1536);
  const w = Math.ceil(size.x/unit), h = Math.ceil(size.y/unit);
  const data = new Uint8Array(w*h);
  const left = bounds.min.x, bottom = bounds.min.y;
  for (const [x,z,xx,zz] of segments) {
    const dx = xx-x, dz = zz-z, len2 = dx*dx + dz*dz;
    const y0 = Math.max(0, Math.floor((Math.min(z,zz)-REACH-bottom)/unit));
    const y1 = Math.min(h-1, Math.ceil((Math.max(z,zz)+REACH-bottom)/unit));
    for (let row=y0; row<=y1; row++) {
      const wy = bottom + (row+.5)*unit;
      const t0 = dz ? THREE.MathUtils.clamp((wy-REACH-z)/dz,0,1) : 0;
      const t1 = dz ? THREE.MathUtils.clamp((wy+REACH-z)/dz,0,1) : 1;
      const x0 = Math.max(0, Math.floor((Math.min(x+t0*dx,x+t1*dx)-REACH-left)/unit));
      const x1 = Math.min(w-1, Math.ceil((Math.max(x+t0*dx,x+t1*dx)+REACH-left)/unit));
      for (let col=x0; col<=x1; col++) {
        const vx = left+(col+.5)*unit-x, vz = wy-z;
        const t = THREE.MathUtils.clamp((vx*dx+vz*dz)/len2,0,1);
        const d = Math.hypot(vx-t*dx,vz-t*dz);
        const i = row*w+col;
        data[i] = Math.max(data[i], Math.round(255*(1-d/REACH)));
      }
    }
  }
  const texture = new THREE.DataTexture(data,w,h,THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, rect: new THREE.Vector4(left,bottom,w*unit,h*unit) };
}

const vertex = `
varying vec2 sea;
void main() {
  vec4 world = modelMatrix * vec4(position,1.);
  sea = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const fragment = `
uniform sampler2D shore;
uniform vec4 rect;
uniform float time;
varying vec2 sea;
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise2(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main() {
  float d = (1.-texture2D(shore,(sea-rect.xy)/rect.zw).r)*16.;
  float shelf = exp(-d*.14);
  vec2 p = sea + vec2(2.4*sin(sea.y*.075-time*.32),1.6*sin(sea.x*.09+time*.24));
  float drift = noise2(sea*.044+vec2(time*.032,-time*.021));
  float swell = sin(dot(p,vec2(.18,.11))-time*1.2 + drift*6.);
  float ripples = sin(dot(p,vec2(-.25,.58))+time*1.45 + swell*.9 + 3.8*noise2(sea*.095));
  float lagoon = noise2(sea*.018+vec2(time*.013,0.));
  vec3 water = mix(vec3(.105,.21,.74),vec3(.12,.24,.80),lagoon);
  water = mix(water,vec3(.24,.30,.74),shelf*.9);
  float glint = smoothstep(.64,.98,.56*swell+.44*ripples);
  water += vec3(.08,.14,.14)*glint*smoothstep(.15,.72,drift);
  // Refracted highlights are only visible through the shallow, clear shelf.
  float caustic = abs(sin(p.x*.46 + sin(p.y*.38-time*.62)) + sin(p.y*.53+time*.41 + swell*.55));
  water += vec3(.08,.10,.075)*shelf*(1.-smoothstep(.025,.19,caustic));
  float bend = noise2(p*.34+time*.09);
  float runup = .65 + .4*sin(time*1.5 + noise2(sea*.09)*8.);
  float wash = 1.-smoothstep(runup,runup+1.25,d + bend*.7);
  float crest = 1.-smoothstep(.15,.75,abs(d-2.8-1.1*sin(time*1.3+noise2(p*.10)*5.)+bend));
  float foam = wash*(.66+.34*bend) + crest*.62*smoothstep(.3,.75,bend);
  vec2 cell = p*.62 + vec2(time*.08,time*.06);
  vec2 id = floor(cell);
  float seed = hash(id);
  vec2 bubble = fract(cell)-.5-vec2(seed-.5,hash(id+4.)-.5)*.38;
  float radius = .10+.13*seed;
  float rim = 1.-smoothstep(.022,.085+min(.08,fwidth(cell.x)),abs(length(bubble)-radius));
  foam += rim*(1.-smoothstep(1.,5.6,d))*smoothstep(.28,.7,bend)*.72;
  gl_FragColor = vec4(mix(water,vec3(.88,1.,.97),clamp(foam,0.,.97)), mix(1.,.8,shelf)+.07*clamp(foam,0.,1.));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Move only the render meshes so authored transforms, editor handles and pick targets keep their pivots.
function floatingDecor(nodes, root, water, height) {
  const visible = new Set();
  root.traverseVisible(obj => { if (obj.isMesh) visible.add(obj); });
  const ground = [], props = [];
  for (const h of nodes.values()) {
    if (/^m[469]_ground$/.test(h.def.model)) ground.push(...h.meshes.filter(m => visible.has(m) && !water.includes(m)));
    else if (/^m[46]_decor$/.test(h.def.model) && !/^Terrain_009(?:$|\s*\()/i.test(h.def.name)) props.push(h);
  }
  const ray = new THREE.Raycaster(), center = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  const animated = [];
  for (const h of props) {
    if (!h.meshes.some(mesh => visible.has(mesh))) continue;
    const bounds = new THREE.Box3().setFromObject(h.obj);
    if (bounds.isEmpty() || bounds.min.y > height + 1 || bounds.max.y < height - 1) continue;
    bounds.getCenter(center);
    ray.set(center.setY(Math.max(bounds.max.y, height) + 100), down);
    const surface = ray.intersectObjects(water, false)[0];
    if (!surface) continue;
    const land = ray.intersectObjects(ground, false)[0];
    if (land && land.distance <= surface.distance) continue;
    const phase = center.x * .071 + center.z * .045;
    for (const mesh of h.meshes) {
      // Column Y of the inverse parent transform converts one metre of world heave to local units.
      const up = new THREE.Vector3().setFromMatrixColumn(mesh.parent.matrixWorld.clone().invert(), 1);
      animated.push({ mesh, up, phase, home: mesh.matrix.clone() });
    }
  }
  return animated;
}

export function createCoastalWater(root, meshes, nodes) {
  if (!meshes.length) return null;
  const material = new THREE.ShaderMaterial({ name:'Map4 coastal water', vertexShader:vertex, fragmentShader:fragment,
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    uniforms:{ time:{value:0}, shore:{value:null}, rect:{value:new THREE.Vector4()} } });
  for (const mesh of meshes) mesh.material = material;
  let floating = [];
  function refresh() {
    for (const { mesh, home } of floating) {
      mesh.matrix.copy(home);
      mesh.matrixWorldNeedsUpdate = true;
    }
    root.updateWorldMatrix(true,true);
    const mesh = meshes[0];
    const pt = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,0).applyMatrix4(mesh.matrixWorld);
    floating = floatingDecor(nodes, root, meshes, pt.y);
    const { texture, rect } = shoreTexture(waterline(root,meshes,pt.y));
    material.uniforms.shore.value?.dispose();
    material.uniforms.shore.value = texture;
    material.uniforms.rect.value.copy(rect);
  }
  refresh();
  return { refresh, update(t) {
    material.uniforms.time.value = t;
    for (const { mesh, home, up, phase } of floating) {
      const lift = .48 * Math.sin(phase - t * 1.2) + .14 * Math.sin(phase * 1.7 + t * 1.45);
      const e = mesh.matrix.elements, base = home.elements;
      e[12] = base[12] + up.x * lift;
      e[13] = base[13] + up.y * lift;
      e[14] = base[14] + up.z * lift;
      mesh.matrixWorldNeedsUpdate = true;
    }
  },
    dispose() { material.uniforms.shore.value.dispose(); material.dispose(); } };
}
