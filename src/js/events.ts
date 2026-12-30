/**
 * Catálogo inmutable de nombres de eventos estándar de la aplicación.
 */
export const APP_EVENTS = Object.freeze({
  COMPARISON_SAVED: 'comparison-saved',
  CLIENT_BLOCKED: 'client-blocked',
  CLIENTS_UPDATED: 'clients-updated',
  AGENTS_UPDATED: 'agents-updated',
  TARIFFS_UPDATED: 'tariffs-updated',
  SETTINGS_UPDATED: 'settings-updated',
});

export type AppEvent = (typeof APP_EVENTS)[keyof typeof APP_EVENTS];

/**
 * Emite un evento de aplicación desacoplado a través del objeto global.
 */
export function emitAppEvent(eventName: AppEvent, detail: unknown = null) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(eventName, { detail }));
  }
}

/**
 * Suscribe un manejador a un evento de aplicación y retorna la función de desuscripción.
 */
export function onAppEvent(eventName: AppEvent, handler: EventListener) {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const target = window;
    target.addEventListener(eventName, handler);
    return () => target.removeEventListener(eventName, handler);
  }
  return () => {};
}
