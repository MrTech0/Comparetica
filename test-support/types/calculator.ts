// Este archivo solo se comprueba con pnpm typecheck. Las llamadas reproducen las formas del comparador.
import {
  calculateGasBill,
  calculateLightBill,
  calculateLightBill30TD,
  formatPriceDecimals,
} from '../../src/js/calculator.ts';
import type { TarifaGas, TarifaLuz } from '../../src/js/domain/tariffs.ts';

declare const tarifaLuz: TarifaLuz;
declare const tarifaGas: TarifaGas;

const periodo = { dias: 30, alquiler: 0.81, iva: 21 };
const luz = { ...periodo, p1Pot: 4, p2Pot: 4, p1Cons: 10, p2Cons: 20, p3Cons: 30, impuestoElectrico: 5.11 };
const luz30 = { ...luz, p3Pot: 0, p4Pot: 5, p5Pot: 6, p6Pot: 7, p4Cons: 0, p5Cons: 0, p6Cons: 8 };
const gas = { ...periodo, consumo: 500, impuestoHidrocarburos: 0.00234 };
const precios = { potencia_p1: 30, potencia_p2: 12, energia_p1: 0.15, energia_p2: 0.12, energia_p3: 0.1 };

const factura20 = calculateLightBill(luz, precios);
const factura30 = calculateLightBill(luz30, { ...tarifaLuz, tipo_tarifa: '3.0TD' });
const facturaGas = calculateGasBill(gas, tarifaGas);

export const importes: number[] = [
  factura20.period.iee,
  factura30.period.potenciaP6,
  factura30.annual.excedenteDiscount,
  facturaGas.annual.hidrocarburos,
  calculateLightBill30TD(luz30, { ...precios, energia_p6: null }).period.energiaP6,
  calculateGasBill(gas, { termino_fijo: 10, termino_variable: 0.05 }).period.total,
];

export const precio: string = formatPriceDecimals(tarifaLuz.excedente);

// @ts-expect-error Una tarifa de gas no aporta precios eléctricos.
calculateLightBill(luz, tarifaGas);
// @ts-expect-error Una tarifa eléctrica no aporta los términos del gas.
calculateGasBill(gas, tarifaLuz);
// @ts-expect-error La tarifa 3.0TD necesita los seis periodos.
calculateLightBill(luz, { ...precios, tipo_tarifa: '3.0TD' });
// @ts-expect-error La entrada directa a 3.0TD también requiere los seis periodos.
calculateLightBill30TD(luz, precios);
// @ts-expect-error Los seis periodos no corresponden a una tarifa 2.0TD.
calculateLightBill(luz30, { ...precios, tipo_tarifa: '2.0TD' });
// @ts-expect-error El formulario debe convertir a número antes de calcular.
calculateGasBill({ ...gas, consumo: '500' }, tarifaGas);
// @ts-expect-error La factura 2.0TD no tiene un sexto periodo.
export const potenciaInexistente = factura20.period.potenciaP6;
