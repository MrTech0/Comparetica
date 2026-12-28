export type EstadoCliente = 'activo' | 'inactivo' | 'bloqueado';

// Proyección común a la búsqueda y a los selectores. Las fichas antiguas pueden carecer de estado.
export interface ClienteResumen {
  id: number;
  nombre_empresa: string;
  cif: string;
  cups: string | null;
  estado: EstadoCliente | null;
}

export interface Cliente extends ClienteResumen {
  representante: string | null;
  email: string | null;
  agente_id: number | null;
  bloqueado_en: string | null;
  bloqueado_hasta: string | null;
  creado_en: string | null;
  tiene_aceptada: 0 | 1;
}

export interface PaginaClientes {
  clients: Array<Cliente & { agente_nombre: string | null }>;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
