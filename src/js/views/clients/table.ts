import type { PaginaClientes } from '../../domain/clients.ts';
import { escapeHtml } from '../../utils/forms.ts';

export function renderRows(tbody: HTMLElement, clients: PaginaClientes['clients'], query: string) {
  tbody.innerHTML = '';

  if (!clients || clients.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" style="text-align: center; color: var(--color-outline); padding: 32px 16px;">
          ${query ? 'No se encontraron clientes que coincidan con la búsqueda.' : "No hay clientes registrados en la base de datos. Haga clic en 'Nuevo Cliente' para empezar."}
        </td>
      </tr>
    `;
    return;
  }

  clients.forEach(client => {
    const tr = document.createElement('tr');

    const createdDate = client.creado_en
      ? new Date(client.creado_en).toLocaleDateString('es-ES', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : '—';

    const clientTypeHtml = client.tiene_aceptada
      ? `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #bbf7d0 !important; color: #166534 !important; border: 1px solid #4ade80 !important; font-weight: 600;">Real</span>`
      : `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #fef08a !important; color: #854d0e !important; border: 1px solid #facc15 !important; font-weight: 600;">Potencial</span>`;

    const clientEstado = client.estado || 'activo';
    let statusBadgeHtml;
    if (clientEstado === 'bloqueado') {
      const bloqTitle = client.bloqueado_hasta
        ? `Bloqueado LOPD hasta ${client.bloqueado_hasta}`
        : 'Bloqueado conforme a Art. 32 LOPDGDD';
      statusBadgeHtml = `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #fee2e2 !important; color: #991b1b !important; border: 1px solid #fca5a5 !important; font-weight: 600;" title="${escapeHtml(bloqTitle)}">Bloqueado LOPD</span>`;
    } else if (clientEstado === 'inactivo') {
      statusBadgeHtml = `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #fef9c3 !important; color: #854d0e !important; border: 1px solid #fde047 !important; font-weight: 600;" title="Cliente inactivo por cese o vencimiento de suministros">Inactivo</span>`;
    } else {
      statusBadgeHtml = `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; background-color: #dcfce7 !important; color: #166534 !important; border: 1px solid #86efac !important; font-weight: 600;" title="Cliente activo">Activo</span>`;
    }

    const agentChip = client.agente_nombre
      ? `<span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px; font-weight: 600;">${escapeHtml(client.agente_nombre)}</span>`
      : `<span class="text-muted" style="font-size:12px;">Sin Asignar</span>`;

    let actionsHtml = `
      <button type="button" class="m3-btn-icon edit-client-btn" data-id="${client.id}" title="Editar Cliente">
        <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
      </button>
    `;

    if (clientEstado === 'bloqueado') {
      actionsHtml += `
        <button type="button" class="m3-btn-icon download-lopd-btn" data-id="${client.id}" title="Descargar Certificado Oficial LOPD de Bloqueo" style="color: var(--color-primary);">
          <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
        </button>
        <button type="button" class="m3-btn-icon set-status-btn" data-id="${client.id}" data-target="activo" data-name="${escapeHtml(client.nombre_empresa)}" title="Reactivar Cliente (Levantar Bloqueo LOPD)" style="color: #166534;">
          <svg viewBox="0 0 24 24"><path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/></svg>
        </button>
      `;
    } else if (clientEstado === 'inactivo') {
      actionsHtml += `
        <button type="button" class="m3-btn-icon set-status-btn" data-id="${client.id}" data-target="activo" data-name="${escapeHtml(client.nombre_empresa)}" title="Reactivar Cliente como Activo" style="color: #166534;">
          <svg viewBox="0 0 24 24"><path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/></svg>
        </button>
        <button type="button" class="m3-btn-icon trigger-lopd-block-btn" data-id="${client.id}" data-name="${escapeHtml(client.nombre_empresa)}" title="Bloquear Cliente (LOPD/RGPD)" style="color: #b91c1c;">
          <svg viewBox="0 0 24 24"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/></svg>
        </button>
      `;
    } else {
      actionsHtml += `
        <button type="button" class="m3-btn-icon set-status-btn" data-id="${client.id}" data-target="inactivo" data-name="${escapeHtml(client.nombre_empresa)}" title="Marcar como Inactivo (Cese de colaboración)" style="color: #854d0e;">
          <svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
        </button>
        <button type="button" class="m3-btn-icon trigger-lopd-block-btn" data-id="${client.id}" data-name="${escapeHtml(client.nombre_empresa)}" title="Bloquear Cliente (LOPD/RGPD)" style="color: #b91c1c;">
          <svg viewBox="0 0 24 24"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/></svg>
        </button>
      `;
    }

    actionsHtml += `
      <button type="button" class="m3-btn-icon delete-client-btn" data-id="${client.id}" data-name="${escapeHtml(client.nombre_empresa)}" title="Eliminar Cliente" style="color: var(--color-error);">
        <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
      </button>
    `;

    const cupsBadgeHtml =
      client.cups && client.cups.trim()
        ? `<small class="text-muted" style="font-family: monospace;">${escapeHtml(client.cups)}</small>`
        : `<span class="m3-chip" style="font-size:11px; height:22px; padding:0 6px; background-color: #fef08a !important; color: #854d0e !important; border: 1px solid #facc15 !important; font-weight: 600;" title="Cliente histórico sin código CUPS asignado">⚠️ Sin CUPS</span>`;

    tr.innerHTML = `
      <td><strong>${escapeHtml(client.nombre_empresa)}</strong></td>
      <td><code>${escapeHtml(client.cif)}</code></td>
      <td>${agentChip}</td>
      <td>${escapeHtml(client.representante || '-')}</td>
      <td>${cupsBadgeHtml}</td>
      <td>${escapeHtml(client.email || '-')}</td>
      <td>${clientTypeHtml}</td>
      <td>${statusBadgeHtml}</td>
      <td>${createdDate}</td>
      <td style="text-align: right; white-space: nowrap;">
        ${actionsHtml}
      </td>
    `;

    tbody.appendChild(tr);
  });
}
