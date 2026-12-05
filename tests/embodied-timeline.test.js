import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateScrollState } from '../src/embodied/timeline.js';

const ZERO_PTR = { x: 0, y: 0 };
const ZERO_ORBIT = { yaw: 0, pitch: 0 };

function evalAt(p, overrides = {}) {
  return evaluateScrollState(p, 0, ZERO_PTR, ZERO_ORBIT, 0, overrides);
}

test('Act 02 disassembly centers G1, expands smoothly, then reassembles and restores framing', () => {
  // Before Act 02: G1 sits on the right stage framing with zero disassembly
  const pre = evalAt(0.14);
  assert.ok(Math.abs(pre.humanoidX - 0.18) < 1e-6);
  assert.equal(pre.fullExplode, 0);

  // Disassemble phase (0.17 -> 0.308): monotonic rise while centered
  let prev = -1;
  for (const p of [0.17, 0.20, 0.24, 0.28, 0.308]) {
    const st = evalAt(p);
    assert.ok(st.fullExplode > prev, `Expected fullExplode to rise monotonically at p=${p}`);
    prev = st.fullExplode;
  }

  const mid = evalAt(0.24);
  assert.equal(mid.humanoidX, 0);

  const peak = evalAt(0.32);
  assert.equal(peak.humanoidX, 0);
  assert.equal(peak.fullExplode, 1);

  // Reassembly phase (0.330 -> 0.372): monotonic return to 0 while remaining visible
  prev = 2;
  for (const p of [0.330, 0.34, 0.35, 0.36, 0.372]) {
    const st = evalAt(p);
    assert.ok(st.fullExplode < prev, `Expected fullExplode to decrease monotonically at p=${p}`);
    assert.equal(st.humanoidVis, 1, `Expected G1 to stay fully visible during reassembly at p=${p}`);
    prev = st.fullExplode;
  }

  const restored = evalAt(0.372);
  assert.equal(restored.fullExplode, 0);
  assert.equal(restored.humanoidVis, 1);

  // After Act 02: framing restores back to humanoidX = 0.18
  const post = evalAt(0.40);
  assert.ok(Math.abs(post.humanoidX - 0.18) < 1e-6);

  // Manual override keeps user-selected disassembly even during the auto-reassembly window
  const locked = evalAt(0.35, { explodeLock: true, manualExplode: 0.85 });
  assert.equal(locked.humanoidX, 0);
  assert.ok(Math.abs(locked.fullExplode - 0.85) < 1e-6);
});
