import type { Agente } from '../../data/agents.ts';
import { escapeHtml } from '../../utils/forms.ts';
export function renderAgentsTable(tbody: HTMLElement, agents: Agente[], query: string, order: 'desc' | 'asc' | null) {
  const filtered = agents.filter(a => {
    const name = (a.nombre || '').toLowerCase();
    const phone = (a.telefono || '').toLowerCase();
    const email = (a.email || '').toLowerCase();
    return name.includes(query) || phone.includes(query) || email.includes(query);
  });

  if (order === 'desc') {
    filtered.sort((a, b) => (b.num_clientes || 0) - (a.num_clientes || 0));
  } else if (order === 'asc') {
    filtered.sort((a, b) => (a.num_clientes || 0) - (b.num_clientes || 0));
  }

  tbody.innerHTML = '';

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; color: var(--color-outline); padding: 32px 16px;">
          ${query ? 'No se encontraron agentes que coincidan con la búsqueda.' : "No hay agentes registrados. Haga clic en 'Nuevo Agente' para registrar uno."}
        </td>
      </tr>
    `;
    return;
  }

  filtered.forEach(agent => {
    const tr = document.createElement('tr');

    const statusChip =
      agent.activo === 1
        ? `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #bbf7d0; color: #166534; border: 1px solid #4ade80; font-weight: 600;">Activo</span>`
        : `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #f1f5f9; color: #64748b; border: 1px solid #cbd5e1; font-weight: 600;">Inactivo</span>`;

    const clientCountBadge = `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: var(--color-primary-container); color: var(--color-on-primary-container); font-weight: 700;">${agent.num_clientes || 0}</span>`;

    tr.innerHTML = `
      <td><strong>${escapeHtml(agent.nombre)}</strong></td>
      <td>${escapeHtml(agent.telefono || '-')}</td>
      <td>${escapeHtml(agent.email || '-')}</td>
      <td>${clientCountBadge}</td>
      <td>${statusChip}</td>
      <td style="text-align: right; white-space: nowrap;">
        <button type="button" class="m3-btn-icon edit-agent-btn" data-id="${agent.id}" title="Editar Agente">
          <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
        </button>
        <button type="button" class="m3-btn-icon toggle-agent-btn" data-id="${agent.id}" data-active="${agent.activo}" title="${agent.activo === 1 ? 'Desactivar Agente' : 'Activar Agente'}">
          ${
            agent.activo === 1
              ? `<svg viewBox="0 0 24 24" style="color:var(--color-warning);"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>`
              : `<svg viewBox="0 0 24 24" style="color:var(--color-success);"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>`
          }
        </button>
        <button type="button" class="m3-btn-icon delete-agent-btn" data-id="${agent.id}" data-name="${escapeHtml(agent.nombre)}" title="Eliminar Agente" style="color: var(--color-error);">
          <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
        </button>
      </td>
    `;

    tbody.appendChild(tr);
  });
}
