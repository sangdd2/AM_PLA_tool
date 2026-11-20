#!/usr/bin/env node
// Cross-process FIFO lock for headless-browser jobs (CONTRACTS §0: one browser job machine-wide, 2 cores).
//
//   node tools/lane.mjs -- <cmd> [args...]     run <cmd> while holding the lane, exit with its code
//   node tools/lane.mjs --status               show owner and queue
//   import { withLane } from './lane.mjs'      in-process: await withLane('label', async () => ...)
//
// Protocol (compatible with the plain `mkdir tools/.lane.lock` protocol of CONTRACTS §0):
//   - the lock is the directory tools/.lane.lock; mkdir is atomic, so only one holder exists;
//   - waiters queue as files in tools/.lane.queue/<ms-timestamp>-<pid>-<rnd>; the oldest live
//     ticket is the only one allowed to try mkdir, which gives FIFO order;
//   - owner.json inside the lock records {pid, token, label, started}; the child gets LANE_TOKEN
//     so nested withLane() calls with the same token do not deadlock;
//   - stale recovery: a lock whose owner pid is dead is removed; a lock without owner.json older
//     than 10 s is removed; tickets of dead pids are removed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCK = path.join(HERE, '.lane.lock');
const QUEUE = path.join(HERE, '.lane.queue');
const POLL_MS = 500;
const NO_OWNER_STALE_MS = 10_000;
const TOKEN_ENV = 'LANE_TOKEN';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

function readOwner() {
  try {
    return JSON.parse(fs.readFileSync(path.join(LOCK, 'owner.json'), 'utf8'));
  } catch {
    return null;
  }
}

function lockExists() {
  return fs.existsSync(LOCK);
}

function reclaimIfStale() {
  if (!lockExists()) return false;
  const owner = readOwner();
  let stale = false;
  if (owner) stale = !pidAlive(owner.pid);
  else {
    const age = Date.now() - fs.statSync(LOCK).mtimeMs;
    stale = age > NO_OWNER_STALE_MS;
  }
  if (stale) {
    console.error(`[lane] reclaiming stale lock (owner ${owner ? owner.pid + ' ' + owner.label : 'unknown'})`);
    fs.rmSync(LOCK, { recursive: true, force: true });
  }
  return stale;
}

function listQueue() {
  try {
    return fs.readdirSync(QUEUE).sort();
  } catch {
    return [];
  }
}

function pruneQueue() {
  for (const name of listQueue()) {
    const pid = Number(name.split('-')[1]);
    if (!pidAlive(pid)) fs.rmSync(path.join(QUEUE, name), { force: true });
  }
}

function releaseLock(token) {
  const owner = readOwner();
  if (!owner || owner.token !== token) return; // someone reclaimed it; do not remove their lock
  fs.rmSync(LOCK, { recursive: true, force: true });
}

/** Acquire the lane; resolves to { token, release }. FIFO. */
export async function acquireLane(label = 'job') {
  fs.mkdirSync(QUEUE, { recursive: true });
  const ticket = `${String(Date.now()).padStart(15, '0')}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  const ticketPath = path.join(QUEUE, ticket);
  fs.writeFileSync(ticketPath, JSON.stringify({ pid: process.pid, label }));
  let announced = false;
  for (;;) {
    pruneQueue();
    const q = listQueue();
    if (!q.includes(ticket)) {
      // our ticket was pruned (should not happen while alive); re-queue
      fs.writeFileSync(ticketPath, JSON.stringify({ pid: process.pid, label }));
      continue;
    }
    if (q[0] === ticket) {
      reclaimIfStale();
      try {
        fs.mkdirSync(LOCK);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        await sleep(POLL_MS);
        continue;
      }
      const token = crypto.randomBytes(8).toString('hex');
      fs.writeFileSync(path.join(LOCK, 'owner.json'), JSON.stringify({ pid: process.pid, token, label, started: new Date().toISOString() }));
      fs.rmSync(ticketPath, { force: true });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        releaseLock(token);
      };
      process.once('exit', release);
      return { token, release };
    }
    if (!announced) {
      console.error(`[lane] waiting for browser lane (${q.indexOf(ticket)} ahead): ${label}`);
      announced = true;
    }
    await sleep(POLL_MS);
  }
}

/** Run fn while holding the lane. Re-entrant when LANE_TOKEN matches the current owner. */
export async function withLane(label, fn) {
  const owner = readOwner();
  if (owner && process.env[TOKEN_ENV] && owner.token === process.env[TOKEN_ENV]) return fn();
  const { token, release } = await acquireLane(label);
  const prev = process.env[TOKEN_ENV];
  process.env[TOKEN_ENV] = token;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env[TOKEN_ENV];
    else process.env[TOKEN_ENV] = prev;
    release();
  }
}

function status() {
  const owner = readOwner();
  console.log(owner ? `lock held by pid ${owner.pid} (${owner.label}) since ${owner.started}${pidAlive(owner.pid) ? '' : ' [dead pid: stale]'}` : lockExists() ? 'lock held (no owner.json)' : 'lane free');
  const q = listQueue();
  console.log(`queue: ${q.length}`);
  for (const name of q) console.log(`  ${name}`);
}

async function runCommand(argv) {
  const label = argv.join(' ').slice(0, 80);
  const { token, release } = await acquireLane(label);
  let code = 1;
  try {
    code = await new Promise((resolve) => {
      const [cmd, ...args] = argv;
      const env = { ...process.env, [TOKEN_ENV]: token };
      const opts = { stdio: 'inherit', env };
      let child;
      try {
        child = spawn(cmd, args, opts);
      } catch (e) {
        console.error(`[lane] spawn failed: ${e.message}`);
        return resolve(1);
      }
      child.on('error', (e) => {
        console.error(`[lane] ${cmd}: ${e.message}`);
        resolve(1);
      });
      child.on('exit', (c, sig) => resolve(c ?? (sig ? 1 : 0)));
      const kill = (sig) => () => {
        child.kill(sig);
      };
      process.once('SIGINT', kill('SIGINT'));
      process.once('SIGTERM', kill('SIGTERM'));
    });
  } finally {
    release();
  }
  process.exitCode = code;
}

// CLI entry
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--status') {
    status();
  } else {
    const dd = argv.indexOf('--');
    const cmd = dd >= 0 ? argv.slice(dd + 1) : argv;
    if (cmd.length === 0) {
      console.error('usage: node tools/lane.mjs -- <cmd> [args...]   |   node tools/lane.mjs --status');
      process.exitCode = 2;
    } else {
      await runCommand(cmd);
    }
  }
}
