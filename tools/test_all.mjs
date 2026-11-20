#!/usr/bin/env node
// Runs every tools/tests/*_test.mjs in its own process (CONTRACTS §0). A suite passes when its process exits 0.
//   node tools/test_all.mjs [--fast] [--jobs N] [--only substring] [--retry-failed] [--suite-timeout SECONDS]
// --suite-timeout (default 1200) kills a suite that runs longer (whole process tree) and fails it; 0 = off.
// --retry-failed skips suites whose first run took >= 600 s: a long failure is not a flake, a rerun only repeats the wait.
// --retry-failed reruns only the suites that failed, once; a pass on rerun is reported as FLAKY (exit 0), never silent.
// Use it instead of repeating the whole suite to "prove green twice": a flake then costs minutes, not a full pass.
// --fast skips suites whose first line is "// @browser". Browser suites run under tools/lane.mjs,
// so only one headless job runs at a time across all agents.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TESTS = path.join(HERE, 'tests');
const LANE = path.join(HERE, 'lane.mjs');

export function parseArgs(argv) {
  const a = { fast: false, jobs: 2, only: null, retryFailed: false, suiteTimeout: 1200 };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--fast') a.fast = true;
    else if (v === '--jobs') a.jobs = Math.max(1, Number(argv[++i]) || 1);
    else if (v === '--only') a.only = argv[++i];
    else if (v === '--retry-failed') a.retryFailed = true;
    else if (v === '--suite-timeout') a.suiteTimeout = Math.max(0, Number(argv[++i]) || 0);
    else throw new Error(`unknown arg ${v}`);
  }
  return a;
}

export function discover(dir = TESTS) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('_test.mjs'))
    .sort()
    .map((f) => {
      const file = path.join(dir, f);
      const first = fs.readFileSync(file, 'utf8').split('\n', 1)[0].trim();
      return { name: f.replace(/_test\.mjs$/, ''), file, browser: first === '// @browser' };
    });
}

function runSuite(s, timeoutS = 0) {
  const args = s.browser ? [LANE, '--', process.execPath, s.file] : [s.file];
  const t0 = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: path.dirname(HERE) });
    let out = '';
    let timer = null;
    if (timeoutS) timer = setTimeout(() => {
      out += `
suite timeout after ${timeoutS}s, killed`;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    }, timeoutS * 1000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => { clearTimeout(timer); resolve({ ...s, ok: code === 0, code, ms: Date.now() - t0, out }); });
    child.on('error', (e) => resolve({ ...s, ok: false, code: -1, ms: Date.now() - t0, out: String(e) }));
  });
}

async function runAll(suites, jobs, timeoutS) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < suites.length) {
      const s = suites[next++];
      const r = await runSuite(s, timeoutS);
      results.push(r);
      console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name} ${(r.ms / 1000).toFixed(1)}s${r.browser ? ' (browser)' : ''}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, suites.length) }, worker));
  return results.sort((a, b) => a.name.localeCompare(b.name));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let suites = discover();
  if (args.fast) suites = suites.filter((s) => !s.browser);
  if (args.only) suites = suites.filter((s) => s.name.includes(args.only));
  if (!suites.length) {
    console.log('no suites to run');
    return 0;
  }
  const t0 = Date.now();
  const results = await runAll(suites, args.jobs, args.suiteTimeout);
  const flaky = [];
  if (args.retryFailed) {
    for (const r of results.filter((x) => !x.ok)) {
      if (r.ms >= 600_000) { console.log(`NO RETRY ${r.name} (first run ${(r.ms / 1000).toFixed(0)}s)`); continue; }
      console.log(`RETRY ${r.name}`);
      const again = await runSuite(r, args.suiteTimeout);
      console.log(`${again.ok ? 'PASS' : 'FAIL'} ${r.name} ${(again.ms / 1000).toFixed(1)}s (retry)`);
      if (again.ok) flaky.push(r.name);
      Object.assign(r, again);
    }
  }
  const failed = results.filter((r) => !r.ok);
  for (const r of failed) {
    console.log(`\n--- ${r.name} (exit ${r.code}) ---`);
    console.log(r.out.split('\n').slice(-25).join('\n'));
  }
  console.log('\n suite                     result   time');
  for (const r of results) console.log(` ${r.name.padEnd(25)} ${(r.ok ? 'pass' : 'FAIL').padEnd(8)} ${(r.ms / 1000).toFixed(1)}s`);
  const skipped = args.fast ? discover().filter((s) => s.browser).length : 0;
  console.log(`\n${results.length - failed.length}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s${skipped ? ` (${skipped} browser suites skipped by --fast)` : ''}`);
  if (flaky.length) console.log(`FLAKY (failed first run, passed on retry): ${flaky.join(', ')}`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e) => {
    console.error(e);
    process.exit(2);
  });
}
