/* ================================================================
   Modulo Financiero – Constantes y configuracion de UI
   Categorias orientadas a plataforma/app de tecnologia e IA
   ================================================================ */

export const TIPO_CONFIG: Record<string, { label: string; color: string; bg: string; icon: string }> = {
  ingreso: { label: "Ingreso", color: "text-emerald-400", bg: "bg-emerald-500/15 border-emerald-500/30", icon: "TrendingUp" },
  gasto: { label: "Gasto", color: "text-red-400", bg: "bg-red-500/15 border-red-500/30", icon: "TrendingDown" },
  pasivo: { label: "Pasivo", color: "text-amber-400", bg: "bg-amber-500/15 border-amber-500/30", icon: "AlertTriangle" },
};

export const ESTADO_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  pendiente: { label: "Pendiente", color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
  aprobado: { label: "Aprobado", color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/30" },
  rechazado: { label: "Rechazado", color: "text-red-400", bg: "bg-red-400/10 border-red-400/30" },
  anulado: { label: "Anulado", color: "text-slate-400", bg: "bg-slate-400/10 border-slate-400/30" },
};

export const RECURRENCIA_LABELS: Record<string, { label: string; color: string }> = {
  unico: { label: "Pago unico", color: "text-slate-400" },
  semanal: { label: "Semanal", color: "text-cyan-400" },
  mensual: { label: "Mensual", color: "text-blue-400" },
  trimestral: { label: "Trimestral", color: "text-purple-400" },
  anual: { label: "Anual", color: "text-amber-400" },
};

export const METODO_PAGO_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta_debito: "Tarjeta Debito",
  tarjeta_credito: "Tarjeta Credito",
  nequi: "Nequi",
  daviplata: "Daviplata",
  pse: "PSE",
  paypal: "PayPal",
  stripe: "Stripe",
  cripto: "Cripto",
  cheque: "Cheque",
  otro: "Otro",
};

export const CATEGORIAS_INGRESO = [
  { value: "suscripcion", label: "Suscripcion" },
  { value: "venta_servicios", label: "Venta de Servicios" },
  { value: "consultoria", label: "Consultoria" },
  { value: "donacion", label: "Donacion" },
  { value: "patrocinio", label: "Patrocinio" },
  { value: "reembolso", label: "Reembolso" },
  { value: "transferencia", label: "Transferencia" },
  { value: "otro_ingreso", label: "Otro Ingreso" },
];

export const CATEGORIAS_GASTO = [
  { value: "token_ia", label: "Tokens IA (OpenAI, Anthropic, etc.)" },
  { value: "suscripcion_servicio", label: "Suscripcion a Servicio" },
  { value: "hosting_servidor", label: "Hosting / Servidor" },
  { value: "dominio_ssl", label: "Dominio / SSL" },
  { value: "api_externa", label: "API Externa" },
  { value: "cloud_storage", label: "Cloud Storage" },
  { value: "nomina", label: "Nomina" },
  { value: "honorarios", label: "Honorarios" },
  { value: "publicidad", label: "Publicidad / Marketing" },
  { value: "licencia_software", label: "Licencia de Software" },
  { value: "hardware", label: "Hardware / Equipos" },
  { value: "servicios_publicos", label: "Servicios Publicos" },
  { value: "arriendo", label: "Arriendo" },
  { value: "transporte", label: "Transporte" },
  { value: "alimentacion", label: "Alimentacion" },
  { value: "eventos", label: "Eventos" },
  { value: "impuestos", label: "Impuestos" },
  { value: "mantenimiento", label: "Mantenimiento" },
  { value: "otro_gasto", label: "Otro Gasto" },
];

export const CATEGORIAS_PASIVO = [
  { value: "prestamo", label: "Prestamo" },
  { value: "cuenta_por_pagar", label: "Cuenta por Pagar" },
  { value: "deuda_proveedor", label: "Deuda Proveedor" },
  { value: "obligacion_fiscal", label: "Obligacion Fiscal" },
  { value: "otro_pasivo", label: "Otro Pasivo" },
];

export const CATEGORIAS_POR_TIPO: Record<string, { value: string; label: string }[]> = {
  ingreso: CATEGORIAS_INGRESO,
  gasto: CATEGORIAS_GASTO,
  pasivo: CATEGORIAS_PASIVO,
};

// Categorias que tipicamente son suscripciones recurrentes
export const CATEGORIAS_CON_RECURRENCIA = [
  "token_ia",
  "suscripcion_servicio",
  "hosting_servidor",
  "dominio_ssl",
  "api_externa",
  "cloud_storage",
  "licencia_software",
  "suscripcion",
];

export function getCategoriaLabel(tipo: string, categoria: string): string {
  const list = CATEGORIAS_POR_TIPO[tipo] || [];
  return list.find((c) => c.value === categoria)?.label || categoria;
}

/* ================================================================
   Plan de Compras / Adquisiciones
   ================================================================ */

export const ESTADO_SOLICITUD_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  borrador: { label: "Borrador", color: "text-slate-400", bg: "bg-slate-400/10 border-slate-400/30" },
  pendiente: { label: "Pendiente", color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
  aprobado: { label: "Aprobado", color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/30" },
  rechazado: { label: "Rechazado", color: "text-red-400", bg: "bg-red-400/10 border-red-400/30" },
  comprado: { label: "Comprado", color: "text-purple-400", bg: "bg-purple-400/10 border-purple-400/30" },
  cancelado: { label: "Cancelado", color: "text-gray-400", bg: "bg-gray-400/10 border-gray-400/30" },
};

export const PRIORIDAD_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  baja: { label: "Baja", color: "text-slate-400", bg: "bg-slate-400/10 border-slate-400/30" },
  media: { label: "Media", color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
  alta: { label: "Alta", color: "text-amber-400", bg: "bg-amber-400/10 border-amber-400/30" },
  urgente: { label: "Urgente", color: "text-red-400", bg: "bg-red-400/10 border-red-400/30" },
};

export const CATEGORIAS_SOLICITUD = [
  { value: "token_ia", label: "Tokens IA" },
  { value: "suscripcion_servicio", label: "Suscripcion a Servicio" },
  { value: "hosting_servidor", label: "Hosting / Servidor" },
  { value: "dominio_ssl", label: "Dominio / SSL" },
  { value: "api_externa", label: "API Externa" },
  { value: "cloud_storage", label: "Cloud Storage" },
  { value: "licencia_software", label: "Licencia de Software" },
  { value: "hardware", label: "Hardware / Equipos" },
  { value: "publicidad", label: "Publicidad / Marketing" },
  { value: "suministros", label: "Suministros" },
  { value: "otro", label: "Otro" },
];
