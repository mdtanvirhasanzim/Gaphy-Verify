import type { ImageAdjustments, SampleSlot } from '../types/verification.ts';

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  rotation: 0,
  brightness: 100,
  contrast: 100,
  crop: null,
  grayscale: false,
};

export const SAMPLE_IMAGES = {
  refCursiveA: '/src/assets/images/sample_ref_cursive_a_1797601845897.jpg',
  testCursiveMatch: '/src/assets/images/sample_test_cursive_match_1797601845092.jpg',
  testPrintMismatch: '/src/assets/images/sample_test_print_mismatch_1797601845801.jpg',
};

export async function urlToDataUrl(url: string): Promise<{ dataUrl: string; sizeBytes: number }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load sample asset: ${url}`);
  }
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read sample image.'));
    reader.readAsDataURL(blob);
  });
  return { dataUrl, sizeBytes: blob.size };
}

/**
 * Generates a realistic low-contrast, blurry, insufficient 2-word fragment PNG
 * on an offscreen canvas to test the INCONCLUSIVE quality-rejection gate.
 */
export function createDegradedInconclusiveSample(): { dataUrl: string; sizeBytes: number } {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', sizeBytes: 0 };
  }

  // Dim shadowed uneven paper background
  const grad = ctx.createLinearGradient(0, 0, 480, 360);
  grad.addColorStop(0, '#9ca3af');
  grad.addColorStop(0.55, '#b4b9c2');
  grad.addColorStop(1, '#6b7280');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 480, 360);

  // Subtle paper grain noise
  for (let i = 0; i < 1800; i++) {
    const x = (i * 73) % 480;
    const y = (i * 137) % 360;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Faint, heavily blurred fragment of only two partial words
  ctx.save();
  ctx.filter = 'blur(3.2px)';
  ctx.strokeStyle = 'rgba(75, 85, 99, 0.42)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(28, 175);
  ctx.quadraticCurveTo(45, 152, 62, 176);
  ctx.quadraticCurveTo(75, 190, 90, 168);
  ctx.moveTo(118, 172);
  ctx.quadraticCurveTo(132, 156, 146, 175);
  ctx.stroke();
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const sizeBytes = Math.round((dataUrl.length * 3) / 4);
  return { dataUrl, sizeBytes };
}

export async function loadPresetPair(
  preset: 'matched' | 'mismatched' | 'inconclusive',
): Promise<{ sampleA: SampleSlot; sampleB: SampleSlot }> {
  const ref = await urlToDataUrl(SAMPLE_IMAGES.refCursiveA);

  const sampleA: SampleSlot = {
    id: 'A',
    label: 'Reference Handwriting (Image A)',
    fileName: 'reference_notebook_cursive.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: ref.sizeBytes,
    originalDataUrl: ref.dataUrl,
    editedDataUrl: ref.dataUrl,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
  };

  if (preset === 'matched') {
    const test = await urlToDataUrl(SAMPLE_IMAGES.testCursiveMatch);
    return {
      sampleA,
      sampleB: {
        id: 'B',
        label: 'Test Handwriting (Image B)',
        fileName: 'test_stationery_cursive.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: test.sizeBytes,
        originalDataUrl: test.dataUrl,
        editedDataUrl: test.dataUrl,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
      },
    };
  }

  if (preset === 'mismatched') {
    const test = await urlToDataUrl(SAMPLE_IMAGES.testPrintMismatch);
    return {
      sampleA,
      sampleB: {
        id: 'B',
        label: 'Test Handwriting (Image B)',
        fileName: 'test_graph_block_print.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: test.sizeBytes,
        originalDataUrl: test.dataUrl,
        editedDataUrl: test.dataUrl,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
      },
    };
  }

  const degraded = createDegradedInconclusiveSample();
  return {
    sampleA,
    sampleB: {
      id: 'B',
      label: 'Test Handwriting (Image B)',
      fileName: 'degraded_faint_fragment.png',
      mimeType: 'image/png',
      fileSizeBytes: degraded.sizeBytes,
      originalDataUrl: degraded.dataUrl,
      editedDataUrl: degraded.dataUrl,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
    },
  };
}
