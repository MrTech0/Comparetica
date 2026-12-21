import { isGasType } from '../../domain/tariffs.ts';
import { element } from '../../utils/forms.ts';
import type { Comparativa } from '../../comparison_status.ts';
import type { ClienteResumen } from '../../domain/clients.ts';
import { tryReadComparison, type SavedComparison } from '../../domain/comparisons.ts';
import { getClientes, getPuntosSuministroByCliente } from '../../db.ts';
import { normalizeCups } from '../../utils/validators.ts';
import { hasRegisteredSupply, normalizeSupplyPoints, renewalEnergy } from '../../domain/supplies.ts';
import { showToast } from '../../ui.ts';

export interface SupplyContext {
  clientId: number | null;
  points: ReturnType<typeof normalizeSupplyPoints>;
  ready: boolean;
  locked: boolean;
  fixedCups: string;
  fixedEnergy: ReturnType<typeof renewalEnergy>;
  saving: boolean;
}

async function resolveClient(record: Comparativa, data: SavedComparison) {
  const clients = await getClientes({ soloActivos: true });
  if (Object.hasOwn(data, 'clientId')) {
    return clients.find(client => client.id === data.clientId);
  }
  // Solo para comparativas antiguas sin identificador. No elegir por el orden de las fichas.
  const name = record.cliente_nombre?.trim().toLowerCase();
  const matches = clients.filter(c => name && c.nombre_empresa?.trim().toLowerCase() === name);
  if (matches.length < 2) return matches[0];
  const cups = normalizeCups(record.cliente_cups);
  const energy = renewalEnergy(record.tipo_energia);
  const checks = await Promise.all(
    matches.map(async client => {
      const points = await getPuntosSuministroByCliente(client.id);
      return energy
        ? hasRegisteredSupply(points, cups, energy)
        : normalizeSupplyPoints(points).some(point => point.cups === cups);
    }),
  );
  const compatible = matches.filter((_, index) => checks[index]);
  if (compatible.length === 1) return compatible[0];
  return undefined;
}

export function createSupplySelection(document: Document, energyChanged: () => void) {
  let renewalSupplyContext: SupplyContext | null = null;
  function setRenewalSelectDisabled(select: HTMLSelectElement, disabled: boolean) {
    if (!select) return;
    select.disabled = disabled;
    const wrapper = document.getElementById(`custom-select-for-${select.id}`);
    if (wrapper) {
      wrapper.classList.remove('open');
      wrapper.style.pointerEvents = disabled ? 'none' : '';
      wrapper.setAttribute('aria-disabled', String(disabled));
      wrapper.style.opacity = disabled ? '0.75' : '';
    }
  }

  function setRenewalOptions(select: HTMLSelectElement, options: [string, string][], placeholder = '') {
    if (!select) return;
    select.innerHTML = '';
    for (const [value, text] of [...(placeholder ? [['', placeholder]] : []), ...options]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      select.appendChild(option);
    }
    select.value = '';
  }

  function renderRenewalSupplyOptions() {
    const context = renewalSupplyContext;
    const energySelect = element<HTMLSelectElement>('manual-ren-tipo', document);
    const cupsSelect = element<HTMLSelectElement>('manual-ren-cups', document);
    const help = document.getElementById('manual-ren-supply-help');
    if (!context || !energySelect || !cupsSelect) return;
    const compatible = context.points.filter(
      point =>
        renewalEnergy(point.tipo_energia) === energySelect.value &&
        (!context.locked || point.cups === context.fixedCups),
    );
    setRenewalOptions(
      cupsSelect,
      compatible.map(point => [point.cups, `${point.direccion_alias || 'Principal'} — ${point.cups}`]),
      context.ready
        ? compatible.length
          ? 'Selecciona un punto de suministro'
          : 'Sin puntos de suministro compatibles'
        : 'Selecciona primero un cliente',
    );
    if (compatible.length === 1) cupsSelect.value = compatible[0].cups;
    cupsSelect.title = compatible.find(point => point.cups === cupsSelect.value)?.cups || '';
    cupsSelect.onchange = () => {
      cupsSelect.title = cupsSelect.value;
    };
    setRenewalSelectDisabled(cupsSelect, context.locked || !context.ready || compatible.length === 0);
    if (help) {
      help.textContent = !context.ready
        ? 'Selecciona un cliente para ver sus puntos de suministro registrados.'
        : compatible.length === 0
          ? 'No hay puntos de suministro compatibles. Añádelos o actualízalos en la ficha de Clientes.'
          : context.locked
            ? 'Cliente, tipo y CUPS fijados según el suministro de la comparativa.'
            : 'Elige un punto registrado de este cliente. Para añadir otro CUPS, actualiza su ficha en Clientes.';
    }
  }

  function resetRenewalSupplySelection() {
    renewalSupplyContext = {
      clientId: null,
      points: [],
      ready: false,
      locked: false,
      fixedCups: '',
      fixedEnergy: null,
      saving: false,
    };
    const searchInput = element<HTMLInputElement>('manual-ren-client-search', document);
    if (searchInput) searchInput.readOnly = false;
    const energySelect = element<HTMLSelectElement>('manual-ren-tipo', document);
    setRenewalOptions(energySelect, [
      ['Luz', 'Luz'],
      ['Gas', 'Gas'],
    ]);
    if (energySelect) {
      energySelect.value = 'Luz';
      energySelect.onchange = () => {
        if (renewalSupplyContext?.locked) energySelect.value = renewalSupplyContext.fixedEnergy ?? '';
        energyChanged();
        renderRenewalSupplyOptions();
      };
    }
    setRenewalSelectDisabled(energySelect, true);
    renderRenewalSupplyOptions();
  }
  async function selectRenewalClient(
    client: ClienteResumen,
    fixedSupply: { cups: string | null; energy: Comparativa['tipo_energia'] } | null = null,
  ) {
    const context: SupplyContext = {
      saving: false,
      fixedEnergy: null,
      clientId: Number(client.id),
      points: [],
      ready: false,
      locked: Boolean(fixedSupply),
      fixedCups: normalizeCups(fixedSupply?.cups),
    };
    renewalSupplyContext = context;
    const searchInput = element<HTMLInputElement>('manual-ren-client-search', document);
    const energySelect = element<HTMLSelectElement>('manual-ren-tipo', document);
    element<HTMLInputElement>('manual-ren-client-id', document).value = String(client.id);
    searchInput.value = client.nombre_empresa;
    searchInput.readOnly = context.locked;
    setRenewalSelectDisabled(energySelect, true);
    renderRenewalSupplyOptions();
    const help = document.getElementById('manual-ren-supply-help');
    if (help) help.textContent = 'Cargando puntos de suministro…';
    try {
      const points = await getPuntosSuministroByCliente(client.id);
      if (renewalSupplyContext !== context) return;
      context.points = normalizeSupplyPoints(Array.isArray(points) ? points : []);
      context.ready = true;
      const energies = ['Luz', 'Gas'].filter(energy =>
        context.points.some(point => renewalEnergy(point.tipo_energia) === energy),
      );
      const previousEnergy = energySelect.value;
      setRenewalOptions(
        energySelect,
        energies.map(energy => [energy, energy]),
      );
      if (context.locked) {
        const point = context.points.find(point => point.cups === context.fixedCups);
        context.fixedEnergy = renewalEnergy(fixedSupply?.energy) || renewalEnergy(point?.tipo_energia);
        energySelect.value = context.fixedEnergy || '';
      } else {
        energySelect.value = energies.includes(previousEnergy) ? previousEnergy : energies[0] || '';
      }
      setRenewalSelectDisabled(energySelect, context.locked || energies.length === 0);
      renderRenewalSupplyOptions();
    } catch (err) {
      if (renewalSupplyContext !== context) return;
      if (help) help.textContent = 'No se pudieron cargar los puntos de suministro. Vuelve a seleccionar el cliente.';
      showToast('No se pudieron cargar los puntos de suministro del cliente.', 'error');
      console.error('Error al cargar los puntos de suministro para la renovación:', err);
    }
    return context;
  }

  async function fromHistory(record: Comparativa) {
    const initial = renewalSupplyContext;
    if (!initial) return;
    initial.locked = true;
    const input = element<HTMLInputElement>('manual-ren-client-search', document);
    const help = document.getElementById('manual-ren-supply-help');
    input.readOnly = true;
    input.value = record.cliente_nombre || '';
    const data = tryReadComparison(record.datos_cliente_json ?? {});
    if (!data) {
      const message = 'Los datos de la comparativa no son válidos. No se puede crear la renovación.';
      if (help) help.textContent = message;
      showToast(message, 'error');
      return;
    }
    const client = await resolveClient(record, data);
    if (initial !== renewalSupplyContext) return;
    if (!client) {
      const message =
        'No se puede identificar una única ficha activa para la comparativa. Revisa el cliente y el CUPS.';
      if (help) help.textContent = message;
      showToast(message, 'error');
      return;
    }
    const selected = await selectRenewalClient(client, { cups: record.cliente_cups, energy: record.tipo_energia });
    if (!selected?.ready || selected !== renewalSupplyContext) return;
    if (!selected.fixedEnergy || !hasRegisteredSupply(selected.points, selected.fixedCups, selected.fixedEnergy)) {
      const message = 'El suministro de la comparativa ya no coincide con los puntos registrados del cliente.';
      if (help) help.textContent = message;
      showToast(message, 'error');
      return;
    }
    const gas = selected.fixedEnergy === 'Gas';
    const snapshot = data.proposedTariffSnapshot;
    const tariffType = snapshot?.tipo_tarifa;
    const offer = tariffType && isGasType(tariffType) !== gas ? null : snapshot;
    return {
      retailer:
        offer?.comercializadora_nombre ||
        (gas ? record.comercializadora_gas_nombre : record.comercializadora_luz_nombre) ||
        '',
      tariff: offer?.nombre || (gas ? record.tarifa_gas_nombre : record.tarifa_luz_nombre) || '',
    };
  }
  return {
    reset: resetRenewalSupplySelection,
    select: selectRenewalClient,
    fromHistory,
    current: () => renewalSupplyContext,
    clear() {
      renewalSupplyContext = null;
    },
  };
}
