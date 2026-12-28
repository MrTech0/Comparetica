import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';

const scenarios = {
  'encoding': 'lee los acentos y utiliza UTF-8 en PowerShell 5.1',
  'new': 'instala Build Tools con C++ en un equipo nuevo',
  'modify': 'completa una instalación parcial de Build Tools',
  'ide': 'elige los componentes de escritorio para Visual Studio',
  'installed': 'reutiliza una instalación completa',
  'missing-linker': 'detecta que falta el enlazador aunque MSVC esté registrado',
  'failed': 'propaga un error del instalador',
  'incomplete': 'detecta que la instalación no dejó las herramientas disponibles',
  'reboot': 'avisa si Visual Studio requiere reiniciar',
  'reboot-pending': 'aplaza la comprobación si el SDK solo estará disponible después de reiniciar',
  'elevation': 'espera a que termine el proceso administrador y conserva su resultado',
  'dev-shell': 'activa las herramientas x64 sin cambiar de directorio',
  'dev-shell-shadowed': 'rechaza otro enlazador cuando tiene prioridad sobre el de MSVC',
  'dev-shell-legacy': 'admite las versiones anteriores de la consola de desarrollo',
  'dev-shell-batch': 'activa el entorno cuando solo está disponible VsDevCmd',
  'repo': 'respeta las versiones fijadas y configura los hooks locales',
  'repo-pnpm-failed': 'detiene la preparación si falla la instalación de dependencias',
  'repo-git-failed': 'informa de errores al configurar los hooks',
  'repo-no-git': 'evita modificar Git en una carpeta sin repositorio propio',
};

for (const [scenario, description] of Object.entries(scenarios)) {
  test(`Entorno de Windows · ${description}`, { skip: process.platform !== 'win32' }, () => {
    const root = process.env.SystemRoot;
    assert.ok(root, 'Windows debe indicar su directorio en SystemRoot');
    const powershell = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const result = spawnSync(
      powershell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        join(import.meta.dirname, 'fixtures', 'setup-windows-check.ps1'),
        '-SetupPath',
        join(import.meta.dirname, '..', 'scripts', 'setup-windows.ps1'),
        '-Scenario',
        scenario,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 30_000 },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 0, `${scenario}\n${result.stdout}\n${result.stderr}`);
  });
}
