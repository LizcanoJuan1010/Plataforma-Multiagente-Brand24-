"use client";

import { useState, useRef } from "react";
import { Upload, X, Image, Check } from "lucide-react";
import { uploadComprobante } from "@/lib/financiero/api";

interface Props {
  registroId: string;
  currentUrl?: string | null;
  onUploaded: (url: string) => void;
}

export default function ComprobanteUpload({ registroId, currentUrl, onUploaded }: Props) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(currentUrl || null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Preview
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(file);

    // Upload
    setUploading(true);
    try {
      const res = await uploadComprobante(registroId, file);
      onUploaded(res.comprobante_url);
    } catch (err) {
      console.error("Error uploading comprobante:", err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/*,.pdf"
        onChange={handleFile}
        className="hidden"
      />

      {preview ? (
        <div className="relative rounded-lg overflow-hidden border border-gray-200 dark:border-[#1e3054]">
          <img
            src={preview}
            alt="Comprobante"
            className="w-full h-40 object-cover"
          />
          <div className="absolute top-2 right-2 flex gap-1">
            <button
              onClick={() => fileRef.current?.click()}
              className="p-1.5 rounded-lg bg-black/50 text-white hover:bg-black/70 transition-colors"
              title="Cambiar"
            >
              <Upload size={14} />
            </button>
            <button
              onClick={() => setPreview(null)}
              className="p-1.5 rounded-lg bg-black/50 text-white hover:bg-black/70 transition-colors"
              title="Quitar"
            >
              <X size={14} />
            </button>
          </div>
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <span className="text-white text-sm font-semibold animate-pulse">Subiendo...</span>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full py-6 border-2 border-dashed border-gray-200 dark:border-[#1e3054] rounded-lg flex flex-col items-center gap-2 text-gray-400 dark:text-slate-500 hover:border-blue-400 hover:text-blue-400 transition-colors"
        >
          <Upload size={24} />
          <span className="text-xs font-semibold">Subir foto de comprobante</span>
        </button>
      )}
    </div>
  );
}
