import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calibrateVerificationDecision,
  computeCvFeatureDistance,
  extractCvMetrics,
  otsuThreshold,
  removeSaltPepperNoise,
} from './cv-math.ts';

function makeCanvas(width: number, height: number, bg = 245): Uint8Array {
  return new Uint8Array(width * height).fill(bg);
}

function drawLine(
  buf: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness = 2,
  ink = 28,
) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    for (let dy = -thickness; dy <= thickness; dy++) {
      for (let dx = -thickness; dx <= thickness; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px >= 0 && px < width && py >= 0 && py < height) {
          buf[py * width + px] = ink;
        }
      }
    }
  }
}

function makeSyntheticHandwritingSample(slantOffsetX: number, lineSpacing = 36): Uint8Array {
  const w = 320;
  const h = 200;
  const buf = makeCanvas(w, h, 245);
  for (let row = 0; row < 4; row++) {
    const baseY = 30 + row * lineSpacing;
    for (let col = 0; col < 12; col++) {
      const baseX = 20 + col * 22 + (col % 3 === 0 ? 6 : 0);
      drawLine(buf, w, h, baseX, baseY + 18, baseX + slantOffsetX, baseY, 1, 25);
      drawLine(buf, w, h, baseX + slantOffsetX, baseY, baseX + 10, baseY + 18, 1, 25);
    }
  }
  return buf;
}

test('otsuThreshold separates bimodal ink and paper distributions', () => {
  const hist = new Uint32Array(256);
  hist[30] = 500;
  hist[235] = 4500;
  const t = otsuThreshold(hist, 5000);
  assert.ok(t >= 30 && t < 235, `Expected threshold between 30 and 235, got ${t}`);
});

test('removeSaltPepperNoise removes isolated single pixels while preserving strokes', () => {
  const w = 10;
  const h = 10;
  const bin = new Uint8Array(w * h);
  // Isolated noise pixel
  bin[2 * w + 2] = 1;
  // 3x3 stroke block
  bin[6 * w + 6] = 1;
  bin[6 * w + 7] = 1;
  bin[7 * w + 6] = 1;
  bin[7 * w + 7] = 1;

  const cleaned = removeSaltPepperNoise(bin, w, h);
  assert.equal(cleaned[2 * w + 2], 0);
  assert.equal(cleaned[6 * w + 6], 1);
  assert.equal(cleaned[7 * w + 7], 1);
});

test('extractCvMetrics differentiates slanted vs upright handwriting and rejects blank samples', () => {
  const slanted = makeSyntheticHandwritingSample(8);
  const upright = makeSyntheticHandwritingSample(0);
  const blank = makeCanvas(320, 200, 245);

  const mSlant = extractCvMetrics(slanted, 320, 200);
  const mUpright = extractCvMetrics(upright, 320, 200);
  const mBlank = extractCvMetrics(blank, 320, 200);

  assert.equal(mSlant.qualityPass, true);
  assert.equal(mUpright.qualityPass, true);
  assert.equal(mBlank.qualityPass, false);
  assert.ok(mBlank.qualityIssues.length > 0);
  assert.ok(mSlant.estimatedComponentCount >= 10);
  assert.ok(Math.abs(mSlant.meanSlantDeg - mUpright.meanSlantDeg) > 3);
});

test('computeCvFeatureDistance is 0 for identical samples and elevated for divergent styles', () => {
  const sampleA = extractCvMetrics(makeSyntheticHandwritingSample(9), 320, 200);
  const sampleSame = extractCvMetrics(makeSyntheticHandwritingSample(9), 320, 200);
  const sampleDiff = extractCvMetrics(makeSyntheticHandwritingSample(-4), 320, 200);

  const sameDist = computeCvFeatureDistance(sampleA, sampleSame);
  const diffDist = computeCvFeatureDistance(sampleA, sampleDiff);

  assert.equal(sameDist.distance, 0);
  assert.ok(diffDist.distance > 0.3, `Expected divergent distance > 0.3, got ${diffDist.distance}`);
});

test('calibrateVerificationDecision enforces MATCHED, MISMATCHED, and INCONCLUSIVE gates', () => {
  const goodMetrics = extractCvMetrics(makeSyntheticHandwritingSample(7), 320, 200);
  const blankMetrics = extractCvMetrics(makeCanvas(320, 200, 245), 320, 200);

  const matched = calibrateVerificationDecision({
    cvDistance: 0.12,
    aiSimilarity: 88,
    aiQualitySufficient: true,
    aiQualityNotes: [],
    cvA: goodMetrics,
    cvB: goodMetrics,
    profile: 'balanced',
  });
  assert.equal(matched.verdict, 'MATCHED');
  assert.ok(matched.calibratedScore > 63);

  const mismatched = calibrateVerificationDecision({
    cvDistance: 1.45,
    aiSimilarity: 18,
    aiQualitySufficient: true,
    aiQualityNotes: [],
    cvA: goodMetrics,
    cvB: goodMetrics,
    profile: 'balanced',
  });
  assert.equal(mismatched.verdict, 'MISMATCHED');
  assert.ok(mismatched.calibratedScore < 53);

  const inconclusiveQuality = calibrateVerificationDecision({
    cvDistance: 0.1,
    aiSimilarity: 90,
    aiQualitySufficient: true,
    aiQualityNotes: [],
    cvA: goodMetrics,
    cvB: blankMetrics,
    profile: 'balanced',
  });
  assert.equal(inconclusiveQuality.verdict, 'INCONCLUSIVE');
  assert.ok(inconclusiveQuality.inconclusiveReasons.length > 0);

  const inconclusiveBand = calibrateVerificationDecision({
    cvDistance: 0.72,
    aiSimilarity: 60,
    aiQualitySufficient: true,
    aiQualityNotes: [],
    cvA: goodMetrics,
    cvB: goodMetrics,
    profile: 'balanced',
  });
  assert.equal(inconclusiveBand.verdict, 'INCONCLUSIVE');
});
