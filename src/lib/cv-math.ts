import type { CalibrationProfile, CvImageMetrics, Verdict } from '../types/verification.ts';

export function otsuThreshold(histogram: Uint32Array, totalPixels: number): number {
  if (totalPixels <= 0) return 128;
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    sum += i * histogram[i];
  }

  let sumB = 0;
  let wB = 0;
  let maxBetweenVariance = -1;
  let bestThreshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = totalPixels - wB;
    if (wF === 0) break;

    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const diff = mB - mF;
    const betweenVariance = wB * wF * diff * diff;

    if (betweenVariance > maxBetweenVariance) {
      maxBetweenVariance = betweenVariance;
      bestThreshold = t;
    }
  }
  return bestThreshold;
}

/**
 * Adaptive local-mean + Otsu hybrid binarization (1 = foreground ink, 0 = background).
 * Suppresses uneven paper lighting and lined-paper grid artifacts.
 */
export function adaptiveBinarize(
  gray: Uint8Array,
  width: number,
  height: number,
): { binary: Uint8Array; threshold: number; meanBg: number; meanFg: number; stdBg: number } {
  const total = width * height;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    histogram[gray[i]]++;
  }
  const globalT = otsuThreshold(histogram, total);

  // Integral image for fast local window mean (window radius = 14px)
  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const gRow = (y - 1) * width;
    const iRow = y * stride;
    const prevIRow = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += gray[gRow + x - 1];
      integral[iRow + x] = integral[prevIRow + x] + rowSum;
    }
  }

  const radius = Math.max(8, Math.min(20, Math.round(Math.min(width, height) / 28)));
  const binary = new Uint8Array(total);
  let fgSum = 0;
  let fgCount = 0;
  let bgSum = 0;
  let bgSqSum = 0;
  let bgCount = 0;

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const localMean = sum / area;
      const val = gray[y * width + x];

      // Ink must be noticeably darker than local paper AND below a conservative global ceiling
      const localCutoff = localMean - 15;
      const isInk = val < localCutoff && val < Math.min(215, globalT + 20);
      if (isInk) {
        binary[y * width + x] = 1;
        fgSum += val;
        fgCount++;
      } else {
        bgSum += val;
        bgSqSum += val * val;
        bgCount++;
      }
    }
  }

  const meanFg = fgCount > 0 ? fgSum / fgCount : 0;
  const meanBg = bgCount > 0 ? bgSum / bgCount : 255;
  const bgVar = bgCount > 1 ? Math.max(0, bgSqSum / bgCount - meanBg * meanBg) : 1;
  return {
    binary,
    threshold: globalT,
    meanBg,
    meanFg,
    stdBg: Math.sqrt(bgVar),
  };
}

/**
 * 3x3 morphological despeckling: removes isolated single-pixel noise artifacts.
 */
export function removeSaltPepperNoise(binary: Uint8Array, width: number, height: number): Uint8Array {
  const cleaned = new Uint8Array(binary.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (binary[idx] === 0) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          neighbors += binary[(y + dy) * width + (x + dx)];
        }
      }
      if (neighbors >= 2) {
        cleaned[idx] = 1;
      }
    }
  }
  return cleaned;
}

/**
 * Estimates baseline skew angle (-12 deg to +12 deg) by maximizing row-projection variance.
 */
export function estimateSkewAngle(binary: Uint8Array, width: number, height: number): number {
  const cy = height / 2;
  const cx = width / 2;
  const step = width > 300 ? 3 : 2;

  const scoreAngle = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const rowProj = new Float64Array(height);

    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        if (binary[y * width + x] === 1) {
          const yr = Math.round((y - cy) * cosA - (x - cx) * sinA + cy);
          if (yr >= 0 && yr < height) {
            rowProj[yr] += 1;
          }
        }
      }
    }

    let mean = 0;
    for (let i = 0; i < height; i++) mean += rowProj[i];
    mean /= height;

    let variance = 0;
    for (let i = 0; i < height; i++) {
      const d = rowProj[i] - mean;
      variance += d * d;
    }
    return variance;
  };

  let bestAngle = 0;
  let bestVariance = -1;
  for (let deg = -10; deg <= 10; deg += 1) {
    const v = scoreAngle(deg);
    if (v > bestVariance) {
      bestVariance = v;
      bestAngle = deg;
    }
  }

  for (const delta of [-0.5, 0.5]) {
    const candidate = bestAngle + delta;
    const v = scoreAngle(candidate);
    if (v > bestVariance) {
      bestVariance = v;
      bestAngle = candidate;
    }
  }

  return Number(bestAngle.toFixed(1));
}

export function extractCvMetrics(gray: Uint8Array, width: number, height: number): CvImageMetrics {
  const total = width * height;
  const { binary: rawBin, meanBg, meanFg, stdBg } = adaptiveBinarize(gray, width, height);
  const binary = removeSaltPepperNoise(rawBin, width, height);

  let fgPixels = 0;
  for (let i = 0; i < total; i++) fgPixels += binary[i];
  const inkCoverageRatio = Number((fgPixels / Math.max(1, total)).toFixed(4));
  const contrastSnr = Number(((meanBg - meanFg) / Math.max(1, stdBg)).toFixed(2));
  const estimatedSkewDeg = estimateSkewAngle(binary, width, height);

  // Sobel gradients on foreground pixels to estimate stroke slant and curvature
  const slantAngles: number[] = [];
  let axialEnergy = 0;
  let diagonalEnergy = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      // Compute near ink strokes (foreground or 1px border)
      if (
        binary[idx] === 0 &&
        binary[idx - 1] === 0 &&
        binary[idx + 1] === 0 &&
        binary[idx - width] === 0 &&
        binary[idx + width] === 0
      ) {
        continue;
      }

      const tl = gray[(y - 1) * width + (x - 1)];
      const tc = gray[(y - 1) * width + x];
      const tr = gray[(y - 1) * width + (x + 1)];
      const ml = gray[y * width + (x - 1)];
      const mr = gray[y * width + (x + 1)];
      const bl = gray[(y + 1) * width + (x - 1)];
      const bc = gray[(y + 1) * width + x];
      const br = gray[(y + 1) * width + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);
      if (mag < 35) continue;

      // Tangent direction along stroke (perpendicular to gradient)
      let tangentDeg = (Math.atan2(gx, -gy) * 180) / Math.PI;
      if (tangentDeg > 90) tangentDeg -= 180;
      if (tangentDeg < -90) tangentDeg += 180;

      // Focus on near-vertical strokes (-45..+45 deg) which encode handwriting slant
      if (Math.abs(tangentDeg) <= 45) {
        slantAngles.push(tangentDeg);
      }

      const absTan = Math.abs(tangentDeg);
      if (absTan < 15 || absTan > 75) {
        axialEnergy += mag;
      } else {
        diagonalEnergy += mag;
      }
    }
  }

  let meanSlantDeg = 0;
  let slantSpreadDeg = 0;
  if (slantAngles.length > 0) {
    for (const a of slantAngles) meanSlantDeg += a;
    meanSlantDeg /= slantAngles.length;
    let varSlant = 0;
    for (const a of slantAngles) {
      const d = a - meanSlantDeg;
      varSlant += d * d;
    }
    slantSpreadDeg = Math.sqrt(varSlant / slantAngles.length);
  }

  const curvatureIndex = Number(
    (diagonalEnergy / Math.max(1, axialEnergy + diagonalEnergy)).toFixed(3),
  );

  // Horizontal stroke run-lengths for stroke thickness & pressure proxy
  const runLengths: number[] = [];
  for (let y = 0; y < height; y += 2) {
    let run = 0;
    for (let x = 0; x < width; x++) {
      if (binary[y * width + x] === 1) {
        run++;
      } else if (run > 0) {
        if (run <= 24) runLengths.push(run);
        run = 0;
      }
    }
    if (run > 0 && run <= 24) runLengths.push(run);
  }

  let meanStrokeWidthPx = 0;
  let strokeWidthVariance = 0;
  if (runLengths.length > 0) {
    for (const r of runLengths) meanStrokeWidthPx += r;
    meanStrokeWidthPx /= runLengths.length;
    let varSum = 0;
    for (const r of runLengths) {
      const d = r - meanStrokeWidthPx;
      varSum += d * d;
    }
    strokeWidthVariance = varSum / runLengths.length;
  }

  // Horizontal projection for text line segmentation and baseline jitter
  const rowCounts = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    let c = 0;
    for (let x = 0; x < width; x++) c += binary[y * width + x];
    rowCounts[y] = c;
  }

  const lineThreshold = Math.max(3, Math.round(width * 0.01));
  const lines: Array<{ yStart: number; yEnd: number }> = [];
  let inLine = false;
  let lineStart = 0;
  for (let y = 0; y < height; y++) {
    if (rowCounts[y] >= lineThreshold && !inLine) {
      inLine = true;
      lineStart = y;
    } else if (rowCounts[y] < lineThreshold && inLine) {
      if (y - lineStart >= 6) {
        lines.push({ yStart: lineStart, yEnd: y - 1 });
      }
      inLine = false;
    }
  }
  if (inLine && height - lineStart >= 6) {
    lines.push({ yStart: lineStart, yEnd: height - 1 });
  }

  // Measure vertical centroid jitter along detected text lines and inter-word gap ratios
  const sliceJitters: number[] = [];
  const wordGaps: number[] = [];
  const letterGaps: number[] = [];

  for (const line of lines) {
    const lineH = Math.max(1, line.yEnd - line.yStart + 1);
    const numSlices = 6;
    const sliceW = Math.max(8, Math.floor(width / numSlices));
    const centroids: number[] = [];
    for (let s = 0; s < numSlices; s++) {
      const x0 = s * sliceW;
      const x1 = Math.min(width, x0 + sliceW);
      let ySum = 0;
      let cnt = 0;
      for (let y = line.yStart; y <= line.yEnd; y++) {
        for (let x = x0; x < x1; x++) {
          if (binary[y * width + x] === 1) {
            ySum += y;
            cnt++;
          }
        }
      }
      if (cnt > 8) centroids.push(ySum / cnt);
    }
    if (centroids.length >= 2) {
      const meanC = centroids.reduce((a, b) => a + b, 0) / centroids.length;
      const dev =
        Math.sqrt(centroids.reduce((acc, c) => acc + (c - meanC) ** 2, 0) / centroids.length);
      sliceJitters.push(dev);
    }

    // Horizontal whitespace gaps within the line
    let emptyRun = 0;
    let seenInk = false;
    for (let x = 0; x < width; x++) {
      let colInk = 0;
      for (let y = line.yStart; y <= line.yEnd; y++) {
        colInk += binary[y * width + x];
      }
      if (colInk > 0) {
        if (seenInk && emptyRun > 0) {
          const ratio = emptyRun / lineH;
          if (ratio > 0.25 && ratio < 2.2) {
            wordGaps.push(ratio);
          } else if (ratio <= 0.25) {
            letterGaps.push(ratio);
          }
        }
        seenInk = true;
        emptyRun = 0;
      } else if (seenInk) {
        emptyRun++;
      }
    }
  }

  const baselineJitterPx =
    sliceJitters.length > 0
      ? Number((sliceJitters.reduce((a, b) => a + b, 0) / sliceJitters.length).toFixed(2))
      : 0;

  const interWordSpacingRatio =
    wordGaps.length > 0
      ? Number((wordGaps.reduce((a, b) => a + b, 0) / wordGaps.length).toFixed(2))
      : letterGaps.length > 0
        ? Number(Math.max(0.18, letterGaps.reduce((a, b) => a + b, 0) / letterGaps.length).toFixed(2))
        : 0.45;

  // Connected-component labeling (BFS) for character/stroke clusters
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let componentCount = 0;
  const aspectRatios: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const startIdx = y * width + x;
      if (binary[startIdx] === 0 || visited[startIdx] === 1) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let size = 0;

      while (head < tail) {
        const curr = queue[head++];
        const cx = curr % width;
        const cy = (curr - cx) / width;
        size++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cx > 0 && binary[curr - 1] === 1 && visited[curr - 1] === 0) {
          visited[curr - 1] = 1;
          queue[tail++] = curr - 1;
        }
        if (cx + 1 < width && binary[curr + 1] === 1 && visited[curr + 1] === 0) {
          visited[curr + 1] = 1;
          queue[tail++] = curr + 1;
        }
        if (cy > 0 && binary[curr - width] === 1 && visited[curr - width] === 0) {
          visited[curr - width] = 1;
          queue[tail++] = curr - width;
        }
        if (cy + 1 < height && binary[curr + width] === 1 && visited[curr + width] === 0) {
          visited[curr + width] = 1;
          queue[tail++] = curr + width;
        }
      }

      if (size >= 8) {
        componentCount++;
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        if (bw >= 2 && bh >= 3) {
          aspectRatios.push(Math.min(5, bh / bw));
        }
      }
    }
  }

  const aspectRatioMean =
    aspectRatios.length > 0
      ? Number((aspectRatios.reduce((a, b) => a + b, 0) / aspectRatios.length).toFixed(2))
      : 1.0;

  // Quality gate checks
  const qualityIssues: string[] = [];
  if (width < 120 || height < 80) {
    qualityIssues.push('Image resolution is too low for reliable stroke geometry extraction.');
  }
  if (inkCoverageRatio < 0.006) {
    qualityIssues.push('Insufficient handwritten ink detected (blank, cropped, or overly faint sample).');
  }
  if (inkCoverageRatio > 0.55) {
    qualityIssues.push('Excessive foreground density indicates heavy shadow, occlusion, or inverted exposure.');
  }
  if (contrastSnr < 1.55) {
    qualityIssues.push('Low ink-to-paper contrast ratio reduces reliable stroke segmentation.');
  }
  if (componentCount < 8) {
    qualityIssues.push('Fewer than 8 distinct character/stroke clusters detected; sample text is too short.');
  }

  return {
    width,
    height,
    inkCoverageRatio,
    estimatedSkewDeg,
    meanSlantDeg: Number(meanSlantDeg.toFixed(1)),
    slantSpreadDeg: Number(slantSpreadDeg.toFixed(1)),
    meanStrokeWidthPx: Number(meanStrokeWidthPx.toFixed(2)),
    strokeWidthVariance: Number(strokeWidthVariance.toFixed(2)),
    baselineJitterPx,
    estimatedLineCount: lines.length,
    estimatedComponentCount: componentCount,
    aspectRatioMean,
    interWordSpacingRatio,
    curvatureIndex,
    contrastSnr,
    qualityPass: qualityIssues.length === 0,
    qualityIssues,
  };
}

export function computeCvFeatureDistance(
  a: CvImageMetrics,
  b: CvImageMetrics,
): {
  distance: number;
  deltas: {
    slantDeltaDeg: number;
    baselineDeltaDeg: number;
    strokeWidthDeltaPx: number;
    wordSpacingDeltaRatio: number;
    curvatureDelta: number;
    aspectDelta: number;
  };
} {
  const slantDeltaDeg = Number(Math.abs(a.meanSlantDeg - b.meanSlantDeg).toFixed(1));
  const baselineDeltaDeg = Number(Math.abs(a.estimatedSkewDeg - b.estimatedSkewDeg).toFixed(1));
  const strokeWidthDeltaPx = Number(Math.abs(a.meanStrokeWidthPx - b.meanStrokeWidthPx).toFixed(2));
  const wordSpacingDeltaRatio = Number(
    Math.abs(a.interWordSpacingRatio - b.interWordSpacingRatio).toFixed(2),
  );
  const curvatureDelta = Number(Math.abs(a.curvatureIndex - b.curvatureIndex).toFixed(3));
  const aspectDelta = Number(Math.abs(a.aspectRatioMean - b.aspectRatioMean).toFixed(2));

  // Standardized feature vector distance (normalized by empirical intra-writer variance)
  const dSlant = slantDeltaDeg / 14.0;
  const dSlantSpread = Math.abs(a.slantSpreadDeg - b.slantSpreadDeg) / 9.0;
  const dStroke = strokeWidthDeltaPx / 2.6;
  const dAspect = aspectDelta / 0.55;
  const dSpacing = wordSpacingDeltaRatio / 0.45;
  const dCurvature = curvatureDelta / 0.14;
  const dBaselineJitter = Math.abs(a.baselineJitterPx - b.baselineJitterPx) / 3.5;

  const distance = Number(
    Math.sqrt(
      (dSlant ** 2 * 1.4 +
        dSlantSpread ** 2 * 0.8 +
        dStroke ** 2 * 0.7 +
        dAspect ** 2 * 1.2 +
        dSpacing ** 2 * 0.9 +
        dCurvature ** 2 * 1.3 +
        dBaselineJitter ** 2 * 0.7) /
        7.0,
    ).toFixed(3),
  );

  return {
    distance,
    deltas: {
      slantDeltaDeg,
      baselineDeltaDeg,
      strokeWidthDeltaPx,
      wordSpacingDeltaRatio,
      curvatureDelta,
      aspectDelta,
    },
  };
}

export function getThresholdForProfile(profile: CalibrationProfile): number {
  switch (profile) {
    case 'strict':
      return 68;
    case 'tolerant':
      return 48;
    case 'balanced':
    default:
      return 58;
  }
}

export function calibrateVerificationDecision(params: {
  cvDistance: number;
  aiSimilarity: number; // 0..100 from multimodal vision engine
  aiQualitySufficient: boolean;
  aiQualityNotes: string[];
  cvA: CvImageMetrics;
  cvB: CvImageMetrics;
  profile: CalibrationProfile;
}): {
  verdict: Verdict;
  calibratedScore: number;
  scoreInterval: [number, number];
  decisionThreshold: number;
  inconclusiveReasons: string[];
} {
  const decisionThreshold = getThresholdForProfile(params.profile);
  const inconclusiveReasons: string[] = [];

  if (!params.cvA.qualityPass) {
    for (const issue of params.cvA.qualityIssues) {
      inconclusiveReasons.push(`Reference Image A: ${issue}`);
    }
  }
  if (!params.cvB.qualityPass) {
    for (const issue of params.cvB.qualityIssues) {
      inconclusiveReasons.push(`Test Image B: ${issue}`);
    }
  }
  if (!params.aiQualitySufficient) {
    for (const note of params.aiQualityNotes) {
      inconclusiveReasons.push(note);
    }
    if (params.aiQualityNotes.length === 0) {
      inconclusiveReasons.push(
        'Visual inspection determined insufficient legible handwritten evidence to reach a reliable classification.',
      );
    }
  }

  // Convert CV Euclidean feature distance to 0..100 calibrated similarity via logistic kernel
  const cvSimilarity = 100 / (1 + Math.exp(3.2 * (params.cvDistance - 0.72)));
  const clampedAi = Math.max(0, Math.min(100, params.aiSimilarity));
  const rawFused = 0.35 * cvSimilarity + 0.65 * clampedAi;
  const calibratedScore = Math.round(Math.max(2, Math.min(98, rawFused)));

  const halfBand = params.cvA.qualityPass && params.cvB.qualityPass ? 5 : 11;
  const scoreInterval: [number, number] = [
    Math.max(0, calibratedScore - halfBand),
    Math.min(100, calibratedScore + halfBand),
  ];

  const uniqueReasons = Array.from(new Set(inconclusiveReasons));

  // Gray-zone uncertainty band around calibrated decision threshold (+/- 5 points)
  const grayMargin = 5;
  if (uniqueReasons.length > 0) {
    return {
      verdict: 'INCONCLUSIVE',
      calibratedScore,
      scoreInterval,
      decisionThreshold,
      inconclusiveReasons: uniqueReasons,
    };
  }

  if (Math.abs(calibratedScore - decisionThreshold) <= grayMargin) {
    return {
      verdict: 'INCONCLUSIVE',
      calibratedScore,
      scoreInterval,
      decisionThreshold,
      inconclusiveReasons: [
        `Calibrated similarity index (${calibratedScore}) falls within the ±${grayMargin}-point abstention band around the ${decisionThreshold} verification threshold.`,
      ],
    };
  }

  return {
    verdict: calibratedScore > decisionThreshold ? 'MATCHED' : 'MISMATCHED',
    calibratedScore,
    scoreInterval,
    decisionThreshold,
    inconclusiveReasons: [],
  };
}
