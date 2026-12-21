import { z } from '../validation.ts';

const unit = z.enum(['kWh', 'kW']);
export type TierUnit = z.infer<typeof unit>;

// El formulario entrega texto y las tarifas guardadas pueden contener números.
// La conversión explícita excluye cadenas vacías, booleanos y notación hexadecimal.
const decimal = z.pipe(
  z.string().check(z.trim(), z.regex(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/)),
  z.transform(Number),
);
const amount = z.pipe(z.union([z.number(), decimal]), z.number().check(z.nonnegative()));
const common = { comision: amount, unidad: z.optional(unit) };

// Las primeras versiones solo guardaban «hasta» y la comisión. Las extensiones
// de otras versiones se conservan al editar, sin aceptar límites contradictorios.
const tierSchema = z.union([
  z.looseObject({
    ...common,
    tipo: z._default(z.literal('hasta'), 'hasta'),
    hasta: amount,
    desde: z.optional(z.undefined()),
  }),
  z.looseObject({ ...common, tipo: z.literal('desde'), desde: amount, hasta: z.optional(z.undefined()) }),
  z.looseObject({ ...common, tipo: z.literal('rango'), desde: amount, hasta: amount }),
]);
export type Tramo = z.infer<typeof tierSchema>;

export function tier(value: unknown): Tramo {
  const result = tierSchema.safeParse(value);
  if (!result.success) throw new Error('Revisa el tipo, la unidad, los límites y el importe del tramo de comisión.');
  const entry = result.data;
  if (entry.tipo === 'rango' && entry.desde > entry.hasta)
    throw new Error('El límite inferior del tramo de comisión supera el superior.');
  return entry;
}

export function tiersFromJson(source: string | null, expectedUnit?: TierUnit): Tramo[] {
  if (source === null || source === '') return [];
  let values: unknown;
  try {
    values = JSON.parse(source);
  } catch {
    // El error de JSON.parse puede incluir un fragmento del contenido original.
    throw new Error('No se pudieron leer los tramos de comisión.');
  }
  if (!Array.isArray(values)) throw new Error('Formato de comisión desconocido.');
  return values.map(value => {
    const entry = tier(value);
    if (expectedUnit && entry.unidad && entry.unidad !== expectedUnit)
      throw new Error('La unidad del tramo de comisión debe ser ' + expectedUnit + '.');
    return entry;
  });
}

export const minimum = (t: Tramo) => (t.tipo === 'hasta' ? 0 : t.desde);
