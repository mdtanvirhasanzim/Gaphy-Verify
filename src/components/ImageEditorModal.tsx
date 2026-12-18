import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw, Crop, Sliders, X, Check } from 'lucide-react';
import type { CropRect, ImageAdjustments, SampleSlot } from '../types/verification.ts';
import { DEFAULT_ADJUSTMENTS } from '../lib/sample-presets.ts';

interface ImageEditorModalProps {
  sample: SampleSlot;
  onClose: () => void;
  onApply: (editedDataUrl: string, adjustments: ImageAdjustments) => void;
}

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  sample,
  onClose,
  onApply,
}) => {
  const [adj, setAdj] = useState<ImageAdjustments>({ ...sample.adjustments });
  const [cropMode, setCropMode] = useState<boolean>(Boolean(sample.adjustments.crop));
  const [cropRect, setCropRect] = useState<CropRect>(
    sample.adjustments.crop ?? { x: 0.06, y: 0.06, width: 0.88, height: 0.88 },
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = sample.originalDataUrl;
  }, [sample.originalDataUrl]);

  useEffect(() => {
    if (!imgLoaded || !imgRef.current || !canvasRef.current) return;
    const img = imgRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previewMaxW = 680;
    const scale = Math.min(1, previewMaxW / img.naturalWidth);
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);

    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.filter = `brightness(${adj.brightness}%) contrast(${adj.contrast}%) ${adj.grayscale ? 'grayscale(100%)' : ''}`;
    ctx.translate(w / 2, h / 2);
    ctx.rotate((adj.rotation * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();

    if (cropMode) {
      const cx = cropRect.x * w;
      const cy = cropRect.y * h;
      const cw = cropRect.width * w;
      const ch = cropRect.height * h;

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.rect(cx, cy, cw, ch);
      ctx.fill('evenodd');

      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.restore();
    }
  }, [imgLoaded, adj, cropMode, cropRect]);

  const handleApply = () => {
    const img = imgRef.current;
    if (!img) return;

    const outW = img.naturalWidth;
    const outH = img.naturalHeight;

    // Step 1: Render rotated + adjusted image onto full-res offscreen canvas
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = outW;
    fullCanvas.height = outH;
    const fCtx = fullCanvas.getContext('2d');
    if (!fCtx) return;

    fCtx.fillStyle = '#ffffff';
    fCtx.fillRect(0, 0, outW, outH);
    fCtx.filter = `brightness(${adj.brightness}%) contrast(${adj.contrast}%) ${adj.grayscale ? 'grayscale(100%)' : ''}`;
    fCtx.translate(outW / 2, outH / 2);
    fCtx.rotate((adj.rotation * Math.PI) / 180);
    fCtx.drawImage(img, -outW / 2, -outH / 2, outW, outH);

    let finalDataUrl: string;
    const activeCrop = cropMode ? cropRect : null;

    if (activeCrop) {
      const sx = Math.max(0, Math.round(activeCrop.x * outW));
      const sy = Math.max(0, Math.round(activeCrop.y * outH));
      const sw = Math.max(40, Math.round(activeCrop.width * outW));
      const sh = Math.max(40, Math.round(activeCrop.height * outH));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const cCtx = cropCanvas.getContext('2d');
      if (!cCtx) return;
      cCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      finalDataUrl = cropCanvas.toDataURL('image/jpeg', 0.92);
    } else {
      finalDataUrl = fullCanvas.toDataURL('image/jpeg', 0.92);
    }

    onApply(finalDataUrl, { ...adj, crop: activeCrop });
  };

  const handleReset = () => {
    setAdj({ ...DEFAULT_ADJUSTMENTS });
    setCropMode(false);
    setCropRect({ x: 0.06, y: 0.06, width: 0.88, height: 0.88 });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 id="editor-modal-title" className="text-base font-semibold">
              Pre-Analysis Image Adjustment — Sample {sample.id}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sample.fileName} · Crop margins, correct scan rotation, or normalize ink contrast
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image editor"
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-3">
          <div className="flex items-center justify-center bg-slate-100 p-5 dark:bg-[#0B0E17] lg:col-span-2">
            <canvas
              ref={canvasRef}
              className="max-h-[58vh] max-w-full rounded border border-slate-200 dark:border-slate-800"
            />
          </div>

          <div className="flex flex-col gap-5 border-t border-slate-200 p-5 dark:border-slate-800 lg:border-t-0 lg:border-l">
            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotation Angle
                </span>
                <span className="font-mono">{adj.rotation}°</span>
              </div>
              <div className="mb-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAdj((p) => ({ ...p, rotation: ((p.rotation - 90 + 180) % 360) - 180 }))}
                  className="flex-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  -90° Left
                </button>
                <button
                  type="button"
                  onClick={() => setAdj((p) => ({ ...p, rotation: ((p.rotation + 90 + 180) % 360) - 180 }))}
                  className="flex-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  +90° Right
                </button>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                aria-label="Fine rotation angle"
                value={Math.max(-45, Math.min(45, adj.rotation))}
                onChange={(e) => setAdj((p) => ({ ...p, rotation: Number(e.target.value) }))}
                className="w-full accent-cyan-600"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5" />
                  Exposure & Contrast
                </span>
              </div>
              <label className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Brightness</span>
                <span className="font-mono">{adj.brightness}%</span>
              </label>
              <input
                type="range"
                min={60}
                max={150}
                value={adj.brightness}
                onChange={(e) => setAdj((p) => ({ ...p, brightness: Number(e.target.value) }))}
                className="mb-3 w-full accent-cyan-600"
              />
              <label className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Contrast</span>
                <span className="font-mono">{adj.contrast}%</span>
              </label>
              <input
                type="range"
                min={60}
                max={180}
                value={adj.contrast}
                onChange={(e) => setAdj((p) => ({ ...p, contrast: Number(e.target.value) }))}
                className="w-full accent-cyan-600"
              />
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Crop className="h-3.5 w-3.5" />
                  Crop Region
                </span>
                <button
                  type="button"
                  onClick={() => setCropMode((v) => !v)}
                  className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    cropMode
                      ? 'bg-cyan-600 text-white'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {cropMode ? 'Crop Active' : 'Enable Crop'}
                </button>
              </div>
              {cropMode && (
                <div className="grid grid-cols-2 gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                  <label>
                    Left ({Math.round(cropRect.x * 100)}%)
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={Math.round(cropRect.x * 100)}
                      onChange={(e) => {
                        const x = Number(e.target.value) / 100;
                        setCropRect((c) => ({ ...c, x, width: Math.min(c.width, 1 - x) }));
                      }}
                      className="w-full accent-cyan-600"
                    />
                  </label>
                  <label>
                    Top ({Math.round(cropRect.y * 100)}%)
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={Math.round(cropRect.y * 100)}
                      onChange={(e) => {
                        const y = Number(e.target.value) / 100;
                        setCropRect((c) => ({ ...c, y, height: Math.min(c.height, 1 - y) }));
                      }}
                      className="w-full accent-cyan-600"
                    />
                  </label>
                  <label>
                    Width ({Math.round(cropRect.width * 100)}%)
                    <input
                      type="range"
                      min={25}
                      max={100}
                      value={Math.round(cropRect.width * 100)}
                      onChange={(e) => {
                        const width = Math.min(1 - cropRect.x, Number(e.target.value) / 100);
                        setCropRect((c) => ({ ...c, width }));
                      }}
                      className="w-full accent-cyan-600"
                    />
                  </label>
                  <label>
                    Height ({Math.round(cropRect.height * 100)}%)
                    <input
                      type="range"
                      min={25}
                      max={100}
                      value={Math.round(cropRect.height * 100)}
                      onChange={(e) => {
                        const height = Math.min(1 - cropRect.y, Number(e.target.value) / 100);
                        setCropRect((c) => ({ ...c, height }));
                      }}
                      className="w-full accent-cyan-600"
                    />
                  </label>
                </div>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={adj.grayscale}
                onChange={(e) => setAdj((p) => ({ ...p, grayscale: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 accent-cyan-600"
              />
              Grayscale Ink Enhancement
            </label>

            <div className="mt-auto flex items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="ml-auto inline-flex items-center gap-1.5 rounded bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-700 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                Apply Edits
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
