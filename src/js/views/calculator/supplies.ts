import { element } from '../../utils/forms.ts';
import type { ClienteResumen } from '../../domain/clients.ts';
import type { Renovacion } from '../../data/renewals.ts';
import type { CalculatorServices } from '../calculator_view.ts';
import { normalizeCups, isValidSpanishCups } from '../../utils/validators.ts';
import { hasRegisteredSupply, isSupplyEnergy, normalizeSupplyPoints } from '../../domain/supplies.ts';

export type SupplyOrigin = Pick<Renovacion, 'cliente_nombre' | 'tipo_energia' | 'cups'> & { cliente_id?: number };
interface SelectionContext {
  client: ClienteResumen;
  points: ReturnType<typeof normalizeSupplyPoints>;
  ready: boolean;
}

export function setEnergySelectLocked(locked: boolean, reason = '', root = document) {
  const energy = root.getElementById('calc-energy-type') as HTMLSelectElement | null;
  if (!energy) return;
  energy.disabled = locked;
  energy.title = locked ? reason : '';
}

export function createSupplySelection(
  document: Document,
  {
    getClienteResumenPorId,
    getClientesForSelect,
    getPuntosSuministroByCliente,
    showToast,
  }: Pick<
    CalculatorServices,
    'getClienteResumenPorId' | 'getClientesForSelect' | 'getPuntosSuministroByCliente' | 'showToast'
  >,
  onChange: () => void,
) {
  const nameInput = element<HTMLInputElement>('calc-client-name', document);
  const energyInput = element<HTMLSelectElement>('calc-energy-type', document);
  const cupsInput = element<HTMLSelectElement>('calc-client-cups', document);
  const consent = element<HTMLInputElement>('calc-client-consent', document);

  // Los puntos registrados del cliente determinan los selectores de energía y CUPS.
  let selectionContext: SelectionContext | null = null;
  let selectionVersion = 0;
  let suggestionRequest = 0;

  function closeSuggestions() {
    suggestionRequest++;
    const list = document.getElementById('clients-autocomplete-list');
    if (list) {
      list.classList.remove('open');
      list.innerHTML = '';
    }
    nameInput?.setAttribute('aria-expanded', 'false');
    nameInput?.removeAttribute('aria-activedescendant');
  }

  function setOptions(
    select: HTMLSelectElement,
    entries: { value: string; label: string }[],
    placeholder: string,
    selected = '',
  ) {
    select.innerHTML = '';
    if (placeholder) entries = [{ value: '', label: placeholder }, ...entries];
    entries.forEach(({ value, label }) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    });
    select.value = selected;
  }

  function setHelp(message: string) {
    const help = document.getElementById('calc-supply-help');
    if (help) help.textContent = message;
  }

  function reset(message = 'Selecciona un cliente para cargar sus suministros registrados.', keepConsent = false) {
    if (!keepConsent) consent.checked = false;
    selectionContext = null;

    closeSuggestions();
    const energy = energyInput;
    const cups = cupsInput;
    setOptions(energy, [], 'Selecciona primero un cliente');
    setEnergySelectLocked(true, message, document);
    setOptions(cups, [], 'Selecciona primero un cliente');
    cups.disabled = true;
    cups.title = '';
    energy.dispatchEvent(new Event('change'));
    setHelp(message);
  }

  function renderOptions(preferredCups = '', allowAutomaticSelection = true) {
    const context = selectionContext;
    if (!context?.ready) return;
    const energy = energyInput.value;
    const cups = cupsInput;
    const points = context.points.filter(point => point.tipo_energia === energy);
    const selected =
      points.find(point => point.cups === preferredCups)?.cups ||
      (allowAutomaticSelection && points.length === 1 ? points[0].cups : '');
    setOptions(
      cups,
      points.map(point => ({
        value: point.cups,
        label: point.direccion_alias ? `${point.cups} — ${point.direccion_alias}` : point.cups,
      })),
      points.length === 1 && selected ? '' : 'Selecciona un CUPS',
      selected,
    );
    cups.disabled = points.length === 0 || (points.length === 1 && Boolean(selected));
    cups.title = selected;
    setHelp(
      points.length === 1
        ? 'CUPS del único punto de suministro registrado de este tipo.'
        : 'Selecciona el punto de suministro que quieres comparar.',
    );
  }

  async function selectClient(
    client: ClienteResumen,
    preferredSupply: Pick<SupplyOrigin, 'cups' | 'tipo_energia'> | null = null,
    keepConsent = false,
  ) {
    reset('Cargando los suministros del cliente…', keepConsent);
    const name = nameInput;
    name.value = client.nombre_empresa;
    const context: SelectionContext = { client, points: [], ready: false };
    selectionContext = context;
    try {
      const points = await getPuntosSuministroByCliente(client.id);
      if (selectionContext !== context) return false;
      context.points = normalizeSupplyPoints(points);
      context.ready = true;
      const types = ['LUZ', 'GAS'].filter(type => context.points.some(point => point.tipo_energia === type));
      if (types.length === 0) {
        setHelp('Este cliente no tiene puntos de suministro registrados. Añádelos en su ficha de Clientes.');
        showToast('Añade los puntos de suministro en la ficha del cliente antes de comparar.', 'warning');
        return false;
      }
      const preferredCups = normalizeCups(preferredSupply?.cups);
      const matches = context.points.filter(point => point.cups === preferredCups);
      const preferredEnergy = preferredSupply?.tipo_energia;
      const preferredPoint =
        !preferredEnergy || preferredEnergy === 'DUAL'
          ? matches.length === 1
            ? matches[0]
            : null
          : matches.find(point => point.tipo_energia === preferredEnergy);
      const energy = energyInput;
      setOptions(
        energy,
        types.map(type => ({ value: type, label: type === 'LUZ' ? 'Luz' : 'Gas' })),
        '',
        preferredPoint?.tipo_energia || types[0],
      );
      setEnergySelectLocked(
        types.length === 1,
        types.length === 1 ? 'El cliente solo tiene suministros de este tipo.' : '',
        document,
      );
      energy.dispatchEvent(new Event('change'));
      renderOptions(preferredPoint?.cups || '', !preferredCups || Boolean(preferredPoint));
      if (preferredCups && !preferredPoint) {
        setHelp(
          'El CUPS de origen ya no está registrado para este cliente y tipo. Revisa su ficha o elige otro punto.',
        );
        showToast(
          'El CUPS de origen no está registrado para este cliente y tipo de suministro. Revisa su ficha.',
          'warning',
        );
        return false;
      }
      return true;
    } catch (error) {
      if (selectionContext !== context) return false;
      console.error('Error al cargar los suministros del cliente:', error);
      setHelp('No se pudieron cargar los suministros. Vuelve a seleccionar el cliente.');
      showToast('No se pudieron cargar los suministros del cliente.', 'error');
      return false;
    }
  }

  function bindEvents() {
    const name = nameInput;
    const list = document.getElementById('clients-autocomplete-list');
    if (!name || !list) return;
    let activeIndex = -1;
    const renderSuggestions = async () => {
      const query = name.value.trim().toLocaleLowerCase('es');
      const request = ++suggestionRequest;
      if (!query) {
        closeSuggestions();
        return;
      }
      try {
        const clients = await getClientesForSelect('all');
        if (request !== suggestionRequest) return;
        const matches = clients.filter(client =>
          [client.nombre_empresa, client.cif].some(value =>
            String(value || '')
              .toLocaleLowerCase('es')
              .includes(query),
          ),
        );
        list.innerHTML = '';
        activeIndex = -1;
        name.removeAttribute('aria-activedescendant');
        matches.forEach((client, index) => {
          const item = document.createElement('div');
          item.id = `calc-client-option-${index}`;
          item.className = 'm3-autocomplete-item';
          item.setAttribute('role', 'option');
          item.setAttribute('aria-selected', 'false');
          item.setAttribute('data-index', String(index));
          const content = document.createElement('div');
          content.className = 'm3-autocomplete-item-content';
          const title = document.createElement('strong');
          title.textContent = client.nombre_empresa;
          const detail = document.createElement('small');
          detail.className = 'text-muted';
          detail.textContent = client.cif || 'Sin CIF/DNI';
          content.appendChild(title);
          content.appendChild(detail);
          item.appendChild(content);
          item.addEventListener('click', () => selectClient(client));
          list.appendChild(item);
        });
        list.classList.toggle('open', matches.length > 0);
        name.setAttribute('aria-expanded', String(matches.length > 0));
      } catch (error) {
        if (request !== suggestionRequest) return;
        closeSuggestions();
        console.error('Error al obtener sugerencias de clientes:', error);
      }
    };
    name.addEventListener('input', () => {
      reset();
      return renderSuggestions();
    });
    name.addEventListener('focus', renderSuggestions);
    document.addEventListener('click', event => {
      if (event.target instanceof Node && !name.contains(event.target) && !list.contains(event.target))
        closeSuggestions();
    });
    name.addEventListener('keydown', event => {
      const items = list.querySelectorAll<HTMLElement>('.m3-autocomplete-item');
      if (!items.length || !list.classList.contains('open')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSuggestions();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        activeIndex =
          event.key === 'ArrowDown'
            ? (activeIndex + 1) % items.length
            : activeIndex <= 0
              ? items.length - 1
              : activeIndex - 1;
        items.forEach((item, index) => {
          item.classList.toggle('selected', index === activeIndex);
          item.setAttribute('aria-selected', String(index === activeIndex));
        });
        name.setAttribute('aria-activedescendant', items[activeIndex].id);
        items[activeIndex].scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        items[activeIndex].click();
      }
    });
    energyInput.addEventListener('change', () => {
      selectionVersion++;
      onChange();

      renderOptions();
    });
    cupsInput.addEventListener('change', () => {
      selectionVersion++;
      onChange();
      cupsInput.title = cupsInput.value;
    });
    reset();
  }

  function current() {
    const version = selectionVersion;
    const client = selectionContext?.ready ? selectionContext.client : null;
    const clientName = nameInput.value.trim();
    const clientCups = normalizeCups(cupsInput.value);
    const energyType = energyInput.value;
    return {
      client,
      clientName,
      clientCups,
      energyType,
      isCurrent: () =>
        version === selectionVersion &&
        clientName === nameInput.value.trim() &&
        energyType === energyInput.value &&
        clientCups === normalizeCups(cupsInput.value),
    };
  }

  async function validate(
    selection: ReturnType<typeof current>,
    showNoClientAlert: () => Promise<'omit' | 'redirect'>,
  ) {
    const { client, clientName, clientCups, energyType, isCurrent } = selection;
    const match = client
      ? await getClienteResumenPorId(client.id, { soloActivos: false })
      : (await getClientesForSelect('all', false)).find(
          c => c.nombre_empresa.toLowerCase() === clientName.toLowerCase(),
        );
    if (!isCurrent()) return false;
    if (!match && client) {
      showToast('La ficha seleccionada ya no está disponible. Revisa la selección.', 'warning');
      return false;
    }
    if (!match) {
      if ((await showNoClientAlert()) === 'redirect' && isCurrent()) document.getElementById('nav-clients')?.click();
      return false;
    }
    if (match.estado === 'bloqueado') {
      showToast(
        'El cliente seleccionado se encuentra bloqueado conforme a la LOPD/RGPD y no puede recibir ofertas ni comparativas.',
        'error',
      );
      return false;
    }
    if (match.estado === 'inactivo') {
      showToast(
        'El cliente seleccionado está inactivo. Debe reactivarlo en la sección de Clientes antes de generar una nueva comparativa.',
        'warning',
      );
      return false;
    }
    if (!client || match.nombre_empresa !== clientName || !isSupplyEnergy(energyType)) {
      showToast('Selecciona un cliente de la lista y uno de sus suministros registrados.', 'warning');
      nameInput.focus();
      return false;
    }
    let registered;
    try {
      registered = await getPuntosSuministroByCliente(match.id);
    } catch {
      if (isCurrent()) showToast('No se pudieron verificar los suministros del cliente. Vuelve a intentarlo.', 'error');
      return false;
    }
    if (!isCurrent()) return false;
    if (!hasRegisteredSupply(registered, clientCups, energyType)) {
      showToast(
        'Selecciona un CUPS registrado para este cliente y tipo de suministro. Si su ficha ha cambiado, vuelve a seleccionar el cliente.',
        'warning',
      );
      cupsInput.focus();
      return false;
    }
    if (!isValidSpanishCups(clientCups)) {
      showToast(
        `El código CUPS "${clientCups}" no es válido. Debe comenzar por ES y contener 20 o 22 caracteres.`,
        'error',
      );
      cupsInput.focus();
      return false;
    }
    return { client, energyType };
  }

  async function selectOrigin({ cliente_id, cliente_nombre, cups, tipo_energia }: SupplyOrigin) {
    const previous = selectionContext?.client;
    const sameClient =
      previous && (cliente_id != null ? cliente_id === previous.id : cliente_nombre === previous.nombre_empresa);
    reset('Cargando los suministros del cliente…', Boolean(sameClient));
    nameInput.value = '';
    const pending = current();
    let client: ClienteResumen | null;
    if (cliente_id != null) {
      client = await getClienteResumenPorId(cliente_id, { soloActivos: false });
    } else {
      const name = cliente_nombre.toLowerCase();
      const clients = await getClientesForSelect('all', false);
      const candidates = clients.filter(c => c.nombre_empresa.toLowerCase() === name);
      client = candidates.length === 1 ? candidates[0] : null;
    }
    if (!pending.isCurrent()) return false;
    if (!client || client.id !== previous?.id) consent.checked = false;
    if (!client) {
      showToast('Selecciona el cliente de origen en la lista para comprobar sus suministros.', 'warning');
      return false;
    }
    return selectClient(client, { cups, tipo_energia: String(tipo_energia || '').toUpperCase() }, true);
  }

  bindEvents();
  return { current, validate, selectOrigin, reset };
}
