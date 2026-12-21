import { z } from '../validation.ts';
import { isGasType, isLightType, type TarifaGas, type TarifaLuz } from './tariffs.ts';

const amount = z.number().nonnegative();
const lightType = z.custom<TarifaLuz['tipo_tarifa']>(isLightType);
const gasType = z.custom<TarifaGas['tipo_tarifa']>(isGasType);

// En facturas anteriores pueden faltar los precios unitarios o parte del desglose.
// La pantalla que usa la factura comprueba si tiene datos suficientes para su operación.
const commonInput = {
  dias: z.int().positive(),
  alquiler: amount,
  iva: amount,
  otherConcepts: amount,
};

const lightInput = z
  .object({
    ...commonInput,
    tariffType: lightType,
    impuestoElectrico: amount,
    bonoSocialPct: amount,
    bonoSocialFinanciacion: amount,
    reactivePenalties: amount,
    hasExcedente: z.boolean(),
    excedenteCons: amount,
    excedentePrice: amount,
    p1Pot: amount,
    p2Pot: amount,
    p3Pot: amount,
    p4Pot: amount,
    p5Pot: amount,
    p6Pot: amount,
    p1Cons: amount,
    p2Cons: amount,
    p3Cons: amount,
    p4Cons: amount,
    p5Cons: amount,
    p6Cons: amount,
    p1PotPrice: amount,
    p2PotPrice: amount,
    p3PotPrice: amount,
    p4PotPrice: amount,
    p5PotPrice: amount,
    p6PotPrice: amount,
    p1EnePrice: amount,
    p2EnePrice: amount,
    p3EnePrice: amount,
    p4EnePrice: amount,
    p5EnePrice: amount,
    p6EnePrice: amount,
  })
  .partial();

const gasInput = z
  .object({
    ...commonInput,
    tariffType: gasType,
    consumo: amount,
    impuestoHidrocarburos: amount,
    fixedPrice: amount,
    variablePrice: amount,
  })
  .partial();

const totals = {
  alquiler: z.number(),
  otherConcepts: z.number(),
  base: z.number(),
  impuestos: z.number(),
  total: z.number(),
  potenciaTotal: z.number(),
  energiaTotal: z.number(),
  excedenteDiscount: z.number(),
  bonoSocialDiscount: z.number(),
  iee: z.number(),
  bonoSocial: z.number(),
  reactivePenalties: z.number(),
  fijo: z.number(),
  variable: z.number(),
  hidrocarburos: z.number(),
};

const costDetail = z.object({
  annual: z.object(totals).partial().optional(),
  period: z
    .object({
      ...totals,
      potenciaP1: z.number(),
      potenciaP2: z.number(),
      potenciaP3: z.number(),
      potenciaP4: z.number(),
      potenciaP5: z.number(),
      potenciaP6: z.number(),
      energiaP1: z.number(),
      energiaP2: z.number(),
      energiaP3: z.number(),
      energiaP4: z.number(),
      energiaP5: z.number(),
      energiaP6: z.number(),
    })
    .partial()
    .optional(),
});

const tariff = z
  .object({
    id: z.int(),
    comercializadora_id: z.int(),
    comercializadora_nombre: z.string(),
    nombre: z.string(),
    tipo_tarifa: z.union([lightType, gasType]),
    termino_fijo: z.number(),
    termino_variable: z.number(),
    potencia_p1: z.number(),
    potencia_p2: z.number(),
    potencia_p3: z.number().nullable(),
    potencia_p4: z.number().nullable(),
    potencia_p5: z.number().nullable(),
    potencia_p6: z.number().nullable(),
    energia_p1: z.number(),
    energia_p2: z.number(),
    energia_p3: z.number(),
    energia_p4: z.number().nullable(),
    energia_p5: z.number().nullable(),
    energia_p6: z.number().nullable(),
    excedente: z.number().nullable(),
    comision_tramos_consumo: z.string().nullable(),
    comision_tramos_potencia: z.string().nullable(),
    resolvedComision: z.number(),
    notas: z.string().nullable(),
    activo: z.literal([0, 1]).nullable(),
    creado_en: z.string().nullable(),
  })
  .partial();

const company = z
  .object({
    consultora_nombre: z.string(),
    consultora_calle: z.string(),
    consultora_numero: z.string(),
    consultora_cp: z.string(),
    consultora_ciudad: z.string(),
    consultora_provincia: z.string(),
    consultora_email: z.string(),
    consultora_telefono: z.string(),
    consultora_web: z.string(),
    name: z.string(),
    address: z.string(),
    phone: z.string(),
    email: z.string(),
    cif: z.string(),
  })
  .partial();

const comparison = z.object({
  clientId: z.int().positive().optional(),
  companySnapshot: z.object({ config: company.optional(), logo: z.string().nullish() }).nullish(),
  proposedTariffSnapshot: tariff.nullish(),
  lightInput: lightInput.nullish(),
  gasInput: gasInput.nullish(),
  currentLightCost: z.number().optional(),
  currentGasCost: z.number().optional(),
  currentLightCostDetail: costDetail.nullish(),
  currentGasCostDetail: costDetail.nullish(),
  proposedCostDetail: costDetail.nullish(),
});

export type SavedComparison = z.infer<typeof comparison>;

export function tryReadComparison(raw: unknown): SavedComparison | null {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  // validate comprueba el objeto sin reconstruirlo ni descartar campos de otras versiones.
  return comparison.validate(value) ? value : null;
}

export function readComparison(raw: unknown): SavedComparison {
  const data = tryReadComparison(raw);
  if (!data) throw new Error('Los datos de la comparativa no son válidos.');
  return data;
}
