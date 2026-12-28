import { getDb } from './connection.ts';
import { tiersFromJson } from '../domain/commissions.ts';
import {
  isLightType,
  isGasType,
  powerKeys,
  energyKeys,
  type TarifaLuz,
  type TarifaGas,
  type EntradaLuz,
  type EntradaGas,
} from '../domain/tariffs.ts';
import type { TauriCommands } from '../tauri_commands.ts';

type Row = TauriCommands['db_select']['result'][number];
const optionalText = (value: Row[string]) => (value == null ? null : String(value));
const optionalPrice = (value: Row[string]) => (value == null ? null : Number(value));

function common(row: Row) {
  const activo: 0 | 1 | null = row.activo == null ? null : row.activo === 1 ? 1 : 0;
  return {
    id: Number(row.id),
    comercializadora_id: Number(row.comercializadora_id),
    comercializadora_nombre: String(row.comercializadora_nombre),
    nombre: String(row.nombre),
    activo,
    creado_en: optionalText(row.creado_en),
    notas: optionalText(row.notas ?? row.notes),
    comision_tramos_consumo: optionalText(row.comision_tramos_consumo),
  };
}

async function list(table: 'tarifas_luz' | 'tarifas_gas', supplier: number | null) {
  const db = await getDb();
  const query = `SELECT t.*,c.nombre AS comercializadora_nombre FROM ${table} t JOIN comercializadoras c ON t.comercializadora_id=c.id`;
  return supplier == null
    ? db.select(query + ' ORDER BY c.nombre,t.nombre;')
    : db.select(query + ' WHERE t.comercializadora_id=$1 ORDER BY t.nombre;', [supplier]);
}

export async function getTarifasLuz(comercializadoraId: number | null = null): Promise<TarifaLuz[]> {
  const rows = await list('tarifas_luz', comercializadoraId);
  return rows.map(row => {
    const tipo_tarifa = row.tipo_tarifa || '2.0TD';
    if (!isLightType(tipo_tarifa)) throw new Error('Tipo de tarifa de luz desconocido.');
    return {
      ...common(row),
      tipo_tarifa,
      potencia_p1: Number(row.potencia_p1),
      potencia_p2: Number(row.potencia_p2),
      potencia_p3: optionalPrice(row.potencia_p3),
      potencia_p4: optionalPrice(row.potencia_p4),
      potencia_p5: optionalPrice(row.potencia_p5),
      potencia_p6: optionalPrice(row.potencia_p6),
      energia_p1: Number(row.energia_p1),
      energia_p2: Number(row.energia_p2),
      energia_p3: Number(row.energia_p3),
      energia_p4: optionalPrice(row.energia_p4),
      energia_p5: optionalPrice(row.energia_p5),
      energia_p6: optionalPrice(row.energia_p6),
      excedente: optionalPrice(row.excedente),
      comision_tramos_potencia: optionalText(row.comision_tramos_potencia),
    };
  });
}

export async function getTarifasGas(comercializadoraId: number | null = null): Promise<TarifaGas[]> {
  const rows = await list('tarifas_gas', comercializadoraId);
  return rows.map(row => {
    const tipo_tarifa = row.tipo_tarifa || 'RL.1';
    if (!isGasType(tipo_tarifa)) throw new Error('Tipo de tarifa de gas desconocido.');
    return {
      ...common(row),
      tipo_tarifa,
      termino_fijo: Number(row.termino_fijo),
      termino_variable: Number(row.termino_variable),
    };
  });
}

// El orden de los valores es común al alta y a la edición. Solo se interpolan columnas fijas de este módulo.
const lightColumns = [
  'comercializadora_id',
  'nombre',
  'tipo_tarifa',
  ...powerKeys,
  ...energyKeys,
  'excedente',
  'comision_tramos_consumo',
  'comision_tramos_potencia',
  'notas',
] as const;
const gasColumns = [
  'comercializadora_id',
  'nombre',
  'tipo_tarifa',
  'termino_fijo',
  'termino_variable',
  'comision_tramos_consumo',
  'notas',
] as const;
async function save<K extends string>(
  table: 'tarifas_luz' | 'tarifas_gas',
  columns: readonly K[],
  data: (EntradaLuz | EntradaGas) & Record<K, number | string | null>,
  id?: number,
) {
  // Comprobar ambos grupos antes de escribir y conservar el JSON original.
  tiersFromJson(data.comision_tramos_consumo, 'kWh');
  if ('comision_tramos_potencia' in data) tiersFromJson(data.comision_tramos_potencia, 'kW');
  const db = await getDb();
  const params = columns.map(key => data[key]);
  if (id == null)
    return db.execute(
      `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')});`,
      params,
    );
  return db.execute(`UPDATE ${table} SET ${columns.map(key => key + '=?').join(',')} WHERE id=?;`, [...params, id]);
}

export const addTarifaLuz = (data: EntradaLuz) => save('tarifas_luz', lightColumns, data);
export const updateTarifaLuz = (id: number, data: EntradaLuz) => save('tarifas_luz', lightColumns, data, id);
export const addTarifaGas = (data: EntradaGas) => save('tarifas_gas', gasColumns, data);
export const updateTarifaGas = (id: number, data: EntradaGas) => save('tarifas_gas', gasColumns, data, id);

export async function deleteTarifaLuz(id: number) {
  const db = await getDb();
  return db.execute('DELETE FROM tarifas_luz WHERE id = $1;', [id]);
}
export async function deleteTarifaGas(id: number) {
  const db = await getDb();
  return db.execute('DELETE FROM tarifas_gas WHERE id = $1;', [id]);
}
