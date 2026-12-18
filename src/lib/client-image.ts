import type { VerificationReport } from '../types/verification.ts';

/**
 * Estimates the decoded binary byte size of a base64 data URL.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!base64.length) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Computes aspect-preserving target dimensions bounded by maxDimension.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0 || maxDimension <= 0) {
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Builds a deterministic, printable forensic report reference code.
 */
export function generateReportReferenceId(
  report: Pick<VerificationReport, 'createdAt' | 'verdict' | 'calibratedScore' | 'id'>,
): string {
  const datePart = (report.createdAt || new Date().toISOString())
    .slice(0, 10)
    .replace(/-/g, '');
  const verdictCode =
    report.verdict === 'MATCHED' ? 'M' : report.verdict === 'MISMATCHED' ? 'X' : 'I';
  if (typeof report.id === 'number' && Number.isInteger(report.id) && report.id > 0) {
    return `GV-${datePart}-${verdictCode}-${String(report.id).padStart(4, '0')}`;
  }
  const scorePart = String(Math.round(report.calibratedScore)).padStart(3, '0');
  const timeHash = (report.createdAt || '').slice(11, 19).replace(/:/g, '') || '000000';
  return `GV-${datePart}-${verdictCode}${scorePart}-${timeHash}`;
}

export interface CompressOptions {
  maxDimension?: number;
  quality?: number;
  maxBytes?: number;
}

/**
 * Compresses large uploaded images client-side so dual-image API payloads
 * remain safely under Vercel's 4.5 MB serverless request body limit.
 */
export async function compressDataUrlForUpload(
  dataUrl: string,
  options: CompressOptions = {},
): Promise<string> {
  const maxDimension = options.maxDimension ?? 1400;
  const quality = options.quality ?? 0.85;
  const maxBytes = options.maxBytes ?? 1_200_000;

  if (!dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }

  const currentBytes = estimateDataUrlBytes(dataUrl);

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const needsResize = img.naturalWidth > maxDimension || img.naturalHeight > maxDimension;
      const needsCompress = currentBytes > maxBytes;
      if (!needsResize && !needsCompress) {
        resolve(dataUrl);
        return;
      }

      const { width, height } = computeScaledDimensions(
        img.naturalWidth,
        img.naturalHeight,
        maxDimension,
      );
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      // Fill white so transparent PNG/WEBP uploads encode cleanly as JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const compressed = canvas.toDataURL('image/jpeg', quality);
      if (estimateDataUrlBytes(compressed) > maxBytes) {
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      } else {
        resolve(compressed);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
