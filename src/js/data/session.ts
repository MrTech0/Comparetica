import { invoke } from '../ipc.ts';
export function checkDbStatus() {
  return invoke('db_check_status');
}

export function setupMasterPassword(password: string) {
  return invoke('db_setup_master_password', { password });
}

export function loginDb(password: string) {
  return invoke('db_login', { password });
}

export function logoutDb() {
  return invoke('db_logout');
}

export function recoverDbAccess(recoveryKey: string, newPassword: string) {
  return invoke('db_recover_access', { recoveryKey, newPassword });
}

export function changeMasterPassword(currentPassword: string, newPassword: string) {
  return invoke('db_change_password', { currentPassword, newPassword });
}
