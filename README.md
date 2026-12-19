# Night Crew — Overnight Repo Sweeper

**Hackathon**: WeMakeDevs Night Shift.

**Built with**:
- Tirion as the main tool (transcripts in build logs)
- Agents run on Omega (`@future-agi/omega-core` Scout + Fixer with handoff)
- Other AI tools used: Muse (orchestration/prompts only, no project code)
- Groq free‑tier model for Tirion build sessions

## What it does
- Detects docs drift
- Watches dependencies
- Sweeps TODOs
- Hunts flaky tests in `sample‑service/`
- Creates a checkpoint after every finding
- Supports idempotent resume
- Stores timestamped runs in `run‑log.jsonl`
- Generates a `morning‑report.md`

## Setup
```sh
# Node >=22.18 required
npm install
cp .env.example .env
```

## Run
### Offline (quick echo mode)
```sh
MODEL_NAME=echo CYCLES=2 CYCLE_MS=0 npm start
```
Runs two cycles instantly for testing.

### Overnight (full sweep)
```sh
CYCLES=24 CYCLE_MS=900000 npm start   # 24 cycles, 15 min each (≈6 h)
```

## Tests
```sh
npm test
```

## Pull‑the‑plug & resume
If the process is killed mid‑run, simply re‑run the same command. It will resume from `state.json` without repeating already processed `doneIds`.

## Configuration
| Env var | Default | Description |
|---------|---------|-------------|
| `MODEL_NAME` | `gpt‑4o‑mini` | Model used for Tirion sessions |
| `CYCLES` | `24` | Number of sweep cycles |
| `CYCLE_MS` | `900000` (15 min) | Delay between cycles |
| `MAX_MODEL_CALLS` | `1000` | Budget for model calls per run |
| `TIRION_FIX` | `false` | Opt‑in for automatic fixes |
| `MAX_CONCURRENT` | `4` | Max parallel agent tasks |

## SonarQube Cloud quality gate
This repo is analyzed by SonarQube Cloud (project key `akbar9696_night-crew`, organization `akbar9696`). The quality gate on `main` must pass before submission: no secrets, no dead code, small functions, tests included. To reproduce locally, run `npm test` and keep new code covered by tests.

---

MIT License © 2026 Night Crew contributors.
