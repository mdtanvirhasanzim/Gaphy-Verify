import { GoogleGenAI } from '@google/genai';
import type {
  CvImageMetrics,
  FeatureCharacteristicAnalysis,
  HighlightRegion,
  LetterShapeComparison,
} from '../types/verification.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 22000 },
});

const MODEL_CANDIDATES = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'] as const;

export class UpstreamAiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'UpstreamAiError';
    this.status = status;
  }
}

interface ParsedSdkError {
  status: number;
  message: string;
  isTransient: boolean;
}

export function summarizeGeminiError(err: unknown): ParsedSdkError {
  if (err instanceof UpstreamAiError) {
    return { status: err.status, message: err.message, isTransient: err.status === 503 || err.status === 429 || err.status === 504 };
  }

  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const data$ = obj && typeof obj.data$ === 'object' && obj.data$ !== null ? (obj.data$ as Record<string, unknown>) : null;
  const dataErr = data$ && typeof data$.error === 'object' && data$.error !== null ? (data$.error as Record<string, unknown>) : null;
  const httpMeta = data$ && typeof data$.httpMeta === 'object' && data$.httpMeta !== null ? (data$.httpMeta as Record<string, unknown>) : null;
  const httpResp = httpMeta && typeof httpMeta.response === 'object' && httpMeta.response !== null ? (httpMeta.response as Record<string, unknown>) : null;

  const rawStatus =
    (typeof obj?.status === 'number' ? obj.status : undefined) ??
    (typeof obj?.statusCode === 'number' ? obj.statusCode : undefined) ??
    (typeof httpResp?.status === 'number' ? httpResp.status : undefined) ??
    (typeof dataErr?.code === 'number' ? dataErr.code : undefined) ??
    502;

  const rawMessage =
    (typeof dataErr?.message === 'string' && dataErr.message) ||
    (typeof obj?.message === 'string' && obj.message) ||
    'AI verification engine encountered an upstream error.';

  const lower = rawMessage.toLowerCase();
  const isTimeout =
    obj?.name === 'APIConnectionTimeoutError' ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    rawStatus === 408 ||
    rawStatus === 504;

  const status = isTimeout ? 504 : rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 502;

  if (status === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      message: 'API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
      isTransient: false,
    };
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message: 'Verification model rate limit reached. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
      isTransient: true,
    };
  }
  if (status === 503 || lower.includes('high demand') || lower.includes('service_unavailable')) {
    return {
      status: 503,
      message: 'The handwriting verification model is temporarily experiencing high demand. Please retry in a few seconds.',
      isTransient: true,
    };
  }
  if (isTimeout) {
    return {
      status: 504,
      message: 'The verification model timed out while analyzing the samples. Please try again.',
      isTransient: true,
    };
  }

  return {
    status,
    message: rawMessage.replace(/^\d{3}\s+/, '').slice(0, 260),
    isTransient: status >= 500,
  };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

export interface AiForensicOutput {
  aiSimilarity: number;
  aiQualitySufficient: boolean;
  aiQualityNotes: string[];
  executiveSummary: string;
  characteristics: FeatureCharacteristicAnalysis[];
  highlights: HighlightRegion[];
  letterShapeComparisons: LetterShapeComparison[];
  spacingSummary: string;
}

const CANONICAL_CHARACTERISTICS: Array<{
  id: number;
  name: string;
  category: 'geometry' | 'dynamics' | 'layout' | 'idiosyncratic';
}> = [
  { id: 1, name: 'Letter shapes and structures', category: 'geometry' },
  { id: 2, name: 'Character formation patterns', category: 'dynamics' },
  { id: 3, name: 'Letter spacing and word spacing', category: 'layout' },
  { id: 4, name: 'Writing slant and inclination', category: 'geometry' },
  { id: 5, name: 'Stroke thickness and pressure indicators', category: 'dynamics' },
  { id: 6, name: 'Baseline alignment', category: 'layout' },
  { id: 7, name: 'Letter height and proportions', category: 'geometry' },
  { id: 8, name: 'Word formation patterns', category: 'layout' },
  { id: 9, name: 'Connecting strokes between letters', category: 'dynamics' },
  { id: 10, name: 'Pen movement patterns inferred from static images', category: 'dynamics' },
  { id: 11, name: 'Individual writing habits', category: 'idiosyncratic' },
  { id: 12, name: 'Similarities in repeated characters', category: 'idiosyncratic' },
  { id: 13, name: 'Curvature and stroke direction', category: 'geometry' },
  { id: 14, name: 'Natural variations in handwriting', category: 'idiosyncratic' },
];

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    aiSimilarity: {
      type: 'number',
      description:
        'Writer-independent structural similarity index from 0 to 100 based on handwriting morphology (not content or paper).',
    },
    aiQualitySufficient: {
      type: 'boolean',
      description:
        'False if either image is blank, printed/typeset rather than handwritten, too blurry, heavily occluded, or contains too little text (< 3 words) for reliable forensic comparison.',
    },
    aiQualityNotes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific image quality or insufficiency issues if aiQualitySufficient is false.',
    },
    executiveSummary: {
      type: 'string',
      description:
        'Objective 2-3 sentence forensic synthesis comparing the two handwriting samples without claiming 100% certainty.',
    },
    spacingSummary: {
      type: 'string',
      description:
        'Concise summary comparing baseline alignment, slant inclination, inter-letter spacing, and word spacing.',
    },
    characteristics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          status: { type: 'string', enum: ['match', 'partial', 'mismatch', 'insufficient'] },
          similarityIndex: { type: 'number' },
          sampleAObservation: { type: 'string' },
          sampleBObservation: { type: 'string' },
          forensicNote: { type: 'string' },
        },
        required: [
          'id',
          'name',
          'status',
          'similarityIndex',
          'sampleAObservation',
          'sampleBObservation',
          'forensicNote',
        ],
      },
    },
    highlights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          sample: { type: 'string', enum: ['A', 'B'] },
          kind: { type: 'string', enum: ['match', 'difference'] },
          label: { type: 'string' },
          detail: { type: 'string' },
          box: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Normalized [ymin, xmin, ymax, xmax] bounding box on a 0..1000 scale.',
          },
        },
        required: ['id', 'sample', 'kind', 'label', 'detail', 'box'],
      },
    },
    letterShapeComparisons: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          character: { type: 'string' },
          similarity: { type: 'number' },
          noteA: { type: 'string' },
          noteB: { type: 'string' },
          status: { type: 'string', enum: ['match', 'mismatch'] },
        },
        required: ['character', 'similarity', 'noteA', 'noteB', 'status'],
      },
    },
  },
  required: [
    'aiSimilarity',
    'aiQualitySufficient',
    'aiQualityNotes',
    'executiveSummary',
    'spacingSummary',
    'characteristics',
    'highlights',
    'letterShapeComparisons',
  ],
};

export async function analyzeHandwritingWithGemini(params: {
  imageABase64: string;
  imageBBase64: string;
  cvA: CvImageMetrics;
  cvB: CvImageMetrics;
  cvDistance: number;
}): Promise<AiForensicOutput> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.',
    );
  }

  const systemInstruction = `You are a Forensic Document Examiner specializing in writer-independent handwriting verification.
Compare Reference Handwriting (Image A, first image) against Test Handwriting (Image B, second image).
CRITICAL RULES:
1. Ignore paper type (lined vs blank vs grid), ink color, background lighting, and semantic text content—focus strictly on writer-independent handwriting mechanics and allography.
2. Evaluate all 14 forensic handwriting characteristics (IDs 1 through 14) with specific visual observations from Image A and Image B.
3. Do NOT claim 100% certainty or absolute probability. Use calibrated forensic language.
4. Set aiQualitySufficient=false if either sample is blurry, illegible, heavily cropped (< 3 legible words), blank, or printed/machine-typeset rather than natural handwriting.
5. Return 4 to 8 localized bounding boxes in highlights using [ymin, xmin, ymax, xmax] scaled 0..1000 pointing to real character formations, ascenders/descenders, loops, or spacing regions in Image A and Image B.
6. Return 4 to 6 repeated characters in letterShapeComparisons comparing how specific letters (e.g. 'a', 'e', 'g', 'r', 't', 'y') are constructed across both samples.`;

  const promptText = `Analyze Image A (Reference) and Image B (Test) using both visual inspection and these extracted computer-vision measurements:
- Image A CV metrics: slant=${params.cvA.meanSlantDeg}° (spread ${params.cvA.slantSpreadDeg}°), strokeWidth=${params.cvA.meanStrokeWidthPx}px, skew=${params.cvA.estimatedSkewDeg}°, baselineJitter=${params.cvA.baselineJitterPx}px, aspectRatio=${params.cvA.aspectRatioMean}, wordSpacingRatio=${params.cvA.interWordSpacingRatio}, curvature=${params.cvA.curvatureIndex}, components=${params.cvA.estimatedComponentCount}, contrastSNR=${params.cvA.contrastSnr}
- Image B CV metrics: slant=${params.cvB.meanSlantDeg}° (spread ${params.cvB.slantSpreadDeg}°), strokeWidth=${params.cvB.meanStrokeWidthPx}px, skew=${params.cvB.estimatedSkewDeg}°, baselineJitter=${params.cvB.baselineJitterPx}px, aspectRatio=${params.cvB.aspectRatioMean}, wordSpacingRatio=${params.cvB.interWordSpacingRatio}, curvature=${params.cvB.curvatureIndex}, components=${params.cvB.estimatedComponentCount}, contrastSNR=${params.cvB.contrastSnr}
- Standardized CV descriptor distance: ${params.cvDistance}

Evaluate all 14 characteristics:
${CANONICAL_CHARACTERISTICS.map((c) => `${c.id}. ${c.name}`).join('\n')}`;

  let lastErr: ParsedSdkError | null = null;
  let rawText: string | undefined;

  for (let i = 0; i < MODEL_CANDIDATES.length; i++) {
    const model = MODEL_CANDIDATES[i];
    try {
      const interaction = await ai.interactions.create(
        {
          model,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'minimal',
          },
          input: [
            { type: 'image', mime_type: 'image/jpeg', data: params.imageABase64 },
            { type: 'image', mime_type: 'image/jpeg', data: params.imageBBase64 },
            { type: 'text', text: promptText },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESPONSE_SCHEMA,
          },
          store: false,
        },
        { timeout: i === 0 ? 15000 : 22000, maxRetries: i === 0 ? 0 : 1 },
      );

      rawText = interaction.output_text?.trim();
      if (!rawText) {
        lastErr = {
          status: 502,
          message: 'Verification model returned an empty response.',
          isTransient: true,
        };
        continue;
      }
      break;
    } catch (err: unknown) {
      const summary = summarizeGeminiError(err);
      lastErr = summary;
      if (!summary.isTransient || i === MODEL_CANDIDATES.length - 1) {
        throw new UpstreamAiError(summary.message, summary.status);
      }
      console.info(
        `Retrying handwriting verification with fallback model after transient ${summary.status} on ${model}.`,
      );
    }
  }

  if (!rawText) {
    throw new UpstreamAiError(
      lastErr?.message || 'Verification model returned an empty response.',
      lastErr?.status || 502,
    );
  }

  let parsed: Omit<AiForensicOutput, 'characteristics'> & {
    characteristics?: Array<{
      id: number;
      name: string;
      status: 'match' | 'partial' | 'mismatch' | 'insufficient';
      similarityIndex: number;
      sampleAObservation: string;
      sampleBObservation: string;
      forensicNote: string;
    }>;
  };
  try {
    parsed = JSON.parse(extractJsonText(rawText));
  } catch {
    throw new UpstreamAiError(
      'Verification model returned an unreadable response format. Please retry.',
      502,
    );
  }

  // Ensure all 14 canonical characteristics are present and cleanly categorized
  const rawCharacteristics = Array.isArray(parsed.characteristics) ? parsed.characteristics : [];
  const byId = new Map(rawCharacteristics.map((c) => [c.id, c]));
  const normalizedCharacteristics: FeatureCharacteristicAnalysis[] = CANONICAL_CHARACTERISTICS.map(
    (canon) => {
      const found = byId.get(canon.id) ?? rawCharacteristics[canon.id - 1];
      return {
        id: canon.id,
        name: canon.name,
        category: canon.category,
        status: found?.status ?? 'insufficient',
        similarityIndex: Math.round(Math.max(0, Math.min(100, found?.similarityIndex ?? 50))),
        sampleAObservation: found?.sampleAObservation ?? 'Observed in reference sample.',
        sampleBObservation: found?.sampleBObservation ?? 'Observed in test sample.',
        forensicNote: found?.forensicNote ?? 'Evaluated against reference baseline.',
      };
    },
  );

  // Sanitize bounding boxes strictly to [0..1000]
  const rawHighlights = Array.isArray(parsed.highlights) ? parsed.highlights : [];
  const sanitizedHighlights: HighlightRegion[] = rawHighlights
    .filter((h) => Array.isArray(h?.box) && h.box.length === 4)
    .slice(0, 10)
    .map((h, idx) => {
      const clamp = (n: number) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0)));
      const ymin = clamp(h.box[0]);
      const xmin = clamp(h.box[1]);
      const ymax = Math.max(ymin + 20, clamp(h.box[2]));
      const xmax = Math.max(xmin + 20, clamp(h.box[3]));
      return {
        id: h.id || `hl-${idx + 1}`,
        sample: h.sample === 'B' ? 'B' : 'A',
        kind: h.kind === 'difference' ? 'difference' : 'match',
        label: h.label || 'Region',
        detail: h.detail || '',
        box: [ymin, xmin, Math.min(1000, ymax), Math.min(1000, xmax)],
      };
    });

  return {
    aiSimilarity: Math.max(0, Math.min(100, Number(parsed.aiSimilarity) || 0)),
    aiQualitySufficient: Boolean(parsed.aiQualitySufficient),
    aiQualityNotes: Array.isArray(parsed.aiQualityNotes) ? parsed.aiQualityNotes : [],
    executiveSummary: parsed.executiveSummary || 'Handwriting comparison completed.',
    spacingSummary: parsed.spacingSummary || 'Spacing and alignment metrics evaluated.',
    characteristics: normalizedCharacteristics,
    highlights: sanitizedHighlights,
    letterShapeComparisons: Array.isArray(parsed.letterShapeComparisons)
      ? parsed.letterShapeComparisons.slice(0, 8)
      : [],
  };
}
