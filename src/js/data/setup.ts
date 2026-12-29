import { getCompanyConfig } from './company.ts';
import { getDb } from './connection.ts';

// El origen de la interfaz puede cambiar entre Vite y la aplicación instalada.
// La decisión corresponde a la base desbloqueada, incluidas las copias anteriores.
export async function needsInitialSetup(): Promise<boolean> {
  const db = await getDb();
  const [row] = await db.select(`
    SELECT EXISTS (SELECT 1 FROM agentes)
        OR EXISTS (SELECT 1 FROM ajustes WHERE clave IN ('company_config', 'company_logo'))
        OR EXISTS (SELECT 1 FROM clientes)
        OR EXISTS (SELECT 1 FROM comparativas)
        OR EXISTS (SELECT 1 FROM renovaciones)
        OR EXISTS (SELECT 1 FROM comercializadoras)
        OR EXISTS (SELECT 1 FROM tarifas_luz)
        OR EXISTS (SELECT 1 FROM tarifas_gas)
        OR EXISTS (SELECT 1 FROM puntos_suministro) AS has_data
  `);
  if (row?.has_data === 1) return false;
  if (row?.has_data !== 0) throw new Error('No se pudo determinar el estado de la base de datos.');

  // Puede haber una consultora anterior a los ajustes cifrados. Usar su lectura y migración habituales.
  const company = await getCompanyConfig();
  return Object.keys(company).length === 0;
}
