// Solo se compila con pnpm typecheck. Las firmas se toman de las consultas que usan las vistas.
import type {
  addTarifaGas,
  addTarifaLuz,
  getComparativas,
  getClientes,
  getClienteResumenPorId,
  getClientesForSelect,
  getClientesPaginated,
  getPuntosSuministroByCliente,
  getTarifasGas,
  getTarifasLuz,
  searchClientes,
  syncPuntosSuministroCliente,
  updateComparativaCobro,
  updateComparativaContrato,
  updateComparativaEstado,
  updateTarifaGas,
  updateTarifaLuz,
} from '../../src/js/db.ts';
import type { getComparisonStatusLock } from '../../src/js/comparison_status.ts';
import type { normalizeSupplyPoints } from '../../src/js/domain/supplies.ts';

type Cliente = Awaited<ReturnType<typeof getClientes>>[number];
type FilaCliente = Awaited<ReturnType<typeof getClientesPaginated>>['clients'][number];
type Resultado = Awaited<ReturnType<typeof searchClientes>>[number];
type Registro = Awaited<ReturnType<typeof getPuntosSuministroByCliente>>[number];
type Punto = ReturnType<typeof normalizeSupplyPoints>[number];
type Entrada = Parameters<typeof syncPuntosSuministroCliente>[1][number];
type Luz = Awaited<ReturnType<typeof getTarifasLuz>>[number];
type Gas = Awaited<ReturnType<typeof getTarifasGas>>[number];

// Comprobar ambos sentidos evita que una firma se amplíe a string o pierda campos.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Check<T extends true> = T;

export type Contratos = [
  Check<Equal<Cliente['id'], number>>,
  Check<Equal<Cliente['cups'], string | null>>,
  Check<Equal<Cliente['estado'], 'activo' | 'inactivo' | 'bloqueado' | null>>,
  Check<Equal<FilaCliente['agente_nombre'], string | null>>,
  Check<Equal<Awaited<ReturnType<typeof getClientesForSelect>>, Resultado[]>>,
  Check<Equal<Awaited<ReturnType<typeof getClienteResumenPorId>>, Resultado | null>>,
  Check<Equal<FilaCliente['tiene_aceptada'], 0 | 1>>,
  Check<Equal<keyof Resultado, 'id' | 'nombre_empresa' | 'cif' | 'cups' | 'estado'>>,
  Check<Equal<Registro['tipo_energia'], string | null>>,
  Check<Equal<Punto['tipo_energia'], 'LUZ' | 'GAS'>>,
  Check<Equal<Entrada['tipoEnergia'], Punto['tipo_energia']>>,
  Check<Equal<Luz['tipo_tarifa'], '2.0TD' | '3.0TD'>>,
  Check<Equal<Gas['tipo_tarifa'], 'RL.1' | 'RL.2' | 'RL.3' | 'RL.4' | 'RL.5' | 'RL.6'>>,
  Check<Equal<Parameters<typeof addTarifaLuz>[0]['tipo_tarifa'], Luz['tipo_tarifa']>>,
  Check<Equal<Parameters<typeof addTarifaGas>[0]['tipo_tarifa'], Gas['tipo_tarifa']>>,
  Check<Equal<Parameters<typeof updateTarifaLuz>[1]['tipo_tarifa'], Luz['tipo_tarifa']>>,
  Check<Equal<Parameters<typeof updateTarifaGas>[1]['tipo_tarifa'], Gas['tipo_tarifa']>>,
  Check<Equal<Extract<keyof Luz, 'termino_fijo' | 'termino_variable'>, never>>,
  Check<Equal<Extract<keyof Gas, 'potencia_p1' | 'energia_p1'>, never>>,
];

// «Por revisar» es de solo lectura y nunca debe entrar en las escrituras.
type EstadoEditable = 'Pendiente de aceptación' | 'Aceptada' | 'Rechazada';
type Comparativa = Awaited<ReturnType<typeof getComparativas>>[number];
type Bloqueo = ReturnType<typeof getComparisonStatusLock>;

export type EstadosHistorial = [
  Check<Equal<Comparativa['estado'], EstadoEditable | 'Por revisar'>>,
  Check<
    Equal<Comparativa['estado_contrato'], 'Pendiente' | 'En trámite' | 'Firmado y Activado' | 'Rechazado por Scoring'>
  >,
  Check<Equal<Comparativa['estado_cobro'], 'Pendiente' | 'Cobrado'>>,
  Check<Equal<Comparativa['estado_cambiado_en'], string | null>>,
  Check<Equal<Comparativa['fecha_cobro'], string | null>>,
  Check<Equal<Parameters<typeof updateComparativaEstado>[1], EstadoEditable>>,
  Check<Equal<Parameters<typeof updateComparativaContrato>[1], Comparativa['estado_contrato']>>,
  Check<Equal<Parameters<typeof updateComparativaCobro>[1], 'Cobrado'>>,
  Check<Equal<Extract<Bloqueo, { locked: true }>['reason'], 'unknown' | 'contract' | 'elapsed'>>,
  Check<Equal<Extract<Bloqueo, { locked: true }>['remainingMs'], 0>>,
  Check<Equal<Extract<Bloqueo, { locked: false }>['reason'], null>>,
  Check<Equal<Extract<Bloqueo, { locked: false }>['remainingMs'], number | null>>,
];
