/* ================================================================
   Modulo Financiero – TypeScript types
   ================================================================ */

export type TipoMovimiento = "ingreso" | "gasto" | "pasivo";

export type EstadoRegistro = "pendiente" | "aprobado" | "rechazado" | "anulado";

export type MetodoPago =
  | "efectivo"
  | "transferencia"
  | "tarjeta_debito"
  | "tarjeta_credito"
  | "nequi"
  | "daviplata"
  | "pse"
  | "paypal"
  | "stripe"
  | "cripto"
  | "cheque"
  | "otro";

export type TipoRecurrencia = "unico" | "mensual" | "anual" | "trimestral" | "semanal";

export interface RegistroFinanciero {
  id: string;
  tipo: TipoMovimiento;
  categoria: string;
  descripcion: string;
  monto: number;
  metodo_pago: MetodoPago;
  fecha: string;
  recurrencia: TipoRecurrencia;
  plataforma_servicio?: string;
  referencia?: string;
  proveedor_beneficiario?: string;
  notas?: string;
  estado: EstadoRegistro;
  comprobante_url?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RegistroCreate {
  tipo: TipoMovimiento;
  categoria: string;
  descripcion: string;
  monto: number;
  metodo_pago: MetodoPago;
  fecha: string;
  recurrencia?: TipoRecurrencia;
  plataforma_servicio?: string;
  referencia?: string;
  proveedor_beneficiario?: string;
  notas?: string;
}

export interface RegistroUpdate extends Partial<RegistroCreate> {}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface ResumenFinanciero {
  ingresos: { total: number; count: number };
  gastos: { total: number; count: number };
  pasivos: { total: number; count: number };
  balance: number;
}

export interface GastoPorCategoria {
  categoria: string;
  total: number;
  count: number;
}

export interface MovimientoPorMes {
  mes: string;
  tipo: TipoMovimiento;
  total: number;
}

/* ================================================================
   Plan de Compras / Adquisiciones
   ================================================================ */

export type EstadoSolicitud = "borrador" | "pendiente" | "aprobado" | "rechazado" | "comprado" | "cancelado";

export type PrioridadSolicitud = "baja" | "media" | "alta" | "urgente";

export interface SolicitudCompra {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  monto_estimado: number;
  prioridad: PrioridadSolicitud;
  estado: EstadoSolicitud;
  justificacion: string;
  proveedor_sugerido?: string;
  url_referencia?: string;
  notas_aprobacion?: string;
  fecha_necesidad?: string;
  solicitado_por: string;
  aprobado_por?: string;
  fecha_aprobacion?: string;
  registro_financiero_id?: string;
  created_at: string;
  updated_at: string;
}

export interface SolicitudCompraCreate {
  titulo: string;
  descripcion: string;
  categoria: string;
  monto_estimado: number;
  prioridad: PrioridadSolicitud;
  justificacion: string;
  proveedor_sugerido?: string;
  url_referencia?: string;
  fecha_necesidad?: string;
}

export interface SolicitudCompraUpdate extends Partial<SolicitudCompraCreate> {}
