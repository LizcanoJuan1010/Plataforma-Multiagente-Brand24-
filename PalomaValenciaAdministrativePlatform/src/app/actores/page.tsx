import { fetchAllRecordsAction } from "@/lib/actions";
import { PageTransition } from "@/components/motion/PageTransition";
import ActoresDirectory from "@/components/actores/ActoresDirectory";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";
import { ModuleInfo } from "@/components/actores/ModuleSelector";

// Map module names to display labels
const MODULE_LABELS: Record<string, string> = {
  senado: "Senado",
  camara: "Camara",
  diputados: "Diputados",
  concejales: "Concejales",
  ediles: "Ediles",
};

function computeModuleMetrics(records: NormalizedPoliticalRecord[]): ModuleInfo[] {
  const byModule: Record<string, { count: number; totalVotes: number }> = {};

  for (const record of records) {
    const key = record.module.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!byModule[key]) byModule[key] = { count: 0, totalVotes: 0 };
    byModule[key].count++;
    byModule[key].totalVotes += record.numericVotes;
  }

  // Fixed order
  const order = ["senado", "camara", "diputados", "concejales", "ediles"];

  return order
    .filter(key => byModule[key])
    .map(key => ({
      key,
      label: MODULE_LABELS[key] || key,
      count: byModule[key].count,
      totalVotes: byModule[key].totalVotes,
    }));
}

export default async function ActoresPage() {
  let records: NormalizedPoliticalRecord[];
  try {
    records = await fetchAllRecordsAction();
  } catch {
    records = [];
  }

  const moduleMetrics = computeModuleMetrics(records);
  const totalRecords = records.length;

  return (
    <PageTransition>
      <ActoresDirectory
        initialRecords={records}
        moduleMetrics={moduleMetrics}
        totalRecords={totalRecords}
      />
    </PageTransition>
  );
}
