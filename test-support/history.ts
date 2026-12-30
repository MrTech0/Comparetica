import type { Invocation } from './environment.ts';
import assert from 'node:assert/strict';
import type { Comparativa } from '../src/js/comparison_status.ts';
import { createHistoryView, type HistoryServices } from '../src/js/views/history.ts';

export function comparison(fields: Partial<Comparativa>): Comparativa {
  return {
    id: 1,
    cliente_nombre: 'Cliente de prueba',
    cliente_cups: null,
    cliente_email: null,
    tipo_energia: null,
    fecha: null,
    datos_cliente_json: '{}',
    comercializadora_luz_propuesta_id: null,
    tarifa_luz_propuesta_id: null,
    ahorro_luz_anual: null,
    comercializadora_gas_propuesta_id: null,
    tarifa_gas_propuesta_id: null,
    ahorro_gas_anual: null,
    comision_total: null,
    estado: 'Pendiente de aceptación',
    estado_cambiado_en: null,
    estado_contrato: 'Pendiente',
    motivo_rechazo_scoring: null,
    estado_cobro: 'Pendiente',
    fecha_cobro: null,
    tarifa_luz_nombre: null,
    comercializadora_luz_nombre: null,
    tarifa_gas_nombre: null,
    comercializadora_gas_nombre: null,
    ...fields,
  };
}

// Las vistas reciben solo los controles y servicios que intervienen en cada escenario.
export function mountHistory(
  document: { querySelector(selector: string): unknown },
  window: { addEventListener: Window['addEventListener'] },
  services: Omit<Partial<HistoryServices>, 'invoke'> & {
    invoke?: (...call: Invocation<'open_email_with_attachment'>) => Promise<string>;
  },
) {
  services.hasUnverifiedComparisons ??= async () => false;
  services.requireComparisonAccess ??= async record => ({ comparisonId: record.id, clientId: 1 });
  return createHistoryView(document as Document, window as Window, services as HistoryServices);
}

type ActionEvent = { preventDefault(): void; stopPropagation(): void };
export class HistoryNode {
  private readonly tag: string;
  constructor(tag = 'div') {
    this.tag = tag;
  }
  private readonly classes = new Set<string>();
  private readonly queries = new Map<string, HistoryNode | null>();
  private readonly attributes: Record<string, string> = {};
  children: HistoryNode[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  value = '';
  textContent = '';
  htmlWrites: string[] = [];
  private html = '';
  declare disabled: boolean;
  declare onclick: (event?: ActionEvent) => Promise<void> | void;
  declare onsubmit: (event: ActionEvent) => Promise<void>;
  declare oninput: () => void;
  readonly classList = {
    add: (...names: string[]) => names.forEach(name => this.classes.add(name)),
    remove: (...names: string[]) => names.forEach(name => this.classes.delete(name)),
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, force?: boolean) => {
      if (force ?? !this.classes.has(name)) this.classes.add(name);
      else this.classes.delete(name);
    },
  };
  addEventListener(type: string, fn: EventListener) {
    Object.assign(this, { ['on' + type]: fn });
  }
  setAttribute(name: string, value: unknown) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
  getAttribute(name: string) {
    return this.attributes[name];
  }
  querySelector(selector: string) {
    if (!this.queries.has(selector)) this.queries.set(selector, new HistoryNode());
    return this.queries.get(selector) ?? null;
  }
  required(selector: string) {
    const result = this.querySelector(selector);
    assert.ok(result, selector);
    return result;
  }
  querySelectorAll(_selector: string): HistoryNode[] {
    return [];
  }
  appendChild(child: HistoryNode) {
    this.children.push(child);
  }
  get innerHTML() {
    return this.html;
  }
  set innerHTML(html: string) {
    this.htmlWrites.push(html);
    this.html = html;
    this.children = [];
    this.queries.clear();
    if (this.tag !== 'tr') return;
    for (const [kind, values] of [
      ['status', ['Pendiente de aceptación', 'Aceptada', 'Rechazada']],
      ['contract', ['Pendiente', 'En trámite', 'Firmado y Activado', 'Rechazado por Scoring']],
    ] as const) {
      const match = html.match(new RegExp(`class="(m3-custom-${kind}-select[^"]*)"`));
      if (!match) {
        this.queries.set(`.m3-custom-${kind}-select`, null);
        continue;
      }
      const select = new HistoryNode();
      match[1].split(/\s+/).forEach(name => select.classList.add(name));
      const options = values.map(value => {
        const option = new HistoryNode();
        option.setAttribute('data-value', value);
        return option;
      });
      select.querySelectorAll = () => options;
      this.queries.set(`.m3-custom-${kind}-select`, select);
    }
    const paymentMatch = html.match(/<(button|div)\b([^>]*class="[^"]*btn-manage-cobro[^"]*"[^>]*)>/);
    if (paymentMatch) {
      const control = new HistoryNode(paymentMatch[1]);
      control.disabled = /\sdisabled(?:\s|=|$)/.test(paymentMatch[2]);
      this.queries.set('.btn-manage-cobro', control);
    } else this.queries.set('.btn-manage-cobro', null);
  }
}
