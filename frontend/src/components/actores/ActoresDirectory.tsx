"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { AnimatePresence } from "framer-motion";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";
import { IAProfile } from "@/types/profiler";
import { ModuleSelector, ModuleInfo } from "./ModuleSelector";
import { PoliticianGrid } from "./PoliticianGrid";
import { ProfileCard } from "./ProfileCard";
import { apiUrl } from "@/lib/apiBase";

interface ActoresDirectoryProps {
  initialRecords: NormalizedPoliticalRecord[];
  moduleMetrics: ModuleInfo[];
  totalRecords: number;
  fetchError?: string | null;
}

export default function ActoresDirectory({ initialRecords, moduleMetrics, totalRecords, fetchError }: ActoresDirectoryProps) {
  // Nivel 1: null (selector de módulos), Nivel 2: string (módulo seleccionado)
  const [activeModule, setActiveModule] = useState<string | null>(null);
  // Nivel 3: record seleccionado para ProfileCard modal
  const [selectedRecord, setSelectedRecord] = useState<NormalizedPoliticalRecord | null>(null);
  // Cached profiles per module
  const [profiles, setProfiles] = useState<Record<string, IAProfile>>({});

  // Group records by module (normalized key)
  const recordsByModule = useMemo(() => {
    const grouped: Record<string, NormalizedPoliticalRecord[]> = {};
    for (const record of initialRecords) {
      const key = record.module.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(record);
    }
    return grouped;
  }, [initialRecords]);

  // Get records for the active module
  const activeRecords = useMemo(() => {
    if (!activeModule) return [];
    return recordsByModule[activeModule.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")] || [];
  }, [activeModule, recordsByModule]);

  // Batch-fetch cached profiles when entering a module
  useEffect(() => {
    if (!activeModule || activeRecords.length === 0) return;

    const ids = activeRecords.map(r => r.record_id).filter(Boolean);
    if (ids.length === 0) return;

    // Fetch in chunks
    const chunkSize = 100;
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += chunkSize) {
      chunks.push(ids.slice(i, i + chunkSize));
    }

    Promise.all(
      chunks.map(chunk =>
        fetch(apiUrl(`/api/profiles/batch?ids=${chunk.join(",")}`))
          .then(r => r.ok ? r.json() : {})
          .catch(() => ({}))
      )
    ).then(results => {
      const merged: Record<string, IAProfile> = {};
      for (const batch of results) {
        for (const [id, profile] of Object.entries(batch)) {
          if (profile) merged[id] = profile as IAProfile;
        }
      }
      setProfiles(prev => ({ ...prev, ...merged }));
    });
  }, [activeModule, activeRecords]);

  const handleProfileUpdated = useCallback((profile: IAProfile) => {
    setProfiles(prev => ({ ...prev, [profile.record_id]: profile }));
  }, []);

  const handleModuleSelect = useCallback((moduleKey: string) => {
    setActiveModule(moduleKey);
  }, []);

  const handleBack = useCallback(() => {
    setActiveModule(null);
  }, []);

  const handleRecordSelect = useCallback((record: NormalizedPoliticalRecord) => {
    setSelectedRecord(record);
  }, []);

  const handleCloseProfile = useCallback(() => {
    setSelectedRecord(null);
  }, []);

  // Find the label for the active module
  const activeModuleLabel = useMemo(() => {
    if (!activeModule) return "";
    const info = moduleMetrics.find(m => m.key === activeModule);
    return info?.label || activeModule;
  }, [activeModule, moduleMetrics]);

  return (
    <div className="pb-12 font-sans">
      <AnimatePresence mode="wait">
        {/* Nivel 1: Module Selector */}
        {!activeModule && (
          <ModuleSelector
            key="module-selector"
            modules={moduleMetrics}
            totalRecords={totalRecords}
            onSelect={handleModuleSelect}
            fetchError={fetchError}
          />
        )}

        {/* Nivel 2: Politician Grid */}
        {activeModule && (
          <PoliticianGrid
            key={`grid-${activeModule}`}
            moduleLabel={activeModuleLabel}
            records={activeRecords}
            profiles={profiles}
            onBack={handleBack}
            onSelect={handleRecordSelect}
          />
        )}
      </AnimatePresence>

      {/* Nivel 3: Profile Modal (overlays on top) */}
      {selectedRecord && (
        <ProfileCard
          record={selectedRecord}
          cachedProfile={profiles[selectedRecord.record_id] || null}
          onClose={handleCloseProfile}
          onProfileUpdated={handleProfileUpdated}
        />
      )}
    </div>
  );
}
