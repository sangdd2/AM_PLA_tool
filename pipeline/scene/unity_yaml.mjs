// Tolerant Unity-YAML reader (no deps). Handles multi-doc files with
// "--- !u!<classId> &<fileID> [stripped]" headers, block maps/lists,
// flow {..} / [..] collections, quoted strings and | / > block scalars.
// fileIDs are kept as strings when they exceed 15 digits (precision).
import fs from 'node:fs';
import path from 'node:path';

const DOC_RE = /^--- !u!(\d+) &(-?\d+)(?: (stripped))?\s*$/;

function scalar(s) {
  s = s.trim();
  if (s === '' || s === '~' || s === 'null') return s === '' ? '' : null;
  if (s[0] === '"' || s[0] === "'") {
    const q = s[0];
    let body = s.slice(1, s.endsWith(q) && s.length > 1 ? -1 : undefined);
    return q === '"' ? body.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\') : body.replace(/''/g, "'");
  }
  if (/^[0-9a-f]{32}$/.test(s)) return s; // GUIDs such as 0000000000000000e000000000000000 (builtin) are not numbers
  if (/^-?\d+$/.test(s)) return s.length > 15 ? s : Number(s);
  if (/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (s === 'true') return true;
  if (s === 'false') return false;
  return s;
}

// Flow collections: {a: 1, b: {c: 2}} and [1, 2]
function parseFlow(src) {
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  function value() {
    ws();
    if (src[i] === '{') { i++; const o = {}; ws();
      if (src[i] === '}') { i++; return o; }
      for (;;) { ws(); const k = token(':'); i++; /* skip ':' */ o[k] = value(); ws();
        if (src[i] === ',') { i++; continue; } if (src[i] === '}') { i++; return o; }
        throw new Error('bad flow map at ' + i); }
    }
    if (src[i] === '[') { i++; const a = []; ws();
      if (src[i] === ']') { i++; return a; }
      for (;;) { a.push(value()); ws();
        if (src[i] === ',') { i++; continue; } if (src[i] === ']') { i++; return a; }
        throw new Error('bad flow list at ' + i); }
    }
    return scalar(token(',}]'));
  }
  // read until one of the stop chars (quotes respected)
  function token(stops) {
    ws(); let out = '';
    if (src[i] === '"' || src[i] === "'") { const q = src[i++]; while (i < src.length && src[i] !== q) out += src[i++]; i++; return q + out + q; }
    while (i < src.length && !stops.includes(src[i])) out += src[i++];
    return out.trim();
  }
  return value();
}

// Parse a block of lines [{indent, text, raw}] starting at idx with indent `ind`.
function parseBlock(L, st, ind) {
  if (st.i >= L.length) return null;
  const first = L[st.i];
  if (first.text === '-' || first.text.startsWith('- ')) return parseSeq(L, st, first.indent);
  return parseMap(L, st, first.indent);
}

function parseSeq(L, st, ind) {
  const arr = [];
  while (st.i < L.length && L[st.i].indent === ind && (L[st.i].text === '-' || L[st.i].text.startsWith('- '))) {
    const rest = L[st.i].text === '-' ? '' : L[st.i].text.slice(2);
    if (rest === '') { st.i++; arr.push(st.i < L.length && L[st.i].indent > ind ? parseBlock(L, st, L[st.i].indent) : null); }
    else if (rest[0] === '{' || rest[0] === '[') { arr.push(parseFlow(rest)); st.i++; }
    else { L[st.i] = { indent: ind + 2, text: rest, raw: L[st.i].raw }; arr.push(parseBlock(L, st, ind + 2)); }
  }
  return arr;
}

function parseMap(L, st, ind) {
  const obj = {};
  while (st.i < L.length && L[st.i].indent === ind && !(L[st.i].text === '-' || L[st.i].text.startsWith('- '))) {
    const t = L[st.i].text;
    const m = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*)|$)/.exec(t);
    if (!m) { st.i++; continue; }
    const key = scalar(m[1]); let rest = m[2] === undefined ? '' : m[2];
    st.i++;
    if (rest === '') {
      if (st.i < L.length && (L[st.i].indent > ind || (L[st.i].indent === ind && (L[st.i].text === '-' || L[st.i].text.startsWith('- '))))) {
        obj[key] = parseBlock(L, st, L[st.i].indent);
      } else obj[key] = '';
    } else if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
      const parts = [];
      while (st.i < L.length && L[st.i].indent > ind) { parts.push(L[st.i].raw.slice(L[st.i].indent)); st.i++; }
      obj[key] = parts.join(rest[0] === '|' ? '\n' : ' ');
    } else if (rest[0] === '{' || rest[0] === '[') {
      obj[key] = parseFlow(rest);
    } else obj[key] = scalar(rest);
  }
  return obj;
}

// Split a Unity YAML file into docs. Returns [{classId, id, stripped, body}].
export function parseUnityYaml(text) {
  const lines = text.split(/\r?\n/);
  const docs = [];
  let cur = null;
  let buf = [];
  const flush = () => {
    if (!cur) return;
    const L = [];
    for (const raw of buf) {
      if (raw.trim() === '' || raw.trim().startsWith('#') || raw.startsWith('%')) continue;
      const indent = raw.length - raw.trimStart().length;
      L.push({ indent, text: raw.trim(), raw });
    }
    const st = { i: 0 };
    let body = null;
    if (L.length) { const top = parseMap(L, st, L[0].indent); const k = Object.keys(top)[0]; body = k === undefined ? {} : top[k]; cls = k; }
    docs.push({ classId: cur.classId, id: cur.id, stripped: cur.stripped, cls, body: body || {} });
    buf = [];
  };
  let cls = null;
  for (const line of lines) {
    const m = DOC_RE.exec(line);
    if (m) { flush(); cur = { classId: Number(m[1]), id: m[2], stripped: !!m[3] }; continue; }
    if (cur) buf.push(line);
  }
  flush();
  return docs;
}

// ---- Project index: GUID -> asset path, FBX sub-mesh names, script names ----
export function buildProjectIndex(unityRoot) {
  const assets = path.join(unityRoot, 'Assets');
  const guidToPath = new Map();
  const recycle = new Map(); // guid -> {fileID: name}
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.meta')) {
        const txt = fs.readFileSync(p, 'utf8');
        const g = /^guid: ([0-9a-f]{32})/m.exec(txt);
        if (!g) continue;
        const rel = path.relative(unityRoot, p.slice(0, -5)).split(path.sep).join('/');
        guidToPath.set(g[1], rel);
        const block = /fileIDToRecycleName:\s*\n((?:\s+-?\d+: .*\n?)+)/.exec(txt);
        if (block) {
          const map = {};
          for (const ln of block[1].split('\n')) { const mm = /^\s+(-?\d+): (.*)$/.exec(ln); if (mm) map[mm[1]] = mm[2].trim(); }
          recycle.set(g[1], map);
        }
      }
    }
  };
  walk(assets);
  return { unityRoot, guidToPath, recycle };
}

export function readDocs(absPath) {
  return parseUnityYaml(fs.readFileSync(absPath, 'utf8'));
}
