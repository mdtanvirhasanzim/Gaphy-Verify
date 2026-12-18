import React, { useRef, useState } from 'react';
import { Upload, SlidersHorizontal, Trash2, RefreshCw } from 'lucide-react';
import type { SampleSlot } from '../types/verification.ts';
import { DEFAULT_ADJUSTMENTS } from '../lib/sample-presets.ts';

interface SampleUploadCardProps {
  slotId: 'A' | 'B';
  title: string;
  subtitle: string;
  sample: SampleSlot | null;
  onSelectSample: (sample: SampleSlot) => void;
  onRemoveSample: () => void;
  onOpenEditor: () => void;
  onValidationError: (msg: string) => void;
}

const ACCEPTED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_BYTES = 10 * 1024 * 1024;

export const SampleUploadCard: React.FC<SampleUploadCardProps> = ({
  slotId,
  title,
  subtitle,
  sample,
  onSelectSample,
  onRemoveSample,
  onOpenEditor,
  onValidationError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFile = (file: File) => {
    if (!ACCEPTED_MIME_TYPES.has(file.type.toLowerCase())) {
      onValidationError(
        `Sample ${slotId}: Unsupported format "${file.type || 'unknown'}". Allowed formats: JPG, JPEG, PNG, WEBP.`,
      );
      return;
    }
    if (file.size > MAX_BYTES) {
      onValidationError(`Sample ${slotId}: File size exceeds 10 MB maximum limit.`);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      onSelectSample({
        id: slotId,
        label: title,
        fileName: file.name,
        mimeType: file.type,
        fileSizeBytes: file.size,
        originalDataUrl: dataUrl,
        editedDataUrl: dataUrl,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
      });
    };
    reader.onerror = () => {
      onValidationError(`Sample ${slotId}: Could not read selected file.`);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div
      className={`flex flex-col rounded-lg border bg-white transition-colors dark:bg-[#111827] ${
        isDragging
          ? 'border-cyan-500 ring-2 ring-cyan-500/20'
          : 'border-slate-200 dark:border-slate-800'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
        <span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
          Slot {slotId}
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label={`Upload ${title}`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = '';
        }}
      />

      {sample ? (
        <div className="flex flex-1 flex-col p-5">
          <div className="relative flex h-64 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#0B0E17]">
            <img
              src={sample.editedDataUrl}
              alt={`${title} preview`}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full object-contain"
            />
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="max-w-[240px] truncate font-medium text-slate-700 dark:text-slate-300">
              {sample.fileName}
            </span>
            <span className="font-mono">
              {formatBytes(sample.fileSizeBytes)}
              {sample.adjustments.rotation !== 0 ? ` · ${sample.adjustments.rotation}°` : ''}
              {sample.adjustments.crop ? ' · Cropped' : ''}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3.5 dark:border-slate-800">
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Crop & Adjust
            </button>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Replace
            </button>
            <button
              type="button"
              onClick={onRemoveSample}
              aria-label={`Remove Sample ${slotId}`}
              className="ml-auto inline-flex items-center gap-1.5 rounded border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
            <Upload className="h-5 w-5" />
          </div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Drop handwriting scan here
          </p>
          <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
            Supports notebook pages, unlined paper, and scanned documents (JPG, JPEG, PNG, WEBP · Max 10 MB)
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-4 rounded bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
          >
            Select Image {slotId}
          </button>
        </div>
      )}
    </div>
  );
};
