import { element } from '../../utils/forms.ts';
import { initCustomSelects } from '../../components/custom_select.ts';
import { minimum, tier, tiersFromJson, type Tramo } from '../../domain/commissions.ts';

type Group = 'light-tramos-consumo' | 'light-tramos-potencia' | 'gas-tramos-consumo';
const unit = (group: Group) => (group === 'light-tramos-potencia' ? 'kW' : 'kWh');
const container = (group: Group) => element('dialog-' + group + '-container');
// Conservar las claves adicionales de cada tramo aunque se reordenen o eliminen filas.
const original = new WeakMap<Element, Tramo>();

export function readTiers(group: Group) {
  const rows = container(group).querySelectorAll('.comision-tramo-row');
  if (!rows.length) return null;
  const tiers = Array.from(rows, row => {
    const value = (key: string) => row.querySelector<HTMLInputElement | HTMLSelectElement>('.tramo-' + key)?.value;
    return tier({
      ...original.get(row),
      tipo: value('tipo') ?? '',
      unidad: unit(group),
      desde: value('desde'),
      hasta: value('hasta'),
      comision: value('comision'),
    });
  });
  return JSON.stringify(tiers.sort((a, b) => minimum(a) - minimum(b)));
}

export function showTiers(group: Group, source: string | null) {
  const entries = tiersFromJson(source, unit(group));
  container(group).innerHTML = '';
  for (const entry of entries) addRow(group, entry);
}

export function setupTiers() {
  const groups: Group[] = ['light-tramos-consumo', 'light-tramos-potencia', 'gas-tramos-consumo'];
  for (const group of groups) {
    element('dialog-' + group.replace('-tramos-', '-add-tramo-') + '-btn').addEventListener('click', () =>
      addRow(group),
    );
  }
}

function addRow(group: Group, tr?: Tramo) {
  const row = document.createElement('div');
  if (tr) original.set(row, tr);
  row.className = 'comision-tramo-row';
  const tipo = tr?.tipo ?? 'hasta',
    unidad = unit(group);
  row.innerHTML = `
    <div style="width: 95px; flex-shrink: 0;">
      <select class="m3-select tramo-tipo m3-select-sm">
        <option value="hasta" ${tipo === 'hasta' ? 'selected' : ''}>Hasta</option>
        <option value="rango" ${tipo === 'rango' ? 'selected' : ''}>Rango</option>
        <option value="desde" ${tipo === 'desde' ? 'selected' : ''}>Desde</option>
      </select>
    </div>
    <div class="tramo-inputs-wrapper" style="display: flex; align-items: center; gap: 4px; flex: 1.5; min-width: 90px;">
      <!-- Rellenado dinámicamente -->
    </div>
    <div style="width: 50px; flex-shrink: 0; text-align: center; font-size: 13px; font-weight: 500; color: var(--color-on-surface-variant); display: flex; align-items: center; justify-content: center;">
      ${unidad}
    </div>
    <div style="flex: 1; min-width: 90px;">
      <input type="number" class="m3-input tramo-comision" placeholder="Comisión" value="${tr?.comision ?? ''}" min="0" step="0.01" style="width: 100%;" required />
    </div>
    <button type="button" class="m3-btn-icon comision-tramo-remove-btn" title="Eliminar tramo" style="flex-shrink: 0; width: 36px; height: 36px;">
      <svg viewBox="0 0 24 24" style="width: 18px; height: 18px; fill: currentColor;"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
    </button>
  `;

  const select = row.querySelector<HTMLSelectElement>('.tramo-tipo')!;
  const wrapper = row.querySelector<HTMLElement>('.tramo-inputs-wrapper')!;
  function bound(key: string, placeholder: string, value?: number) {
    const field = document.createElement('input');
    field.type = 'number';
    field.className = 'm3-input tramo-' + key;
    field.min = '0';
    field.step = 'any';
    field.required = true;
    field.placeholder = placeholder;
    field.style.cssText = 'width:100%; min-width:0';
    field.value = value == null ? '' : String(value);
    return field;
  }
  const desde = bound('desde', 'Desde', tr && 'desde' in tr ? tr.desde : undefined);
  const hasta = bound('hasta', 'Hasta', tr && 'hasta' in tr ? tr.hasta : undefined);
  const updateInputs = () => {
    if (select.value === 'rango') wrapper.replaceChildren(desde, '–', hasta);
    else wrapper.replaceChildren(select.value === 'hasta' ? hasta : desde);
  };
  select.addEventListener('change', updateInputs);
  updateInputs();
  row.querySelector('.comision-tramo-remove-btn')!.addEventListener('click', () => row.remove());
  container(group).appendChild(row);
  initCustomSelects();
}
