import { Users, Building2, TrendingUp, AlertCircle, FileText, Download, SortAsc, MapPin, Grid, List } from "lucide-react";
import { fetchRecordsByModuleAction } from "@/lib/actions";
import { NavbarTabs } from "@/components/dashboard/NavbarTabs";
import { DashboardFilters } from "@/components/dashboard/DashboardFilters";
import { RecordModal } from "@/components/dashboard/RecordModal";
import { LazyCharts } from "@/components/dashboard/LazyCharts";
import Link from "next/link";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";
import { notFound } from "next/navigation";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";

export default async function ModuloDashboardPage(props: {
  params: Promise<{ modulo: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;

  const modulo = params.modulo.toLowerCase();
  const validModules = ['senado', 'camara', 'diputados', 'concejales', 'ediles'];

  if (!validModules.includes(modulo)) {
    notFound();
  }

  const currentPage = Number(searchParams.page) || 1;
  const viewMode = searchParams.view === 'table' ? 'table' : 'cards';
  const filterView = typeof searchParams.view === 'string' ? searchParams.view : 'cards';
  const pageSize = viewMode === 'table' ? 20 : 12;

  let allRecords: NormalizedPoliticalRecord[] = [];
  try {
     allRecords = await fetchRecordsByModuleAction(modulo);
  } catch (e) {
     console.error("[ModuloDashboard] Exception:", e);
  }

  // --- SERVER SIDE FILTERING ---
  const qPartido = typeof searchParams.partido === 'string' ? searchParams.partido : '';
  const qDepto = typeof searchParams.departamento === 'string' ? searchParams.departamento : '';
  const qSearch = typeof searchParams.q === 'string' ? searchParams.q : '';
  const qStatus = typeof searchParams.status === 'string' ? searchParams.status : '';
  const qSort = typeof searchParams.sort === 'string' ? searchParams.sort : 'desc';

  let filteredRecords = [...allRecords];

  if (qSearch) {
    const term = qSearch.toLowerCase();
    filteredRecords = filteredRecords.filter(r =>
      r.name.toLowerCase().includes(term) ||
      r.party?.toLowerCase().includes(term) ||
      r.record_id.toLowerCase().includes(term)
    );
  }
  if (qPartido) {
    filteredRecords = filteredRecords.filter(r => r.party?.toLowerCase().includes(qPartido.toLowerCase()));
  }
  if (qDepto) {
    filteredRecords = filteredRecords.filter(r => r.department?.toLowerCase().includes(qDepto.toLowerCase()));
  }
  if (qStatus) {
    filteredRecords = filteredRecords.filter(r => r.status?.toLowerCase() === qStatus.toLowerCase());
  }

  // --- SORTING ---
  filteredRecords.sort((a, b) => {
    if (qSort === 'asc') return a.numericVotes - b.numericVotes;
    return b.numericVotes - a.numericVotes;
  });

  const totalRecords = allRecords.length;

  // Custom vote calculation for Senado 'Lista Cerrada'
  let totalVotes = 0;
  if (modulo === 'senado') {
    const seenParties = new Set<string>();
    totalVotes = allRecords.reduce((acc, r) => {
      const isCerrada = r.party?.toUpperCase().includes('CERRADA') || r.party?.toUpperCase().includes('LISTA CERRADA');
      if (isCerrada) {
        if (seenParties.has(r.party!)) return acc;
        seenParties.add(r.party!);
        return acc + r.numericVotes;
      }
      return acc + r.numericVotes;
    }, 0);
  } else {
    totalVotes = allRecords.reduce((acc, r) => acc + r.numericVotes, 0);
  }

  const departments = new Set(allRecords.map(r => r.department)).size;
  const maxDeps = modulo === 'camara' || modulo === 'senado' ? 32 : departments;

  const totalFiltered = filteredRecords.length;
  const totalPages = Math.ceil(totalFiltered / pageSize);
  const paginatedRecords = filteredRecords.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const uniqueParties = Array.from(new Set(allRecords.map(r => r.party).filter(Boolean)));
  const uniqueDeptos = Array.from(new Set(allRecords.map(r => r.department).filter(Boolean)));

  // Helper to build URL with preserved query params
  const buildCurrentUrl = (overrideParams: Record<string, string>) => {
    const p = new URLSearchParams();
    if (viewMode !== 'cards') p.set('view', viewMode);
    if (qPartido) p.set('partido', qPartido);
    if (qDepto) p.set('departamento', qDepto);
    if (qSearch) p.set('q', qSearch);
    if (qStatus) p.set('status', qStatus);
    if (qSort && qSort !== 'desc') p.set('sort', qSort);
    if (currentPage > 1) p.set('page', currentPage.toString());

    Object.entries(overrideParams).forEach(([k, v]) => {
       if (v === null || v === '') p.delete(k);
       else p.set(k, v);
    });
    return `?${p.toString()}`;
  };

  // Find active record for Modal
  const activeRecordId = typeof searchParams.record === 'string' ? searchParams.record : null;
  const activeRecord = activeRecordId ? allRecords.find(r => r.record_id === activeRecordId) : null;

  // Check if filters are active
  const hasActiveFilters = !!(qSearch || qPartido || qDepto || qStatus);

  return (
    <PageTransition>
    <div className="space-y-6 pb-12 font-sans px-2 relative">
      <NavbarTabs />

      {activeRecord && <RecordModal record={activeRecord} />}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
        <div>
          <h1 className="text-2xl sm:text-4xl font-black text-campaign-text dark:text-foreground tracking-tight capitalize flex items-center">
            Modulo {modulo}
            <span className="ml-3 text-xs bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] px-3 py-1 rounded-full uppercase tracking-widest font-black border border-campaign-primary/20 dark:border-[#4A7AE5]/20">
              Operacion Tactica
            </span>
          </h1>
          <p className="text-sm text-campaign-text-sec mt-2 font-medium">Bases consolidadas para la estrategia de {modulo}.</p>
        </div>
        <div className="flex space-x-2">
          <Link href={buildCurrentUrl({ view: 'cards', page: '1' })} className={`p-3 rounded-xl transition-all ${viewMode === 'cards' ? 'bg-campaign-primary dark:bg-[#4A7AE5] text-white shadow-md' : 'bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground hover:bg-gray-50 dark:hover:bg-[#1c2a47] border border-gray-200 dark:border-[#1e3054]'}`}>
            <Grid size={20} />
          </Link>
          <Link href={buildCurrentUrl({ view: 'table', page: '1' })} className={`p-3 rounded-xl transition-all ${viewMode === 'table' ? 'bg-campaign-primary dark:bg-[#4A7AE5] text-white shadow-md' : 'bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground hover:bg-gray-50 dark:hover:bg-[#1c2a47] border border-gray-200 dark:border-[#1e3054]'}`}>
            <List size={20} />
          </Link>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
        <AnimatedCard index={0}>
          <StatCard title="Total Registros" value={totalRecords.toLocaleString()} icon={<Users size={20} />} trend="Activos en la hoja" />
        </AnimatedCard>
        <AnimatedCard index={1}>
          <StatCard title="Votos del Modulo" value={totalVotes.toLocaleString()} icon={<TrendingUp size={20} />} trend="Exclusivo de esta hoja" highlight />
        </AnimatedCard>
        <AnimatedCard index={2}>
          <StatCard title="Cobertura" value={`${Math.round((departments/maxDeps)*100)}%`} icon={<MapPin size={20} />} trend={`${departments} Sedes operativas`} />
        </AnimatedCard>
      </div>

      {/* Analytics Visual Section */}
      {allRecords.length > 0 && (
        <LazyCharts records={allRecords} modulo={modulo} />
      )}

      {/* Main Content Area */}
      <div className="bg-white dark:bg-[#0f1729] rounded-[32px] shadow-sm border border-gray-200/60 dark:border-[#1e3054] overflow-hidden min-h-[600px] flex flex-col mt-4">

        {/* In-Page Filters */}
        <DashboardFilters
          uniqueParties={uniqueParties}
          uniqueDeptos={uniqueDeptos}
          viewMode={filterView}
        />

        {/* List Content */}
        <div className="p-6 md:p-10 flex-1">
           <div className="flex justify-between items-center mb-8 px-2">
              <div className="flex items-center space-x-3">
                <div className="w-1.5 h-6 bg-campaign-primary rounded-full"></div>
                <h2 className="text-xl font-black text-campaign-text dark:text-foreground tracking-tighter">Listado de Registros</h2>
              </div>
              <span className="text-xs font-black text-campaign-primary dark:text-[#4A7AE5] bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 border border-campaign-primary/10 dark:border-[#4A7AE5]/20 px-4 py-1.5 rounded-full uppercase tracking-widest">
                Mostrando {paginatedRecords.length} de {totalFiltered}
              </span>
           </div>

           {viewMode === 'cards' ? (
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
               {paginatedRecords.map((record, idx) => (
                  <AnimatedCard key={record.record_id} index={idx}>
                    <RecordCard record={record} detailsHref={buildCurrentUrl({ record: record.record_id })} />
                  </AnimatedCard>
               ))}
             </div>
           ) : (
             <div className="overflow-x-auto rounded-2xl border border-gray-100 dark:border-[#1e3054] bg-white dark:bg-[#162036] shadow-sm">
                <table className="w-full text-left text-sm text-campaign-text dark:text-foreground">
                   <thead className="bg-gray-50/80 dark:bg-[#0f1729] text-xs uppercase tracking-widest text-campaign-text-sec font-black border-b border-gray-100 dark:border-[#1e3054] sticky top-0 z-10">
                     <tr>
                       <th className="px-6 py-4">Nombre / Cargo</th>
                       <th className="px-6 py-4">Ubicacion</th>
                       <th className="px-6 py-4">Partido</th>
                       <th className="px-6 py-4">Votos</th>
                       <th className="px-6 py-4 text-right">Acciones</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-gray-50 dark:divide-[#1e3054]">
                     {paginatedRecords.map(record => (
                        <tr key={record.record_id} className="hover:bg-gray-50/50 dark:hover:bg-[#1c2a47] transition-colors odd:bg-gray-50/30 dark:odd:bg-[#0f1729]/50">
                           <td className="px-6 py-4">
                             <p className="font-bold text-campaign-dark dark:text-[#f1f5f9]">{record.name}</p>
                             <p className="text-xs text-campaign-medium dark:text-[#4A7AE5] font-medium mt-0.5">{record.module}</p>
                           </td>
                           <td className="px-6 py-4 font-medium">{record.department}</td>
                           <td className="px-6 py-4">
                             <span className="px-3 py-1 bg-campaign-bg/50 dark:bg-[#4A7AE5]/10 text-campaign-primary dark:text-[#4A7AE5] border border-campaign-primary/10 dark:border-[#4A7AE5]/20 rounded-full text-xs font-black tracking-wider uppercase">
                               {record.party || 'N/A'}
                             </span>
                           </td>
                           <td className="px-6 py-4 font-bold tabular-nums">{record.votes}</td>
                           <td className="px-6 py-4 text-right">
                              <Link href={buildCurrentUrl({ record: record.record_id })} scroll={false} className="inline-block text-white bg-campaign-primary dark:bg-[#4A7AE5] font-bold hover:bg-campaign-dark dark:hover:bg-[#5E8CEF] text-xs uppercase tracking-widest px-4 py-2 rounded-xl transition-colors shadow-sm">
                                Ficha
                              </Link>
                           </td>
                        </tr>
                     ))}
                   </tbody>
                </table>
             </div>
           )}

           {paginatedRecords.length === 0 && (
              <div className="py-24 text-center">
                 <div className="w-20 h-20 bg-gray-50 dark:bg-[#162036] rounded-full flex items-center justify-center mx-auto mb-4 border border-gray-100 dark:border-[#1e3054]">
                   <Users size={32} className="text-gray-300" />
                 </div>
                 <p className="text-gray-400 font-bold uppercase tracking-widest text-xs mb-4">No hay datos que coincidan con los filtros</p>
                 {hasActiveFilters && (
                   <Link
                     href={`/politico/${modulo}`}
                     className="inline-block text-sm font-bold text-campaign-primary hover:text-campaign-dark bg-campaign-primary/5 px-5 py-2.5 rounded-xl border border-campaign-primary/10 transition-colors"
                   >
                     Limpiar Filtros
                   </Link>
                 )}
              </div>
           )}
        </div>

        {/* Pagination UI */}
        {totalPages > 1 && (
          <div className="p-6 border-t border-gray-100/50 dark:border-[#1e3054] bg-white/30 dark:bg-[#0f1729]/50 flex items-center justify-center space-x-2">
            <PaginationLink
              href={buildCurrentUrl({ page: Math.max(1, currentPage - 1).toString() })}
              disabled={currentPage === 1}
              label="Anterior"
            />
            <div className="flex items-center px-4 space-x-1">
               <span className="text-sm font-bold text-campaign-text-sec">Pagina {currentPage} de {totalPages}</span>
            </div>
            <PaginationLink
              href={buildCurrentUrl({ page: Math.min(totalPages, currentPage + 1).toString() })}
              disabled={currentPage === totalPages}
              label="Siguiente"
            />
          </div>
        )}
      </div>
    </div>
    </PageTransition>
  );
}

// Micro components

function PaginationLink({ href, disabled, label }: { href: string; disabled: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all border ${
        disabled
          ? 'bg-gray-50 dark:bg-[#0f1729] text-gray-300 dark:text-slate-600 border-gray-100 dark:border-[#1e3054] pointer-events-none'
          : 'bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground border-gray-200 dark:border-[#1e3054] hover:border-campaign-primary dark:hover:border-[#4A7AE5] hover:shadow-md active:scale-95'
      }`}
    >
      {label}
    </Link>
  );
}

function StatCard({ title, value, icon, trend, highlight }: { title: string; value: string; icon: React.ReactNode; trend: string; highlight?: boolean }) {
  return (
    <div className={`p-6 rounded-3xl border ${highlight ? 'bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#1F3F78] dark:to-[#4A7AE5] text-white border-transparent shadow-xl shadow-campaign-primary/20' : 'bg-white dark:bg-[#162036] border-l-4 border-l-campaign-primary dark:border-l-[#4A7AE5] border-gray-100 dark:border-[#1e3054] shadow-sm'} relative overflow-hidden group`}>
      <div className="flex justify-between items-start mb-4 relative z-10">
        <p className={`text-[10px] font-black uppercase tracking-widest ${highlight ? 'text-white/80' : 'text-campaign-text-sec'}`}>{title}</p>
        <div className={`p-2.5 rounded-2xl ${highlight ? 'bg-white/10 text-campaign-yellow' : 'bg-campaign-bg/80 dark:bg-[#4A7AE520] text-campaign-primary dark:text-[#4A7AE5]'}`}>
          {icon}
        </div>
      </div>
      <h3 className="text-2xl sm:text-4xl font-black tracking-tighter mt-1 relative z-10">{value}</h3>
      <p className={`text-xs mt-3 font-bold relative z-10 ${highlight ? 'text-campaign-yellow/90' : 'text-campaign-medium dark:text-[#4A7AE5]'}`}>{trend}</p>
    </div>
  );
}

function RecordCard({ record, detailsHref }: { record: NormalizedPoliticalRecord; detailsHref: string }) {
  const isImage = record.photoUrl && record.photoUrl.length > 5 && record.photoUrl.includes('http');

  return (
    <div className="bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-[35px] p-7 hover:border-campaign-primary/30 dark:hover:border-[#4A7AE5]/40 hover:shadow-[0_25px_50px_rgba(0,0,0,0.08)] transition-all duration-500 group flex flex-col relative overflow-hidden min-h-[460px]">

       {/* Top Status & Party Row */}
       <div className="flex items-center justify-between mb-6 relative z-10">
          <span className={`text-[10px] font-black uppercase px-3.5 py-1.5 rounded-full tracking-widest border shadow-sm ${
            record.status === 'Electo' ? 'bg-green-100 dark:bg-[#22C55E20] text-green-700 dark:text-[#4ADE80] border-green-200 dark:border-[#22C55E40]' :
            record.status === 'Actual' ? 'bg-campaign-primary dark:bg-[#4A7AE5] text-white border-campaign-primary/20 shadow-campaign-primary/20' :
            'bg-gray-100 dark:bg-[#1c2a47] text-gray-500 dark:text-slate-400 border-gray-100 dark:border-[#1e3054]'
          }`}>
            {record.status}
          </span>
          <div className="flex items-center">
            <span className="w-1.5 h-1.5 rounded-full bg-campaign-primary/40 mr-2"></span>
            <p className="text-[10px] text-campaign-text-sec font-black tracking-widest uppercase truncate max-w-[120px]" title={record.party || 'SIN PARTIDO'}>
              {record.party || 'SIN PARTIDO'}
            </p>
          </div>
       </div>

       {/* Photo & Name Section */}
       <div className="flex flex-col items-center text-center mb-8 relative z-10 flex-1">
         <div className="w-24 h-24 rounded-[30px] bg-white dark:bg-[#0f1729] flex items-center justify-center font-black text-campaign-primary dark:text-[#4A7AE5] text-3xl shadow-xl border border-gray-100 dark:border-[#1e3054] overflow-hidden mb-5 group-hover:scale-110 transition-transform duration-500 ease-out ring-4 ring-gray-50 dark:ring-[#0f1729]">
           {isImage ? (
             <img src={record.photoUrl} alt={record.name} className="w-full h-full object-cover" loading="lazy" />
           ) : (
             record.name.split(' ').filter(Boolean).map(n=>n[0]).slice(0,2).join('').toUpperCase()
           )}
         </div>

         <div className="w-full">
            <h3 className="text-2xl font-black text-campaign-dark dark:text-[#f1f5f9] leading-[1.1] group-hover:text-campaign-primary dark:group-hover:text-[#4A7AE5] transition-colors mb-2 px-2" title={record.name}>
              {record.name}
            </h3>
            <div className="inline-flex items-center px-4 py-1 rounded-full bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 text-campaign-primary/60 dark:text-[#4A7AE5] text-[10px] font-black tracking-[0.2em] uppercase">
              {record.module}
            </div>
         </div>
       </div>

       {/* Data Bento Box */}
       <div className="space-y-3 mb-8 relative z-10">
          <div className="bg-white dark:bg-[#1c2a47] p-4 rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-sm flex items-center group/item hover:bg-gray-50 dark:hover:bg-[#243352] transition-colors">
             <div className="w-10 h-10 rounded-xl bg-campaign-bg dark:bg-[#0f1729] flex items-center justify-center text-campaign-primary dark:text-[#4A7AE5] mr-4 shadow-inner">
                <MapPin size={18} />
             </div>
             <div className="flex-1 min-w-0 text-left">
                <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-0.5">Operacion Territorial</p>
                <p className="text-sm font-bold text-campaign-dark dark:text-[#f1f5f9] truncate">{record.department}</p>
             </div>
          </div>

          <div className="bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 p-4 rounded-2xl border border-campaign-primary/10 dark:border-[#4A7AE5]/20 shadow-sm flex items-center relative overflow-hidden group/item">
             <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#162036] flex items-center justify-center text-campaign-primary dark:text-[#4A7AE5] mr-4 shadow-sm relative z-10">
                <TrendingUp size={18} />
             </div>
             <div className="flex-1 min-w-0 text-left relative z-10">
                <p className="text-[9px] font-black text-campaign-primary/60 dark:text-[#4A7AE5]/70 uppercase tracking-widest mb-0.5">Capital Electoral</p>
                <p className="text-xl font-black text-campaign-primary dark:text-[#4A7AE5] tabular-nums tracking-tighter">{record.votes}</p>
             </div>
             <div className="absolute top-0 right-0 w-20 h-20 -mr-10 -mt-10 bg-campaign-primary/5 rounded-full"></div>
          </div>
       </div>

       <Link
          href={detailsHref}
          scroll={false}
          className="w-full py-5 rounded-3xl bg-campaign-dark dark:bg-[#4A7AE5] text-white font-black text-[11px] uppercase tracking-[0.2em] hover:bg-campaign-primary dark:hover:bg-[#5E8CEF] shadow-xl shadow-campaign-dark/10 active:scale-[0.97] transition-all text-center relative z-10 border border-transparent hover:border-white/20"
       >
         Ver Ficha Completa
       </Link>

       <div className="absolute inset-x-0 bottom-0 h-1/2 opacity-[0.03] pointer-events-none pattern-dots"></div>
    </div>
  );
}
