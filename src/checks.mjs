import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';

/**
 * Generate a deterministic finding ID.
 * @param {string} kind
 * @param {string} file
 * @param {string} detail
 * @returns {string} 12‑char hex slice of SHA‑256(kind+file+detail)
 */
export function findingId(kind, file, detail) {
  const hash = createHash('sha256');
  hash.update(kind + file + detail);
  return hash.digest('hex').slice(0, 12);
}

/**
 * Collect various findings in a project.
 * @param {string} targetDir
 * @returns {Promise<Array<{id:string,kind:string,severity:string,detail:string,file:string}>>}
 */
export async function collectFindings(targetDir) {
  const findings = [];
  const pkgPath = join(targetDir, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
  } catch {}
  const lockExists = !!(await stat(join(targetDir, 'package-lock.json')).catch(() => null));

  // a) docs-drift – README mentions npm run <name> not in scripts
  try {
    const readme = await readFile(join(targetDir, 'README.md'), 'utf8');
    const runMatches = [...readme.matchAll(/npm\s+run\s+(\S+)/g)];
    for (const m of runMatches) {
      const name = m[1];
      if (!pkg?.scripts?.[name]) {
        const detail = `npm run ${name} not defined in package.json scripts`;
        findings.push({
          id: findingId('docs-drift', 'README.md', detail),
          kind: 'docs-drift',
          severity: 'medium',
          detail,
          file: 'README.md',
        });
      }
    }
  } catch {}

  // b) todo – scan files for TODO/FIXME (depth <=3, skip node_modules)
  async function scan(dir, depth) {
    if (depth < 0) return;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = resolve(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules') continue;
        await scan(full, depth - 1);
      } else if (e.isFile() && /\.(mjs|js|md)$/.test(e.name)) {
        const rel = relative(targetDir, full);
        const lines = (await readFile(full, 'utf8')).split(/\r?\n/);
        lines.forEach((line, i) => {
          const m = line.match(/\b(TODO|FIXME)[:\s]+(.+)/);
          if (m) {
            const txt = m[2].trim().slice(0, 120);
            const detail = `${rel}:${i + 1} ${txt}`;
            findings.push({
              id: findingId('todo', rel, detail),
              kind: 'todo',
              severity: 'low',
              detail,
              file: rel,
            });
          }
        });
      }
    }
  }
  await scan(resolve(targetDir), 3);

  // c) dependency-watch
  if (pkg) {
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    for (const [name, ver] of Object.entries(deps)) {
      if (ver === '*' || ver.toLowerCase() === 'latest') {
        const detail = `${name} version specifier "${ver}"`;
        findings.push({
          id: findingId('dependency-watch', 'package.json', detail),
          kind: 'dependency-watch',
          severity: 'high',
          detail,
          file: 'package.json',
        });
      }
    }
    if (!lockExists && Object.keys(deps).length) {
      const detail = 'package-lock.json missing while dependencies declared';
      findings.push({
        id: findingId('dependency-watch', 'package.json', detail),
        kind: 'dependency-watch',
        severity: 'medium',
        detail,
        file: 'package.json',
      });
    }
  }

  return findings;
}

/**
 * Run node tests in the target directory.
 * @param {string} targetDir
 * @returns {Promise<{ok:boolean,output:string}>}
 */
export async function runTargetTests(targetDir) {
  return new Promise((resolve) => {
    execFile(process.execPath, ['--test'], { cwd: targetDir, timeout: 60000 }, (err, stdout, stderr) => {
      const combined = (stdout + stderr).slice(-500);
      resolve({ ok: !err, output: combined });
    });
  });
}
