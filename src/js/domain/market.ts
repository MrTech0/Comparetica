import { z } from '../validation.ts';

// Cada indicador se valida por separado. Un fallo del mercado mayorista no impide mostrar el PVPC.
const response = z.object({ included: z.array(z.unknown()) });
const price = z.object({
  value: z.number(),
  datetime: z.iso.datetime({ offset: true, local: true }),
});
export type Price = z.infer<typeof price>;

const indicator = z.object({
  id: z.optional(z.string()),
  type: z.optional(z.string()),
  attributes: z.object({ values: z.array(price).check(z.minLength(1)) }),
});

// El panel representa horas completas para el PVPC. El mercado mayorista también publica cuartos de hora.
const fullHour = /T\d{2}:00(?::00(?:\.0+)?)?(?:Z|[+-]|$)/;

function readSeries(values: Price[], day: string, kind: 'pvpc' | 'spot') {
  const instants = new Set<number>();
  let total = 0;
  for (const { datetime, value } of values) {
    // Comprobar el día que indica REE antes de convertir la hora a la zona del equipo.
    // En octubre las dos 02:00 tienen distinto desplazamiento y son instantes diferentes.
    const time = Date.parse(datetime);
    if (!datetime.startsWith(day + 'T') || !Number.isFinite(time) || instants.has(time)) return null;
    if (kind === 'pvpc' && !fullHour.test(datetime)) return null;
    instants.add(time);
    total += value;
  }
  if (!Number.isFinite(total)) return null;
  return { values, averageMwh: total / values.length };
}

export function readMarketData(raw: unknown, day: string) {
  const parsed = response.safeParse(raw);
  if (!parsed.success) throw new Error('Respuesta de mercado no válida.');

  let pvpc = null;
  let spot = null;
  for (const item of parsed.data.included) {
    const result = indicator.safeParse(item);
    if (!result.success) continue;
    const { id, type, attributes } = result.data;
    const isPvpc = id === '1001' || type === 'PVPC';
    const isSpot = id === '600' || /\bspot\b/i.test(type ?? '');
    // Ignorar indicadores ajenos o con identificador y nombre contradictorios.
    if (isPvpc && !isSpot) pvpc ??= readSeries(attributes.values, day, 'pvpc');
    if (isSpot && !isPvpc) spot ??= readSeries(attributes.values, day, 'spot');
    if (pvpc && spot) break;
  }
  if (!pvpc) throw new Error('No hay precios PVPC válidos.');
  return { pvpc, spot };
}
