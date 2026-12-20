import { z } from 'zod';

// Configurar antes de crear esquemas para que Zod no pruebe Function bajo la CSP de Tauri.
z.config({ jitless: true });

export { z };
