// UI (node): theme schema validation/merge/resolution, strings, font coverage, UI asset data, checks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  THEME_SCHEMA, BUILTIN_THEMES, validateTheme, mergeTheme, mergePatch, diffPatch, resolveTheme, componentSpec, specCss,
  strokeShadow, box4, UNLOCK_STATES, REQUIRED_COMPONENTS, getPath, setPath,
} from '../../src/ui/theme.js';
import { resolveStrings, fmt, DEFAULT_STRINGS, STRING_KEYS } from '../../src/ui/strings.js';
import { fontCovers, UI_FONT } from '../../src/ui/fonts.js';
import { checksFromMeasure } from '../../src/ui/checks.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const uiIndex = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ui/index.json'), 'utf8'));
const images = uiIndex.map((e) => e.id);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('built-in themes validate with zero errors', () => {
  assert.deepEqual(Object.keys(BUILTIN_THEMES).sort(), ['lumber_bold', 'lumber_classic']);
  for (const th of Object.values(BUILTIN_THEMES)) {
    const issues = validateTheme(th, { images });
    assert.deepEqual(issues.filter((i) => i.severity === 'error'), [], th.id + ' ' + JSON.stringify(issues));
    assert.equal(th.schema, THEME_SCHEMA);
    for (const st of UNLOCK_STATES) assert.ok(th.components['button.unlock'].states[st], `${th.id} has state ${st}`);
  }
});

t('validator catches bad input', () => {
  const bad = mergeTheme(BUILTIN_THEMES.lumber_classic, {
    schema: 'x', id: '',
    tokens: { colors: { text: 'notacolour' } },
    components: {
      'hud.money': { font: { size: 2, color: '@nope' }, bg: { type: 'wood' }, anim: { idle: 'spin' } },
      'button.unlock': { states: { guided: null }, icon: { image: 'missing_img', pos: 'middle' } },
      tooltip: null,
    },
  });
  const codes = new Set(validateTheme(bad, { images }).map((i) => i.code));
  for (const c of ['theme.schema', 'theme.id', 'color.invalid', 'font.size', 'token.unknown', 'bg.type', 'anim.invalid', 'states.missing', 'image.unknown', 'icon.pos', 'component.missing']) {
    assert.ok(codes.has(c), 'expected ' + c + ' in ' + [...codes].join(','));
  }
  assert.equal(validateTheme(null)[0].code, 'theme.type');
});

t('merge patch: null deletes, arrays replaced, inputs untouched; diffPatch inverts', () => {
  const a = { x: { y: 1, z: [1, 2] }, k: 1 };
  const p = { x: { y: null, z: [3] }, n: { m: 2 } };
  const m = mergePatch(a, p);
  assert.deepEqual(m, { x: { z: [3] }, k: 1, n: { m: 2 } });
  assert.deepEqual(a, { x: { y: 1, z: [1, 2] }, k: 1 });
  const base = BUILTIN_THEMES.lumber_classic;
  const edited = mergeTheme(base, { components: { cta: { font: { size: 40 } } }, name: 'X' });
  const d = diffPatch(base, edited);
  assert.deepEqual(d, { name: 'X', components: { cta: { font: { size: 40 } } } });
  assert.deepEqual(mergePatch(base, d), edited);
});

t('resolveTheme fills missing components from classic; componentSpec merges states', () => {
  const partial = { schema: THEME_SCHEMA, id: 'p', name: 'P', components: { cta: { font: { size: 50 } } } };
  const r = resolveTheme(partial);
  for (const id of REQUIRED_COMPONENTS) assert.ok(r.components[id], id);
  assert.equal(r.components.cta.font.size, 50);
  assert.equal(r.components.cta.font.weight, 900);
  assert.equal(resolveTheme('lumber_bold').id, 'lumber_bold');
  const g = componentSpec(resolveTheme('lumber_classic'), 'button.unlock', 'guided');
  assert.equal(g.anim.idle, 'pulse');
  assert.equal(g.icon.image, 'pin_unlock');
  const l = componentSpec(resolveTheme('lumber_classic'), 'button.unlock', 'locked');
  assert.equal(l.icon.image, 'pin_unlock');
  const ecta = componentSpec(resolveTheme('lumber_bold'), 'endcard.cta');
  assert.equal(ecta.font.size, 32); // endcard.cta inherits the cta component
  assert.equal(g.states, undefined);
});

t('specCss: tokens, gradients, slices, stroke', () => {
  const th = resolveTheme('lumber_classic');
  const money = specCss(componentSpec(th, 'hud.money'), th.tokens, () => 'data:x', () => null);
  assert.match(money.box, /background:rgba\(0,0,0,0\.83\)/);
  assert.match(money.box, /border-radius:999px/);
  assert.match(money.text, /font-size:22px/);
  const disp = specCss({ ...componentSpec(th, 'button.dispatch'), bg: { type: 'image', image: 'x', slice: [48, 48, 48, 48], sliceWidth: 22 } }, th.tokens, () => 'data:img', () => null); // Button.png has no Unity border: slicing is opt-in
  assert.match(disp.box, /border-image-slice:48 48 48 48 fill/);
  assert.match(disp.box, /border-image-width:22px 22px 22px 22px/);
  const bold = resolveTheme('lumber_bold');
  const cta = specCss(componentSpec(bold, 'cta'), bold.tokens);
  assert.match(cta.box, /linear-gradient\(180deg,#ffe14d,#ff8a00\)/);
  assert.equal(strokeShadow({ width: 3, color: '#000' }).split(',').length > 8, true);
  assert.deepEqual(box4([1, 2]), [1, 2, 1, 2]);
  assert.deepEqual(box4(5), [5, 5, 5, 5]);
});

t('getPath/setPath', () => {
  const o = {};
  setPath(o, 'a.b.0', 3);
  assert.deepEqual(o, { a: { b: [3] } });
  assert.equal(getPath(o, 'a.b.0'), 3);
  assert.equal(getPath(o, 'a.x.y'), undefined);
});

t('strings: defaults, overrides, vi, fmt', () => {
  for (const k of STRING_KEYS) assert.ok(k in DEFAULT_STRINGS.en && k in DEFAULT_STRINGS.vi, k);
  const s = resolveStrings({ cta: 'Install', 'unlock.free': '' }, 'en');
  assert.equal(s.cta, 'Install');
  assert.equal(s['unlock.free'], 'FREE');
  assert.equal(fmt(resolveStrings({}, 'vi')['wait.truck_loading'], { n: 7, m: 12 }), 'Đang đổ xăng 7/12');
});

t('font: subset present, Latin covered, Vietnamese stacked marks fall back', () => {
  assert.ok(UI_FONT && UI_FONT.bytes > 5000 && UI_FONT.bytes < 40000, JSON.stringify(UI_FONT && UI_FONT.bytes));
  const woff2 = fs.readFileSync(path.join(ROOT, 'data/fonts/lilita_one.woff2')); // ThoMoc UI font (data/fonts/index.json)
  assert.equal(woff2.toString('latin1', 0, 4), 'wOF2');
  assert.equal(woff2.readUInt32BE(8), woff2.length);
  assert.ok(fontCovers('Play now $1,250'));
  assert.ok(!fontCovers('Đã xong')); // ThoMoc: the Lilita One subset has no Vietnamese capitals (Đ): familyFor falls back (R in docs/SHELL.md)
  assert.ok(!fontCovers('Xe tải đang nạp'));
});

t('UI images: index, sizes, slices, core embed', () => {
  assert.ok(images.length >= 20);
  for (const e of uiIndex) {
    assert.ok(fs.existsSync(path.join(ROOT, e.file)), e.file);
    assert.ok(e.bytes < (/^logo_/.test(e.id) ? 64000 : 40000), `${e.id} ${e.bytes} B`); // ThoMoc: the end-card logo is a full-colour art (59 KB)
  }
  assert.deepEqual(uiIndex.find((e) => e.id === 'bar_dark').slice, [10, 34, 10, 34]); // Map4 Rectangle 86.png spriteBorder (UIAUDIO data/ui/index.json)
  // ThoMoc: a theme image is in the core embed OR in data/ui/embedded.json (the export adds used non-core images; export_test
  // checks uiImages.missing is empty)
  const core = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ui/embedded_core.json'), 'utf8'));
  const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ui/embedded.json'), 'utf8'));
  for (const th of Object.values(BUILTIN_THEMES)) {
    const used = new Set();
    const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if ((k === 'image' || k === 'pressed') && v) used.add(v); else walk(v); } };
    walk(th);
    for (const id of used) assert.ok(core.data[id] || all.data[id], `data/ui embeds ${id} (${th.id})`);
  }
});

t('checksFromMeasure', () => {
  const issues = checksFromMeasure([
    { elementId: 'a', overflow: true, tooSmall: true, minTouchPx: 30, outsideSafe: true, occludedBy: ['b'] },
    { elementId: 'b', overflow: false, tooSmall: false, outsideSafe: false, occludedBy: ['a'] },
  ]);
  assert.deepEqual(issues.map((i) => i.code).sort(), ['ui.outside_safe', 'ui.overflow', 'ui.overlap', 'ui.touch_small']);
  assert.ok(issues.every((i) => i.message_vi && i.message_en));
});

console.log(`ui_theme_test ok (${n} checks)`);
