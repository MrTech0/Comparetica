import { comparisonOwner } from './comparison_owner.ts';
import { hasSafeguard } from './comparison_retention.ts';

// La caducidad de un plazo de conservación nunca concede acceso comercial.
// NULL sin marcas corresponde a fichas anteriores a la columna de estado.
export function ordinaryClient(alias: 'c' | 'cli' | 'clientes') {
  return `(COALESCE(${alias}.estado,'activo') IN ('activo','inactivo')
    AND ${alias}.bloqueado_en IS NULL AND ${alias}.bloqueado_hasta IS NULL)`;
}

export const activeClient = `(${ordinaryClient('c')} AND COALESCE(c.estado,'activo')='activo')`;
export const accessibleOwners = `SELECT id FROM clientes WHERE ${ordinaryClient('clientes')}`;
export const ordinaryComparison = `(NOT ${hasSafeguard} AND EXISTS (SELECT 1 FROM clientes WHERE clientes.id = ${comparisonOwner} AND ${ordinaryClient('clientes')}))`;

export function requireClientChange<T extends { rowsAffected: number }>(result: T) {
  if (!result.rowsAffected) throw new Error('La ficha ya no está disponible para esta operación.');
  return result;
}
