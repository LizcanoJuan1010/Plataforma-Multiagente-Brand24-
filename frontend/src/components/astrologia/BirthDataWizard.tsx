"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
  Calendar, Clock, MapPin, ArrowRight, ArrowLeft, Loader2, Sparkles, X, User, Heart,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface GeocodeResult {
  name: string;
  country?: string;
  admin1?: string;
  lat: number;
  lng: number;
  timezone: string;
  display: string;
}

interface InitialProfile {
  subject_id?: string;
  name?: string;
  birth_date?: string;
  birth_time?: string;
  time_unknown?: boolean;
  birth_place?: string;
  lat?: number;
  lng?: number;
  tz_str?: string;
  gender?: string;
  interests?: string[];
  relationship?: string;
}

interface BirthDataWizardProps {
  userId: string;
  onComplete: (subjectId?: string) => void;
  onCancel?: () => void;
  initialName?: string;
  initialProfile?: InitialProfile;
  // mode: "new" abre un sujeto nuevo (genera subject_id en backend);
  //       "edit" hace upsert sobre initialProfile.subject_id.
  mode?: "new" | "edit";
}

const RELATIONSHIPS = [
  { value: "self", label: "Yo mismo/a", icon: "✦" },
  { value: "partner", label: "Mi pareja", icon: "♥" },
  { value: "child", label: "Mi hijo/a", icon: "✧" },
  { value: "parent", label: "Mi padre/madre", icon: "❉" },
  { value: "friend", label: "Una amistad", icon: "❀" },
  { value: "other", label: "Otra persona", icon: "○" },
];

type Step = 1 | 2 | 3;

const GENDERS = [
  { value: "femenino", label: "Femenino" },
  { value: "masculino", label: "Masculino" },
  { value: "no_binario", label: "No binario" },
  { value: "prefiere_no_decir", label: "Prefiero no decir" },
];

const INTEREST_OPTIONS = [
  { value: "amor", label: "Amor y vínculos", icon: "💕" },
  { value: "carrera", label: "Carrera y propósito", icon: "🎯" },
  { value: "espiritualidad", label: "Espiritualidad", icon: "✨" },
  { value: "salud", label: "Salud y energía", icon: "🌿" },
  { value: "creatividad", label: "Creatividad", icon: "🎨" },
  { value: "finanzas", label: "Finanzas y abundancia", icon: "💰" },
];

export function BirthDataWizard({
  userId, onComplete, onCancel, initialName, initialProfile, mode = "edit",
}: BirthDataWizardProps) {
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState(initialProfile?.name || initialName || "");
  const [gender, setGender] = useState<string>(initialProfile?.gender || "");
  const [birthDate, setBirthDate] = useState(initialProfile?.birth_date || "");
  const [relationship, setRelationship] = useState<string>(
    initialProfile?.relationship || (mode === "new" ? "" : "self")
  );

  const [birthTime, setBirthTime] = useState(initialProfile?.birth_time || "12:00");
  const [timeUnknown, setTimeUnknown] = useState(initialProfile?.time_unknown || false);
  const [interests, setInterests] = useState<string[]>(initialProfile?.interests || []);

  const [placeQuery, setPlaceQuery] = useState(initialProfile?.birth_place || "");
  const [placeResults, setPlaceResults] = useState<GeocodeResult[]>([]);
  const [placeSelected, setPlaceSelected] = useState<GeocodeResult | null>(
    initialProfile?.lat && initialProfile?.lng && initialProfile?.tz_str
      ? {
          name: initialProfile.birth_place || "",
          lat: initialProfile.lat,
          lng: initialProfile.lng,
          timezone: initialProfile.tz_str,
          display: initialProfile.birth_place || "",
        }
      : null
  );
  const [searchingPlace, setSearchingPlace] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (placeQuery.trim().length < 2 || placeSelected) {
      setPlaceResults([]);
      return;
    }
    setSearchingPlace(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const r = await fetch(
          `${getSSEBaseUrl()}/api/astrology/geocode?q=${encodeURIComponent(placeQuery)}`
        );
        const data = await r.json();
        setPlaceResults(data.results || []);
      } catch {
        setPlaceResults([]);
      } finally {
        setSearchingPlace(false);
      }
    }, 350);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [placeQuery, placeSelected]);

  const toggleInterest = (v: string) =>
    setInterests((prev) => (prev.includes(v) ? prev.filter((i) => i !== v) : [...prev, v]));

  const canAdvance = useCallback(() => {
    if (step === 1) return name.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(birthDate);
    if (step === 2) return /^\d{2}:\d{2}$/.test(birthTime);
    if (step === 3) return placeSelected !== null;
    return false;
  }, [step, name, birthDate, birthTime, placeSelected]);

  const submit = async () => {
    if (!placeSelected) return;
    setSubmitting(true);
    setError(null);
    try {
      const body = {
        user_id: userId,
        name,
        birth_date: birthDate,
        birth_time: birthTime,
        time_unknown: timeUnknown,
        birth_place: placeSelected.display,
        lat: placeSelected.lat,
        lng: placeSelected.lng,
        tz_str: placeSelected.timezone,
        gender: gender || undefined,
        interests: interests.length > 0 ? interests : undefined,
        relationship: relationship || undefined,
      };
      // mode "new" → POST /birth-profiles (genera subject_id nuevo)
      // mode "edit" → PUT /birth-profiles/{subject_id} si lo tenemos, o POST
      //              /birth-profile (upsert sobre "self") como compat.
      const editingSid = initialProfile?.subject_id;
      let url: string;
      let method: "POST" | "PUT";
      if (mode === "edit" && editingSid) {
        url = `${getSSEBaseUrl()}/api/astrology/birth-profiles/${encodeURIComponent(editingSid)}`;
        method = "PUT";
      } else if (mode === "new") {
        url = `${getSSEBaseUrl()}/api/astrology/birth-profiles`;
        method = "POST";
      } else {
        // Edit sin subject_id → upsert al principal (compat).
        url = `${getSSEBaseUrl()}/api/astrology/birth-profile`;
        method = "POST";
      }
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json().catch(() => ({}));
      onComplete(data.subject_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error guardando perfil");
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6">
      <div className="relative w-full max-w-md sm:max-w-lg bg-[#0f1729] border border-purple-500/20 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 relative px-5 sm:px-7 py-5 border-b border-purple-500/10 bg-gradient-to-br from-purple-500/10 to-amber-500/5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30">
              <Sparkles size={18} className="text-amber-300" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white">Tu carta natal</h2>
              <p className="text-[11px] sm:text-xs text-slate-400">Paso {step} de 3</p>
            </div>
            {onCancel && (
              <button
                onClick={onCancel}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 transition-colors"
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <div className="mt-4 flex gap-1.5">
            {([1, 2, 3] as Step[]).map((s) => (
              <div
                key={s}
                className={`h-1 flex-1 rounded-full transition-all duration-500 ${
                  s <= step ? "bg-gradient-to-r from-purple-500 to-amber-400" : "bg-purple-500/15"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step content (scrollable si crece) */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 sm:py-6">
          {step === 1 && (
            <div className="space-y-4">
              {(mode === "new" || (mode === "edit" && !relationship)) && (
                <div>
                  <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 block">
                    ¿De quién es esta carta?
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RELATIONSHIPS.map((r) => (
                      <button
                        key={r.value}
                        onClick={() => setRelationship(r.value)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-all text-left ${
                          relationship === r.value
                            ? "bg-purple-500/15 border-purple-400/50 text-purple-100"
                            : "bg-[#080E1A] border-purple-500/15 text-slate-400 hover:border-purple-500/30"
                        }`}
                      >
                        <span className="text-amber-300 text-sm">{r.icon}</span>
                        <span className="truncate">{r.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 flex items-center gap-1.5">
                  <User size={11} /> {relationship === "self" ? "¿Cómo te llamas?" : "Nombre"}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tu nombre"
                  className="w-full bg-[#080E1A] border border-purple-500/20 rounded-xl px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-purple-400/50 transition-colors text-sm"
                  maxLength={50}
                  autoFocus
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 flex items-center gap-1.5">
                  <Calendar size={11} /> Fecha de nacimiento
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  min="1900-01-01"
                  max={new Date().toISOString().slice(0, 10)}
                  className="w-full bg-[#080E1A] border border-purple-500/20 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-purple-400/50 transition-colors text-sm"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 block">
                  Identidad <span className="text-slate-500 normal-case tracking-normal text-[10px]">(opcional)</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {GENDERS.map((g) => (
                    <button
                      key={g.value}
                      onClick={() => setGender(gender === g.value ? "" : g.value)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-all text-left ${
                        gender === g.value
                          ? "bg-purple-500/15 border-purple-400/50 text-purple-100"
                          : "bg-[#080E1A] border-purple-500/15 text-slate-400 hover:border-purple-500/30"
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 flex items-center gap-1.5">
                  <Clock size={11} /> Hora de nacimiento
                </label>
                <input
                  type="time"
                  value={birthTime}
                  onChange={(e) => setBirthTime(e.target.value)}
                  disabled={timeUnknown}
                  className="w-full bg-[#080E1A] border border-purple-500/20 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-purple-400/50 transition-colors text-sm disabled:opacity-40"
                  autoFocus
                />
                <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                  4 minutos de diferencia desplazan el Ascendente un grado completo. Si no la sabes, usaremos las 12:00.
                </p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={timeUnknown}
                  onChange={(e) => {
                    setTimeUnknown(e.target.checked);
                    if (e.target.checked) setBirthTime("12:00");
                  }}
                  className="w-4 h-4 rounded border-purple-500/30 bg-[#080E1A] text-purple-500 focus:ring-1 focus:ring-purple-400/50"
                />
                <span className="text-xs text-slate-300 group-hover:text-white transition-colors">
                  No conozco mi hora exacta
                </span>
              </label>

              <div className="pt-3 border-t border-purple-500/10">
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 flex items-center gap-1.5">
                  <Heart size={11} /> Áreas de interés <span className="text-slate-500 normal-case tracking-normal text-[10px]">(opcional, multi)</span>
                </label>
                <p className="text-[11px] text-slate-500 mb-2.5 leading-relaxed">
                  El oráculo priorizará estos temas en sus interpretaciones diarias.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {INTEREST_OPTIONS.map((opt) => {
                    const active = interests.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        onClick={() => toggleInterest(opt.value)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-all ${
                          active
                            ? "bg-amber-500/10 border-amber-400/50 text-amber-100"
                            : "bg-[#080E1A] border-purple-500/15 text-slate-400 hover:border-purple-500/30"
                        }`}
                      >
                        <span className="text-sm">{opt.icon}</span>
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2 flex items-center gap-1.5">
                  <MapPin size={11} /> Lugar de nacimiento
                </label>
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => {
                    setPlaceQuery(e.target.value);
                    setPlaceSelected(null);
                  }}
                  placeholder="Ej: Bogotá, Colombia"
                  className="w-full bg-[#080E1A] border border-purple-500/20 rounded-xl px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-purple-400/50 transition-colors text-sm"
                  autoFocus
                />
              </div>

              {placeSelected ? (
                <div className="px-4 py-3 rounded-xl bg-purple-500/10 border border-purple-500/30">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white">{placeSelected.display}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {placeSelected.lat.toFixed(2)}°, {placeSelected.lng.toFixed(2)}° · {placeSelected.timezone}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setPlaceSelected(null);
                        setPlaceQuery("");
                      }}
                      className="text-[10px] font-bold text-purple-300 hover:text-white"
                    >
                      Cambiar
                    </button>
                  </div>
                </div>
              ) : searchingPlace ? (
                <div className="flex items-center gap-2 px-4 py-3 text-xs text-slate-400">
                  <Loader2 size={14} className="animate-spin" />
                  Buscando…
                </div>
              ) : placeResults.length > 0 ? (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-purple-500/10 divide-y divide-purple-500/10">
                  {placeResults.map((p, i) => (
                    <button
                      key={`${p.lat}-${p.lng}-${i}`}
                      onClick={() => setPlaceSelected(p)}
                      className="w-full text-left px-4 py-2.5 hover:bg-purple-500/10 transition-colors"
                    >
                      <p className="text-sm text-white">{p.display}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">{p.timezone}</p>
                    </button>
                  ))}
                </div>
              ) : placeQuery.trim().length >= 2 ? (
                <p className="text-xs text-slate-500 px-4 py-2">Sin resultados.</p>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 sm:px-7 py-4 border-t border-purple-500/10 flex items-center justify-between gap-3 bg-[#080E1A]/40">
          {step > 1 ? (
            <button
              onClick={() => setStep((s) => (s - 1) as Step)}
              disabled={submitting}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40"
            >
              <ArrowLeft size={14} /> Atrás
            </button>
          ) : (
            <span />
          )}
          {error && <span className="text-[11px] text-red-400">{error}</span>}
          {step < 3 ? (
            <button
              onClick={() => setStep((s) => (s + 1) as Step)}
              disabled={!canAdvance()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-br from-purple-500 to-purple-600 text-white hover:from-purple-400 hover:to-purple-500 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition-all"
            >
              Siguiente <ArrowRight size={14} />
            </button>
          ) : (
            <button
              onClick={submit}
              disabled={!canAdvance() || submitting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Calculando…
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Calcular mi carta
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
