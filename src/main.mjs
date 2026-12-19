import { loadState, saveState, logEvent, defaultState } from "./state.mjs";
import { runScout, runFixer } from "./agents.mjs";
import { runTargetTests } from "./checks.mjs";
import { mkdir, writeFile } from "node:fs/promises";

export async function runNightCrew(env = process.env, opts = {}) {
  const TARGET_DIR = env.TARGET_DIR || "sample-service";
  const CYCLES = env.CYCLES === undefined ? 24 : Number(env.CYCLES);
  const CYCLE_MS = env.CYCLE_MS === undefined ? 900000 : Number(env.CYCLE_MS);
  const STATE_FILE = env.STATE_FILE || "state.json";
  const RUNS_DIR = env.RUNS_DIR || "runs";
  const MAX_MODEL_CALLS = env.MAX_MODEL_CALLS === undefined ? 48 : Number(env.MAX_MODEL_CALLS);

  let state = await loadState(STATE_FILE);
  if (!state) state = defaultState();
  if (state.startedAt == null) state.startedAt = new Date().toISOString();
  await saveState(STATE_FILE, state);
  await logEvent(RUNS_DIR, { event: "run_start" });

  while (state.cyclesCompleted < CYCLES) {
    if (state.modelCalls >= MAX_MODEL_CALLS) {
      await logEvent(RUNS_DIR, { event: "budget_stop" });
      break;
    }

    const findings = await runScout({ env, targetDir: TARGET_DIR });
    state.modelCalls += 2; // scout uses two calls

    for (const f of findings) {
      if (state.doneIds?.includes(f.id)) continue;
      if (!state.findingsSeen) state.findingsSeen = [];
      if (!state.doneIds) state.doneIds = [];
      if (!state.skipped) state.skipped = [];
      if (!state.fixesApplied) state.fixesApplied = [];

      state.findingsSeen.push(f);

      const highSeverity = f.severity && f.severity >= 8;
      const watch = f.tags && f.tags.includes("dependency-watch");
      if (highSeverity || watch) {
        state.skipped.push({ id: f.id, reason: "needs human" });
        state.doneIds.push(f.id);
        await logEvent(RUNS_DIR, { event: "checkpoint", id: f.id });
        continue;
      }

      const fixer = await runFixer({ env, targetDir: TARGET_DIR, finding: f });
      state.modelCalls += 2; // fixer uses two calls
      if (fixer.applied) {
        state.fixesApplied.push(f.id);
      } else {
        state.skipped.push({ id: f.id, reason: fixer.reason ?? "unknown" });
      }
      state.doneIds.push(f.id);
      await logEvent(RUNS_DIR, { event: "checkpoint", id: f.id });
    }

    state.cyclesCompleted = (state.cyclesCompleted ?? 0) + 1;
    await saveState(STATE_FILE, state);
    await logEvent(RUNS_DIR, { event: "cycle_done", cycle: state.cyclesCompleted });

    if (!opts.noSleep && state.cyclesCompleted < CYCLES) {
      await new Promise(r => setTimeout(r, CYCLE_MS));
    }
  }

  const testResult = await runTargetTests(TARGET_DIR);
  state.tests = testResult;
  await saveState(STATE_FILE, state);

  await mkdir(RUNS_DIR, { recursive: true });
  const report = morningReport(state);
  await writeFile(`${RUNS_DIR}/morning-report.md`, report);
  await logEvent(RUNS_DIR, { event: "run_done" });
  return state;
}

export function morningReport(state) {
  const checked = state.findingsSeen?.length ?? 0;
  const fixed = state.fixesApplied?.length ?? 0;
  const skipped = state.skipped?.length ?? 0;
  const needsHuman = state.skipped?.filter(s => s.reason === "needs human").length ?? 0;
  const testStatus = state.tests?.ok ? "PASS" : "FAIL";
  return `# Night Crew Report\n\n` +
    `Checked: ${checked}\n` +
    `Fixed: ${fixed}\n` +
    `Skipped: ${skipped}\n` +
    `Needs Human: ${needsHuman}\n\n` +
    `Tests: ${testStatus}`;
}

if (import.meta.filename === process.argv[1]) {
  runNightCrew()
    .then(state => {
      console.log(`Report written to ${process.env.RUNS_DIR || "runs"}/morning-report.md`);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
