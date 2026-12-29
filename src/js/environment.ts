/// <reference types="vite/client" />

// Solo controla la presentación. Tauri decide el perfil y las operaciones nativas.
export const development = import.meta.env?.DEV === true;
