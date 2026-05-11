"use client";

import { useState, useCallback, useRef } from "react";
import type { FileAttachment } from "@/types/paloma-os";
import { getSSEBaseUrl } from "@/lib/sseUrl";

export interface UploadedFile extends FileAttachment {
  status: "uploading" | "ready" | "error";
  localPreviewUrl?: string;
  errorMessage?: string;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILES = 5;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "text/plain",
  "text/csv",
  "text/markdown",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  // Office: Excel + PowerPoint (backend extrae texto vía openpyxl / python-pptx)
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-powerpoint",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".pdf", ".docx", ".doc", ".txt", ".csv", ".md",
  ".png", ".jpg", ".jpeg", ".webp", ".gif",
  ".xlsx", ".xls", ".pptx", ".ppt",
]);

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function isFileAllowed(file: File): boolean {
  if (ALLOWED_MIME_TYPES.has(file.type)) return true;
  return ALLOWED_EXTENSIONS.has(getFileExtension(file.name));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export { formatFileSize };

export function useFileUpload() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const abortControllers = useRef<Map<string, AbortController>>(new Map());

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const newFiles = Array.from(fileList);

    // Filter and create temp entries
    const validFiles: { tempId: string; file: File }[] = [];

    const toAdd: UploadedFile[] = [];
    for (const file of newFiles) {
      if (!isFileAllowed(file)) continue;
      if (file.size > MAX_FILE_SIZE) continue;

      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const isImage = file.type.startsWith("image/");

      toAdd.push({
        id: tempId,
        name: file.name,
        size: file.size,
        content_type: file.type,
        status: "uploading",
        localPreviewUrl: isImage ? URL.createObjectURL(file) : undefined,
      });

      validFiles.push({ tempId, file });
    }

    if (validFiles.length === 0) return;

    // Add items to state (respecting MAX_FILES)
    setFiles((prev) => {
      const available = MAX_FILES - prev.length;
      return [...prev, ...toAdd.slice(0, available)];
    });

    // Build a SINGLE FormData with ALL files
    const formData = new FormData();
    const tempIds: string[] = [];
    for (const { tempId, file } of validFiles.slice(0, MAX_FILES)) {
      formData.append("files", file);
      tempIds.push(tempId);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000); // 60s timeout
    for (const tid of tempIds) {
      abortControllers.current.set(tid, controller);
    }

    try {
      const uploadUrl = `${getSSEBaseUrl()}/api/chat/upload`;
      const resp = await fetch(uploadUrl, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errorText = await resp.text().catch(() => "");
        throw new Error(`HTTP ${resp.status}: ${errorText || "Error del servidor"}`);
      }

      clearTimeout(timeout);
      const data = await resp.json();
      const uploadedFiles: Array<{
        id: string;
        name: string;
        content_type: string;
        char_count?: number;
        page_count?: number | null;
        thumbnail_url?: string | null;
      }> = data.files || [];
      const errors: Array<{ name: string; error: string }> = data.errors || [];

      // Match uploaded results to temp files by name (not index, which breaks when backend rejects some files)
      const usedUploadIds = new Set<string>();
      setFiles((prev) =>
        prev.map((f) => {
          if (!tempIds.includes(f.id)) return f;

          // Find matching upload result by name
          const uploaded = uploadedFiles.find(
            (u) => u.name === f.name && !usedUploadIds.has(u.id)
          );
          if (uploaded) {
            usedUploadIds.add(uploaded.id);
            abortControllers.current.delete(f.id);
            abortControllers.current.set(uploaded.id, controller);
            return {
              ...f,
              id: uploaded.id,
              status: "ready" as const,
              content_type: uploaded.content_type,
              char_count: uploaded.char_count,
              page_count: uploaded.page_count,
              thumbnail_url: uploaded.thumbnail_url,
            };
          }

          // Check if there's an error for this file
          const err = errors.find((e) => e.name === f.name);
          if (err) {
            return { ...f, status: "error" as const, errorMessage: err.error };
          }

          return { ...f, status: "error" as const, errorMessage: "No se pudo procesar" };
        })
      );
    } catch (error) {
      clearTimeout(timeout);
      if ((error as Error).name === "AbortError") {
        // If aborted by timeout, mark as error instead of silently returning
        setFiles((prev) =>
          prev.map((f) =>
            tempIds.includes(f.id)
              ? { ...f, status: "error" as const, errorMessage: "Tiempo de espera agotado" }
              : f
          )
        );
        return;
      }
      const msg = (error as Error).message || "Error al subir";
      console.error("[FileUpload] Upload error:", error);
      setFiles((prev) =>
        prev.map((f) =>
          tempIds.includes(f.id)
            ? { ...f, status: "error" as const, errorMessage: msg }
            : f
        )
      );
    }
  }, []);

  const removeFile = useCallback((id: string) => {
    setFiles((prev) => {
      const file = prev.find((f) => f.id === id);
      if (file?.localPreviewUrl) URL.revokeObjectURL(file.localPreviewUrl);
      return prev.filter((f) => f.id !== id);
    });
    const controller = abortControllers.current.get(id);
    if (controller) {
      controller.abort();
      abortControllers.current.delete(id);
    }
  }, []);

  const clearFiles = useCallback(() => {
    setFiles((prev) => {
      for (const f of prev) {
        if (f.localPreviewUrl) URL.revokeObjectURL(f.localPreviewUrl);
      }
      return [];
    });
    for (const c of abortControllers.current.values()) c.abort();
    abortControllers.current.clear();
  }, []);

  const getFileIds = useCallback((): string[] => {
    return files
      .filter((f) => f.status === "ready" && !f.id.startsWith("temp-"))
      .map((f) => f.id);
  }, [files]);

  const getFileAttachments = useCallback((): FileAttachment[] => {
    return files
      .filter((f) => f.status === "ready")
      .map(({ id, name, size, content_type, char_count, page_count, thumbnail_url }) => ({
        id, name, size, content_type, char_count, page_count, thumbnail_url,
      }));
  }, [files]);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            const ext = item.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
            const namedFile = new File(
              [file],
              `imagen-pegada-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`,
              { type: item.type }
            );
            imageFiles.push(namedFile);
          }
        }
      }

      if (imageFiles.length > 0) {
        e.preventDefault();
        addFiles(imageFiles);
      }
    },
    [addFiles]
  );

  const hasFiles = files.length > 0;
  const isUploading = files.some((f) => f.status === "uploading");
  const canAttachMore = files.length < MAX_FILES;

  return {
    files,
    addFiles,
    removeFile,
    clearFiles,
    getFileIds,
    getFileAttachments,
    handlePaste,
    hasFiles,
    isUploading,
    canAttachMore,
  };
}
