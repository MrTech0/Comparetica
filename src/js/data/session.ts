import { invoke } from '../ipc.ts';
import type { DbStatus } from '../tauri_commands.ts';
import { z } from '../validation.ts';

const statusSchema = z.object({
  is_initialized: z.boolean(),
  is_unlocked: z.boolean(),
  needs_migration: z.boolean(),
}) satisfies z.ZodMiniType<DbStatus>;

export async function checkDbStatus() {
  const status = await invoke('db_check_status');
  if (
    !z.validate(statusSchema, status) ||
    (status.is_unlocked && !status.is_initialized) ||
    (status.needs_migration && status.is_initialized)
  ) {
    throw new Error('Estado de la base de datos inválido.');
  }
  return status;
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
