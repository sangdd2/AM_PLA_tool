// Model Lab (owner OPTIMIZE, docs/OPTIMIZE.md): every model of data/models in a 3D viewer (orbit, wireframe, clips), tri
// count and bytes before -> after, per-model detail level (100 / 75 / 50 / 25 %) saved in level.optimize.models (variant
// aware). The viewer shows the SAME baked bytes Preview and export ship (data/opt/tiers.json) and the texture tier in use.
import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { assets } from '../assets.js';
import modelIndex from '../../../data/models/index.json';
import materials from '../../../data/materials.json';
import { OPT_INDEX, DETAILS, effectiveOpt, modelLevelInfo, modelTierB64, presetDetail, tiers } from '../optimize/opt_core.js';
import { tx, fmtB, pct, Help, commitOpt } from '../optimize/ui_util.jsx';
import { decodeClips } from './clips.js';
import './model_lab.css';

const META = Object.fromEntries(modelIndex.models.map((m) => [m.id, m]));
const CAT_VI = { ground: 'Nền', decor: 'Trang trí', building: 'Tòa nhà', vehicle: 'Xe / máy bay', character: 'Nhân vật', prop: 'Đồ vật' };
const CLIP_VI = { Idle: 'Đứng yên', Walking: 'Đi bộ', Refueling: 'Đổ xăng', Painting: 'Sơn' };

function texUrl(file, tier) {
  const T = tier !== 'orig' ? tiers().textures[tier] : null;
  if (T && T[file]) return 'data:image/webp;base64,' + T[file];
  return (assets.pack && assets.pack.textures && assets.pack.textures[file]) || null;
}
function materialFor(id, meshMat, tier, cache) {
  const map = (materials.glbMaterialMap || {})[id] || {};
  const name = map[meshMat] || map['*'];
  const d = materials.materials.find((m) => m.name === name);
  const key = (name || '?') + '|' + tier;
  if (cache.has(key)) return cache.get(key);
  const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color((d && d.shading && d.shading.color) || (d && d.color) || '#c9c1a6') });
  const url = d && d.texture && texUrl(d.texture.file, tier);
  if (url) new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; mat.map = t; mat.color.set('#ffffff'); mat.needsUpdate = true; });
  cache.set(key, mat);
  return mat;
}
const b64u8 = (s) => Uint8Array.from(atob(s.startsWith('data:') ? s.slice(s.indexOf(',') + 1) : s), (c) => c.charCodeAt(0));

// ------------------------------------------------------------------------------------------------ viewer (imperative)
function createViewer(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a2130');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 5, 2); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 10000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  const grid = new THREE.GridHelper(1, 10, 0x3a4a66, 0x2a3446); scene.add(grid);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const clock = new THREE.Clock();
  const mats = new Map();
  let root = null, mixer = null, actions = new Map(), raf = 0, token = 0, wire = false, fitted = null;
  const st = { tris: 0, clips: [], playing: null };

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  function loop() { raf = requestAnimationFrame(loop); const dt = clock.getDelta(); if (mixer) mixer.update(dt); controls.update(); renderer.render(scene, camera); }
  loop();

  async function show(id, bytes, tier, keepCamera) {
    const my = ++token;
    await MeshoptDecoder.ready;
    const gltf = await loader.parseAsync(bytes.slice().buffer, '');
    if (my !== token) return st;
    if (root) { scene.remove(root); root.traverse((o) => o.geometry && o.geometry.dispose()); }
    root = gltf.scene; mixer = null; actions = new Map();
    let tris = 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mm = Array.isArray(o.material) ? o.material[0] : o.material;
      o.material = materialFor(id, (mm && mm.name) || '', tier, mats);
      o.material.wireframe = wire;
      if (o.isSkinnedMesh) o.frustumCulled = false;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    scene.add(root);
    const lc = gltf.scene.userData && gltf.scene.userData.lcClips;
    const clips = lc ? decodeClips(lc, MeshoptDecoder) : new Map();
    if (clips.size) { mixer = new THREE.AnimationMixer(root); for (const [n, c] of clips) actions.set(n, mixer.clipAction(c)); }
    st.tris = tris; st.clips = [...clips.keys()]; st.playing = null;
    if (!keepCamera || fitted !== id) {
      const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const r = Math.max(size.x, size.y, size.z) || 1;
      controls.target.copy(c); camera.position.copy(c).add(new THREE.Vector3(r * 0.9, r * 0.6, r * 1.1));
      camera.near = r / 200; camera.far = r * 50; camera.updateProjectionMatrix();
      grid.scale.setScalar(r * 2); grid.position.set(c.x, box.min.y, c.z);
      fitted = id;
    }
    return st;
  }
  function play(name) {
    for (const a of actions.values()) a.stop();
    const a = name && actions.get(name);
    if (a) { a.reset().play(); st.playing = name; } else st.playing = null;
  }
  function setWire(on) { wire = on; if (root) root.traverse((o) => { if (o.isMesh) o.material.wireframe = on; }); }
  function dispose() { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); }
  return { show, play, setWire, dispose, st, renderer };
}

// ------------------------------------------------------------------------------------------------ UI
function setDetail(id, d) {
  commitOpt(tx('Model Lab: độ chi tiết', 'Model Lab: detail'), (o) => {
    o.models = o.models || {};
    if (d === presetDetail(o.preset || 'best', id)) delete o.models[id]; else o.models[id] = d;
  }, 'optimize:model:' + id);
}

export function ModelLabWorkspace() {
  useStore();
  const e = effectiveOpt(M.level);
  const ids = Object.keys(OPT_INDEX.models);
  const [sel, setSel] = useState('worker');
  const [q, setQ] = useState('');
  const [wire, setWire] = useState(false);
  const [compare, setCompare] = useState(false); // true = show the original (100 %) bytes
  const [vst, setVst] = useState({ tris: 0, clips: [], playing: null, loading: true, error: null });
  const host = useRef(null), viewer = useRef(null);
  const detail = e.models[sel] ?? 100;
  const shown = compare ? 100 : detail;
  const info = modelLevelInfo(sel, detail);

  useEffect(() => { viewer.current = createViewer(host.current); window.__modelLab = viewer.current; return () => { viewer.current.dispose(); viewer.current = null; }; }, []);
  useEffect(() => {
    const v = viewer.current;
    if (!v || !assets.pack) return;
    setVst((s) => ({ ...s, loading: true, error: null }));
    const src = modelTierB64(sel, shown) || assets.pack.models[sel];
    if (!src) { setVst({ tris: 0, clips: [], playing: null, loading: false, error: tx('Không có file model', 'No model file') }); return; }
    const keep = vst.sel === sel;
    v.show(sel, b64u8(src), e.tex, keep).then((st) => {
      const want = vst.sel === sel && vst.playing ? vst.playing : st.clips.includes('Idle') ? 'Idle' : null;
      v.play(want);
      setVst({ ...st, playing: want, sel, loading: false, error: null });
    }, (err) => setVst((s) => ({ ...s, loading: false, error: String(err && err.message || err) })));
  }, [sel, shown, e.tex]);
  useEffect(() => { if (viewer.current) viewer.current.setWire(wire); }, [wire, vst.tris]);

  const list = ids.filter((id) => !q || id.includes(q.toLowerCase()) || ((META[id] && META[id].note) || '').toLowerCase().includes(q.toLowerCase()));
  const totals = ids.reduce((a, id) => { const i = modelLevelInfo(id, e.models[id] ?? 100); a.b += i.bytes; a.o += i.origBytes; return a; }, { b: 0, o: 0 });
  return (
    <div class="ml" data-model-lab>
      <aside class="ml-list">
        <div class="ml-h"><Icon name="scene" size={16} /><b>{tx('Model 3D', '3D models')}</b><Help vi="Danh sách mọi model của cảnh sân bay. Chọn một model để xem 3D, chạy hoạt ảnh và chỉnh độ chi tiết." en="Every model of the airport scene. Pick one to view it in 3D, play its clips and set its detail." /></div>
        <div class="search"><Icon name="search" size={14} /><input placeholder={tx('Tìm model…', 'Search models…')} value={q} onInput={(ev) => setQ(ev.currentTarget.value)} /></div>
        <div class="ml-rows scroll">
          {list.map((id) => {
            const i = modelLevelInfo(id, e.models[id] ?? 100);
            return (
              <button key={id} class={'ml-row' + (sel === id ? ' on' : '')} data-model={id} onClick={() => setSel(id)}>
                <span class="ml-row-n">{id}{i.skinned && <em class="ml-tag">{tx('có xương', 'skinned')}</em>}</span>
                <span class="ml-row-m mono">{i.tris.toLocaleString()} {tx('tam giác', 'tris')} · {fmtB(i.bytes)}</span>
                <span class={'ml-det' + (i.detail < 100 ? ' low' : '')}>{i.detail}%</span>
              </button>
            );
          })}
        </div>
        <div class="ml-foot small muted" data-ml-total={totals.b}>{tx('Tổng model', 'All models')}: <b>{fmtB(totals.b)}</b> / {fmtB(totals.o)} ({pct(totals.b, totals.o)}%)</div>
      </aside>
      <section class="ml-view">
        <div class="ml-canvas" ref={host} />
        {vst.loading && <div class="ml-load">{tx('Đang tải…', 'Loading…')}</div>}
        {vst.error && <div class="ml-load bad">{vst.error}</div>}
        <div class="ml-tools">
          <button class={'btn' + (wire ? ' on' : '')} data-ml="wire" onClick={() => setWire(!wire)} title={tx('Hiện khung lưới tam giác', 'Show the triangle wireframe')}><Icon name="dots" size={14} />{tx('Khung lưới', 'Wireframe')}</button>
          <button class={'btn' + (compare ? ' on' : '')} data-ml="compare" onClick={() => setCompare(!compare)} title={tx('Giữ để so với bản gốc 100%', 'Compare with the original 100%')}>{compare ? tx('Đang xem: GỐC', 'Showing: ORIGINAL') : tx('So với gốc', 'Compare original')}</button>
          {vst.clips.length > 0 && (
            <span class="ml-clips" data-ml="clips">
              {vst.clips.map((c) => (
                <button key={c} class={'btn sm' + (vst.playing === c ? ' on' : '')} data-clip={c} onClick={() => { const n = vst.playing === c ? null : c; viewer.current.play(n); setVst({ ...vst, playing: n }); }}>
                  <Icon name={vst.playing === c ? 'pause' : 'play'} size={12} />{tx(CLIP_VI[c] || c, c)}
                </button>
              ))}
            </span>
          )}
          <span class="grow" />
          <span class="ml-stat mono" data-ml-tris={vst.tris}>{Math.round(vst.tris).toLocaleString()} {tx('tam giác đang hiện', 'tris shown')}</span>
        </div>
      </section>
      <aside class="ml-side">
        <h3>{sel}</h3>
        <p class="muted small">{(META[sel] && META[sel].note) || ''}{META[sel] ? ` · ${tx(CAT_VI[META[sel].cat] || META[sel].cat, META[sel].cat)}` : ''}</p>
        <label class="ml-sl">
          <span>{tx('Độ chi tiết', 'Detail level')} <Help vi="Giữ bao nhiêu phần trăm tam giác. Thấp hơn = file nhẹ hơn nhưng model thô hơn. Model có xương (nhân viên) vẫn chạy đúng hoạt ảnh." en="Share of triangles kept. Lower = lighter file, coarser model. Skinned models keep their animation." /></span>
          <input type="range" min="0" max="3" step="1" value={DETAILS.indexOf(detail)} data-ml="detail"
            onInput={(ev) => setDetail(sel, DETAILS[+ev.currentTarget.value])} />
          <span class="ml-ticks">{DETAILS.map((d) => <i key={d} class={d === detail ? 'on' : ''}>{d}%</i>)}</span>
        </label>
        <table class="ml-tab">
          <thead><tr><th /><th>{tx('Gốc', 'Original')}</th><th>{tx('Đang dùng', 'In use')}</th></tr></thead>
          <tbody>
            <tr><td>{tx('Tam giác', 'Triangles')}</td><td class="mono">{info.origTris.toLocaleString()}</td><td class="mono" data-ml-after-tris={info.tris}>{info.tris.toLocaleString()}</td></tr>
            <tr><td>{tx('Dung lượng', 'Bytes')}</td><td class="mono">{fmtB(info.origBytes)}</td><td class="mono" data-ml-after-bytes={info.bytes}>{fmtB(info.bytes)} <em class={info.bytes < info.origBytes ? 'good' : 'muted'}>{info.bytes < info.origBytes ? `-${100 - pct(info.bytes, info.origBytes)}%` : '='}</em></td></tr>
          </tbody>
        </table>
        {info.detail !== detail && <p class="small warmtx">{tx(`Mức ${detail}% không nhẹ hơn, dùng bản ${info.detail}%.`, `${detail}% is not smaller; the ${info.detail}% file ships.`)}</p>}
        {info.skinned && <p class="small muted">{tx('Có xương + hoạt ảnh: chỉ bớt tam giác, xương và hoạt ảnh giữ nguyên (phần lớn dung lượng là hoạt ảnh).', 'Skinned: only triangles are removed; bones and clips stay (most of the bytes are clips).')}</p>}
        <div class="ml-btns">
          <button class="btn" data-ml="reset" disabled={!(M.level.optimize && M.level.optimize.models && sel in M.level.optimize.models)}
            onClick={() => commitOpt(tx('Model Lab: đặt lại', 'Model Lab: reset'), (o) => { if (o.models) delete o.models[sel]; })}><Icon name="reset" size={13} />{tx('Theo mức chung', 'Use preset')}</button>
        </div>
        <p class="small muted">{tx('Ảnh bề mặt đang dùng mức', 'Texture tier in use')}: <b>{e.tex === 'orig' ? tx('gốc', 'original') : e.tex === 'light' ? '256 px' : '512 px'}</b> · {tx('đổi trong tab Tối ưu', 'change it in the Optimize tab')}</p>
      </aside>
    </div>
  );
}
