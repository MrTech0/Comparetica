import type { jsPDF } from 'jspdf';
import type { FacturaGas, FacturaLuz20TD } from '../calculator.ts';
import type { TipoEnergia } from '../domain/supplies.ts';
import { powerKeys, energyKeys, type TarifaGas, type TarifaLuz } from '../domain/tariffs.ts';

export interface Company {
  consultora_nombre?: string;
  consultora_calle?: string;
  consultora_numero?: string;
  consultora_cp?: string;
  consultora_ciudad?: string;
  consultora_provincia?: string;
  consultora_email?: string;
  consultora_telefono?: string;
  consultora_web?: string;
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  cif?: string;
}
export interface Branding {
  config?: Company;
  logo?: string | null;
}
export type TariffSnapshot = Partial<Omit<TarifaLuz, 'tipo_tarifa'> & Omit<TarifaGas, 'tipo_tarifa'>> & {
  tipo_tarifa?: TarifaLuz['tipo_tarifa'] | TarifaGas['tipo_tarifa'];
};
export type CostDetail = { annual?: Partial<FacturaLuz20TD['annual'] & FacturaGas['annual']> };
export interface Report {
  companySnapshot?: Branding | null;
  clientName: string;
  clientCups?: string | null;
  energyType: TipoEnergia;
  currentCost: number;
  currentCostDetail?: CostDetail | null;
  proposedCost: number;
  ahorro: number;
  inputDetails?: { dias?: number } | null;
  tariffDetails: TariffSnapshot;
  hasTariffPrices?: boolean;
  costDetail?: CostDetail | null;
}

export function hasPrices(energy: TipoEnergia, t: TariffSnapshot) {
  if (energy === 'GAS') return Number.isFinite(t.termino_fijo) && Number.isFinite(t.termino_variable);
  const six = t.tipo_tarifa === '3.0TD';
  return (
    powerKeys.slice(0, six ? 6 : 2).every(key => Number.isFinite(t[key])) &&
    energyKeys.slice(0, six ? 6 : 3).every(key => Number.isFinite(t[key]))
  );
}

export function address(config: Company) {
  return (
    [
      config.consultora_calle,
      config.consultora_numero && 'Nº ' + config.consultora_numero,
      config.consultora_cp,
      config.consultora_ciudad,
      config.consultora_provincia && '(' + config.consultora_provincia + ')',
    ]
      .filter(Boolean)
      .join(', ') ||
    config.address ||
    ''
  );
}

export function pdfConstructor() {
  const host: Window & { jspdf?: { jsPDF?: typeof jsPDF } } = globalThis.window;
  return host?.jspdf?.jsPDF;
}
