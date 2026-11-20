#!/usr/bin/env node
// Recording core: unsupported env, MIME pick order, start/stop flow, self-stop (auto-stop) with a fake MediaRecorder.
//   node tools/tests/recording_test.mjs
import assert from 'node:assert/strict';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const { isRecordingSupported, pickMimeType, createRecorder } = await import('../../src/app/recording.js');

// unsupported: no MediaRecorder, no captureStream
assert.equal(isRecordingSupported(), false, 'no globals -> unsupported');
const dead = createRecorder({ captureStream: () => ({}) });
assert.equal(dead.supported, false);
assert.throws(() => dead.start(), /unsupported/);
assert.equal(await dead.stop(), null, 'stop on idle recorder resolves null');

// MIME order: vp9 first, then vp8, then plain webm; null when none is accepted
const accepted = new Set(['video/webm']);
assert.equal(pickMimeType((m) => accepted.has(m)), 'video/webm');
assert.equal(pickMimeType((m) => m.includes('vp8') || m === 'video/webm'), 'video/webm;codecs=vp8');
assert.equal(pickMimeType(() => true), 'video/webm;codecs=vp9');
assert.equal(pickMimeType(() => { throw new Error('x'); }), null);

// fake environment
class FakeTrack { stop() { this.stopped = true; } }
class FakeStream { constructor() { this.tracks = [new FakeTrack()]; } getTracks() { return this.tracks; } }
let lastRec = null;
class FakeMediaRecorder {
  constructor(stream, opts) { this.stream = stream; this.opts = opts; this.state = 'inactive'; lastRec = this; }
  start(ms) { assert.equal(ms, 1000); this.state = 'recording'; }
  stop() {
    assert.equal(this.state, 'recording', 'stop only while recording');
    this.state = 'inactive';
    this.ondataavailable({ data: new Blob(['abcd']) });
    this.ondataavailable({ data: new Blob([]) }); // empty chunks are dropped
    this.ondataavailable({ data: new Blob(['abcdef']) });
    this.onstop();
  }
  // simulate MediaRecorder ending by itself (e.g. the canvas went away)
  selfStop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob(['ab']) }); this.onstop(); }
}
FakeMediaRecorder.isTypeSupported = (m) => m.startsWith('video/webm');
globalThis.MediaRecorder = FakeMediaRecorder;
class FakeCanvas { captureStream(fps) { this.fps = fps; this.stream = new FakeStream(); return this.stream; } }
globalThis.HTMLCanvasElement = FakeCanvas; // isRecordingSupported checks the prototype

assert.equal(isRecordingSupported(), true);
const canvas = new FakeCanvas();
const r = createRecorder(canvas);
assert.equal(r.supported, true);
assert.equal(r.mimeType, 'video/webm;codecs=vp9');
assert.equal(r.state, 'idle');

// start/stop flow
r.start();
assert.equal(r.state, 'recording');
assert.equal(canvas.fps, 30, 'captureStream(30)');
assert.equal(lastRec.opts.mimeType, 'video/webm;codecs=vp9');
r.start(); // second start is a no-op
const streamA = canvas.stream;
const blob = await r.stop();
assert.equal(r.state, 'idle');
assert.ok(blob instanceof Blob);
assert.equal(blob.size, 10, 'only non-empty chunks kept');
assert.equal(blob.type, 'video/webm;codecs=vp9');
assert.ok(streamA.tracks[0].stopped, 'capture tracks released on stop');
assert.equal((await r.stop()).size, 10, 'stop after finish returns the same take');

// second take works after the first
r.start();
assert.equal(r.state, 'recording');
const blob2 = await r.stop();
assert.equal(blob2.size, 10);
assert.equal(r.state, 'idle');

// auto-stop: MediaRecorder ends by itself, state goes idle and the caller can still collect the take
r.start();
lastRec.selfStop();
assert.equal(r.state, 'idle', 'self-stop returns to idle');
const auto = await r.stop();
assert.equal(auto.size, 2, 'auto-stopped take still available');

// no MediaRecorder type accepted -> unsupported even with the globals present
globalThis.MediaRecorder.isTypeSupported = () => false;
assert.equal(createRecorder(new FakeCanvas()).supported, false);

console.log('recording_test: ok');
