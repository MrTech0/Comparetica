import { invoke } from '../ipc.ts';
/**
 * Comprueba el estado de inicialización y desbloqueo de la base de datos cifrada.
 */
export async function checkDbStatus() {
  return await invoke('db_check_status');
}

/**
 * Configura por primera vez la Contraseña Maestra y devuelve la Clave de Recuperación.
 * @param {string} password
 */
export async function setupMasterPassword(password) {
  return await invoke('db_setup_master_password', { password });
}

/**
 * Desbloquea la base de datos cifrada mediante la Contraseña Maestra.
 * @param {string} password
 */
export async function loginDb(password) {
  return await invoke('db_login', { password });
}

/**
 * Guarda los datos cifrados y bloquea la bóveda al cerrar la sesión.
 */
export async function logoutDb() {
  return await invoke('db_logout');
}

/**
 * Recupera el acceso a la base de datos con la Clave de Recuperación y establece una nueva contraseña.
 * @param {string} recoveryKey
 * @param {string} newPassword
 */
export async function recoverDbAccess(recoveryKey, newPassword) {
  return await invoke('db_recover_access', { recoveryKey, newPassword });
}

/**
 * Cambia la contraseña maestra de la bóveda.
 * @param {string} currentPassword
 * @param {string} newPassword
 */
export async function changeMasterPassword(currentPassword, newPassword) {
  return await invoke('db_change_password', { currentPassword, newPassword });
}
