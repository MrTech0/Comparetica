import { getCompanyConfig, getCompanyLogo } from '../db.ts';
import type { Company, Branding } from './model.ts';

// Un logotipo nulo en una comparativa significa que se eligió el predeterminado.
export async function resolveBranding(snapshot?: Branding | null, override?: Company | null) {
  if (snapshot) return { config: snapshot.config ?? {}, logo: snapshot.logo ?? null };
  const config: Company =
    override ??
    (await getCompanyConfig().catch((error: unknown) => {
      console.warn('Configuración de consultora no disponible.', error);
      return {};
    }));
  const logo: string | null = await getCompanyLogo().catch((error: unknown) => {
    console.warn('Logotipo de consultora no disponible.', error);
    return null;
  });
  return { config, logo };
}
