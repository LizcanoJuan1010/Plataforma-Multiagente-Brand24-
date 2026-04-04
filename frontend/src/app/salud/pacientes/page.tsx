"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  UserPlus,
  Users,
  Filter,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { Paciente, PaginatedResponse } from "@/lib/salud/types";
import { fetchPacientes } from "@/lib/salud/api";
import { ESTADOS_PACIENTE_OPTIONS } from "@/lib/salud/constants";
import PatientCard from "@/components/salud/pacientes/PatientCard";

export default function PacientesPage() {
  const [patients, setPatients] = useState<Paciente[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const limit = 12;

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res: PaginatedResponse<Paciente> = await fetchPacientes({
        search: search || undefined,
        estado: estadoFilter || undefined,
        page,
        limit,
      });
      setPatients(res.items);
      setTotalPages(res.total_pages);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar pacientes");
      setPatients([]);
    } finally {
      setLoading(false);
    }
  }, [search, estadoFilter, page]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [search, estadoFilter]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-cyan-400">
            Registro de Pacientes
          </h1>
          <p className="text-slate-400 mt-1 text-sm">
            Gestiona los perfiles completos de pacientes.
            {total > 0 && (
              <span className="text-slate-500">
                {" "}
                &middot; {total} paciente{total !== 1 ? "s" : ""} en total
              </span>
            )}
          </p>
        </div>
        <Link
          href="/salud/pacientes/nuevo"
          className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors shrink-0"
        >
          <UserPlus size={18} />
          Nuevo Paciente
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            type="text"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
            placeholder="Buscar por nombre o documento..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="relative">
          <Filter
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <select
            className="bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-8 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
            value={estadoFilter}
            onChange={(e) => setEstadoFilter(e.target.value)}
          >
            <option value="">Todos los estados</option>
            {ESTADOS_PACIENTE_OPTIONS.map((ep) => (
              <option key={ep.codigo} value={ep.codigo}>
                {ep.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={32} className="animate-spin text-blue-400" />
        </div>
      ) : error ? (
        <div className="text-center py-16">
          <p className="text-rose-400 text-sm mb-3">{error}</p>
          <button
            onClick={loadPatients}
            className="text-sm text-blue-400 hover:text-blue-300 font-semibold"
          >
            Reintentar
          </button>
        </div>
      ) : patients.length === 0 ? (
        <div className="col-span-full flex flex-col items-center justify-center py-16 border border-dashed border-slate-700 rounded-2xl">
          <Users className="w-12 h-12 text-slate-600 mb-4" />
          <p className="text-slate-500 text-sm font-medium mb-1">
            No se encontraron pacientes
          </p>
          <p className="text-slate-600 text-xs mb-4">
            {search || estadoFilter
              ? "Intenta con otros filtros de busqueda."
              : "Comienza registrando el primer paciente."}
          </p>
          {!search && !estadoFilter && (
            <Link
              href="/salud/pacientes/nuevo"
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors"
            >
              <UserPlus size={16} />
              Registrar Paciente
            </Link>
          )}
        </div>
      ) : (
        <>
          <AnimatePresence mode="wait">
            <motion.div
              key={`${page}-${search}-${estadoFilter}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {patients.map((p) => (
                <PatientCard key={p.id} paciente={p} />
              ))}
            </motion.div>
          </AnimatePresence>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                  let pageNum: number;
                  if (totalPages <= 7) {
                    pageNum = i + 1;
                  } else if (page <= 4) {
                    pageNum = i + 1;
                  } else if (page >= totalPages - 3) {
                    pageNum = totalPages - 6 + i;
                  } else {
                    pageNum = page - 3 + i;
                  }
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setPage(pageNum)}
                      className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${
                        page === pageNum
                          ? "bg-blue-600 text-white"
                          : "text-slate-400 hover:text-white hover:bg-slate-800"
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
