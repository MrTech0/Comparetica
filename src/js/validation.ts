import { z } from 'zod/mini';

// Configurar Zod Mini antes de construir esquemas para respetar la CSP de Tauri.
z.config({ jitless: true });

export { z };
