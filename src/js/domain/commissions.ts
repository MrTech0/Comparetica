// Las primeras versiones solo guardaban «hasta» y la comisión, sin tipo ni unidad.
export type Tramo = { comision: number } & (
  | { tipo: 'hasta'; hasta: number }
  | { tipo: 'desde'; desde: number }
  | { tipo: 'rango'; desde: number; hasta: number }
);

function amount(value: unknown) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('Revisa los importes de los tramos de comisión.');
  return value;
}

export function tier(value: unknown): Tramo {
  if (!value || typeof value !== 'object' || !('comision' in value)) throw new Error('Faltan datos de la comisión.');
  const tipo = 'tipo' in value ? value.tipo : null;
  const comision = amount(value.comision);
  if ((!tipo || tipo === 'hasta') && 'hasta' in value) return { tipo: 'hasta', hasta: amount(value.hasta), comision };
  if (tipo === 'desde' && 'desde' in value) return { tipo, desde: amount(value.desde), comision };
  if (tipo === 'rango' && 'desde' in value && 'hasta' in value) {
    const desde = amount(value.desde),
      hasta = amount(value.hasta);
    if (desde > hasta) throw new Error('El límite inferior del tramo supera el superior.');
    return { tipo, desde, hasta, comision };
  }
  throw new Error('Tramo de comisión incompleto.');
}

export function tiersFromJson(source: string | null): Tramo[] {
  if (!source) return [];
  const values: unknown = JSON.parse(source);
  if (!Array.isArray(values)) throw new Error('Formato de comisión desconocido.');
  return values.map(tier);
}

export const minimum = (t: Tramo) => (t.tipo === 'hasta' ? 0 : t.desde);
