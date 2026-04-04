"use client";

import React from "react";

interface FormSelectProps {
  name: string;
  placeholder: string;
  options: string[];
  current?: string;
  viewMode: string;
}

export function FormSelect({ name, placeholder, options, current, viewMode }: FormSelectProps) {
  return (
    <form method="GET" className="inline-block relative">
      <input type="hidden" name="view" value={viewMode} />
      <select 
        name={name} 
        value={current || ''}
        onChange={(e) => e.target.form?.submit()}
        className="text-sm font-semibold border-0 ring-1 ring-gray-200 rounded-xl px-4 py-3 bg-white/70 backdrop-blur-md text-campaign-text focus:ring-2 focus:ring-campaign-primary/50 outline-none w-full sm:w-48 shadow-sm cursor-pointer hover:bg-white transition-all appearance-none"
      >
        <option value="">{placeholder}</option>
        {options.map((opt: string) => <option key={opt} value={opt}>{opt}</option>)}
      </select>
    </form>
  );
}
