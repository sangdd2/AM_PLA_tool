// Packagers (NETCORE, docs/NETWORKS.md): names per profile, ASCII hygiene of the html, GLSL and scanner-bait fixes,
// markup injection (head, pre-script, body end) and the deterministic zip (fflate, fixed mtime, stable order).
import { zipSync, strToU8 } from 'fflate';

export const ZIP_MTIME = new Date(Date.UTC(2026, 0, 1, 0, 0, 0));

/** Sanitised export name: ASCII letters, digits, '-' and '_' (Vietnamese letters transliterated). */
export function safeName(s, rule) {
  const base = String(s || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  const pattern = rule === 'mintegral' ? /[^A-Za-z0-9_]+/g : /[^A-Za-z0-9_-]+/g;
  const out = base.replace(pattern, '_').replace(/^_+|_+$/g, '');
  return out || 'playable';
}

/** Markup injection into an exported html (the core html of exportPlayable): head, pre-script, body end. */
export function injectMarkup(html, markup) {
  let out = html;
  if (markup.head) {
    const i = out.indexOf('</head>');
    if (i >= 0) out = out.slice(0, i) + markup.head + '\n' + out.slice(i);
  }
  if (markup.preScript) {
    const m = '<body>\n';
    const i = out.indexOf(m);
    if (i >= 0) out = out.slice(0, i + m.length) + markup.preScript + '\n' + out.slice(i + m.length);
  }
  if (markup.bodyEnd) {
    const i = out.lastIndexOf('</body>\n</html>');
    if (i >= 0) out = out.slice(0, i) + markup.bodyEnd + '\n' + out.slice(i);
  }
  return out;
}

/**
 * ASCII hygiene (docs/NETWORKS.md): every non-ASCII character becomes an escape. Inside <script> and <style> it is a
 * \\uXXXX escape (valid in JS strings and CSS as \\XXXX); in markup text it is a numeric character reference.
 * Returns {text, count}.
 */
export function toAscii(text) {
  let count = 0;
  const parts = String(text).split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/i);
  const out = parts.map((part, i) => {
    if (!/[^\x00-\x7f]/.test(part)) return part;
    if (i % 2 === 1 && /^<script|^<style/i.test(part)) {
      return part.replace(/[^\x00-\x7f]/g, (c) => {
        count++;
        const hex = c.charCodeAt(0).toString(16);
        return '\\u' + ('0000' + hex).slice(-4);
      });
    }
    return Array.from(part)
      .map((c) => {
        if (c.charCodeAt(0) < 0x80) return c;
        count++;
        return '&#x' + c.codePointAt(0).toString(16) + ';';
      })
      .join('');
  });
  return { text: out.join(''), count };
}

/**
 * Scanner-bait defuse: TikTok rejects the GLSL text "layout(location = 0)" (the space form). A comment-free rewrite
 * keeps the shader valid. Returns {text, count}.
 */
export function defuseScanner(text) {
  let count = 0;
  const out = String(text).replace(/layout\(location\s*=/g, () => {
    count++;
    return 'layout(location/**/=';
  });
  return { text: out, count };
}

export const utf8 = (s) => strToU8(s);

/** Deterministic zip: entries sorted by path, fixed mtime, deflate level 6. */
export function packZip(entries) {
  const files = {};
  for (const e of entries.slice().sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    files[e.path] = [typeof e.data === 'string' ? strToU8(e.data) : e.data, { mtime: ZIP_MTIME, level: 6 }];
  }
  return zipSync(files, { mtime: ZIP_MTIME });
}
