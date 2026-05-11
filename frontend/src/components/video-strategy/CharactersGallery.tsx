"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Trash2, Upload, X, User, Image as ImageIcon, Loader2 } from "lucide-react";

interface Character {
  slug: string;
  name: string;
  image_count: number;
  images: string[];  // URLs servidas por el backend
  description?: string;
  party?: string;
}

interface CharactersGalleryProps {
  apiUrl: string;
  onCharactersChange?: (chars: Character[]) => void;
}

const slugify = (s: string) =>
  s.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")  // quitar acentos
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);


export function CharactersGallery({ apiUrl, onCharactersChange }: CharactersGalleryProps) {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [uploadingTo, setUploadingTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state para crear personaje
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newParty, setNewParty] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const createFileInputRef = useRef<HTMLInputElement>(null);
  const uploadFileInputRef = useRef<HTMLInputElement>(null);

  // Hardening contra NetworkError transitorio:
  //  - AbortController para no hacer setState tras desmontar (race en cambio de tab).
  //  - 1 retry automático con backoff corto si el primer fetch falla por red.
  //  - El error solo se muestra si AMBOS intentos fallan.
  const fetchCharacters = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    const tryFetch = async () => {
      const res = await fetch(`${apiUrl}/api/video/characters`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    };
    try {
      let data: unknown;
      try {
        data = await tryFetch();
      } catch (firstErr) {
        if ((firstErr as { name?: string })?.name === "AbortError") return;
        // Reintento único tras 800ms — cubre blips de red y rate-limit ocasional.
        await new Promise((r) => setTimeout(r, 800));
        if (signal?.aborted) return;
        data = await tryFetch();
      }
      if (signal?.aborted) return;
      const arr = Array.isArray(data) ? (data as Character[]) : [];
      setCharacters(arr);
      onCharactersChange?.(arr);
    } catch (e: unknown) {
      if ((e as { name?: string })?.name === "AbortError") return;
      const msg = (e as { message?: string })?.message || String(e);
      setError(`Error cargando personajes: ${msg}`);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiUrl, onCharactersChange]);

  useEffect(() => {
    const ac = new AbortController();
    fetchCharacters(ac.signal);
    return () => ac.abort();
  }, [fetchCharacters]);

  const uploadImage = async (slug: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${apiUrl}/api/video/characters/${slug}/images`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }
    return res.json();
  };

  const handleCreate = async () => {
    setError(null);
    if (!newName.trim()) { setError("Nombre requerido"); return; }
    const slug = (newSlug || slugify(newName)).trim();
    if (!slug) { setError("Slug inválido"); return; }

    setCreating(true);
    try {
      // 1. Crear personaje
      const res = await fetch(`${apiUrl}/api/video/characters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          name: newName.trim(),
          description: newDescription.trim(),
          party: newParty.trim(),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      // 2. Subir imágenes pendientes
      for (const f of pendingFiles) {
        try { await uploadImage(slug, f); }
        catch (e: any) { console.error(`upload ${f.name}:`, e); }
      }

      // Reset + refrescar
      setNewName(""); setNewSlug(""); setNewDescription(""); setNewParty("");
      setPendingFiles([]);
      setShowCreateModal(false);
      await fetchCharacters();
    } catch (e: any) {
      setError(e?.message || "Error creando personaje");
    } finally {
      setCreating(false);
    }
  };

  const handleUploadMore = async (slug: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingTo(slug);
    setError(null);
    try {
      for (const f of Array.from(files)) {
        try { await uploadImage(slug, f); }
        catch (e: any) { setError(`${f.name}: ${e.message}`); }
      }
      await fetchCharacters();
    } finally {
      setUploadingTo(null);
    }
  };

  const handleDeleteImage = async (slug: string, url: string) => {
    const filename = url.split("/").pop();
    if (!filename) return;
    if (!confirm(`¿Borrar imagen ${filename}?`)) return;
    try {
      const res = await fetch(`${apiUrl}/api/video/characters/${slug}/images/${filename}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchCharacters();
    } catch (e: any) {
      setError(`Borrar imagen: ${e.message}`);
    }
  };

  const handleDeleteCharacter = async (slug: string, name: string) => {
    if (!confirm(`¿Borrar personaje '${name}' y todas sus imágenes? Esta acción es irreversible.`)) return;
    try {
      const res = await fetch(`${apiUrl}/api/video/characters/${slug}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (expandedSlug === slug) setExpandedSlug(null);
      await fetchCharacters();
    } catch (e: any) {
      setError(`Borrar personaje: ${e.message}`);
    }
  };

  return (
    <div className="bg-[#0f1729] rounded-2xl border border-[#1e3054] p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-violet-500/10 border border-violet-500/20">
            <User size={16} className="text-violet-400" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white">Personajes para Video</h3>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">
              {characters.length} personaje{characters.length !== 1 ? "s" : ""} ·
              {" "}{characters.reduce((acc, c) => acc + c.image_count, 0)} imágenes totales
            </p>
          </div>
        </div>
        <button
          onClick={() => { setShowCreateModal(true); setError(null); }}
          className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 transition-colors"
        >
          <Plus size={14} /> Nuevo personaje
        </button>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center justify-between gap-3">
          <span className="flex-1 min-w-0">{error}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => { setLoading(true); fetchCharacters(); }}
              className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-[11px]"
            >
              Reintentar
            </button>
            <button onClick={() => setError(null)} aria-label="Cerrar"><X size={12} /></button>
          </div>
        </div>
      )}

      {/* Grid de personajes */}
      {loading ? (
        <div className="flex items-center justify-center h-32 gap-2 text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Cargando...
        </div>
      ) : characters.length === 0 ? (
        <div className="text-center py-8 text-slate-500 text-xs">
          No hay personajes aún. Crea uno y sube sus fotos para generar videos con su imagen.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {characters.map((char) => (
            <div
              key={char.slug}
              className={`rounded-xl border transition-all overflow-hidden ${
                expandedSlug === char.slug
                  ? "border-violet-500/50 bg-violet-500/5"
                  : "border-[#1e3054] bg-[#162036] hover:border-violet-500/30"
              }`}
            >
              <button
                onClick={() => setExpandedSlug(expandedSlug === char.slug ? null : char.slug)}
                className="w-full p-3 text-left flex items-center gap-3"
              >
                {char.images.length > 0 ? (
                  <img
                    src={`${apiUrl}${char.images[0]}`}
                    alt={char.name}
                    className="w-12 h-12 rounded-full object-cover border-2 border-slate-700"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-slate-800 border-2 border-slate-700 flex items-center justify-center">
                    <User size={20} className="text-slate-600" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white truncate">{char.name}</p>
                  <p className="text-[10px] text-slate-500 flex items-center gap-1">
                    <ImageIcon size={10} /> {char.image_count} fotos
                    {char.party && <span className="ml-1 px-1.5 py-0.5 rounded bg-slate-700/50">{char.party}</span>}
                  </p>
                </div>
              </button>

              {/* Panel expandido */}
              {expandedSlug === char.slug && (
                <div className="px-3 pb-3 space-y-3 border-t border-[#1e3054]">
                  {/* Galería completa */}
                  <div className="pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Galería ({char.images.length})
                    </p>
                    {char.images.length === 0 ? (
                      <p className="text-[10px] text-slate-500 italic">Sin imágenes. Sube algunas.</p>
                    ) : (
                      <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                        {char.images.map((url) => (
                          <div key={url} className="relative group aspect-square rounded-lg overflow-hidden border border-[#1e3054] bg-[#080E1A]">
                            <img
                              src={`${apiUrl}${url}`}
                              alt=""
                              className="w-full h-full object-cover"
                              onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                            />
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDeleteImage(char.slug, url); }}
                              className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-red-500/80 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-500"
                              title="Borrar imagen"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Acciones */}
                  <div className="flex gap-2">
                    <label className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 cursor-pointer transition-colors">
                      {uploadingTo === char.slug ? (
                        <><Loader2 size={12} className="animate-spin" /> Subiendo…</>
                      ) : (
                        <><Upload size={12} /> Añadir fotos</>
                      )}
                      <input
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => handleUploadMore(char.slug, e.target.files)}
                        disabled={uploadingTo === char.slug}
                      />
                    </label>
                    <button
                      onClick={() => handleDeleteCharacter(char.slug, char.name)}
                      className="flex items-center gap-1 text-xs font-bold px-3 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/20 transition-colors"
                      title="Borrar personaje completo"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  {char.description && (
                    <p className="text-[10px] text-slate-500 italic">{char.description}</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal de creación */}
      {showCreateModal && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowCreateModal(false); }}
        >
          <div className="bg-[#0f1729] rounded-2xl border border-[#1e3054] p-6 w-full max-w-lg space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Nuevo Personaje</h3>
              <button onClick={() => setShowCreateModal(false)}><X size={16} className="text-slate-500" /></button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Nombre</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => { setNewName(e.target.value); if (!newSlug) setNewSlug(slugify(e.target.value)); }}
                placeholder="Ej. María López"
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:border-violet-500/50 outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Slug <span className="text-slate-600">(identificador URL, auto-generado)</span>
              </label>
              <input
                type="text"
                value={newSlug}
                onChange={(e) => setNewSlug(slugify(e.target.value))}
                placeholder="maria_lopez"
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:border-violet-500/50 outline-none font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Partido</label>
                <input
                  type="text"
                  value={newParty}
                  onChange={(e) => setNewParty(e.target.value)}
                  placeholder="Opcional"
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:border-violet-500/50 outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Descripción</label>
                <input
                  type="text"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Opcional"
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:border-violet-500/50 outline-none"
                />
              </div>
            </div>

            {/* Upload fotos al crear */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Fotos del personaje {pendingFiles.length > 0 && <span className="text-violet-300">({pendingFiles.length} seleccionadas)</span>}
              </label>
              <div
                className="border-2 border-dashed border-[#1e3054] hover:border-violet-500/50 rounded-lg p-4 text-center cursor-pointer transition-colors"
                onClick={() => createFileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); }}
                onDrop={(e) => {
                  e.preventDefault();
                  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith("image/"));
                  setPendingFiles(prev => [...prev, ...files]);
                }}
              >
                <Upload size={20} className="text-slate-500 mx-auto mb-1" />
                <p className="text-[10px] text-slate-500">
                  Click o arrastra imágenes aquí (png, jpg, webp · máx 10MB c/u)
                </p>
              </div>
              <input
                ref={createFileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  setPendingFiles(prev => [...prev, ...files]);
                }}
              />
              {pendingFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {pendingFiles.map((f, i) => (
                    <div key={i} className="relative">
                      <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#1e3054] bg-[#080E1A]">
                        <img src={URL.createObjectURL(f)} alt="" className="w-full h-full object-cover" />
                      </div>
                      <button
                        onClick={() => setPendingFiles(prev => prev.filter((_, j) => j !== i))}
                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center"
                      >
                        <X size={8} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
                {error}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowCreateModal(false)}
                className="flex-1 text-xs font-bold px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 border border-white/10 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim()}
                className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-violet-500/30 hover:bg-violet-500/40 text-violet-200 border border-violet-500/40 disabled:opacity-50 transition-colors"
              >
                {creating ? (
                  <><Loader2 size={12} className="animate-spin" /> Creando…</>
                ) : (
                  <><Plus size={12} /> Crear y subir fotos</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
