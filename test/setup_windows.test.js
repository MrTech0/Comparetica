import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const windows = process.platform === 'win32';
const powershell = windows
  ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : 'powershell';
const fixture = fileURLToPath(new URL('fixtures/setup-windows-check.ps1', import.meta.url));
const script = fileURLToPath(new URL('../scripts/setup-windows.ps1', import.meta.url));

for (const scenario of ['encoding', 'new', 'modify', 'ide', 'installed', 'missing-linker', 'failed', 'incomplete', 'reboot', 'dev-shell', 'dev-shell-legacy', 'dev-shell-batch']) {
  test(`Windows setup: ${scenario}`, { skip: !windows }, () => {
    const result = spawnSync(powershell, [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fixture,
      '-SetupPath', script, '-Scenario', scenario
    ], { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  });
}
