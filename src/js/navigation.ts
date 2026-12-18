import { element } from './utils/forms.ts';
import { showToast } from './ui.js';

const titles = {
  home: 'Precio de la Energía',
  clients: 'Gestión de Clientes',
  agents: 'Gestión de Agentes y Comerciales',
  calculator: 'Comparador de Tarifas',
  tariffs: 'Gestión de Tarifas y Comisiones',
  history: 'Historial de Comparativas',
  renewals: 'Gestión de Renovaciones y Vencimientos',
  backup: 'Copia de Seguridad',
  settings: 'Configuración de la Aplicación',
};
type View = keyof typeof titles;
type Refresh = Partial<Record<View, () => unknown>>;

export function initNavigation(refresh: Refresh) {
  const views = (Object.keys(titles) as View[]).map(id => ({
    id,
    button: element('nav-' + id),
    section: element('section-' + id),
  }));
  const title = element('view-title');
  const privacy = element('private-mode-toggle-container');
  for (const { button, id } of views) {
    button.addEventListener('click', async () => {
      for (const view of views) {
        const active = view.id === id;
        view.button.classList.toggle('active', active);
        view.section.classList.toggle('active', active);
        view.section.style.display = active ? 'block' : 'none';
      }
      title.innerText = titles[id];
      privacy.style.display = id === 'history' || id === 'tariffs' ? 'flex' : 'none';
      try {
        await refresh[id]?.();
      } catch (error) {
        console.error('Error al refrescar la vista ' + id, error);
        showToast('No se pudo actualizar la vista. Vuelve a intentarlo.', 'error');
      }
    });
  }
}
