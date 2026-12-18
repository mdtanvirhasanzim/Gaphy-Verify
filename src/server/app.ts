import express from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  createCaseForUser,
  deleteCaseForUser,
  getCaseByIdForUser,
  getOrCreateUser,
  listCasesForUser,
  scrubCaseImagesForUser,
} from '../db/cases.ts';
import { processHandwritingImage } from './image-pipeline.ts';
import { analyzeHandwritingWithGemini, summarizeGeminiError } from './ai-verifier.ts';
import {
  calibrateVerificationDecision,
  computeCvFeatureDistance,
} from '../lib/cv-math.ts';
import type { CalibrationProfile, VerificationReport } from '../types/verification.ts';

export const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Security headers (preserve iframe embedding for AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/verify', async (req, res) => {
  try {
    const { imageA, imageB, calibrationProfile, trainingConsent } = req.body ?? {};
    if (typeof imageA !== 'string' || typeof imageB !== 'string') {
      res.status(400).json({ error: 'Both Reference Image A and Test Image B are required.' });
      return;
    }

    const profile: CalibrationProfile =
      calibrationProfile === 'strict' || calibrationProfile === 'tolerant'
        ? calibrationProfile
        : 'balanced';

    // 1. Validate, normalize, denoise, binarize, and extract CV features for both samples
    let procA;
    let procB;
    try {
      [procA, procB] = await Promise.all([
        processHandwritingImage(imageA, 'Reference Image A'),
        processHandwritingImage(imageB, 'Test Image B'),
      ]);
    } catch (imgErr: unknown) {
      const msg = imgErr instanceof Error ? imgErr.message : 'Invalid image upload.';
      res.status(400).json({ error: msg });
      return;
    }

    const { distance: cvDistance, deltas } = computeCvFeatureDistance(
      procA.metrics,
      procB.metrics,
    );

    // 2. If deterministic CV quality gate already rejected either sample, return calibrated INCONCLUSIVE report immediately
    const cvQualityFailed = !procA.metrics.qualityPass || !procB.metrics.qualityPass;
    let aiResult;
    if (cvQualityFailed) {
      const reasons = [
        ...procA.metrics.qualityIssues.map((i) => `Reference Image A: ${i}`),
        ...procB.metrics.qualityIssues.map((i) => `Test Image B: ${i}`),
      ];
      const canonicalNames = [
        ['Letter shapes and structures', 'geometry'],
        ['Character formation patterns', 'dynamics'],
        ['Letter spacing and word spacing', 'layout'],
        ['Writing slant and inclination', 'geometry'],
        ['Stroke thickness and pressure indicators', 'dynamics'],
        ['Baseline alignment', 'layout'],
        ['Letter height and proportions', 'geometry'],
        ['Word formation patterns', 'layout'],
        ['Connecting strokes between letters', 'dynamics'],
        ['Pen movement patterns inferred from static images', 'dynamics'],
        ['Individual writing habits', 'idiosyncratic'],
        ['Similarities in repeated characters', 'idiosyncratic'],
        ['Curvature and stroke direction', 'geometry'],
        ['Natural variations in handwriting', 'idiosyncratic'],
      ] as const;

      aiResult = {
        aiSimilarity: 50,
        aiQualitySufficient: false,
        aiQualityNotes: reasons,
        executiveSummary:
          'Verification was halted as INCONCLUSIVE because one or both uploaded samples failed minimum preprocessing quality and ink-segmentation thresholds.',
        spacingSummary:
          'Insufficient segmented strokes and/or low ink-to-paper contrast prevent reliable baseline, slant, and spacing comparison.',
        characteristics: canonicalNames.map(([name, category], idx) => ({
          id: idx + 1,
          name,
          category,
          status: 'insufficient' as const,
          similarityIndex: 0,
          sampleAObservation: procA.metrics.qualityPass
            ? 'Adequate baseline strokes segmented.'
            : 'Insufficient ink contrast or character count.',
          sampleBObservation: procB.metrics.qualityPass
            ? 'Adequate test strokes segmented.'
            : 'Insufficient ink contrast or character count.',
          forensicNote: 'Abstained due to sample quality gate failure.',
        })),
        highlights: [],
        letterShapeComparisons: [],
      };
    } else {
      // Multimodal deep-vision forensic verification via @google/genai (stateless store: false)
      try {
        aiResult = await analyzeHandwritingWithGemini({
          imageABase64: procA.normalizedBase64,
          imageBBase64: procB.normalizedBase64,
          cvA: procA.metrics,
          cvB: procB.metrics,
          cvDistance,
        });
      } catch (aiErr: unknown) {
        const summary = summarizeGeminiError(aiErr);
        console.error(`Gemini verification error (${summary.status}): ${summary.message}`);
        res.status(summary.status).json({ error: summary.message });
        return;
      }
    }

    // 3. Calibrated threshold decision & quality-gate fusion
    const decision = calibrateVerificationDecision({
      cvDistance,
      aiSimilarity: aiResult.aiSimilarity,
      aiQualitySufficient: aiResult.aiQualitySufficient,
      aiQualityNotes: aiResult.aiQualityNotes,
      cvA: procA.metrics,
      cvB: procB.metrics,
      profile,
    });

    const report: VerificationReport = {
      createdAt: new Date().toISOString(),
      verdict: decision.verdict,
      calibratedScore: decision.calibratedScore,
      scoreInterval: decision.scoreInterval,
      cvDistance,
      decisionThreshold: decision.decisionThreshold,
      calibrationProfile: profile,
      trainingConsent: Boolean(trainingConsent),
      inconclusiveReasons: decision.inconclusiveReasons,
      executiveSummary: aiResult.executiveSummary,
      methodologyNote:
        'Fused verification index combining deterministic morphological CV descriptors (slant, stroke run-length, baseline jitter, curvature, component aspect ratio) with writer-independent multimodal deep-vision analysis calibrated against validation Equal Error Rate thresholds.',
      limitationsNotice:
        'This calibrated similarity index reflects structural and kinematic evidence from the submitted static images and is not a guaranteed probability of authorship. Forgery simulation, extreme writing speed shifts, aging, or severe scan distortion may affect accuracy.',
      cvMetricsA: procA.metrics,
      cvMetricsB: procB.metrics,
      preprocessedPreviewA: procA.preprocessedPreviewDataUrl,
      preprocessedPreviewB: procB.preprocessedPreviewDataUrl,
      characteristics: aiResult.characteristics,
      highlights: aiResult.highlights,
      letterShapeComparisons: aiResult.letterShapeComparisons,
      spacingAndAlignment: {
        baselineDeltaDeg: deltas.baselineDeltaDeg,
        slantDeltaDeg: deltas.slantDeltaDeg,
        strokeWidthDeltaPx: deltas.strokeWidthDeltaPx,
        wordSpacingDeltaRatio: deltas.wordSpacingDeltaRatio,
        curvatureDelta: deltas.curvatureDelta,
        summary: aiResult.spacingSummary,
      },
    };

    res.json({ report });
  } catch (err: unknown) {
    console.error('Unexpected /api/verify error:', err);
    res.status(500).json({ error: 'Verification request failed unexpectedly.' });
  }
});

// Protected PostgreSQL Case Archive Routes (Firebase ID Token required)
app.get('/api/cases', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    await getOrCreateUser(uid, email);
    const rows = await listCasesForUser(uid);
    const cases = rows.map((r) => ({
      id: r.id,
      title: r.title,
      verdict: r.verdict,
      calibratedScore: r.calibratedScore,
      cvDistance: r.cvDistance,
      thresholdUsed: r.thresholdUsed,
      trainingConsent: r.trainingConsent,
      hasImages: Boolean(r.hasImages),
      report: JSON.parse(r.reportJson) as VerificationReport,
      createdAt: r.createdAt.toISOString(),
    }));
    res.json({ cases });
  } catch (error: unknown) {
    console.error('GET /api/cases error:', error);
    const message = error instanceof Error ? error.message : 'Failed to fetch cases';
    res.status(500).json({ error: message });
  }
});

app.get('/api/cases/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caseId = Number(req.params.id);
    if (!Number.isInteger(caseId) || caseId <= 0) {
      res.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const row = await getCaseByIdForUser(req.user!.uid, caseId);
    if (!row) {
      res.status(404).json({ error: 'Case not found.' });
      return;
    }
    res.json({
      caseRecord: {
        id: row.id,
        title: row.title,
        verdict: row.verdict,
        calibratedScore: row.calibratedScore,
        cvDistance: row.cvDistance,
        thresholdUsed: row.thresholdUsed,
        trainingConsent: row.trainingConsent,
        imageADataUrl: row.imageADataUrl,
        imageBDataUrl: row.imageBDataUrl,
        report: JSON.parse(row.reportJson) as VerificationReport,
        createdAt: row.createdAt.toISOString(),
      },
    });
  } catch (error: unknown) {
    console.error('GET /api/cases/:id error:', error);
    res.status(500).json({ error: 'Failed to retrieve case record.' });
  }
});

app.post('/api/cases', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, report, imageADataUrl, imageBDataUrl, retainImages } = req.body ?? {};
    if (!title || typeof title !== 'string' || !report || typeof report !== 'object') {
      res.status(400).json({ error: 'Case title and verification report are required.' });
      return;
    }
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const saved = await createCaseForUser(uid, email, {
      title: title.trim().slice(0, 140),
      verdict: String(report.verdict || 'INCONCLUSIVE'),
      calibratedScore: Number(report.calibratedScore) || 0,
      cvDistance: Number(report.cvDistance) || 0,
      thresholdUsed: Number(report.decisionThreshold) || 58,
      trainingConsent: Boolean(report.trainingConsent),
      imageADataUrl: retainImages && typeof imageADataUrl === 'string' ? imageADataUrl : null,
      imageBDataUrl: retainImages && typeof imageBDataUrl === 'string' ? imageBDataUrl : null,
      reportJson: JSON.stringify(report),
    });
    res.status(201).json({ saved });
  } catch (error: unknown) {
    console.error('POST /api/cases error:', error);
    res.status(500).json({ error: 'Failed to save verification case.' });
  }
});

app.post('/api/cases/:id/purge-images', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caseId = Number(req.params.id);
    if (!Number.isInteger(caseId) || caseId <= 0) {
      res.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const ok = await scrubCaseImagesForUser(req.user!.uid, caseId);
    if (!ok) {
      res.status(404).json({ error: 'Case not found.' });
      return;
    }
    res.json({ purged: true });
  } catch (error: unknown) {
    console.error('POST /api/cases/:id/purge-images error:', error);
    res.status(500).json({ error: 'Failed to purge case images.' });
  }
});

app.delete('/api/cases/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caseId = Number(req.params.id);
    if (!Number.isInteger(caseId) || caseId <= 0) {
      res.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const ok = await deleteCaseForUser(req.user!.uid, caseId);
    if (!ok) {
      res.status(404).json({ error: 'Case not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('DELETE /api/cases/:id error:', error);
    res.status(500).json({ error: 'Failed to delete case.' });
  }
});

export default app;
