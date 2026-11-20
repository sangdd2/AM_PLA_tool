import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f); const n = b.readUInt32LE(12);
  const j = JSON.parse(b.toString('utf8', 20, 20 + n)); const bin = 20 + n + 8;
  const acc = (i) => { const a = j.accessors[i]; const v = j.bufferViews[a.bufferView]; const off = bin + (v.byteOffset || 0) + (a.byteOffset || 0); const comp = { 5126: 4, 5123: 2, 5125: 4 }[a.componentType]; const nc = { VEC3: 3, SCALAR: 1, VEC2: 2 }[a.type]; const st = v.byteStride || comp * nc; const out = []; for (let k = 0; k < a.count; k++) { const row = []; for (let c = 0; c < nc; c++) { const o = off + k * st + c * comp; row.push(a.componentType === 5126 ? b.readFloatLE(o) : a.componentType === 5123 ? b.readUInt16LE(o) : b.readUInt32LE(o)); } out.push(nc === 1 ? row[0] : row); } return out; };
  console.log(f, 'meshes', j.meshes.length, 'nodes', j.nodes.length, 'materials', JSON.stringify((j.materials || []).map((m) => ({ n: m.name, ds: m.doubleSided || false }))));
  for (const m of j.meshes) for (const p of m.primitives) {
    const P = acc(p.attributes.POSITION); const I = p.indices !== undefined ? acc(p.indices) : P.map((_, k) => k);
    let tris = 0, degen = 0, areaSum = 0, up = 0, down = 0;
    const bb = [0, 1, 2].map((c) => [Math.min(...P.map((v) => v[c])), Math.max(...P.map((v) => v[c]))]);
    for (let t = 0; t + 2 < I.length; t += 3) { tris++; const A = P[I[t]], B = P[I[t + 1]], C = P[I[t + 2]];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const ar = Math.hypot(...cr) / 2;
      if (ar < 1e-9) degen++; else { areaSum += ar; if (cr[1] > 0) up++; else down++; } }
    console.log(' prim verts', P.length, 'tris', tris, 'degenerate', degen, 'area', areaSum.toFixed(1), 'up-facing', up, 'down-facing', down, 'bbox', bb.map((r) => r.map((x) => +x.toFixed(4)).join('..')).join(' | '));
  }
}
