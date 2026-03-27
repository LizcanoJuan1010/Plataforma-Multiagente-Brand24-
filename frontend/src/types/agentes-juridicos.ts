export type AlertaSeveridad = "critica" | "media" | "info";

export interface AlertaJuridica {
  id: string;
  tipo: AlertaSeveridad;
  titulo: string;
  descripcion: string;
  fuente: string;
  fecha: string;
  leida: boolean;
  enlace?: string;
}

export interface NormaMonitoreada {
  id: string;
  tipo: "proyecto_ley" | "decreto" | "sentencia" | "resolucion" | "acuerdo";
  numero: string;
  titulo: string;
  entidad: string;
  estado: "en_tramite" | "aprobado" | "archivado" | "vigente";
  relevancia: AlertaSeveridad;
  fecha_publicacion: string;
  resumen_ia: string;
  impacto_campana: string;
}

export interface RiesgoLegal {
  id: string;
  titulo: string;
  categoria: "penal" | "electoral" | "administrativo" | "disciplinario" | "civil";
  probabilidad: "alta" | "media" | "baja";
  impacto: "alto" | "medio" | "bajo";
  estado: "activo" | "mitigado" | "resuelto";
  descripcion: string;
  recomendacion_ia: string;
  fecha_identificacion: string;
  responsable?: string;
}

export interface ComunicacionJuridica {
  id: string;
  tipo: "derecho_peticion" | "tutela" | "denuncia_penal" | "queja_disciplinaria" | "demanda_electoral";
  asunto: string;
  destinatario: string;
  estado: "borrador_ia" | "en_revision" | "aprobado" | "enviado" | "respondido";
  fecha_creacion: string;
  fecha_limite?: string;
  abogado_revisor?: string;
}

export interface CasoJuridico {
  id: string;
  referencia: string;
  titulo: string;
  tipo: "defensa" | "ofensivo" | "preventivo";
  categoria: "penal" | "electoral" | "administrativo" | "disciplinario" | "tutela";
  estado: "activo" | "en_espera" | "cerrado_favorable" | "cerrado_desfavorable";
  prioridad: "alta" | "media" | "baja";
  descripcion: string;
  abogado_responsable: string;
  fecha_apertura: string;
  proxima_actuacion?: string;
  fecha_proxima_actuacion?: string;
  documentos_count: number;
}
