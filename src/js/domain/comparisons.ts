import type { DatosGas, DatosLuz30TD, FacturaGas, FacturaLuz30TD } from '../calculator.ts';
import type { Branding, CostDetail, TariffSnapshot } from '../pdf/model.ts';

// Las facturas anteriores pueden guardar importes del periodo sin precios unitarios.
type StoredBill = CostDetail & { period?: Partial<FacturaLuz30TD['period'] & FacturaGas['period']> };
type StoredInput = Partial<DatosLuz30TD & DatosGas> & {
  tariffType?: string;
  hasExcedente?: boolean;
  fixedPrice?: number;
  variablePrice?: number;
} & Partial<Record<`p${1 | 2 | 3 | 4 | 5 | 6}${'Ene' | 'Pot'}Price`, number>>;
export interface SavedComparison {
  clientId?: number;
  companySnapshot?: Branding | null;
  proposedTariffSnapshot?: TariffSnapshot | null;
  lightInput?: StoredInput | null;
  gasInput?: StoredInput | null;
  currentLightCost?: number;
  currentGasCost?: number;
  currentLightCostDetail?: StoredBill | null;
  currentGasCostDetail?: StoredBill | null;
  proposedCostDetail?: CostDetail | null;
}

export function readComparison(raw: unknown): SavedComparison {
  const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Los datos de la comparativa no son válidos.');
  return value as SavedComparison;
}
