import { formatPriceDecimals as format } from '../../calculator.ts';
import { powerKeys, energyKeys, type TarifaGas, type TarifaLuz } from '../../domain/tariffs.ts';
import { tiersFromJson, type TierUnit } from '../../domain/commissions.ts';
import { escapeHtml } from '../../utils/forms.ts';
import { showConfirm, showToast } from '../../ui.ts';
import { M3DateRangePicker } from '../../components/date_range_picker.ts';
import { openTariff } from './forms.ts';

function commission(source: string | null, label: string, unit: TierUnit) {
  try {
    const tiers = tiersFromJson(source, unit);
    if (!tiers.length) return '';
    const lines = tiers.map(t => {
      const range =
        t.tipo === 'hasta' ? '≤ ' + t.hasta : t.tipo === 'desde' ? '≥ ' + t.desde : t.desde + ' - ' + t.hasta;
      return `${range} ${unit}: ${t.comision.toFixed(2)} €`;
    });
    return `${label}: <span style="font-size:11px;">${lines.join(', ')}</span>`;
  } catch {
    return label + ': tramos no válidos';
  }
}

function prices(t: TarifaLuz | TarifaGas) {
  if ('termino_fijo' in t) return [format(t.termino_fijo) + ' €/mes', format(t.termino_variable) + ' €/kWh'];
  const six = t.tipo_tarifa === '3.0TD';
  const power = powerKeys.slice(0, six ? 6 : 2).map((key, i) => {
    const yearly = t[key] ?? 0;
    return `P${i + 1}: ${format(yearly / 365)} €/día (${format(yearly)} €/año)`;
  });
  const energy = energyKeys.slice(0, six ? 6 : 3).map((key, i) => `P${i + 1}: ${format(t[key])} €/kWh`);
  if (t.excedente)
    energy.push(`<span class="text-success" style="font-weight:500;">Exc: ${format(t.excedente)} €/kWh</span>`);
  return [power.join('<br>'), energy.join('<br>')];
}

function cells(t: TarifaLuz | TarifaGas) {
  const [first, second] = prices(t);
  const fees = [commission(t.comision_tramos_consumo, 'Consumo', 'kWh')];
  if ('potencia_p1' in t) fees.push(commission(t.comision_tramos_potencia, 'Potencia', 'kW'));
  const detail = fees
    .filter(Boolean)
    .join('<div style="border-top:1px solid var(--color-outline-variant); margin:4px 0; padding-top:4px;"></div>');
  return `
    <td><strong>${escapeHtml(t.comercializadora_nombre)}</strong></td>
    <td>${escapeHtml(t.nombre)}</td>
    <td><span class="m3-chip" style="font-size:9px; height:18px; padding:0 6px;">${escapeHtml(t.tipo_tarifa)}</span></td>
    <td>${first}</td><td>${second}</td>
    <td class="private-value">${detail || '0.00 €'}</td>
    <td><small class="text-muted">${escapeHtml(t.notas || '-')}</small></td>
        <td style="text-align: right; white-space: nowrap;">
          <button class="m3-btn-icon btn-edit" data-id="${t.id}" title="Editar tarifa">
            <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
          </button>
          <button class="m3-btn-icon btn-delete" data-id="${t.id}" title="Eliminar tarifa">
            <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          </button>
        </td>
`;
}
function day(value: Date | string) {
  return new Date(typeof value === 'string' ? value.replace(' ', 'T') : value).setHours(0, 0, 0, 0);
}

export function setupTable(
  kind: 'light' | 'gas',
  list: () => Promise<(TarifaLuz | TarifaGas)[]>,
  remove: (id: number) => Promise<unknown>,
) {
  const label = kind === 'light' ? 'Luz' : 'Gas';
  const energy = label.toLowerCase();
  const body = document.querySelector<HTMLTableSectionElement>('#table-' + energy + ' tbody')!;
  const filter = document.getElementById('filter-' + kind + '-type') as HTMLSelectElement | null;
  const containerId = 'filter-' + kind + '-date-range-container';
  const picker = document.getElementById(containerId) ? new M3DateRangePicker(containerId, load) : null;
  filter?.addEventListener('change', load);
  let revision = 0;
  const info = (text: string, style = 'text-muted') => {
    body.innerHTML = `<tr><td colspan="8" class="${style}">${text}</td></tr>`;
  };
  async function load() {
    const request = ++revision;
    info('Cargando...');
    try {
      const items = await list();
      if (request !== revision) return;
      if (!items.length) return info('No hay tarifas de ' + energy + ' registradas.');
      const type = filter?.value || 'ALL';
      const start = picker?.startDate,
        end = picker?.endDate ?? start;
      const rows = items.filter(t => {
        if (type !== 'ALL' && type !== t.tipo_tarifa) return false;
        if (!start || !end) return true;
        if (!t.creado_en) return false;
        const created = day(t.creado_en);
        return created >= day(start) && created <= day(end);
      });
      if (!rows.length) return info('No hay tarifas de ' + energy + ' que coincidan con los filtros.');
      body.innerHTML = '';
      for (const row of rows) {
        const tr = document.createElement('tr');
        tr.innerHTML = cells(row);
        body.appendChild(tr);
      }
      body.querySelectorAll<HTMLButtonElement>('.btn-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const row = rows.find(item => item.id === Number(btn.dataset.id));
          if (row) openTariff(kind, row);
        });
      });
      body.querySelectorAll<HTMLButtonElement>('.btn-delete').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (
            btn.disabled ||
            !(await showConfirm(
              '¿Está seguro de eliminar esta tarifa de ' + energy + '?',
              'Eliminar Tarifa de ' + label,
            ))
          )
            return;
          btn.disabled = true;
          try {
            await remove(Number(btn.dataset.id));
            await load();
          } catch (error) {
            btn.disabled = false;
            showToast('No se pudo eliminar la tarifa de ' + energy + '.', 'error');
            console.error(error);
          }
        });
      });
    } catch (error) {
      if (request === revision) info('Error al cargar tarifas de ' + energy + '.', 'text-error');
      console.error(error);
    }
  }
  return load;
}
