import type { TarifaGas, TarifaLuz } from './domain/tariffs.ts';

interface DatosPeriodo {
  dias: number;
  alquiler: number;
  iva: number; // IVA o IGIC en porcentaje
  otherConcepts?: number;
}

// Potencias en kW, consumos en kWh y precios de excedentes en €/kWh.
interface DatosLuz extends DatosPeriodo {
  p1Pot: number;
  p2Pot: number;
  p1Cons: number;
  p2Cons: number;
  p3Cons: number;
  impuestoElectrico: number; // Porcentaje
  excedenteCons?: number;
  excedentePrice?: number;
  bonoSocialPct?: number;
  bonoSocialFinanciacion?: number; // €/día
  reactivePenalties?: number;
}

export interface DatosLuz20TD extends DatosLuz {
  p3Pot?: never;
}

export interface DatosLuz30TD extends DatosLuz {
  p3Pot: number;
  p4Pot: number;
  p5Pot: number;
  p6Pot: number;
  p4Cons: number;
  p5Cons: number;
  p6Cons: number;
}

export interface DatosGas extends DatosPeriodo {
  consumo: number;
  impuestoHidrocarburos: number; // €/kWh
}

// El formulario de la factura actual solo aporta precios. Las ofertas proceden de tarifas guardadas.
type PreciosAdicionales = Pick<
  TarifaLuz,
  'potencia_p3' | 'potencia_p4' | 'potencia_p5' | 'potencia_p6' | 'energia_p4' | 'energia_p5' | 'energia_p6'
>;

type PreciosLuz<T extends TarifaLuz['tipo_tarifa']> = Pick<
  TarifaLuz,
  'potencia_p1' | 'potencia_p2' | 'energia_p1' | 'energia_p2' | 'energia_p3'
> &
  Partial<PreciosAdicionales> & { tipo_tarifa?: T; excedente?: TarifaLuz['excedente'] };

type PreciosGas = Pick<TarifaGas, 'termino_fijo' | 'termino_variable'> & Partial<Pick<TarifaGas, 'tipo_tarifa'>>;

interface Importes {
  alquiler: number;
  otherConcepts: number;
  base: number;
  impuestos: number;
  total: number;
}

interface TotalesLuz {
  potenciaTotal: number;
  energiaTotal: number;
}

interface ImportesLuz extends Importes, TotalesLuz {
  excedenteDiscount: number;
  bonoSocialDiscount: number;
  iee: number;
  bonoSocial: number;
  reactivePenalties: number;
}

interface Terminos20TD extends TotalesLuz {
  potenciaP1: number;
  potenciaP2: number;
  energiaP1: number;
  energiaP2: number;
  energiaP3: number;
}

interface Terminos30TD extends Terminos20TD {
  potenciaP3: number;
  potenciaP4: number;
  potenciaP5: number;
  potenciaP6: number;
  energiaP4: number;
  energiaP5: number;
  energiaP6: number;
}

interface ImportesGas extends Importes {
  fijo: number;
  variable: number;
  hidrocarburos: number;
}

export type FacturaLuz20TD = { period: Terminos20TD & ImportesLuz; annual: ImportesLuz };
export type FacturaLuz30TD = { period: Terminos30TD & ImportesLuz; annual: ImportesLuz };
export type FacturaGas = { period: ImportesGas; annual: ImportesGas };

const BONO_SOCIAL_DAILY_RATE = 0.038455; // Cargo regulado diario aproximado en España (€/día)

/** Acepta coma o punto y conserva entre 2 y 20 decimales, hasta 10 por defecto. */
export function formatPriceDecimals(val: number | string | null | undefined, maxDecimals = 10): string {
  if (val === null || val === undefined) return '0.00';
  const normalized = typeof val === 'string' ? val.trim().replace(',', '.') : val;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return '0.00';

  const safeMax = Number.isFinite(maxDecimals) ? maxDecimals : 10;
  const effectiveMax = Math.max(2, Math.min(20, Math.floor(safeMax)));
  const fixed = num.toFixed(effectiveMax);
  const trimmed = fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '.00');
  const result = /\.\d$/.test(trimmed) ? trimmed + '0' : trimmed;
  return result === '-0.00' ? '0.00' : result;
}

type Calculo20TD = [input: DatosLuz20TD, tariff: PreciosLuz<'2.0TD'>];
type Calculo30TD = [input: DatosLuz30TD, tariff: PreciosLuz<'3.0TD'>];

// Sin peaje explícito, la presencia de P3 identifica 3.0TD incluso si su potencia es cero.
function usesSixPeriods(args: Calculo20TD | Calculo30TD): args is Calculo30TD {
  const [input, tariff] = args;
  return tariff && (tariff.tipo_tarifa === '3.0TD' || input.p3Pot !== undefined);
}

export function calculateLightBill(...args: Calculo20TD): FacturaLuz20TD;
export function calculateLightBill(...args: Calculo30TD): FacturaLuz30TD;
export function calculateLightBill(...args: Calculo20TD | Calculo30TD): FacturaLuz20TD | FacturaLuz30TD {
  if (usesSixPeriods(args)) {
    return calculateLightBill30TD(...args);
  }

  const [input, tariff] = args;

  const { dias, p1Pot, p2Pot, p1Cons, p2Cons, p3Cons } = input;

  // 1. Término de Potencia (€) = Potencia (kW) * Precio (€/kW/año) * (días / 365)
  const costPotP1 = p1Pot * tariff.potencia_p1 * (dias / 365);
  const costPotP2 = p2Pot * tariff.potencia_p2 * (dias / 365);
  const totalPot = costPotP1 + costPotP2;

  // 2. Término de Energía (€) = Consumo (kWh) * Precio (€/kWh)
  const costEneP1 = p1Cons * tariff.energia_p1;
  const costEneP2 = p2Cons * tariff.energia_p2;
  const costEneP3 = p3Cons * tariff.energia_p3;
  const totalEne = costEneP1 + costEneP2 + costEneP3;

  return calculateLightTotals(input, tariff, {
    potenciaP1: costPotP1,
    potenciaP2: costPotP2,
    potenciaTotal: totalPot,
    energiaP1: costEneP1,
    energiaP2: costEneP2,
    energiaP3: costEneP3,
    energiaTotal: totalEne,
  });
}

export function calculateGasBill(input: DatosGas, tariff: PreciosGas): FacturaGas {
  const { dias, consumo, alquiler, impuestoHidrocarburos, iva } = input;

  // 1. Término Fijo (€) = Término Fijo Mensual * (días * 12 / 365)
  const fixedTermCost = tariff.termino_fijo * ((dias * 12) / 365);

  // 2. Término Variable (€) = Consumo (kWh) * Precio Variable (€/kWh)
  const variableTermCost = consumo * tariff.termino_variable;

  // 3. Impuesto de Hidrocarburos
  const taxHidrocarburos = consumo * impuestoHidrocarburos;

  // 4. Conceptos Opcionales (Mantenimiento, etc.)
  const otherConcepts = input.otherConcepts || 0;

  // 5. Base Imponible
  const baseImponible = fixedTermCost + variableTermCost + taxHidrocarburos + alquiler + otherConcepts;

  // 6. IVA / IGIC
  const taxCost = baseImponible * (iva / 100);

  // 7. Total Factura
  const totalBill = baseImponible + taxCost;

  // Proyección Anual
  const scale = 365 / dias;

  return {
    period: {
      fijo: fixedTermCost,
      variable: variableTermCost,
      hidrocarburos: taxHidrocarburos,
      alquiler: alquiler,
      otherConcepts: otherConcepts,
      base: baseImponible,
      impuestos: taxCost,
      total: totalBill,
    },
    annual: {
      fijo: fixedTermCost * scale,
      variable: variableTermCost * scale,
      hidrocarburos: taxHidrocarburos * scale,
      alquiler: alquiler * scale,
      otherConcepts: otherConcepts * scale,
      base: baseImponible * scale,
      impuestos: taxCost * scale,
      total: totalBill * scale,
    },
  };
}

export function calculateLightBill30TD(input: DatosLuz30TD, tariff: PreciosLuz<'3.0TD'>): FacturaLuz30TD {
  const { dias, p1Pot, p2Pot, p3Pot, p4Pot, p5Pot, p6Pot, p1Cons, p2Cons, p3Cons, p4Cons, p5Cons, p6Cons } = input;

  // 1. Término de Potencia (€) = Potencia (kW) * Precio (€/kW/año) * (días / 365)
  const costPotP1 = p1Pot * (tariff.potencia_p1 || 0) * (dias / 365);
  const costPotP2 = p2Pot * (tariff.potencia_p2 || 0) * (dias / 365);
  const costPotP3 = p3Pot * (tariff.potencia_p3 || 0) * (dias / 365);
  const costPotP4 = p4Pot * (tariff.potencia_p4 || 0) * (dias / 365);
  const costPotP5 = p5Pot * (tariff.potencia_p5 || 0) * (dias / 365);
  const costPotP6 = p6Pot * (tariff.potencia_p6 || 0) * (dias / 365);
  const totalPot = costPotP1 + costPotP2 + costPotP3 + costPotP4 + costPotP5 + costPotP6;

  // 2. Término de Energía (€) = Consumo (kWh) * Precio (€/kWh)
  const costEneP1 = p1Cons * (tariff.energia_p1 || 0);
  const costEneP2 = p2Cons * (tariff.energia_p2 || 0);
  const costEneP3 = p3Cons * (tariff.energia_p3 || 0);
  const costEneP4 = p4Cons * (tariff.energia_p4 || 0);
  const costEneP5 = p5Cons * (tariff.energia_p5 || 0);
  const costEneP6 = p6Cons * (tariff.energia_p6 || 0);
  const totalEne = costEneP1 + costEneP2 + costEneP3 + costEneP4 + costEneP5 + costEneP6;

  return calculateLightTotals(input, tariff, {
    potenciaP1: costPotP1,
    potenciaP2: costPotP2,
    potenciaP3: costPotP3,
    potenciaP4: costPotP4,
    potenciaP5: costPotP5,
    potenciaP6: costPotP6,
    potenciaTotal: totalPot,
    energiaP1: costEneP1,
    energiaP2: costEneP2,
    energiaP3: costEneP3,
    energiaP4: costEneP4,
    energiaP5: costEneP5,
    energiaP6: costEneP6,
    energiaTotal: totalEne,
  });
}

// Ambos peajes aplican los mismos descuentos e impuestos después de sumar sus periodos.
function calculateLightTotals<T extends Terminos20TD>(
  input: DatosLuz,
  tariff: PreciosLuz<TarifaLuz['tipo_tarifa']>,
  terms: T,
) {
  const { dias, alquiler, impuestoElectrico, iva } = input;
  const { potenciaTotal: totalPot, energiaTotal: totalEne } = terms;

  // Excedentes
  const excedenteCons = input.excedenteCons || 0;
  const activeExcedentePrice =
    tariff && tariff.excedente !== undefined ? tariff.excedente || 0 : input.excedentePrice || 0;
  const excedenteDiscount = excedenteCons * activeExcedentePrice;
  const energiaTermAfterSurplus = Math.max(0, totalEne - excedenteDiscount);
  const actualExcedenteDiscount = totalEne - energiaTermAfterSurplus;

  // Bono Social
  const bonoSocialPct = input.bonoSocialPct || 0;
  const baseTerminos = totalPot + energiaTermAfterSurplus;
  const bonoSocialDiscountAmount = baseTerminos * (bonoSocialPct / 100);
  const baseTerminosDescontados = baseTerminos - bonoSocialDiscountAmount;

  // 3. Impuesto sobre la Electricidad (IEE)
  const ieeBase = baseTerminosDescontados;
  const ieeCost = ieeBase * (impuestoElectrico / 100);

  // 4. Bono Social (cargo diario)
  const dailyRate = input.bonoSocialFinanciacion !== undefined ? input.bonoSocialFinanciacion : BONO_SOCIAL_DAILY_RATE;
  const bonoSocialCost = dailyRate * dias;

  // 5. Conceptos Opcionales (Mantenimiento, Reactiva, etc.)
  const otherConcepts = input.otherConcepts || 0;
  const reactivePenalties = input.reactivePenalties || 0;

  // 6. Base Imponible
  const baseImponible = ieeBase + ieeCost + alquiler + bonoSocialCost + otherConcepts + reactivePenalties;

  // 7. IVA/IGIC
  const taxCost = baseImponible * (iva / 100);

  // 8. Total Factura
  const totalBill = baseImponible + taxCost;

  // Proyección anual con los importes sin redondear.
  const scale = 365 / dias;

  return {
    period: {
      ...terms,
      excedenteDiscount: actualExcedenteDiscount,
      bonoSocialDiscount: bonoSocialDiscountAmount,
      iee: ieeCost,
      bonoSocial: bonoSocialCost,
      alquiler: alquiler,
      otherConcepts: otherConcepts,
      reactivePenalties: reactivePenalties,
      base: baseImponible,
      impuestos: taxCost,
      total: totalBill,
    },
    annual: {
      potenciaTotal: totalPot * scale,
      energiaTotal: totalEne * scale,
      excedenteDiscount: actualExcedenteDiscount * scale,
      bonoSocialDiscount: bonoSocialDiscountAmount * scale,
      iee: ieeCost * scale,
      bonoSocial: bonoSocialCost * scale,
      alquiler: alquiler * scale,
      otherConcepts: otherConcepts * scale,
      reactivePenalties: reactivePenalties * scale,
      base: baseImponible * scale,
      impuestos: taxCost * scale,
      total: totalBill * scale,
    },
  };
}
