// UI theme sub-elements and inspector data rules (node, no browser): parts folding + precedence, the 'poor' state,
// old themes unchanged, new fields (shadow object, align, line height, size unit, z, visible), validation, the unlock
// state mapping of createUI's sim snapshot, used fonts for the export, inspector path helpers.
//   node tools/tests/ui_parts_test.mjs
import assert from 'node:assert/strict';
import { resolveTheme, mergeTheme, componentSpec, specCss, textCss, shadowCss, validateTheme, foldParts, COMPONENT_PARTS, UNLOCK_STATES, REQUIRED_UNLOCK_STATES, BUILTIN_THEMES, registerThemeSource } from '../../src/ui/theme.js';
import { FONT_LIST, fontsIn, familyFor, FALLBACK_STACK } from '../../src/ui/fonts.js';
import { usedUiFonts, EXTRA_FONTS } from '../../src/ui/fonts_extra.js';
import { builtinUIAssets, registerUIAssets, uiAssetsFrom } from '../../src/ui/assets.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const classic = resolveTheme('lumber_classic');

ok('parts fold the legacy fields (old themes render the same values)', () => {
  const s = componentSpec(classic, 'button.unlock', 'affordable');
  assert.equal(s.parts.pin.image, 'pin_unlock');
  assert.equal(s.parts.coin.image, 'icon_cash');
  assert.equal(s.parts.label.font.size, 19);
  assert.equal(s.icon.image, 'pin_unlock'); // legacy kept
  const m = componentSpec(classic, 'hud.money');
  assert.equal(m.parts.coin.size, 36);
  assert.equal(m.parts.amount.font.size, 22);
  // a theme without any parts and the same theme with folded parts produce identical CSS for the box
  assert.equal(specCss(m, classic.tokens).box, specCss(componentSpec(classic, 'hud.money'), classic.tokens).box);
});

ok('precedence: base legacy < base parts < state legacy < state parts', () => {
  const t = mergeTheme(classic, { components: { 'button.unlock': { parts: { pin: { image: 'pin_orange', size: 50 } }, states: { locked: { parts: { pin: { size: 28 } } } } } } });
  assert.equal(componentSpec(t, 'button.unlock', 'affordable').parts.pin.image, 'pin_orange');
  const l = componentSpec(t, 'button.unlock', 'locked');
  assert.equal(l.parts.pin.image, 'pin_unlock', 'the state legacy icon beats an all-states part edit');
  assert.equal(l.parts.pin.size, 28);
});

ok("'poor' (chưa đủ tiền) inherits 'locked' unless defined; built-ins define it", () => {
  assert.deepEqual(UNLOCK_STATES, ['locked', 'poor', 'affordable', 'guided', 'confirm', 'unlocking', 'unlocked']); // UIBTN: + confirm, unlocking
  const old = JSON.parse(JSON.stringify(BUILTIN_THEMES.lumber_classic));
  delete old.components['button.unlock'].states.poor;
  old.id = 'saved_before_poor';
  const ro = resolveTheme(old); // a project theme saved before 'poor' existed: poor looks like its own locked
  assert.deepEqual(componentSpec(ro, 'button.unlock', 'poor'), componentSpec(ro, 'button.unlock', 'locked'));
  const bold = JSON.parse(JSON.stringify(BUILTIN_THEMES.lumber_bold));
  delete bold.components['button.unlock'].states.poor;
  const rb = resolveTheme(bold);
  assert.deepEqual(componentSpec(rb, 'button.unlock', 'poor'), componentSpec(rb, 'button.unlock', 'locked'));
  assert.equal(validateTheme(old).filter((i) => i.severity === 'error').length, 0, 'a theme without poor still validates');
  const p = componentSpec(classic, 'button.unlock', 'poor');
  assert.equal(p.parts.label.font.color, '#e0384f');
  assert.equal(p.parts.pin.image, 'pin_unlock');
  assert.ok(REQUIRED_UNLOCK_STATES.every((s) => UNLOCK_STATES.includes(s)));
});

ok('new fields -> CSS (shadow object, align, line height, size %, fixed size)', () => {
  assert.equal(shadowCss({ x: 0, y: 7, blur: 14, color: 'rgba(40,10,0,0.55)' }), '0px 7px 14px 0px rgba(40,10,0,0.55)');
  assert.equal(shadowCss('@soft', classic.tokens), classic.tokens.shadows.soft);
  assert.equal(shadowCss('none'), '');
  const tc = textCss({ size: 20, align: 'right', lineHeight: 1.3, letterSpacing: 1 });
  assert.ok(/text-align:right/.test(tc) && /line-height:1.3/.test(tc) && /letter-spacing:1px/.test(tc));
  const css = specCss({ size: [50, 10], sizeUnit: '%' }, {}, undefined, undefined, { W: 400, H: 800 }).box;
  assert.ok(css.includes('min-width:200px') && css.includes('min-height:80px'), css);
  assert.ok(specCss({ size: [120, 50], sizeMode: 'fixed' }).box.includes('width:120px;height:50px'));
});

ok('validation of parts and new fields', () => {
  const bad = mergeTheme(classic, { components: {
    'button.unlock': { parts: { pin: { image: 'nope', tint: 'blue-ish' }, zz: {} }, z: 2.5, visible: 'yes', states: { poor: { parts: { label: { font: { align: 'middle' } } } } } },
    cta: { shadow: { x: 1, color: '#zz' }, sizeUnit: 'em' },
  } });
  const codes = validateTheme(bad, { images: builtinUIAssets().ids().concat(['pin_orange']) }).map((i) => i.code + '@' + i.path);
  for (const c of ['image.unknown@components.button.unlock.parts.pin.image', 'color.invalid@components.button.unlock.parts.pin.tint', 'part.unknown@components.button.unlock.parts.zz',
    'z.invalid@components.button.unlock.z', 'visible.type@components.button.unlock.visible', 'font.align@components.button.unlock.states.poor.parts.label.font.align',
    'color.invalid@components.cta.shadow.color', 'size.unit@components.cta.sizeUnit']) assert.ok(codes.includes(c), c + ' missing in ' + codes.join(', '));
  for (const id of Object.keys(BUILTIN_THEMES)) assert.equal(validateTheme(resolveTheme(id)).filter((i) => i.severity === 'error').length, 0, id);
  assert.ok(Object.keys(COMPONENT_PARTS).every((c) => COMPONENT_PARTS[c].every((d) => ['image', 'text', 'bar'].includes(d.kind))));
});

ok('fonts: bundled list, optional font shipped only when used, coverage fallback', () => {
  assert.ok(FONT_LIST.length >= 2 && FONT_LIST[0].family === 'TM Lilita One' && !FONT_LIST[0].optional);
  const lib = FONT_LIST.find((f) => f.id === 'liberation_sans');
  assert.ok(lib && lib.optional && lib.vi && EXTRA_FONTS.liberation_sans.length > 1000);
  assert.deepEqual(usedUiFonts(classic), [], 'the classic theme needs no optional font');
  const t = mergeTheme(classic, { components: { cta: { font: { family: lib.css } } } });
  assert.deepEqual(usedUiFonts(t), ['liberation_sans']);
  assert.deepEqual(fontsIn(lib.css), ['liberation_sans']);
  assert.equal(familyFor('Chơi ngay', FONT_LIST[0].css), `"${FONT_LIST[0].family}", "LC Liberation Sans", ${FALLBACK_STACK}`, 'the UI font lacks ơ -> per-glyph fallback to Liberation (EDITOR R4)');
  assert.equal(familyFor('Chơi ngay', lib.css), lib.css, 'Liberation covers Vietnamese');
});

ok('registries: studio assets / project themes resolve; core ids stay core (export ships the rest)', () => {
  const coreIds = builtinUIAssets().ids().slice();
  const un = registerUIAssets(uiAssetsFrom({ data: { test_img: 'AAAA' }, meta: { test_img: { w: 1, h: 1 } }, fonts: { x: 'BBBB' } }));
  assert.ok(builtinUIAssets().image('test_img'));
  assert.deepEqual(builtinUIAssets().ids(), coreIds);
  assert.deepEqual(builtinUIAssets().fonts(), { x: 'BBBB' });
  un();
  assert.equal(builtinUIAssets().image('test_img'), null);
  const proj = { my_theme: { id: 'my_theme', name: 'Mine', components: { cta: { radius: 3 } } } };
  const off = registerThemeSource(() => proj);
  assert.equal(componentSpec(resolveTheme('my_theme'), 'cta').radius, 3);
  off();
  assert.equal(componentSpec(resolveTheme('my_theme'), 'cta').radius, 22);
});

ok('foldParts leaves components without parts untouched', () => {
  const s = { radius: 3, font: { size: 9 } };
  assert.equal(foldParts('cta', s), s);
});

console.log(`ui_parts_test ok (${n} checks)`);
