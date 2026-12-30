// API de datos para las vistas. Las consultas y las dependencias entre entidades quedan en data/.
export { getDb } from './data/connection.ts';
export { needsInitialSetup } from './data/setup.ts';
export {
  checkDbStatus,
  setupMasterPassword,
  loginDb,
  logoutDb,
  recoverDbAccess,
  changeMasterPassword,
} from './data/session.ts';
export { getComercializadoras, addComercializadora, deleteComercializadora } from './data/suppliers.ts';
export {
  getTarifasLuz,
  addTarifaLuz,
  updateTarifaLuz,
  deleteTarifaLuz,
  getTarifasGas,
  addTarifaGas,
  updateTarifaGas,
  deleteTarifaGas,
} from './data/tariffs.ts';
export {
  getAgentes,
  addAgente,
  updateAgente,
  toggleAgenteEstado,
  reassignAgenteClientes,
  transferirYEliminarAgente,
  crearAgentePrincipal,
  deleteAgente,
  checkAgenteSetupStatus,
} from './data/agents.ts';
export {
  getAjuste,
  setAjuste,
  readRenewalSettings,
  readInactivitySettings,
  getRenewalThresholds,
  saveRenewalThresholds,
  getClientInactivityParams,
  saveClientInactivityParams,
} from './data/settings.ts';
export {
  getCompanyConfig,
  saveCompanyConfig,
  getCompanyLogo,
  saveCompanyLogo,
  deleteCompanyLogo,
  getCompanySnapshot,
} from './data/company.ts';
export {
  addComparativa,
  getComparativas,
  hasUnverifiedComparisons,
  getComparisonRecipient,
  requireComparisonAccess,
  deleteComparativa,
  updateComparativaEstado,
  updateComparativaContrato,
  cancelarFirmaPorRenovacion,
  updateComparativaCobro,
} from './data/comparisons.ts';
export { importClientesBatch } from './data/client_import.ts';
export {
  getClientes,
  getClientesPaginated,
  getClienteResumenPorId,
  getClientesForSelect,
  searchClientes,
  updateClienteEstado,
  syncClientesEstadoAutomatico,
} from './data/clients.ts';
export { deleteCliente } from './data/client_deletion.ts';
export { addCliente, updateCliente, saveClienteConPuntos } from './data/client_writes.ts';
export { getPuntosSuministroByCliente, syncPuntosSuministroCliente } from './data/supplies.ts';
export {
  getRenovaciones,
  addRenovacion,
  marcarRenovacionCompletada,
  importRenovacionesBatch,
} from './data/renewals.ts';
export { purgeOldData, getSqliteVersion } from './data/maintenance.ts';
