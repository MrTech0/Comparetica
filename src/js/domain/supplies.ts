import { isValidSpanishCups, normalizeCups } from '../utils/validators.ts';

export type TipoEnergia = 'LUZ' | 'GAS';

// La columna de SQLite admite nulos y texto libre. Una fila leída aún no es un punto seleccionable.
export interface RegistroSuministro {
  id: number;
  cliente_id: number;
  cups: string;
  direccion_alias: string | null;
  tipo_energia: string | null;
  notas: string | null;
  creado_en: string | null;
}

export interface PuntoSuministro extends RegistroSuministro {
  tipo_energia: TipoEnergia;
}

export interface EntradaSuministro {
  cups: string;
  tipoEnergia: TipoEnergia;
  direccionAlias: string;
  notas?: string;
}

export function isSupplyEnergy(value: unknown): value is TipoEnergia {
  return value === 'LUZ' || value === 'GAS';
}

function normalizeEnergy(value: unknown): TipoEnergia | null {
  const energy = typeof value === 'string' ? value.trim().toUpperCase() : null;
  return isSupplyEnergy(energy) ? energy : null;
}

export function renewalEnergy(value: unknown): 'Luz' | 'Gas' | null {
  const energy = normalizeEnergy(value);
  return energy === 'GAS' ? 'Gas' : energy === 'LUZ' ? 'Luz' : null;
}

export function normalizeSupplyPoints(rows: readonly RegistroSuministro[]): PuntoSuministro[] {
  const points: PuntoSuministro[] = [];
  for (const row of rows) {
    const cups = normalizeCups(row.cups);
    const energy = normalizeEnergy(row.tipo_energia);
    if (cups && energy) points.push({ ...row, cups, tipo_energia: energy });
  }
  return points;
}

export function hasRegisteredSupply(rows: readonly RegistroSuministro[], cups: string, energy: string): boolean {
  const code = normalizeCups(cups);
  const type = normalizeEnergy(energy);
  if (!code || !type) return false;
  return rows.some(row => normalizeCups(row.cups) === code && normalizeEnergy(row.tipo_energia) === type);
}

export function getClientSupplyError(points: readonly EntradaSuministro[]): string | null {
  if (points.length === 0) return 'Error: Debes indicar al menos un código CUPS obligatorio para el cliente.';
  const seen = new Set<string>();
  for (const point of points) {
    if (!isValidSpanishCups(point.cups)) {
      return `Error: El código CUPS "${point.cups}" no es válido. Debe comenzar por ES y contener 20 o 22 caracteres.`;
    }
    const code = normalizeCups(point.cups);
    if (seen.has(code)) return 'El CUPS ' + code + ' está repetido en esta ficha.';
    seen.add(code);
    if (!isSupplyEnergy(point.tipoEnergia)) return 'Error: Cada punto de suministro debe ser de luz o gas.';
  }
  return null;
}
