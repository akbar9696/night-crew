import { promises as fs } from 'node:fs';
import path from 'node:path';

export function defaultState() {
  return {
    doneIds: [],
    cyclesCompleted: 0,
    findingsSeen: [],
    fixesApplied: [],
    skipped: [],
    startedAt: null,
    modelCalls: 0,
  };
}

export async function loadState(file) {
  try {
    const data = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(data);
    return { ...defaultState(), ...parsed };
  } catch (e) {
    return defaultState();
  }
}

export async function saveState(file, state) {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${file}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

export async function logEvent(runsDir, event) {
  const file = path.join(runsDir, 'run-log.jsonl');
  await fs.mkdir(runsDir, { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n';
  await fs.appendFile(file, line, 'utf8');
}
