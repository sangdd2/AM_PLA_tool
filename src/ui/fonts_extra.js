// Optional bundled UI fonts (data/fonts/fonts_extra.json: {id: base64 woff2}). Imported by the studio (UI editor
// registers them for the previews) and by src/export (ships only the ones the theme / level.ui.overrides use).
// Never imported by the runtime, so an ad that does not use them carries no font bytes for them.
import extra from '../../data/fonts/fonts_extra.json' with { type: 'json' };
import { fontsIn } from './fonts.js';

export const EXTRA_FONTS = extra;
// optional font ids a resolved theme (or any value) uses -> [id]
export const usedUiFonts = (theme) => fontsIn(theme).filter((id) => !!extra[id]);
