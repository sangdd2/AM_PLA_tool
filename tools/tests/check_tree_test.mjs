// Tree check: the project and dist contain no forbidden secret files.
import assert from 'node:assert/strict';
import { findForbidden, findDataProblems } from '../check_tree.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const hits = findForbidden();
assert.deepEqual(hits, [], `forbidden files present: ${hits.join(', ')}`);
const data = findDataProblems();
assert.deepEqual(data, [], `data/ holds non-converted files: ${data.join(', ')}`);
console.log('check_tree_test ok');
