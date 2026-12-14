import { getDb } from './connection.ts';
/** @import { TarifaGas, TarifaLuz } from '../domain/tariffs.ts' */

// --- Tarifas de Luz ---

/**
 * Obtiene la lista de tarifas de luz de una comercializadora específica o todas.
 * @param {number|null} [comercializadoraId=null] - ID de la comercializadora a filtrar (opcional).
 * @returns {Promise<TarifaLuz[]>} Lista de tarifas de luz.
 */
export async function getTarifasLuz(comercializadoraId = null) {
  const db = await getDb();
  if (comercializadoraId) {
    return await db.select(
      'SELECT t.*, c.nombre as comercializadora_nombre FROM tarifas_luz t JOIN comercializadoras c ON t.comercializadora_id = c.id WHERE t.comercializadora_id = $1 ORDER BY t.nombre ASC;',
      [comercializadoraId],
    );
  }
  return await db.select(
    'SELECT t.*, c.nombre as comercializadora_nombre FROM tarifas_luz t JOIN comercializadoras c ON t.comercializadora_id = c.id ORDER BY c.nombre ASC, t.nombre ASC;',
  );
}

/**
 * Registra una nueva tarifa de luz con sus 6 periodos correspondientes.
 * @param {number} comercializadoraId - ID de la comercializadora asociada.
 * @param {string} nombre - Nombre descriptivo de la tarifa.
 * @param {TarifaLuz['tipo_tarifa']} tipoTarifa - Tipo de tarifa de luz.
 * @param {number} potenciaP1 - Precio potencia P1 (€/kW/año).
 * @param {number} potenciaP2 - Precio potencia P2 (€/kW/año).
 * @param {number} potenciaP3 - Precio potencia P3 (€/kW/año).
 * @param {number} potenciaP4 - Precio potencia P4 (€/kW/año).
 * @param {number} potenciaP5 - Precio potencia P5 (€/kW/año).
 * @param {number} potenciaP6 - Precio potencia P6 (€/kW/año).
 * @param {number} energiaP1 - Precio energía P1 (€/kWh).
 * @param {number} energiaP2 - Precio energía P2 (€/kWh).
 * @param {number} energiaP3 - Precio energía P3 (€/kWh).
 * @param {number} energiaP4 - Precio energía P4 (€/kWh).
 * @param {number} energiaP5 - Precio energía P5 (€/kWh).
 * @param {number} energiaP6 - Precio energía P6 (€/kWh).
 * @param {number} excedente - Precio compensación excedente (€/kWh).
 * @param {string} comisionTramosConsumo - Cadena JSON con tramos de comisión según consumo.
 * @param {string} comisionTramosPotencia - Cadena JSON con tramos de comisión según potencia.
 * @param {string} notas - Comentarios o notas aclaratorias.
 * @returns {Promise<Object>} Resultado de la inserción.
 */
export async function addTarifaLuz(
  comercializadoraId,
  nombre,
  tipoTarifa,
  potenciaP1,
  potenciaP2,
  potenciaP3,
  potenciaP4,
  potenciaP5,
  potenciaP6,
  energiaP1,
  energiaP2,
  energiaP3,
  energiaP4,
  energiaP5,
  energiaP6,
  excedente,
  comisionTramosConsumo,
  comisionTramosPotencia,
  notas,
) {
  const db = await getDb();
  return await db.execute(
    `INSERT INTO tarifas_luz (
      comercializadora_id, nombre, tipo_tarifa,
      potencia_p1, potencia_p2, potencia_p3, potencia_p4, potencia_p5, potencia_p6,
      energia_p1, energia_p2, energia_p3, energia_p4, energia_p5, energia_p6,
      excedente, comision_tramos_consumo, comision_tramos_potencia, notas
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19);`,
    [
      comercializadoraId,
      nombre,
      tipoTarifa,
      potenciaP1,
      potenciaP2,
      potenciaP3,
      potenciaP4,
      potenciaP5,
      potenciaP6,
      energiaP1,
      energiaP2,
      energiaP3,
      energiaP4,
      energiaP5,
      energiaP6,
      excedente,
      comisionTramosConsumo,
      comisionTramosPotencia,
      notas,
    ],
  );
}

/**
 * Actualiza una tarifa de luz existente.
 * @param {number} id - ID de la tarifa a modificar.
 * @param {string} nombre - Nombre descriptivo de la tarifa.
 * @param {TarifaLuz['tipo_tarifa']} tipoTarifa - Tipo de tarifa de luz.
 * @param {number} potenciaP1 - Precio potencia P1 (€/kW/año).
 * @param {number} potenciaP2 - Precio potencia P2 (€/kW/año).
 * @param {number} potenciaP3 - Precio potencia P3 (€/kW/año).
 * @param {number} potenciaP4 - Precio potencia P4 (€/kW/año).
 * @param {number} potenciaP5 - Precio potencia P5 (€/kW/año).
 * @param {number} potenciaP6 - Precio potencia P6 (€/kW/año).
 * @param {number} energiaP1 - Precio energía P1 (€/kWh).
 * @param {number} energiaP2 - Precio energía P2 (€/kWh).
 * @param {number} energiaP3 - Precio energía P3 (€/kWh).
 * @param {number} energiaP4 - Precio energía P4 (€/kWh).
 * @param {number} energiaP5 - Precio energía P5 (€/kWh).
 * @param {number} energiaP6 - Precio energía P6 (€/kWh).
 * @param {number} excedente - Precio compensación excedente (€/kWh).
 * @param {string} comisionTramosConsumo - Cadena JSON con tramos de comisión según consumo.
 * @param {string} comisionTramosPotencia - Cadena JSON con tramos de comisión según potencia.
 * @param {string} notas - Comentarios o notas.
 * @returns {Promise<Object>} Resultado de la actualización.
 */
export async function updateTarifaLuz(
  id,
  nombre,
  tipoTarifa,
  potenciaP1,
  potenciaP2,
  potenciaP3,
  potenciaP4,
  potenciaP5,
  potenciaP6,
  energiaP1,
  energiaP2,
  energiaP3,
  energiaP4,
  energiaP5,
  energiaP6,
  excedente,
  comisionTramosConsumo,
  comisionTramosPotencia,
  notas,
) {
  const db = await getDb();
  return await db.execute(
    `UPDATE tarifas_luz SET
      nombre = $1, tipo_tarifa = $2,
      potencia_p1 = $3, potencia_p2 = $4, potencia_p3 = $5, potencia_p4 = $6, potencia_p5 = $7, potencia_p6 = $8,
      energia_p1 = $9, energia_p2 = $10, energia_p3 = $11, energia_p4 = $12, energia_p5 = $13, energia_p6 = $14,
      excedente = $15, comision_tramos_consumo = $16, comision_tramos_potencia = $17, notas = $18
     WHERE id = $19;`,
    [
      nombre,
      tipoTarifa,
      potenciaP1,
      potenciaP2,
      potenciaP3,
      potenciaP4,
      potenciaP5,
      potenciaP6,
      energiaP1,
      energiaP2,
      energiaP3,
      energiaP4,
      energiaP5,
      energiaP6,
      excedente,
      comisionTramosConsumo,
      comisionTramosPotencia,
      notas,
      id,
    ],
  );
}

/**
 * Elimina una tarifa de luz por su ID.
 * @param {number} id - ID de la tarifa a eliminar.
 * @returns {Promise<Object>} Resultado de la eliminación.
 */
export async function deleteTarifaLuz(id) {
  const db = await getDb();
  return await db.execute('DELETE FROM tarifas_luz WHERE id = $1;', [id]);
}

// --- Tarifas de Gas ---

/**
 * Obtiene la lista de tarifas de gas de una comercializadora o todas.
 * @param {number|null} [comercializadoraId=null] - ID de la comercializadora a filtrar (opcional).
 * @returns {Promise<TarifaGas[]>} Lista de tarifas de gas.
 */
export async function getTarifasGas(comercializadoraId = null) {
  const db = await getDb();
  if (comercializadoraId) {
    return await db.select(
      'SELECT t.*, c.nombre as comercializadora_nombre FROM tarifas_gas t JOIN comercializadoras c ON t.comercializadora_id = c.id WHERE t.comercializadora_id = $1 ORDER BY t.nombre ASC;',
      [comercializadoraId],
    );
  }
  return await db.select(
    'SELECT t.*, c.nombre as comercializadora_nombre FROM tarifas_gas t JOIN comercializadoras c ON t.comercializadora_id = c.id ORDER BY c.nombre ASC, t.nombre ASC;',
  );
}

/**
 * Registra una nueva tarifa de gas (RL.1 a RL.6).
 * @param {number} comercializadoraId - ID de la comercializadora asociada.
 * @param {string} nombre - Nombre de la tarifa.
 * @param {TarifaGas['tipo_tarifa']} tipoTarifa - Peaje de gas.
 * @param {number} terminoFijo - Término fijo mensual (€/mes).
 * @param {number} terminoVariable - Término variable (€/kWh).
 * @param {string} comisionTramosConsumo - Cadena JSON con los tramos de comisión.
 * @param {string} notas - Notas o aclaraciones.
 * @returns {Promise<Object>} Resultado de la inserción.
 */
export async function addTarifaGas(
  comercializadoraId,
  nombre,
  tipoTarifa,
  terminoFijo,
  terminoVariable,
  comisionTramosConsumo,
  notas,
) {
  const db = await getDb();
  return await db.execute(
    `INSERT INTO tarifas_gas (comercializadora_id, nombre, tipo_tarifa, termino_fijo, termino_variable, comision_tramos_consumo, notas)
     VALUES ($1, $2, $3, $4, $5, $6, $7);`,
    [comercializadoraId, nombre, tipoTarifa, terminoFijo, terminoVariable, comisionTramosConsumo, notas],
  );
}

/**
 * Actualiza una tarifa de gas existente.
 * @param {number} id - ID de la tarifa a actualizar.
 * @param {string} nombre - Nombre de la tarifa.
 * @param {TarifaGas['tipo_tarifa']} tipoTarifa - Peaje de gas.
 * @param {number} terminoFijo - Término fijo mensual (€/mes).
 * @param {number} terminoVariable - Término variable (€/kWh).
 * @param {number} comision - Comisión base (€).
 * @param {string} comisionTramos - Cadena JSON con los tramos.
 * @param {string} notas - Notas.
 * @returns {Promise<Object>} Resultado de la actualización.
 */
export async function updateTarifaGas(
  id,
  nombre,
  tipoTarifa,
  terminoFijo,
  terminoVariable,
  comisionTramosConsumo,
  notas,
) {
  const db = await getDb();
  return await db.execute(
    `UPDATE tarifas_gas SET nombre = $1, tipo_tarifa = $2, termino_fijo = $3, termino_variable = $4, comision_tramos_consumo = $5, notas = $6
     WHERE id = $7;`,
    [nombre, tipoTarifa, terminoFijo, terminoVariable, comisionTramosConsumo, notas, id],
  );
}

/**
 * Elimina una tarifa de gas por su ID.
 * @param {number} id - ID de la tarifa a eliminar.
 * @returns {Promise<Object>} Resultado de la eliminación.
 */
export async function deleteTarifaGas(id) {
  const db = await getDb();
  return await db.execute('DELETE FROM tarifas_gas WHERE id = $1;', [id]);
}
