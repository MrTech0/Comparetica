import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

export function collectInstallers(msiDir: string, downloadsDir?: string) {
  if (!existsSync(msiDir)) {
    console.warn('[ADVERTENCIA] No se encontró el directorio de bundles MSI.');
    return;
  }
  for (const file of readdirSync(msiDir, { withFileTypes: true })) {
    if (!file.isFile()) continue;
    const name = file.name.replace(/_en-US(?=\.msi(?:\.sig)?$)/, '');
    if (name === file.name) continue;

    const destination = join(msiDir, name);
    renameSync(join(msiDir, file.name), destination);
    console.log(`[ÉXITO] Renombrado local: ${file.name} -> ${name}`);

    if (downloadsDir && existsSync(downloadsDir)) {
      const copy = join(downloadsDir, name);
      copyFileSync(destination, copy);
      console.log(`[ÉXITO] Copiado a descargas: ${copy}`);
    }
  }
}

if (import.meta.main) {
  try {
    console.log('Iniciando compilación de Tauri...');
    execSync('pnpm tauri build', { stdio: 'inherit' });
    const profile = process.env.USERPROFILE;
    collectInstallers(join('src-tauri', 'target', 'release', 'bundle', 'msi'), profile && join(profile, 'Downloads'));
  } catch (error) {
    console.error('[ERROR] Error durante la compilación o renombrado:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
