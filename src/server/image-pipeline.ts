import sharp from 'sharp';
import { adaptiveBinarize, extractCvMetrics, removeSaltPepperNoise } from '../lib/cv-math.ts';
import type { CvImageMetrics } from '../types/verification.ts';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface ProcessedSample {
  metrics: CvImageMetrics;
  normalizedBase64: string;
  normalizedMimeType: 'image/jpeg';
  preprocessedPreviewDataUrl: string;
}

export function decodeAndValidateDataUrl(dataUrl: string, label: string): Buffer {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error(`${label}: Invalid image payload. Expected PNG, JPEG, or WEBP data URL.`);
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error(`${label}: Malformed base64 data URL.`);
  }
  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  if (
    !header.includes('image/png') &&
    !header.includes('image/jpeg') &&
    !header.includes('image/jpg') &&
    !header.includes('image/webp')
  ) {
    throw new Error(`${label}: Unsupported image MIME type. Allowed: JPG, JPEG, PNG, WEBP.`);
  }

  const base64Body = dataUrl.slice(commaIdx + 1);
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0) {
    throw new Error(`${label}: Empty image file.`);
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(`${label}: File exceeds the 10 MB maximum upload limit.`);
  }
  return buffer;
}

export async function processHandwritingImage(
  dataUrl: string,
  label: string,
): Promise<ProcessedSample> {
  const rawBuffer = decodeAndValidateDataUrl(dataUrl, label);

  const image = sharp(rawBuffer, { failOn: 'error' });
  const meta = await image.metadata();
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
    throw new Error(`${label}: Decoded file is not a valid JPG, PNG, or WEBP image.`);
  }

  // 1. Produce normalized high-res JPEG (max 768px) for fast deep-vision multimodal inspection
  const normalizedPng = await sharp(rawBuffer)
    .rotate()
    .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
    .normalize()
    .jpeg({ quality: 88 })
    .toBuffer();

  // 2. Produce 480px grayscale raw pixel buffer for deterministic CV preprocessing & feature extraction
  const cvResult = await sharp(rawBuffer)
    .rotate()
    .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .normalise()
    .median(3)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data: grayBuf, info } = cvResult;
  const gray = new Uint8Array(grayBuf.buffer, grayBuf.byteOffset, grayBuf.byteLength);
  const metrics = extractCvMetrics(gray, info.width, info.height);

  // 3. Render clean preprocessed/denoised/binarized PNG preview (ink in deep indigo-slate on crisp white)
  const { binary } = adaptiveBinarize(gray, info.width, info.height);
  const denoised = removeSaltPepperNoise(binary, info.width, info.height);
  const rgba = Buffer.alloc(info.width * info.height * 3);

  for (let i = 0; i < denoised.length; i++) {
    const off = i * 3;
    if (denoised[i] === 1) {
      // Foreground ink stroke
      rgba[off] = 15;
      rgba[off + 1] = 23;
      rgba[off + 2] = 42;
    } else {
      // Normalized paper background
      rgba[off] = 248;
      rgba[off + 1] = 250;
      rgba[off + 2] = 252;
    }
  }

  let previewPipeline = sharp(rgba, {
    raw: { width: info.width, height: info.height, channels: 3 },
  });

  if (Math.abs(metrics.estimatedSkewDeg) >= 1.0) {
    previewPipeline = previewPipeline.rotate(-metrics.estimatedSkewDeg, {
      background: { r: 248, g: 250, b: 252 },
    });
  }

  const preprocessedPng = await previewPipeline.png({ compressionLevel: 7 }).toBuffer();

  return {
    metrics,
    normalizedBase64: normalizedPng.toString('base64'),
    normalizedMimeType: 'image/jpeg',
    preprocessedPreviewDataUrl: `data:image/png;base64,${preprocessedPng.toString('base64')}`,
  };
}
