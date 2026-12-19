// src/agents.mjs
import { runAgent, tool } from "@future-agi/omega-core";
import { collectFindings, runTargetTests } from "./checks.mjs";
import { createProvider } from "./provider.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileP = promisify(execFile);

function parseResult(result) {
  const raw = result?.toolResults?.[0]?.content;
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function runScout({ env, targetDir }) {
  const provider = createProvider(env, {
    id: "c1",
    name: "collect_findings",
    arguments: { targetDir },
  });
  const t = tool({
    name: "collect_findings",
    description: "Collect findings",
    inputSchema: { targetDir: "string" },
    execute: async ({ targetDir }) => ({ findings: await collectFindings(targetDir) }),
  });
  const result = await runAgent(
    { name: "Scout", instructions: "Call collect_findings once then answer.", model: provider.id, tools: [t] },
    "Sweep " + targetDir,
    { providers: [provider], maxTurns: 3 }
  );
  return parseResult(result)?.findings || [];
}

export async function runFixer({ env, targetDir, finding }) {
  const provider = createProvider(env, {
    id: "f1",
    name: "apply_fix",
    arguments: { findingId: finding.id },
  });
  const t = tool({
    name: "apply_fix",
    description: "Apply fix",
    inputSchema: { findingId: "string" },
    execute: async () => {
      if (env.TIRION_FIX !== "1")
        return { applied: false, reason: "tirion fix disabled, recorded for morning report" };
      await execFileP(env.TIRION_BIN || "tirion", [
        "--prompt",
        "Fix this one finding in " + targetDir + ": " + JSON.stringify(finding),
      ], { timeout: 600000 });
      const test = await runTargetTests(targetDir);
      return { applied: test.ok, reason: test.output };
    },
  });
  const result = await runAgent(
    { name: "Fixer", instructions: "Call apply_fix once then answer.", model: provider.id, tools: [t] },
    "Fix " + finding.id,
    { providers: [provider], maxTurns: 3 }
  );
  return parseResult(result) || { applied: false, reason: "no tool result" };
}

export { createProvider } from "./provider.mjs";
