import { X, Calendar, Phone, Mail, Instagram, MapPin, Building2, Tag, ChevronRight, FileText, AlertCircle, Edit2 } from "lucide-react";

export function DetailPanel({ record, onClose, onAddComment, onAddNote, isManager }: any) {
  if (!record) return null;

  return (
    <div className="fixed inset-y-0 right-0 w-full md:w-[600px] xl:w-[800px] bg-white shadow-2xl z-50 transform transition-transform border-l border-gray-200 overflow-y-auto flex flex-col font-sans">
      <div className="bg-campaign-bg sticky top-0 z-10 border-b border-gray-200 px-6 py-4 flex justify-between items-center shadow-sm">
        <h2 className="text-lg font-black text-campaign-text uppercase tracking-widest">Ficha Política</h2>
        <div className="flex space-x-2">
           <button className="p-2 text-campaign-medium hover:bg-white hover:text-campaign-primary rounded-lg transition-colors border border-transparent hover:border-gray-200 shadow-sm">
             <Edit2 size={18} />
           </button>
           <button onClick={onClose} className="p-2 text-gray-500 hover:bg-gray-200 rounded-lg transition-colors">
             <X size={20} />
           </button>
        </div>
      </div>

      <div className="p-8 flex-1">
         {/* Person Header */}
         <div className="flex items-start space-x-6 border-b border-gray-100 pb-8">
            <div className="w-24 h-24 rounded-2xl bg-[linear-gradient(135deg,#1F3F78_0%,#122B57_100%)] flex items-center justify-center font-black text-white text-3xl shadow-xl shadow-campaign-primary/20">
               {record.name.split(' ').map((n:any)=>n[0]).slice(0,2).join('')}
            </div>
            <div className="flex-1 pt-1">
               <div className="flex items-center space-x-3 mb-2">
                 <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full tracking-wider bg-campaign-primary/10 text-campaign-primary border border-campaign-primary/20">
                   {record.status}
                 </span>
                 <span className="text-[11px] text-campaign-text-sec font-bold tracking-wide flex items-center">
                    <Building2 size={12} className="mr-1" /> {record.party}
                 </span>
               </div>
               <h1 className="text-3xl font-black text-campaign-text tracking-tight">{record.name}</h1>
               <p className="text-lg text-campaign-medium font-bold mt-1 flex items-center">
                  <Tag size={16} className="mr-2" />
                  {record.role} • {record.department}
               </p>
            </div>
         </div>

         {/* Stats and Info Grid */}
         <div className="grid grid-cols-2 gap-6 mt-8">
            <div className="bg-gray-50 border border-gray-100 rounded-2xl p-6">
               <h3 className="text-[11px] font-black uppercase text-campaign-text-sec tracking-widest mb-4">Información de Contacto</h3>
               <div className="space-y-4">
                  <div className="flex items-start">
                     <Phone size={16} className="text-campaign-medium mt-0.5 mr-3" />
                     <div>
                       <p className="text-[10px] text-campaign-text-sec font-bold uppercase tracking-wider">Teléfono</p>
                       <p className="text-sm font-semibold text-campaign-text mt-0.5">{record.contact.phone || 'No registrado'}</p>
                     </div>
                  </div>
                  <div className="flex items-start">
                     <Mail size={16} className="text-campaign-medium mt-0.5 mr-3" />
                     <div>
                       <p className="text-[10px] text-campaign-text-sec font-bold uppercase tracking-wider">Correo</p>
                       <p className="text-sm font-semibold text-campaign-text mt-0.5">{record.contact.email || 'No registrado'}</p>
                     </div>
                  </div>
               </div>
            </div>

            <div className="bg-campaign-bg border border-campaign-primary/10 rounded-2xl p-6 relative overflow-hidden">
               <div className="absolute top-0 right-0 w-32 h-32 bg-campaign-yellow/10 rounded-full blur-2xl -mr-10 -mt-10"></div>
               <h3 className="text-[11px] font-black uppercase text-campaign-primary tracking-widest mb-4">Impacto Electoral</h3>
               <p className="text-4xl font-black text-campaign-dark tracking-tighter tabular-nums">{record.votes}</p>
               <p className="text-xs text-campaign-medium font-bold mt-2 flex items-center">
                  Consolidado en {record.department}
               </p>
            </div>
         </div>

         {/* Social Media */}
         <div className="mt-8 border border-gray-200 rounded-2xl p-6">
            <h3 className="text-[11px] font-black uppercase text-campaign-text-sec tracking-widest mb-4">Redes Sociales</h3>
            <div className="flex space-x-4">
              <a href={record.socials._x} target="_blank" className="p-3 bg-gray-50 hover:bg-gray-100 rounded-xl transition-colors border border-gray-200 text-campaign-text font-bold text-sm flex items-center">
                 𝕏 — @{record.socials._x ? 'Enlace' : 'N/A'}
              </a>
              <a href={record.socials.facebook} target="_blank" className="p-3 bg-[#1877F2]/10 hover:bg-[#1877F2]/20 rounded-xl transition-colors border border-[#1877F2]/20 text-[#1877F2] font-bold text-sm flex items-center">
                 FB — {record.socials.facebook ? 'Enlace' : 'N/A'}
              </a>
              <a href={record.socials.instagram} target="_blank" className="p-3 bg-[#E1306C]/10 hover:bg-[#E1306C]/20 rounded-xl transition-colors border border-[#E1306C]/20 text-[#E1306C] font-bold text-sm flex items-center">
                 <Instagram size={16} className="mr-2" />
                 {record.socials.instagram ? 'Enlace' : 'N/A'}
              </a>
            </div>
         </div>

         {/* Context & Reseña */}
         {record.review && (
            <div className="mt-8">
               <h3 className="text-lg font-black text-campaign-text mb-3">Contexto Político</h3>
               <p className="text-campaign-text-sec text-sm leading-relaxed whitespace-pre-line p-5 bg-yellow-50/50 border-l-4 border-campaign-yellow rounded-r-xl">
                  {record.review}
               </p>
            </div>
         )}
      </div>

      {/* Tabs for Comments and Notes */}
      <div className="border-t border-gray-200 bg-gray-50 mt-auto">
         <div className="flex border-b border-gray-200 px-6">
            <button className="px-6 py-4 font-bold text-sm text-campaign-primary border-b-2 border-campaign-primary">
               Conversación ({0})
            </button>
            {isManager && (
              <button className="px-6 py-4 font-bold text-sm text-gray-500 hover:text-campaign-red border-b-2 border-transparent hover:border-campaign-red/30 transition-colors flex items-center">
                 <AlertCircle size={14} className="mr-2" />
                 Apuntes Privados
              </button>
            )}
         </div>
         <div className="p-6 bg-white min-h-[200px] flex items-center justify-center text-center">
            <div>
              <FileText size={40} className="mx-auto text-gray-300 mb-3" />
              <p className="text-sm font-bold text-gray-400">No hay comentarios aún</p>
              <button className="mt-4 px-4 py-2 bg-campaign-primary/10 text-campaign-primary hover:bg-campaign-primary/20 rounded-lg text-sm font-bold transition-colors">
                Escribir Comentario
              </button>
            </div>
         </div>
      </div>
    </div>
  );
}
