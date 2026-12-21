import { z } from '../validation.ts';
import { companySchema } from './company.ts';
import { isGasType, isLightType, type TarifaGas, type TarifaLuz } from './tariffs.ts';

const amount = z.number().check(z.nonnegative());
const lightType = z.custom<TarifaLuz['tipo_tarifa']>(isLightType);
const gasType = z.custom<TarifaGas['tipo_tarifa']>(isGasType);

// En facturas anteriores pueden faltar los precios unitarios o parte del desglose.
// La pantalla que usa la factura comprueba si tiene datos suficientes para su operación.
const commonInput = {
  dias: z.int().check(z.positive()),
  alquiler: amount,
  iva: amount,
  otherConcepts: amount,
};

const lightInput = z.partial(
  z.object({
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
  }),
);

const gasInput = z.partial(
  z.object({
    ...commonInput,
    tariffType: gasType,
    consumo: amount,
    impuestoHidrocarburos: amount,
    fixedPrice: amount,
    variablePrice: amount,
  }),
);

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

const period = z.partial(
  z.object({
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
  }),
);
const costDetail = z.object({
  annual: z.optional(z.partial(z.object(totals))),
  period: z.optional(period),
});

const tariff = z.partial(
  z.object({
    id: z.int(),
    comercializadora_id: z.int(),
    comercializadora_nombre: z.string(),
    nombre: z.string(),
    tipo_tarifa: z.union([lightType, gasType]),
    termino_fijo: z.number(),
    termino_variable: z.number(),
    potencia_p1: z.number(),
    potencia_p2: z.number(),
    potencia_p3: z.nullable(z.number()),
    potencia_p4: z.nullable(z.number()),
    potencia_p5: z.nullable(z.number()),
    potencia_p6: z.nullable(z.number()),
    energia_p1: z.number(),
    energia_p2: z.number(),
    energia_p3: z.number(),
    energia_p4: z.nullable(z.number()),
    energia_p5: z.nullable(z.number()),
    energia_p6: z.nullable(z.number()),
    excedente: z.nullable(z.number()),
    comision_tramos_consumo: z.nullable(z.string()),
    comision_tramos_potencia: z.nullable(z.string()),
    resolvedComision: z.number(),
    notas: z.nullable(z.string()),
    activo: z.nullable(z.literal([0, 1])),
    creado_en: z.nullable(z.string()),
  }),
);

const comparison = z.object({
  clientId: z.optional(z.int().check(z.positive())),
  companySnapshot: z.nullish(z.object({ config: z.optional(companySchema), logo: z.nullish(z.string()) })),
  proposedTariffSnapshot: z.nullish(tariff),
  lightInput: z.nullish(lightInput),
  gasInput: z.nullish(gasInput),
  currentLightCost: z.optional(z.number()),
  currentGasCost: z.optional(z.number()),
  currentLightCostDetail: z.nullish(costDetail),
  currentGasCostDetail: z.nullish(costDetail),
  proposedCostDetail: z.nullish(costDetail),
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
  return z.validate(comparison, value) ? value : null;
}

export function readComparison(raw: unknown): SavedComparison {
  const data = tryReadComparison(raw);
  if (!data) throw new Error('Los datos de la comparativa no son válidos.');
  return data;
}
