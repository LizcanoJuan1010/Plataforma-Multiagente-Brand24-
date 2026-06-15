import { redirect } from "next/navigation";

// Consolidado: el módulo interactivo de presupuesto nacional ahora vive en
// Control Fiscal. Esta ruta se mantiene como redirección para enlaces antiguos.
export default function PresupuestoNacionLegacyPage() {
  redirect("/agentes-control/presupuesto");
}
