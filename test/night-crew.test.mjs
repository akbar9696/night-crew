import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { collectFindings } from '../src/checks.mjs';
import { loadState, saveState, logEvent } from '../src/state.mjs';
import { runNightCrew } from '../src/main.mjs';

const sampleDir = path.join(import.meta.dirname, '..', 'sample-service');

await test('collectFindings includes expected kinds and stable ids', async t => {
  const findings1 = await collectFindings(sampleDir);
  const kinds = findings1.map(f => f.kind);
  assert.ok(kinds.includes('docs-drift'), 'contains docs-drift');
  assert.ok(kinds.includes('todo'), 'contains todo');
  assert.ok(kinds.includes('dependency-watch'), 'contains dependency-watch');
  const ids1 = findings1.map(f => f.id).sort();

  const findings2 = await collectFindings(sampleDir);
  const ids2 = findings2.map(f => f.id).sort();
  assert.deepEqual(ids1, ids2, 'ids are stable across calls');
});

await test('state load/save and logEvent work', async t => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'night-crew-'));
  const statePath = path.join(tmpDir, 'state.json');
  const runsDir = path.join(tmpDir, 'runs');
  await fs.mkdir(runsDir);

  // initialise state file
  await saveState(statePath, { doneIds: [], cyclesCompleted: 0 });
  const defaults = await loadState(statePath);
  assert.ok(Array.isArray(defaults.doneIds), 'doneIds is array');
  assert.equal(defaults.cyclesCompleted, 0);

  await saveState(statePath, { ...defaults, cyclesCompleted: 3 });
  const updated = await loadState(statePath);
  assert.equal(updated.cyclesCompleted, 3);

  await logEvent(runsDir, { event: 'test', value: 42 });
  const logPath = path.join(runsDir, 'run-log.jsonl');
  const logContent = await fs.readFile(logPath, 'utf8');
  const lines = logContent.trim().split('\n').map(l => JSON.parse(l));
  const entry = lines.find(l => l.event === 'test');
  assert.ok(entry, 'log entry exists');
  assert.equal(entry.value, 42);
  assert.ok(entry.ts, 'timestamp present');
});

await test('runNightCrew idempotent behavior', async t => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'night-crew-'));
  const statePath = path.join(tmpDir, 'state.json');
  const runsDir = path.join(tmpDir, 'runs');
  await fs.mkdir(runsDir);

  const env = {
    MODEL_NAME: 'echo',
    TARGET_DIR: sampleDir,
    CYCLES: '2',
    CYCLE_MS: '0',
    STATE_FILE: statePath,
    RUNS_DIR: runsDir,
  };

  // first run
  const r1 = await runNightCrew(env, { noSleep: true });
  assert.equal(r1.cyclesCompleted, 2, 'cyclesCompleted after first run');
  assert.ok(Array.isArray(r1.doneIds) && r1.doneIds.length > 0, 'doneIds populated');
  const lenDone = r1.doneIds.length;
  const lenSkipped = r1.skipped?.length || 0;
  const lenFixes = r1.fixesApplied?.length || 0;

  // second run (idempotent)
  const r2 = await runNightCrew(env, { noSleep: true });
  assert.equal(r2.cyclesCompleted, 2, 'cyclesCompleted unchanged');
  assert.equal(r2.doneIds.length, lenDone, 'doneIds length unchanged');
  assert.equal((r2.skipped?.length || 0), lenSkipped, 'skipped length unchanged');
  assert.equal((r2.fixesApplied?.length || 0), lenFixes, 'fixesApplied length unchanged');
});
