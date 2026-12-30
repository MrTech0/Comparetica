import {
  getClientesPaginated,
  deleteCliente,
  getAgentes,
  updateClienteEstado,
  syncClientesEstadoAutomatico,
} from '../db.ts';
import { generateLopdCertificatePdf } from '../pdf.ts';
import { showToast, showConfirm } from '../ui.ts';
import { element, message } from '../utils/forms.ts';
import { createClientForm } from './clients/form.ts';
import { createClientFilters } from './clients/filters.ts';
import { createBlockDialog } from './clients/block.ts';
import { renderRows } from './clients/table.ts';
import type { Cliente, PaginaClientes } from '../domain/clients.ts';

const views = new WeakMap<Document, ReturnType<typeof createView>>();
export async function initClientsView() {
  try {
    const result = await syncClientesEstadoAutomatico();
    if (result.error) showToast('No se pudo actualizar la inactividad de los clientes.', 'error');
  } catch (error) {
    showToast('Error al comprobar la inactividad. ' + message(error), 'error');
  }
  await loadClientsTable(1);
}
export function loadClientsTable(page = 1) {
  let view = views.get(document);
  if (!view) {
    view = createView();
    views.set(document, view);
  }
  return view(page, true);
}

function createView() {
  const table = element('table-clients-body');
  const prev = element<HTMLButtonElement>('btn-prev-page-clients');
  const next = element<HTMLButtonElement>('btn-next-page-clients');
  let page = 1;
  let revision = 0;
  const filters = createClientFilters(() => load(1));
  const edit = createClientForm(first => load(first ? 1 : page));
  const block = createBlockDialog(() => load(page));
  prev.addEventListener('click', () => load(page - 1));
  next.addEventListener('click', () => load(page + 1));

  function paginate(data: PaginaClientes) {
    page = data.page;
    const start = data.totalCount ? (page - 1) * data.pageSize + 1 : 0;
    const end = Math.min(page * data.pageSize, data.totalCount);
    element('clients-pagination-info').textContent =
      'Mostrando ' + start + ' - ' + end + ' de ' + data.totalCount.toLocaleString('es-ES') + ' clientes';
    element('clients-page-indicator').textContent = 'Página ' + page + ' de ' + data.totalPages;
    prev.disabled = page <= 1;
    next.disabled = page >= data.totalPages;
  }
  async function load(target: number, refreshAgents = false) {
    const request = ++revision;
    try {
      if (refreshAgents) {
        const agents = await getAgentes();
        if (request !== revision) return;
        filters.updateAgents(agents);
      }
      const { term, agentId, status } = filters.read();
      const data = await getClientesPaginated(target, 25, term, agentId, status);
      if (request !== revision) return;
      renderRows(table, data.clients, term);
      paginate(data);
      bind(data.clients);
    } catch (error) {
      if (request === revision) showToast('No se pudieron cargar los clientes. ' + message(error), 'error');
    }
  }
  function bind(clients: Cliente[]) {
    const buttons = (selector: string, action: (c: Cliente, b: HTMLButtonElement) => unknown) => {
      for (const btn of table.querySelectorAll<HTMLButtonElement>(selector)) {
        const client = clients.find(c => c.id === Number(btn.getAttribute('data-id')));
        if (client) btn.addEventListener('click', () => action(client, btn));
      }
    };
    buttons('.edit-client-btn', edit);
    buttons('.trigger-lopd-block-btn', block.open);
    buttons('.download-lopd-btn', async client => {
      try {
        await generateLopdCertificatePdf(client);
      } catch (error) {
        showToast('Error al generar certificado LOPD. ' + message(error), 'error');
      }
    });
    buttons('.set-status-btn', async (client, button) => {
      const target = button.dataset.target;
      if (target !== 'activo' && target !== 'inactivo') return;
      const inactive = target === 'inactivo';
      const question = inactive
        ? '¿Desea marcar al cliente «' +
          client.nombre_empresa +
          '» como inactivo? Dejará de aparecer en el comparador y no generará alertas de renovación.'
        : '¿Desea reactivar al cliente «' + client.nombre_empresa + '»?';
      if (!(await showConfirm(question, inactive ? 'Marcar como Inactivo' : 'Reactivar Cliente'))) return;
      try {
        await updateClienteEstado(client.id, target);
        showToast('Estado del cliente actualizado a «' + target + '».', 'success');
        await load(page);
      } catch (error) {
        showToast('Error al actualizar estado. ' + message(error), 'error');
      }
    });
    buttons('.delete-client-btn', async (client, button) => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        const deleted = await deleteCliente(client.id, async summary => {
          if (summary.nombre_empresa !== client.nombre_empresa || summary.cif !== client.cif) {
            throw new Error('La ficha ha cambiado. Actualiza la lista antes de continuar.');
          }
          const { puntos, contratos, propuestas } = summary;
          const details = [
            `¿Desea eliminar al cliente «${summary.nombre_empresa}» (${summary.cif})?`,
            'Se eliminará la ficha junto con los siguientes datos.',
            puntos === 1 ? '1 punto de suministro' : `${puntos} puntos de suministro`,
            contratos === 1 ? '1 contrato vencido' : `${contratos} contratos vencidos`,
            propuestas === 1
              ? '1 comparativa pendiente, rechazada o sin estado'
              : `${propuestas} comparativas pendientes, rechazadas o sin estado`,
            'Confirme solo si ha comprobado que no hay obligaciones de conservación ni de bloqueo pendientes. Si tiene dudas, cancele.',
            'Esta acción no se puede deshacer.',
          ];
          return showConfirm(details.join('\n'), 'Eliminar Cliente');
        });
        if (!deleted) return;
        showToast('Cliente eliminado correctamente.', 'success');
        await load(page);
      } catch (error) {
        if (message(error) === 'OBLIGACION_LEGAL_RETENCION') await block.warn(client);
        else showToast('Error al eliminar cliente. ' + message(error), 'error');
      } finally {
        button.disabled = false;
      }
    });
  }
  return load;
}
