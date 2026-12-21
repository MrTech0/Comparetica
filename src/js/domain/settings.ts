import { z } from '../validation.ts';

export const renewalThresholds = z
  .object({
    critical: z.int().min(1).max(180),
    warning: z.int().min(1).max(365),
    radar: z.int().min(1).max(365),
  })
  .refine(({ critical, warning, radar }) => critical <= warning && warning <= radar);

export type Thresholds = z.infer<typeof renewalThresholds>;
export const defaultThresholds: Thresholds = { critical: 30, warning: 60, radar: 90 };
export const defaultInactivity = { mesesNuevo: 3, diasVencimiento: 30 };

const months = z.int().min(1).max(24);
const days = z.int().min(1).max(180);
const inactivity = z.object({
  mesesNuevo: months.optional(),
  diasVencimiento: days.optional(),
  cliente_inactivo_meses_nuevo: months.optional(),
  cliente_inactivo_dias_vencimiento: days.optional(),
});
export type InactivityInput = z.infer<typeof inactivity>;

export function parseInactivity(data: unknown) {
  if (!inactivity.validate(data)) return null;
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
