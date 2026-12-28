import { z } from '../validation.ts';

export class ParameterError extends Error {}

export function decimalDays(text: string) {
  return /^\d+$/.test(text) ? Number(text) : null;
}

const days180 = z.int().check(z.minimum(1), z.maximum(180));
const days365 = z.int().check(z.minimum(1), z.maximum(365));

export function validRetention(days: unknown) {
  return z.validate(days365, days);
}

const renewalThresholds = z
  .object({
    critical: days180,
    warning: days365,
    radar: days365,
  })
  .check(z.refine(({ critical, warning, radar }) => critical <= warning && warning <= radar));

export type Thresholds = z.infer<typeof renewalThresholds>;
export const defaultThresholds: Thresholds = { critical: 30, warning: 60, radar: 90 };
export const defaultInactivity = { mesesNuevo: 3, diasVencimiento: 30 };

export function parseThresholds(data: unknown) {
  return renewalThresholds.safeParse(data).data ?? null;
}

const months = z.int().check(z.minimum(1), z.maximum(24));
const inactivity = z.object({
  mesesNuevo: z.optional(months),
  diasVencimiento: z.optional(days180),
  cliente_inactivo_meses_nuevo: z.optional(months),
  cliente_inactivo_dias_vencimiento: z.optional(days180),
});
export type InactivityInput = z.infer<typeof inactivity>;

export function parseInactivity(data: unknown) {
  if (!z.validate(inactivity, data)) return null;
  const { cliente_inactivo_meses_nuevo: oldMonths, cliente_inactivo_dias_vencimiento: oldDays } = data;
  const mesesNuevo = data.mesesNuevo ?? oldMonths;
  const diasVencimiento = data.diasVencimiento ?? oldDays;
  // No elegir entre dos plazos distintos cuando de ello puede depender un borrado.
  if (mesesNuevo === undefined || diasVencimiento === undefined) return null;
  if (oldMonths !== undefined && oldMonths !== mesesNuevo) return null;
  if (oldDays !== undefined && oldDays !== diasVencimiento) return null;
  return {
    mesesNuevo,
    diasVencimiento,
    cliente_inactivo_meses_nuevo: mesesNuevo,
    cliente_inactivo_dias_vencimiento: diasVencimiento,
  };
}
