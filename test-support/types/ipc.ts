// Solo se compila con pnpm typecheck. Comprobar tanto la inferencia como las llamadas que deben fallar.
import { invoke, listen } from '../../src/js/ipc.ts';

export async function verificarPuente() {
  const status = await invoke('db_check_status');
  const unlocked: boolean = status.is_unlocked;
  const logo: string | null = await invoke('get_company_logo');
  const path: string = await invoke('setup_backup_directory', { parentPath: null });
  await invoke('setup_backup_directory');
  const [added, updated, skipped] = await invoke('db_import_clientes_batch', {
    rows: [{ nombre_empresa: 'Ejemplo', cif: 'A00000000', agente_id: null }],
    updateExisting: false,
  });
  const total: number = added + updated + skipped;
  const bytes: number[] = await invoke('read_text_file', { path });
  const info = await invoke('get_about_info');
  const node: string | null = info.node_version;
  const rows = await invoke('db_select', { query: 'SELECT 1' });
  const change = await invoke('db_execute', { query: 'UPDATE ejemplo SET dato = ?', params: [null] });
  const affected: number = change.rowsAffected;
  const stop = await listen('tauri://drag-drop', event => {
    const paths: string[] = event.payload.paths;
    const x: number = event.payload.position.x;
    return { paths, x };
  });
  stop();

  // @ts-expect-error El comando debe estar registrado en Rust.
  await invoke('comando_desconocido');
  // @ts-expect-error El inicio de sesión exige una contraseña.
  await invoke('db_login');
  // @ts-expect-error Los argumentos de primer nivel se envían en camelCase.
  await invoke('db_change_password', { current_password: 'a', new_password: 'b' });
  // @ts-expect-error Una orden sin parámetros no acepta datos adicionales.
  await invoke('get_about_info', { password: 'a' });
  // @ts-expect-error Los días son un número.
  await invoke('set_backup_retention', { days: '7' });
  // @ts-expect-error Faltan las fechas de la renovación.
  await invoke('db_import_renovaciones_batch', { rows: [{ cliente_id: 1 }] });
  // @ts-expect-error La lectura de un logotipo puede devolver null.
  const missingLogo: string = await invoke('get_company_logo');
  // @ts-expect-error El logotipo y los archivos arrastrados tienen respuestas distintas.
  const text: string = await invoke('read_dropped_logo_file', { path });
  // @ts-expect-error Tauri 2 usa drag-drop.
  await listen('tauri://file-drop', () => {});
  // @ts-expect-error El evento de movimiento no incluye rutas.
  await listen('tauri://drag-over', event => event.payload.paths);
  return { unlocked, logo, total, bytes, node, rows, affected, missingLogo, text };
}
