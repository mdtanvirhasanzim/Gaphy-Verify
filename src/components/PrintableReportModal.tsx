import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { generateReportReferenceId } from '../lib/client-image.ts';
import type { CharacteristicStatus, VerificationReport } from '../types/verification.ts';

interface PrintableReportModalProps {
  report: VerificationReport;
  imageAUrl: string;
  imageBUrl: string;
  caseTitle: string;
  caseSavedId: number | null;
  onClose: () => void;
}

export const PrintableReportModal: React.FC<PrintableReportModalProps> = ({
  report,
  imageAUrl,
  imageBUrl,
  caseTitle,
  caseSavedId,
  onClose,
}) => {
  const [includeMasks, setIncludeMasks] = useState<boolean>(false);
  const [includeHighlights, setIncludeHighlights] = useState<boolean>(true);
  const [includeAllFeatures, setIncludeAllFeatures] = useState<boolean>(true);
  const [includeSignature, setIncludeSignature] = useState<boolean>(true);

  useEffect(() => {
    document.body.classList.add('printing-report');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('printing-report');
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const refId = generateReportReferenceId({
    createdAt: report.createdAt,
    verdict: report.verdict,
    calibratedScore: report.calibratedScore,
    id: caseSavedId ?? report.id,
  });

  const formattedDate = (() => {
    try {
      return new Date(report.createdAt).toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      });
    } catch {
      return report.createdAt;
    }
  })();

  const verdictStyle =
    report.verdict === 'MATCHED'
      ? {
          box: 'border-emerald-700 bg-emerald-50 text-emerald-950',
          bar: 'bg-emerald-700',
          badge: 'text-emerald-800',
          Icon: CheckCircle2,
          summary:
            'Handwriting characteristics align above the calibrated verification threshold.',
        }
      : report.verdict === 'MISMATCHED'
        ? {
            box: 'border-rose-700 bg-rose-50 text-rose-950',
            bar: 'bg-rose-700',
            badge: 'text-rose-800',
            Icon: XCircle,
            summary:
              'Handwriting characteristics diverge below the calibrated verification threshold.',
          }
        : {
            box: 'border-amber-700 bg-amber-50 text-amber-950',
            bar: 'bg-amber-600',
            badge: 'text-amber-800',
            Icon: AlertTriangle,
            summary:
              'Available image evidence is insufficient or falls inside the calibrated abstention band.',
          };

  const statusLabel = (status: CharacteristicStatus) => {
    switch (status) {
      case 'match':
        return { text: 'Consistent', cls: 'text-emerald-800 font-semibold' };
      case 'partial':
        return { text: 'Partial', cls: 'text-amber-800 font-semibold' };
      case 'mismatch':
        return { text: 'Divergent', cls: 'text-rose-800 font-semibold' };
      default:
        return { text: 'Insufficient', cls: 'text-slate-600 font-medium' };
    }
  };

  const VerdictIcon = verdictStyle.Icon;
  const highlightsA = report.highlights.filter((h) => h.sample === 'A');
  const highlightsB = report.highlights.filter((h) => h.sample === 'B');

  const modalContent = (
    <div
      id="printable-report-portal"
      role="dialog"
      aria-modal="true"
      aria-label="Printable Forensic PDF Report Preview"
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/80 backdrop-blur-xs"
      data-testid="printable-report-modal"
    >
      {/* Non-printing Toolbar */}
      <div className="print-hidden flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 bg-slate-950 px-5 py-3 text-xs text-slate-100">
        <div className="flex flex-wrap items-center gap-4">
          <div className="font-display text-sm font-semibold text-white">
            Print / PDF Report Preview
          </div>
          <span className="hidden font-mono text-slate-400 sm:inline">{refId}</span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300 hover:text-white">
            <input
              type="checkbox"
              checked={includeHighlights}
              onChange={(e) => setIncludeHighlights(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-cyan-500"
            />
            <span>Highlight overlays</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300 hover:text-white">
            <input
              type="checkbox"
              checked={includeMasks}
              onChange={(e) => setIncludeMasks(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-cyan-500"
            />
            <span>Ink masks</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300 hover:text-white">
            <input
              type="checkbox"
              checked={includeAllFeatures}
              onChange={(e) => setIncludeAllFeatures(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-cyan-500"
            />
            <span>All 14 features</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300 hover:text-white">
            <input
              type="checkbox"
              checked={includeSignature}
              onChange={(e) => setIncludeSignature(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-cyan-500"
            />
            <span>Signature block</span>
          </label>

          <div className="flex items-center gap-2 border-l border-slate-700 pl-3">
            <button
              type="button"
              onClick={() => window.print()}
              data-testid="trigger-print-pdf"
              className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3.5 py-1.5 font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className="inline-flex items-center gap-1 rounded border border-slate-600 px-2.5 py-1.5 text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Preview Sheet Wrapper */}
      <div className="print-sheet-wrapper flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <article
          id="printable-forensic-report"
          className="mx-auto w-full max-w-[210mm] bg-white p-8 text-slate-900 shadow-2xl sm:p-10 print:max-w-none print:p-0 print:shadow-none"
        >
          {/* Formal Header */}
          <header className="print-avoid-break border-b-2 border-slate-900 pb-4">
            <div className="flex items-start justify-between gap-6">
              <div>
                <div className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Graphy Verify
                </div>
                <div className="mt-0.5 text-xs font-semibold tracking-wider text-slate-600 uppercase">
                  Forensic Handwriting Comparison &amp; Verification Report
                </div>
              </div>
              <div className="text-right font-mono text-[11px] leading-relaxed text-slate-700">
                <div>
                  <span className="text-slate-500">REF:</span> <strong>{refId}</strong>
                </div>
                <div>
                  <span className="text-slate-500">GENERATED:</span> {formattedDate}
                </div>
                <div>
                  <span className="text-slate-500">PROFILE:</span>{' '}
                  {report.calibrationProfile.toUpperCase()} (T={report.decisionThreshold})
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div>
                <span className="font-semibold text-slate-800">Case Title:</span>{' '}
                {caseTitle || 'Unfiled Verification Comparison'}
              </div>
              <div className="font-mono text-[11px]">
                Archive Status: {caseSavedId ? `Saved (#${caseSavedId})` : 'Session Only'} ·
                Training Consent: {report.trainingConsent ? 'Opted In' : 'Opted Out'}
              </div>
            </div>
          </header>

          {/* Verdict & Calibrated Score Summary */}
          <section
            className={`print-avoid-break mt-5 rounded border-2 p-4 ${verdictStyle.box}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <VerdictIcon className={`mt-0.5 h-7 w-7 shrink-0 ${verdictStyle.badge}`} />
                <div>
                  <div className="text-[11px] font-semibold tracking-wider uppercase opacity-75">
                    Calibrated Verification Outcome
                  </div>
                  <div className="font-display text-2xl font-bold tracking-tight">
                    {report.verdict}
                  </div>
                  <p className="mt-0.5 text-xs opacity-90">{verdictStyle.summary}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-5 border-l border-current/20 pl-5 text-right">
                <div>
                  <div className="text-[10px] font-medium uppercase opacity-75">
                    Calibrated Index
                  </div>
                  <div className="font-mono text-xl font-bold">
                    {report.calibratedScore}
                    <span className="text-xs font-normal opacity-75">/100</span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium uppercase opacity-75">
                    Uncertainty Band
                  </div>
                  <div className="font-mono text-base font-semibold">
                    {report.scoreInterval[0]}–{report.scoreInterval[1]}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium uppercase opacity-75">
                    CV Distance
                  </div>
                  <div className="font-mono text-base font-semibold">{report.cvDistance}</div>
                </div>
              </div>
            </div>

            <div className="mt-3">
              <div className="relative h-2 w-full overflow-hidden rounded-xs bg-black/10">
                <div
                  className={`h-full ${verdictStyle.bar}`}
                  style={{ width: `${report.calibratedScore}%` }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-950"
                  style={{ left: `${report.decisionThreshold}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] opacity-80">
                <span>0 · Divergent</span>
                <span>Threshold {report.decisionThreshold} (±5 abstention band)</span>
                <span>100 · Consistent</span>
              </div>
            </div>

            {report.inconclusiveReasons.length > 0 && (
              <div className="mt-3 border-t border-current/20 pt-2.5 text-xs">
                <div className="font-semibold">Reasons for Inconclusive Classification:</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                  {report.inconclusiveReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Executive Summary */}
          <section className="print-avoid-break mt-4">
            <h2 className="print-break-after-avoid border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-800 uppercase">
              1. Executive Forensic Summary
            </h2>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-800">
              {report.executiveSummary}
            </p>
          </section>

          {/* Side-by-Side Specimens */}
          <section className="mt-4">
            <h2 className="print-break-after-avoid border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-800 uppercase">
              2. Specimen Visual Comparison
            </h2>

            <div className="print-avoid-break mt-2.5 grid grid-cols-2 gap-3">
              {[
                {
                  title: 'Reference Handwriting (Image A)',
                  src: imageAUrl,
                  metrics: report.cvMetricsA,
                  highlights: highlightsA,
                },
                {
                  title: 'Test Handwriting (Image B)',
                  src: imageBUrl,
                  metrics: report.cvMetricsB,
                  highlights: highlightsB,
                },
              ].map((pane) => (
                <div
                  key={pane.title}
                  className="overflow-hidden rounded border border-slate-300 bg-slate-50"
                >
                  <div className="flex items-center justify-between border-b border-slate-300 bg-slate-100 px-2.5 py-1 text-[10px]">
                    <span className="font-bold text-slate-900">{pane.title}</span>
                    <span className="font-mono text-slate-600">
                      Slant {pane.metrics.meanSlantDeg}° · Stroke {pane.metrics.meanStrokeWidthPx}
                      px
                    </span>
                  </div>
                  <div className="flex items-center justify-center bg-white p-1.5">
                    <div className="relative inline-block max-w-full">
                      <img
                        src={pane.src}
                        alt={pane.title}
                        referrerPolicy="no-referrer"
                        className="block max-h-44 w-auto max-w-full"
                      />
                      {includeHighlights &&
                        pane.highlights.map((hl, idx) => {
                          const [ymin, xmin, ymax, xmax] = hl.box;
                          const colorCls =
                            hl.kind === 'match'
                              ? 'border-emerald-700 bg-emerald-500/10'
                              : 'border-rose-700 bg-rose-500/10';
                          const badgeCls =
                            hl.kind === 'match' ? 'bg-emerald-700' : 'bg-rose-700';
                          return (
                            <div
                              key={hl.id}
                              style={{
                                top: `${ymin / 10}%`,
                                left: `${xmin / 10}%`,
                                height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                                width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                              }}
                              className={`absolute border-2 ${colorCls}`}
                            >
                              <span
                                className={`absolute -top-3.5 left-0 px-1 font-mono text-[8px] font-bold leading-tight text-white ${badgeCls}`}
                              >
                                #{idx + 1}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {includeMasks && (
              <div className="print-avoid-break mt-2.5 grid grid-cols-2 gap-3">
                {[
                  {
                    title: 'Preprocessed Ink Mask — Sample A',
                    src: report.preprocessedPreviewA,
                    skew: report.cvMetricsA.estimatedSkewDeg,
                  },
                  {
                    title: 'Preprocessed Ink Mask — Sample B',
                    src: report.preprocessedPreviewB,
                    skew: report.cvMetricsB.estimatedSkewDeg,
                  },
                ].map((mask) => (
                  <div
                    key={mask.title}
                    className="overflow-hidden rounded border border-slate-300 bg-white"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-700">
                      <span className="font-semibold">{mask.title}</span>
                      <span className="font-mono">Deskew {mask.skew}°</span>
                    </div>
                    <div className="flex items-center justify-center p-1">
                      <img
                        src={mask.src}
                        alt={mask.title}
                        className="block max-h-32 w-auto max-w-full"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {includeHighlights && report.highlights.length > 0 && (
              <div className="print-avoid-break mt-2.5 overflow-hidden rounded border border-slate-300">
                <table className="w-full text-left text-[10px]">
                  <thead className="border-b border-slate-300 bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-2 py-1 font-semibold">Ref</th>
                      <th className="px-2 py-1 font-semibold">Type</th>
                      <th className="px-2 py-1 font-semibold">Observed Region</th>
                      <th className="px-2 py-1 text-right font-semibold">Coords</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.highlights.map((hl) => {
                      const localIdx =
                        (hl.sample === 'A' ? highlightsA : highlightsB).findIndex(
                          (item) => item.id === hl.id,
                        ) + 1;
                      return (
                        <tr key={hl.id} className="print-avoid-break">
                          <td className="px-2 py-1 font-mono font-bold whitespace-nowrap">
                            {hl.sample} #{localIdx}
                          </td>
                          <td
                            className={`px-2 py-1 font-semibold whitespace-nowrap ${
                              hl.kind === 'match' ? 'text-emerald-800' : 'text-rose-800'
                            }`}
                          >
                            {hl.kind === 'match' ? 'Match' : 'Divergence'}
                          </td>
                          <td className="px-2 py-1 text-slate-800">
                            <span className="font-semibold">{hl.label}:</span> {hl.detail}
                          </td>
                          <td className="px-2 py-1 text-right font-mono text-slate-500 whitespace-nowrap">
                            [{hl.box.join(', ')}]
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Letter Shape & CV Telemetry */}
          <section className="print-avoid-break mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <h2 className="print-break-after-avoid border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-800 uppercase">
                3. Repeated Glyph Comparison
              </h2>
              {report.letterShapeComparisons.length > 0 ? (
                <table className="mt-2 w-full border border-slate-300 text-left text-[10px]">
                  <thead className="border-b border-slate-300 bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-2 py-1 font-semibold">Glyph</th>
                      <th className="px-2 py-1 font-semibold">Formation Notes</th>
                      <th className="px-2 py-1 text-right font-semibold">Index</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.letterShapeComparisons.map((item, idx) => (
                      <tr key={idx} className="print-avoid-break">
                        <td className="px-2 py-1.5 font-mono text-xs font-bold">
                          “{item.character}”
                        </td>
                        <td className="px-2 py-1.5 text-slate-700">
                          <div>
                            <strong>A:</strong> {item.noteA}
                          </div>
                          <div>
                            <strong>B:</strong> {item.noteB}
                          </div>
                        </td>
                        <td
                          className={`px-2 py-1.5 text-right font-mono font-semibold ${
                            item.status === 'match' ? 'text-emerald-800' : 'text-rose-800'
                          }`}
                        >
                          {item.similarity}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-2 text-[11px] text-slate-500 italic">
                  No comparative glyph pairs extracted due to sample quality limitations.
                </p>
              )}
            </div>

            <div>
              <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-800 uppercase">
                4. Geometric CV Telemetry
              </h2>
              <table className="mt-2 w-full border border-slate-300 text-[10px]">
                <thead className="border-b border-slate-300 bg-slate-100 text-slate-700">
                  <tr>
                    <th className="px-2 py-1 text-left font-semibold">Metric</th>
                    <th className="px-2 py-1 text-right font-semibold">Sample A</th>
                    <th className="px-2 py-1 text-right font-semibold">Sample B</th>
                    <th className="px-2 py-1 text-right font-semibold">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  <tr>
                    <td className="px-2 py-1 font-sans">Stroke Slant</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsA.meanSlantDeg}°</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsB.meanSlantDeg}°</td>
                    <td className="px-2 py-1 text-right">
                      {report.spacingAndAlignment.slantDeltaDeg}°
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-sans">Baseline Skew</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsA.estimatedSkewDeg}°</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsB.estimatedSkewDeg}°</td>
                    <td className="px-2 py-1 text-right">
                      {report.spacingAndAlignment.baselineDeltaDeg}°
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-sans">Stroke Width</td>
                    <td className="px-2 py-1 text-right">
                      {report.cvMetricsA.meanStrokeWidthPx} px
                    </td>
                    <td className="px-2 py-1 text-right">
                      {report.cvMetricsB.meanStrokeWidthPx} px
                    </td>
                    <td className="px-2 py-1 text-right">
                      {report.spacingAndAlignment.strokeWidthDeltaPx} px
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-sans">Word Spacing Ratio</td>
                    <td className="px-2 py-1 text-right">
                      {report.cvMetricsA.interWordSpacingRatio}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {report.cvMetricsB.interWordSpacingRatio}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {report.spacingAndAlignment.wordSpacingDeltaRatio}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-sans">Curvature Index</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsA.curvatureIndex}</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsB.curvatureIndex}</td>
                    <td className="px-2 py-1 text-right">
                      {report.spacingAndAlignment.curvatureDelta}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-sans">Aspect Ratio</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsA.aspectRatioMean}</td>
                    <td className="px-2 py-1 text-right">{report.cvMetricsB.aspectRatioMean}</td>
                    <td className="px-2 py-1 text-right">
                      {Math.abs(
                        report.cvMetricsA.aspectRatioMean - report.cvMetricsB.aspectRatioMean,
                      ).toFixed(2)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-sans">Clusters / SNR</td>
                    <td className="px-2 py-1 text-right">
                      {report.cvMetricsA.estimatedComponentCount}/{report.cvMetricsA.contrastSnr}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {report.cvMetricsB.estimatedComponentCount}/{report.cvMetricsB.contrastSnr}
                    </td>
                    <td className="px-2 py-1 text-right">—</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-1.5 text-[10px] leading-snug text-slate-600">
                {report.spacingAndAlignment.summary}
              </p>
            </div>
          </section>

          {/* All 14 Forensic Characteristics */}
          {includeAllFeatures && (
            <section className="mt-3">
              <h2 className="print-break-after-avoid border-b border-slate-300 pb-0.5 text-[11px] font-bold tracking-wider text-slate-800 uppercase">
                5. Complete 14-Characteristic Feature Breakdown
              </h2>
              <table className="mt-1.5 w-full border border-slate-300 text-left text-[9px] leading-tight">
                <thead className="border-b border-slate-300 bg-slate-100 text-slate-700">
                  <tr>
                    <th className="w-36 px-1.5 py-1 font-semibold">Characteristic</th>
                    <th className="w-14 px-1.5 py-1 text-center font-semibold">Status</th>
                    <th className="w-9 px-1 py-1 text-right font-semibold">Idx</th>
                    <th className="px-1.5 py-1 font-semibold">Sample A vs Sample B</th>
                    <th className="w-40 px-1.5 py-1 font-semibold">Forensic Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.characteristics.map((feat) => {
                    const st = statusLabel(feat.status);
                    return (
                      <tr key={feat.id} className="print-avoid-break align-top">
                        <td className="px-1.5 py-0.5 font-medium text-slate-900">
                          <span className="mr-1 font-mono text-slate-500">
                            {String(feat.id).padStart(2, '0')}.
                          </span>
                          {feat.name}
                        </td>
                        <td className={`px-1.5 py-0.5 text-center ${st.cls}`}>{st.text}</td>
                        <td className="px-1 py-0.5 text-right font-mono">
                          {feat.similarityIndex}
                        </td>
                        <td className="px-1.5 py-0.5 text-slate-700">
                          <div>
                            <strong className="text-slate-900">A:</strong>{' '}
                            {feat.sampleAObservation}
                          </div>
                          <div>
                            <strong className="text-slate-900">B:</strong>{' '}
                            {feat.sampleBObservation}
                          </div>
                        </td>
                        <td className="px-1.5 py-0.5 text-slate-600">{feat.forensicNote}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* Methodology & Limitations */}
          <section className="print-avoid-break mt-3 rounded border border-slate-300 bg-slate-50 p-2.5 text-[9px] leading-snug text-slate-700">
            <div className="font-bold tracking-wider text-slate-900 uppercase">
              Methodology &amp; Calibration Limitations Notice
            </div>
            <p className="mt-0.5">{report.methodologyNote}</p>
            <p className="mt-1 font-medium text-slate-900">{report.limitationsNotice}</p>
          </section>

          {/* Signature Block */}
          {includeSignature && (
            <section className="print-avoid-break mt-3 grid grid-cols-3 gap-6 border-t border-slate-300 pt-2 text-[9px] text-slate-700">
              <div>
                <div className="h-6 border-b border-slate-400" />
                <div className="mt-1 font-semibold">Reviewing Examiner Name</div>
              </div>
              <div>
                <div className="h-6 border-b border-slate-400" />
                <div className="mt-1 font-semibold">Signature</div>
              </div>
              <div>
                <div className="h-6 border-b border-slate-400" />
                <div className="mt-1 font-semibold">Date / Time</div>
              </div>
            </section>
          )}

          {/* Footer */}
          <footer className="print-avoid-break mt-3 flex items-center justify-between border-t border-slate-200 pt-1.5 font-mono text-[8.5px] text-slate-500">
            <span>Graphy Verify Forensic Report · {refId}</span>
            <span>Calibrated index — not a guaranteed probability of authorship</span>
          </footer>
        </article>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
