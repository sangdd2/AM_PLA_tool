// Builds guid -> asset path map from Unity .meta files (read-only scan of the Unity project).
import fs from 'node:fs';
import path from 'node:path';

export function buildGuidIndex(projectRoot) {
  const map = new Map();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['Library', 'Temp', 'obj', 'node_modules'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.meta')) {
        const m = /^guid:\s*([0-9a-f]{32})/m.exec(fs.readFileSync(p, 'utf8'));
        if (m) map.set(m[1], p.slice(0, -5).split(path.sep).join('/'));
      }
    }
  };
  walk(path.join(projectRoot, 'Assets'));
  return map;
}

// Splits a Unity YAML asset into docs: [{classId, fileId, body}]
export function splitDocs(text) {
  const re = /^--- !u!(\d+) &(-?\d+)[^\n]*$/gm;
  const idx = [];
  let m;
  while ((m = re.exec(text))) idx.push({ classId: +m[1], fileId: m[2], start: m.index, hdrEnd: m.index + m[0].length });
  return idx.map((h, i) => ({
    classId: h.classId,
    fileId: h.fileId,
    body: text.slice(h.hdrEnd, i + 1 < idx.length ? idx[i + 1].start : text.length),
  }));
}

// Parses an inline ref like "{fileID: 123, guid: abc..., type: 3}"
export function parseRef(s) {
  if (!s) return null;
  const f = /fileID:\s*(-?\d+)/.exec(s);
  const g = /guid:\s*([0-9a-f]{32})/.exec(s);
  return { fileID: f ? f[1] : '0', guid: g ? g[1] : null };
}
