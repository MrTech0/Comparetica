import { z } from '../validation.ts';

export const companySchema = z.partial(
  z.object({
    consultora_nombre: z.string(),
    consultora_calle: z.string(),
    consultora_numero: z.string(),
    consultora_cp: z.string(),
    consultora_ciudad: z.string(),
    consultora_provincia: z.string(),
    consultora_email: z.string(),
    consultora_telefono: z.string(),
    consultora_web: z.string(),
    name: z.string(),
    address: z.string(),
    phone: z.string(),
    email: z.string(),
    cif: z.string(),
  }),
);

export type Company = z.infer<typeof companySchema>;

// Las instalaciones anteriores podían guardar estos campos de contacto como enteros.
// Las cadenas conservan su formato, incluidos los ceros iniciales.
const legacyNumber = z.pipe(z.int().check(z.nonnegative()), z.transform(String));
const contactText = z.optional(z.union([z.string(), legacyNumber]));
const storedCompany = z.extend(companySchema, {
  consultora_numero: contactText,
  consultora_cp: contactText,
  consultora_telefono: contactText,
  phone: contactText,
  cif: contactText,
});

export class CompanySettingsError extends Error {}

const logoHeader = /^data:image\/(?:svg\+xml|png|jpe?g|webp|avif);base64,/i;
const logoContent = z.base64().check(z.minLength(1));

// Las versiones anteriores también admitían imágenes distintas del PNG optimizado.
export function readCompanyLogo(value: unknown): string {
  if (
    typeof value === 'string' &&
    logoHeader.test(value) &&
    z.validate(logoContent, value.slice(value.indexOf(',') + 1))
  ) {
    return value;
  }
  throw new CompanySettingsError('Formato de logotipo anterior inválido.');
}

export function readCompanySettings(value: unknown) {
  const result = storedCompany.safeParse(value);
  if (!result.success || !value || typeof value !== 'object') {
    throw new CompanySettingsError('La configuración de la consultora no es válida.');
  }
  // Solo los campos conocidos forman parte de una nueva comparativa.
  return { config: result.data, settings: { ...value, ...result.data } };
}
