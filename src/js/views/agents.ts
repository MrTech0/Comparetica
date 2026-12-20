import {
  getAgentes,
  addAgente,
  updateAgente,
  toggleAgenteEstado,
  deleteAgente,
  reassignAgenteClientes,
  checkAgenteSetupStatus,
  transferirYEliminarAgente,
  crearAgentePrincipal,
} from '../db.ts';
import type { Agente } from '../data/agents.ts';
import { showToast, showConfirm } from '../ui.ts';
import { element, input, message, onSave } from '../utils/forms.ts';
import { renderAgentsTable } from './agents/table.ts';

let agents: Agente[] = [];
let order: 'desc' | 'asc' | null = null;
let revision = 0;
const initialized = new WeakSet<HTMLFormElement>();

function render() {
  const table = element('table-agents-body');
  const query = input('search-agents-input').value.trim().toLowerCase();
  renderAgentsTable(table, agents, query, order);
}
export async function loadAgentsTable() {
  const request = ++revision;
  try {
    const records = await getAgentes();
    if (request !== revision) return;
    agents = records;
    render();
  } catch (error) {
    if (request === revision) showToast('No se pudieron cargar los agentes. ' + message(error), 'error');
  }
}
function open(agent?: Agente) {
  const form = element<HTMLFormElement>('dialog-agent-form');
  if (form.inert) return;
  form.reset();
  element('dialog-agent-title').innerText = agent ? 'Editar Agente Comercial' : 'Registrar Agente Comercial';
  input('dialog-agent-id').value = agent ? String(agent.id) : '';
  input('dialog-agent-name').value = agent?.nombre ?? '';
  input('dialog-agent-phone').value = agent?.telefono ?? '';
  input('dialog-agent-email').value = agent?.email ?? '';
  element('dialog-agent').classList.add('active');
}
function fields(prefix: string) {
  return [
    input(prefix + '-name').value.trim(),
    input(prefix + '-phone').value.trim() || null,
    input(prefix + '-email').value.trim() || null,
  ] as const;
}

function requestTransfer(agent: Agente, count: string) {
  input('dialog-reassign-old-agent-id').value = String(agent.id);
  element('dialog-reassign-desc').textContent =
    'El agente ' +
    agent.nombre +
    ' tiene ' +
    count +
    ' clientes. Elige el comercial al que se transferirán antes de eliminarlo.';
  const select = element<HTMLSelectElement>('dialog-reassign-target-agent');
  select.replaceChildren(new Option('-- Seleccionar Agente Comercial de Destino --', ''));
  for (const target of agents) {
    if (target.id !== agent.id && target.activo === 1) select.add(new Option(target.nombre, String(target.id)));
  }
  select.value = '';
  select.dispatchEvent(new Event('change'));
  element('dialog-reassign-agent').classList.add('active');
}

async function act(button: HTMLElement) {
  const agent = agents.find(a => a.id === Number(button.dataset.id));
  if (!agent || button.ariaBusy === 'true') return;
  if (button.classList.contains('edit-agent-btn')) return open(agent);
  const remove = button.classList.contains('delete-agent-btn');
  const action = remove ? 'Eliminar' : agent.activo ? 'Desactivar' : 'Activar';
  if (
    !(await showConfirm(
      '¿Deseas ' + action.toLowerCase() + ' al agente comercial «' + agent.nombre + '»?',
      action + ' agente',
    ))
  )
    return;
  button.ariaBusy = 'true';
  try {
    if (remove) await deleteAgente(agent.id);
    else await toggleAgenteEstado(agent.id, !agent.activo);
    showToast(remove ? 'Agente comercial eliminado correctamente.' : 'Estado del agente actualizado.', 'success');
    await loadAgentsTable();
  } catch (error) {
    const reason = message(error);
    if (remove && reason.startsWith('TIENE_CLIENTES_ASIGNADOS:')) requestTransfer(agent, reason.split(':')[1]);
    else showToast('Error al modificar el agente. ' + reason, 'error');
  } finally {
    button.ariaBusy = 'false';
  }
}

export async function initAgentsView() {
  const form = element<HTMLFormElement>('dialog-agent-form');
  if (!initialized.has(form)) {
    initialized.add(form);
    element('open-agent-dialog-btn').addEventListener('click', () => open());
    element('dialog-agent-close').addEventListener('click', () => {
      if (!form.inert) element('dialog-agent').classList.remove('active');
    });
    input('search-agents-input').addEventListener('input', render);
    element('table-agents-body').addEventListener('click', (e): void | Promise<void> => {
      if (e.target instanceof Element) {
        const button = e.target.closest<HTMLButtonElement>('button[data-id]');
        if (button) return act(button);
      }
    });
    element('th-agent-clients-count').addEventListener('click', () => {
      order = order === 'desc' ? 'asc' : 'desc';
      const arrow = element('th-agent-clients-arrow');
      arrow.textContent = order === 'desc' ? '↓' : '↑';
      arrow.title = order === 'desc' ? 'Mayor a menor' : 'Menor a mayor';
      arrow.style.color = 'var(--color-primary)';
      render();
    });
    onSave(form, async () => {
      const id = Number(input('dialog-agent-id').value);
      const args = fields('dialog-agent');
      try {
        if (id) await updateAgente(id, ...args);
        else await addAgente(...args);
        showToast(
          id ? 'Agente comercial actualizado correctamente.' : 'Agente comercial registrado correctamente.',
          'success',
        );
        element('dialog-agent').classList.remove('active');
        form.reset();
        await loadAgentsTable();
      } catch (error) {
        showToast('Error al guardar agente. ' + message(error), 'error');
      }
    });
    const transfer = element<HTMLFormElement>('dialog-reassign-form');
    const dialog = element('dialog-reassign-agent');
    element('dialog-reassign-cancel').addEventListener('click', () => {
      if (!transfer.inert) dialog.classList.remove('active');
    });
    onSave(transfer, async () => {
      const from = Number(input('dialog-reassign-old-agent-id').value);
      const to = Number(element<HTMLSelectElement>('dialog-reassign-target-agent').value);
      try {
        if (!from || !to) throw new Error('Selecciona el agente de destino.');
        await transferirYEliminarAgente(from, to);
        dialog.classList.remove('active');
        showToast('Clientes transferidos y agente eliminado correctamente.', 'success');
        await loadAgentsTable();
      } catch (error) {
        showToast('Error al reasignar clientes. ' + message(error), 'error');
      }
    });
  }
  await loadAgentsTable();
}

export async function ensureInitialAgentFlow() {
  if (
    document.getElementById('dialog-welcome-wizard')?.classList.contains('active') ||
    !localStorage.getItem('first_run_completed')
  )
    return;
  try {
    const status = await checkAgenteSetupStatus();
    if (status.hasAgents) {
      if (status.unassignedCount > 0) {
        await reassignAgenteClientes(null, status.agents[0].id);
        await loadAgentsTable();
      }
      return;
    }
  } catch (error) {
    showToast('Error al comprobar agentes. ' + message(error), 'error');
    return;
  }
  const dialog = element('dialog-initial-agent-setup');
  const form = element<HTMLFormElement>('form-initial-agent-setup');
  dialog.classList.add('active');
  if (initialized.has(form)) return;
  initialized.add(form);
  onSave(form, async () => {
    try {
      await crearAgentePrincipal(...fields('initial-agent'));
      dialog.classList.remove('active');
      form.reset();
      showToast('Agente comercial principal configurado correctamente.', 'success');
      await loadAgentsTable();
    } catch (error) {
      showToast('Error al configurar agente principal. ' + message(error), 'error');
    }
  });
}
