// Solo se compila con pnpm typecheck. Las firmas se toman de las consultas que usan las vistas.
import type {
  addTarifaGas,
  addTarifaLuz,
  getClientes,
  getClientesPaginated,
  getPuntosSuministroByCliente,
  getTarifasGas,
  getTarifasLuz,
  searchClientes,
  syncPuntosSuministroCliente,
  updateTarifaGas,
  updateTarifaLuz,
} from '../../src/js/db.js';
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
  Check<Equal<keyof Resultado, 'id' | 'nombre_empresa' | 'cif' | 'cups' | 'estado'>>,
  Check<Equal<Registro['tipo_energia'], string | null>>,
  Check<Equal<Punto['tipo_energia'], 'LUZ' | 'GAS'>>,
  Check<Equal<Entrada['tipoEnergia'], Punto['tipo_energia']>>,
  Check<Equal<Luz['tipo_tarifa'], '2.0TD' | '3.0TD'>>,
  Check<Equal<Gas['tipo_tarifa'], 'RL.1' | 'RL.2' | 'RL.3' | 'RL.4' | 'RL.5' | 'RL.6'>>,
  Check<Equal<Parameters<typeof addTarifaLuz>[2], Luz['tipo_tarifa']>>,
  Check<Equal<Parameters<typeof addTarifaGas>[2], Gas['tipo_tarifa']>>,
  Check<Equal<Parameters<typeof updateTarifaLuz>[2], Luz['tipo_tarifa']>>,
  Check<Equal<Parameters<typeof updateTarifaGas>[2], Gas['tipo_tarifa']>>,
  Check<Equal<Extract<keyof Luz, 'termino_fijo' | 'termino_variable'>, never>>,
  Check<Equal<Extract<keyof Gas, 'potencia_p1' | 'energia_p1'>, never>>,
];
