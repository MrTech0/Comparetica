// Generado con node scripts/tauri-contract.ts a partir de src-tauri/src/{lib.rs,db.rs,commands/}.
// Los argumentos de las órdenes usan camelCase. Las estructuras de Serde conservan sus nombres.
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type Command<Args, Result> = { args: Args; result: Result };
export interface DbStatus {
  is_initialized: boolean;
  is_unlocked: boolean;
  needs_migration: boolean;
}
export interface ClienteImportRow {
  nombre_empresa: string;
  cif: string;
  representante?: string | null;
  cups?: string | null;
  email?: string | null;
  agente_id?: number | null;
  agente_nombre?: string | null;
  tipo_energia?: string | null;
  fecha_firma?: string | null;
  fecha_vencimiento?: string | null;
}
export interface RenovacionImportRow {
  cliente_id: number;
  tipo_energia?: string | null;
  cups?: string | null;
  comercializadora_actual?: string | null;
  tarifa_actual?: string | null;
  fecha_firma: string;
  duracion_meses?: number | null;
  fecha_vencimiento: string;
  notas?: string | null;
}
export interface SqlStatement {
  query: string;
  params: Array<JsonValue>;
  expected_rows?: number | null;
}
export interface TauriCommands {
  read_text_file: Command<{ path: string }, Array<number>>;
  read_dropped_logo_file: Command<{ path: string }, Array<number>>;
  encrypt_pdf: Command<{ base64Data: string; password: string }, string>;
  save_pdf: Command<{ filename: string; base64Data: string }, string>;
  save_comparison_pdf: Command<
    { filename: string; base64Data: string; comparisonId: number; clientId: number },
    string
  >;
  export_backup: Command<never, string>;
  import_backup: Command<{ password?: string | null }, string>;
  db_import_clientes_batch: Command<
    { rows: Array<ClienteImportRow>; updateExisting: boolean },
    [added: number, updated: number, skipped: number]
  >;
  db_import_renovaciones_batch: Command<{ rows: Array<RenovacionImportRow> }, number>;
  get_backup_directory: Command<never, string>;
  select_backup_directory: Command<never, string>;
  setup_backup_directory: Command<{ parentPath?: string | null }, string>;
  preview_backup_directory: Command<{ parentPath?: string | null }, string>;
  get_backup_retention: Command<never, number>;
  set_backup_retention: Command<{ days: number }, number>;
  save_company_logo: Command<{ base64Data: string; extension: string }, string>;
  get_company_logo: Command<never, string | null>;
  get_company_config: Command<never, Record<string, JsonValue>>;
  delete_company_logo: Command<never, null>;
  factory_reset: Command<never, string>;
  restart_app: Command<never, null>;
  log_frontend_error: Command<{ error: string }, null>;
  open_email_with_attachment: Command<
    { comparisonId: number; clientId: number; recipient: string; pdfFilename: string; pdfBase64: string },
    string
  >;
  get_about_info: Command<
    never,
    { app_version: string; node_version: string | null; rust_version: string | null; tauri_version: string }
  >;
  db_check_status: Command<never, DbStatus>;
  db_setup_master_password: Command<{ password: string }, string>;
  db_login: Command<{ password: string }, null>;
  db_logout: Command<never, null>;
  db_recover_access: Command<{ recoveryKey: string; newPassword: string }, string>;
  db_change_password: Command<{ currentPassword: string; newPassword: string }, string>;
  db_select: Command<{ query: string; params?: Array<JsonValue> | null }, Record<string, string | number | null>[]>;
  db_execute: Command<
    { query: string; params?: Array<JsonValue> | null },
    { rowsAffected: number; lastInsertId: number }
  >;
  db_execute_batch: Command<{ statements: Array<SqlStatement> }, null>;
}
