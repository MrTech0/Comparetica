import type { EstadoCliente } from '../../domain/clients.ts';
import type { Agente } from '../../data/agents.ts';
import { element, input } from '../../utils/forms.ts';

export function createClientFilters(refresh: () => void) {
  let status: EstadoCliente | null = null;
  let agentId: number | null = null;
  const search = input('search-clients-input');
  const table = document.querySelector('#section-clients .table-container');
  const kind = ['agent', 'status'] as const;
  const header = (name: (typeof kind)[number]) => element('th-client-' + name);
  const menu = (name: (typeof kind)[number]) => element('dropdown-client-' + name + '-filter');
  const arrow = (name: (typeof kind)[number]) => element('th-client-' + name + '-arrow');
  function close() {
    table?.classList.remove('has-open-dropdown');
    for (const name of kind) {
      menu(name).style.display = 'none';
      header(name).classList.remove('open');
      arrow(name).style.transform = 'rotate(0deg)';
    }
  }
  for (const name of kind) {
    header(name).addEventListener('click', e => {
      if (e.target instanceof Node && menu(name).contains(e.target)) return;
      const open = menu(name).style.display === 'block';
      close();
      if (!open) {
        menu(name).style.display = 'block';
        header(name).classList.add('open');
        arrow(name).style.transform = 'rotate(180deg)';
        table?.classList.add('has-open-dropdown');
      }
    });
  }
  document.addEventListener('click', e => {
    const target = e.target;
    if (target instanceof Node && !kind.some(n => header(n).contains(target))) close();
  });
  const labels = { activo: 'Activos', inactivo: 'Inactivos', bloqueado: 'Bloqueados' };
  const items = menu('status').querySelectorAll<HTMLElement>('.status-filter-item');
  for (const item of items) {
    item.addEventListener('click', e => {
      e.stopPropagation();
      const value = item.dataset.status;
      status = value === 'activo' || value === 'inactivo' || value === 'bloqueado' ? value : null;
      for (const option of items) {
        const check = option.querySelector<HTMLElement>('.status-filter-check');
        if (check) check.style.display = option === item ? 'inline' : 'none';
      }
      element('th-client-status-label').textContent = status ? 'Estado: ' + labels[status] : 'Estado';
      close();
      refresh();
    });
  }
  let timer: number | undefined;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(refresh, 200);
  });
  function updateAgents(agents: Agente[]) {
    const selected = agents.find(a => a.id === agentId);
    agentId = selected?.id ?? null;
    element('th-client-agent-label').textContent = selected ? 'Agente: ' + selected.nombre : 'Agente Comercial';
    const list = menu('agent');
    list.innerHTML = '';
    for (const agent of [null, ...agents]) {
      const id = agent?.id ?? null;
      const item = document.createElement('div');
      item.className = 'agent-filter-item' + (agentId === id ? ' active' : '');
      item.dataset.id = id === null ? '' : String(id);
      item.textContent = '● ' + (agent ? agent.nombre + (agent.activo ? '' : ' (Inactivo)') : 'Todos los Agentes');
      if (id === agentId) {
        const check = document.createElement('span');
        check.className = 'agent-filter-check';
        check.textContent = '✓';
        item.appendChild(check);
      }
      item.addEventListener('click', e => {
        e.stopPropagation();
        agentId = id;
        updateAgents(agents);
        close();
        refresh();
      });
      list.appendChild(item);
    }
  }
  return { updateAgents, read: () => ({ term: search.value.trim(), status, agentId }) };
}
