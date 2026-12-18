export type Verdict = 'MATCHED' | 'MISMATCHED' | 'INCONCLUSIVE';

export type CalibrationProfile = 'strict' | 'balanced' | 'tolerant';

export interface CropRect {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export interface ImageAdjustments {
  rotation: number; // degrees (-180..180)
  brightness: number; // 50..150 (%)
  contrast: number; // 50..180 (%)
  crop: CropRect | null;
  grayscale: boolean;
}

export interface SampleSlot {
  id: 'A' | 'B';
  label: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  originalDataUrl: string;
  editedDataUrl: string;
  adjustments: ImageAdjustments;
}

export interface CvImageMetrics {
  width: number;
  height: number;
  inkCoverageRatio: number;
  estimatedSkewDeg: number;
  meanSlantDeg: number;
  slantSpreadDeg: number;
  meanStrokeWidthPx: number;
  strokeWidthVariance: number;
  baselineJitterPx: number;
  estimatedLineCount: number;
  estimatedComponentCount: number;
  aspectRatioMean: number;
  interWordSpacingRatio: number;
  curvatureIndex: number;
  contrastSnr: number;
  qualityPass: boolean;
  qualityIssues: string[];
}

export type CharacteristicStatus = 'match' | 'partial' | 'mismatch' | 'insufficient';

export interface FeatureCharacteristicAnalysis {
  id: number;
  name: string;
  category: 'geometry' | 'dynamics' | 'layout' | 'idiosyncratic';
  status: CharacteristicStatus;
  similarityIndex: number; // 0..100 calibrated
  sampleAObservation: string;
  sampleBObservation: string;
  forensicNote: string;
}

export interface HighlightRegion {
  id: string;
  sample: 'A' | 'B';
  kind: 'match' | 'difference';
  label: string;
  detail: string;
  box: [number, number, number, number]; // [ymin, xmin, ymax, xmax] in 0..1000
}

export interface LetterShapeComparison {
  character: string;
  similarity: number;
  noteA: string;
  noteB: string;
  status: 'match' | 'mismatch';
}

export interface SpacingAndAlignmentSummary {
  baselineDeltaDeg: number;
  slantDeltaDeg: number;
  strokeWidthDeltaPx: number;
  wordSpacingDeltaRatio: number;
  curvatureDelta: number;
  summary: string;
}

export interface VerificationReport {
  id?: number;
  createdAt: string;
  verdict: Verdict;
  calibratedScore: number;
  scoreInterval: [number, number];
  cvDistance: number;
  decisionThreshold: number;
  calibrationProfile: CalibrationProfile;
  trainingConsent: boolean;
  inconclusiveReasons: string[];
  executiveSummary: string;
  methodologyNote: string;
  limitationsNotice: string;
  cvMetricsA: CvImageMetrics;
  cvMetricsB: CvImageMetrics;
  preprocessedPreviewA: string;
  preprocessedPreviewB: string;
  characteristics: FeatureCharacteristicAnalysis[];
  highlights: HighlightRegion[];
  letterShapeComparisons: LetterShapeComparison[];
  spacingAndAlignment: SpacingAndAlignmentSummary;
}

export interface SavedCaseSummary {
  id: number;
  title: string;
  verdict: Verdict;
  calibratedScore: number;
  cvDistance: number;
  thresholdUsed: number;
  trainingConsent: boolean;
  hasImages: boolean;
  report: VerificationReport;
  createdAt: string;
}
