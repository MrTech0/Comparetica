// Las consultas unen cada tarifa con su comercializadora. Los tramos se guardan como texto JSON.
interface TarifaBase {
  id: number;
  comercializadora_id: number;
  comercializadora_nombre: string;
  nombre: string;
  comision_tramos_consumo: string | null;
  notas: string | null;
  activo: 0 | 1 | null;
  creado_en: string | null;
}

export interface TarifaLuz extends TarifaBase {
  tipo_tarifa: '2.0TD' | '3.0TD';
  potencia_p1: number;
  potencia_p2: number;
  potencia_p3: number | null;
  potencia_p4: number | null;
  potencia_p5: number | null;
  potencia_p6: number | null;
  energia_p1: number;
  energia_p2: number;
  energia_p3: number;
  energia_p4: number | null;
  energia_p5: number | null;
  energia_p6: number | null;
  excedente: number | null;
  comision_tramos_potencia: string | null;
}

export interface TarifaGas extends TarifaBase {
  tipo_tarifa: 'RL.1' | 'RL.2' | 'RL.3' | 'RL.4' | 'RL.5' | 'RL.6';
  termino_fijo: number;
  termino_variable: number;
}

type CamposGenerados = 'id' | 'comercializadora_nombre' | 'activo' | 'creado_en';
export type EntradaLuz = Omit<TarifaLuz, CamposGenerados>;
export type EntradaGas = Omit<TarifaGas, CamposGenerados>;

export function isLightType(value: unknown): value is TarifaLuz['tipo_tarifa'] {
  return value === '2.0TD' || value === '3.0TD';
}
export function isGasType(value: unknown): value is TarifaGas['tipo_tarifa'] {
  return typeof value === 'string' && /^RL\.[1-6]$/.test(value);
}
export const powerKeys = [
  'potencia_p1',
  'potencia_p2',
  'potencia_p3',
  'potencia_p4',
  'potencia_p5',
  'potencia_p6',
] as const;
export const energyKeys = ['energia_p1', 'energia_p2', 'energia_p3', 'energia_p4', 'energia_p5', 'energia_p6'] as const;
