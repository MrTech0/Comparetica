import {
  calculateGasBill,
  calculateLightBill,
  type DatosGas,
  type DatosLuz20TD,
  type DatosLuz30TD,
  type FacturaGas,
  type FacturaLuz20TD,
  type FacturaLuz30TD,
} from '../../calculator.ts';
import type { TarifaGas, TarifaLuz } from '../../domain/tariffs.ts';

type EnergyPrices = {
  p1PotPrice: number;
  p2PotPrice: number;
  p1EnePrice: number;
  p2EnePrice: number;
  p3EnePrice: number;
};
type Light20 = DatosLuz20TD & EnergyPrices & { tariffType: '2.0TD' };
type Light30 = DatosLuz30TD &
  EnergyPrices & {
    tariffType: '3.0TD';
    p3PotPrice: number;
    p4PotPrice: number;
    p5PotPrice: number;
    p6PotPrice: number;
    p4EnePrice: number;
    p5EnePrice: number;
    p6EnePrice: number;
  };
type Gas = DatosGas & { tariffType: TarifaGas['tipo_tarifa']; fixedPrice: number; variablePrice: number };
type Tariff = TarifaLuz | TarifaGas;
type Bill = FacturaGas | FacturaLuz20TD | FacturaLuz30TD;

// El motor utiliza €/kW/año. Los precios del formulario y del historial se expresan en €/kW/día.
function currentLightBill(input: Light20 | Light30) {
  const prices = {
    potencia_p1: input.p1PotPrice * 365,
    potencia_p2: input.p2PotPrice * 365,
    energia_p1: input.p1EnePrice,
    energia_p2: input.p2EnePrice,
    energia_p3: input.p3EnePrice,
    excedente: input.excedentePrice,
  };
  if (input.tariffType === '2.0TD') return calculateLightBill(input, { ...prices, tipo_tarifa: '2.0TD' });
  return calculateLightBill(input, {
    ...prices,
    tipo_tarifa: '3.0TD',
    potencia_p3: input.p3PotPrice * 365,
    potencia_p4: input.p4PotPrice * 365,
    potencia_p5: input.p5PotPrice * 365,
    potencia_p6: input.p6PotPrice * 365,
    energia_p4: input.p4EnePrice,
    energia_p5: input.p5EnePrice,
    energia_p6: input.p6EnePrice,
  });
}

export function compareLight(input: Light20 | Light30, tariffs: TarifaLuz[]) {
  const current = currentLightBill(input);
  let consumption = input.p1Cons + input.p2Cons + input.p3Cons;
  let maxPower = Math.max(input.p1Pot, input.p2Pot);
  if (input.tariffType === '3.0TD') {
    consumption = consumption + input.p4Cons + input.p5Cons + input.p6Cons;
    maxPower = Math.max(maxPower, input.p3Pot, input.p4Pot, input.p5Pot, input.p6Pot);
  }
  const eligible = tariffs.filter(t => (t.tipo_tarifa || '2.0TD') === input.tariffType);
  return offers(current, eligible, consumption * (365 / input.dias), maxPower, tariff =>
    input.tariffType === '3.0TD'
      ? calculateLightBill({ ...input, otherConcepts: 0 }, { ...tariff, tipo_tarifa: '3.0TD' })
      : calculateLightBill({ ...input, otherConcepts: 0 }, { ...tariff, tipo_tarifa: '2.0TD' }),
  );
}

export function compareGas(input: Gas, tariffs: TarifaGas[]) {
  const current = calculateGasBill(input, {
    tipo_tarifa: input.tariffType,
    termino_fijo: input.fixedPrice,
    termino_variable: input.variablePrice,
  });
  const eligible = tariffs.filter(t => (t.tipo_tarifa || 'RL.1') === input.tariffType);
  return offers(current, eligible, input.consumo * (365 / input.dias), 0, tariff =>
    calculateGasBill({ ...input, otherConcepts: 0 }, tariff),
  );
}

function offers<T extends Tariff>(
  current: Bill,
  tariffs: T[],
  annualConsumption: number,
  maxPower: number,
  calculate: (tariff: T) => Bill,
) {
  const results = tariffs.map(tariff => {
    const costDetail = calculate(tariff);
    const resolvedComision = Math.max(
      commission(tariff.comision_tramos_consumo, annualConsumption),
      'comision_tramos_potencia' in tariff ? commission(tariff.comision_tramos_potencia, maxPower) : 0,
    );
    return {
      tariff: { ...tariff, resolvedComision },
      costDetail,
      ahorro: current.annual.total - costDetail.annual.total,
    };
  });
  const savings = (amount: number) => (Number.isFinite(amount) ? amount : -Infinity);
  results.sort((a, b) => savings(b.ahorro) - savings(a.ahorro));
  return { current, results };
}

interface Tier {
  tipo?: 'hasta' | 'desde' | 'rango';
  desde: number;
  hasta: number;
  comision: number;
}
function commission(source: string | null, value: number): number {
  if (!source) return 0;
  try {
    const tiers: Tier[] = JSON.parse(source);
    if (!Array.isArray(tiers) || !tiers.length) return 0;
    const min = tiers[0].tipo === 'hasta' ? 0 : tiers[0].desde || 0;
    if (value < min) return 0;
    // Si dos tramos incluyen el límite, prevalece el último.
    for (let i = tiers.length - 1; i >= 0; i--) {
      const t = tiers[i];
      if (
        ((!t.tipo || t.tipo === 'hasta') && value <= t.hasta) ||
        (t.tipo === 'rango' && value >= t.desde && value <= t.hasta) ||
        (t.tipo === 'desde' && value >= t.desde)
      ) {
        return t.comision || 0;
      }
    }
    return tiers[tiers.length - 1].comision || 0;
  } catch (error) {
    console.error('Error al leer los tramos de comisión', error);
    return 0;
  }
}
