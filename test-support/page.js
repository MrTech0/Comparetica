import { readFileSync } from 'node:fs';
import { assemblePage } from '../scripts/html.js';

// La misma página completa que recibe Vite antes de procesar los recursos.
export const html = assemblePage(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8'));
