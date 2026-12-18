import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  Download,
  Printer,
  BookmarkCheck,
  Trash2,
  Info,
} from 'lucide-react';
import { PrintableReportModal } from './PrintableReportModal.tsx';
import type {
  CharacteristicStatus,
  HighlightRegion,
  VerificationReport,
} from '../types/verification.ts';

interface ComparisonReportViewProps {
  report: VerificationReport;
  imageAUrl: string;
  imageBUrl: string;
  isSignedIn: boolean;
  isSavingCase: boolean;
  caseSavedId: number | null;
  onSaveCase: (title: string, retainImages: boolean) => Promise<void>;
  onPurgeAndReset: () => void;
  onBackToWorkspace: () => void;
}

type ViewerLayer = 'highlights' | 'preprocessed' | 'original';
type HighlightFilter = 'all' | 'match' | 'difference';
type FeatureCategoryFilter = 'all' | 'geometry' | 'dynamics' | 'layout' | 'idiosyncratic';

export const ComparisonReportView: React.FC<ComparisonReportViewProps> = ({
  report,
  imageAUrl,
  imageBUrl,
  isSignedIn,
  isSavingCase,
  caseSavedId,
  onSaveCase,
  onPurgeAndReset,
  onBackToWorkspace,
}) => {
  const [viewerLayer, setViewerLayer] = useState<ViewerLayer>('highlights');
  const [highlightFilter, setHighlightFilter] = useState<HighlightFilter>('all');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [activeHighlight, setActiveHighlight] = useState<HighlightRegion | null>(
    report.highlights[0] ?? null,
  );
  const [categoryFilter, setCategoryFilter] = useState<FeatureCategoryFilter>('all');
  const [caseTitle, setCaseTitle] = useState<string>(
    `Verification ${new Date(report.createdAt).toISOString().slice(0, 10)}`,
  );
  const [retainImagesOnSave, setRetainImagesOnSave] = useState<boolean>(false);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);

  const verdictConfig = useMemo(() => {
    if (report.verdict === 'MATCHED') {
      return {
        label: 'MATCHED',
        subtitle: 'Handwriting characteristics align above the calibrated verification threshold.',
        Icon: CheckCircle2,
        container:
          'border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-100',
        iconClass: 'text-emerald-600 dark:text-emerald-400',
        barClass: 'bg-emerald-600 dark:bg-emerald-500',
      };
    }
    if (report.verdict === 'MISMATCHED') {
      return {
        label: 'MISMATCHED',
        subtitle: 'Handwriting characteristics diverge below the calibrated verification threshold.',
        Icon: XCircle,
        container:
          'border-rose-300 bg-rose-50/70 text-rose-950 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-100',
        iconClass: 'text-rose-600 dark:text-rose-400',
        barClass: 'bg-rose-600 dark:bg-rose-500',
      };
    }
    return {
      label: 'INCONCLUSIVE',
      subtitle:
        'Available image evidence is insufficient or falls inside the calibrated abstention band.',
      Icon: AlertTriangle,
      container:
        'border-amber-300 bg-amber-50/70 text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-100',
      iconClass: 'text-amber-600 dark:text-amber-400',
      barClass: 'bg-amber-500 dark:bg-amber-400',
    };
  }, [report.verdict]);

  const filteredHighlightsA = useMemo(
    () =>
      report.highlights.filter(
        (h) => h.sample === 'A' && (highlightFilter === 'all' || h.kind === highlightFilter),
      ),
    [report.highlights, highlightFilter],
  );

  const filteredHighlightsB = useMemo(
    () =>
      report.highlights.filter(
        (h) => h.sample === 'B' && (highlightFilter === 'all' || h.kind === highlightFilter),
      ),
    [report.highlights, highlightFilter],
  );

  const filteredCharacteristics = useMemo(
    () =>
      report.characteristics.filter(
        (c) => categoryFilter === 'all' || c.category === categoryFilter,
      ),
    [report.characteristics, categoryFilter],
  );

  const statusText = (status: CharacteristicStatus) => {
    switch (status) {
      case 'match':
        return { text: 'Consistent', cls: 'text-emerald-700 dark:text-emerald-400' };
      case 'partial':
        return { text: 'Partial Overlap', cls: 'text-amber-700 dark:text-amber-400' };
      case 'mismatch':
        return { text: 'Divergent', cls: 'text-rose-700 dark:text-rose-400' };
      default:
        return { text: 'Insufficient', cls: 'text-slate-500 dark:text-slate-400' };
    }
  };

  const handleExportReport = () => {
    const cleanReport = {
      ...report,
      preprocessedPreviewA: '[omitted-binary-preview]',
      preprocessedPreviewB: '[omitted-binary-preview]',
    };
    const blob = new Blob([JSON.stringify(cleanReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `handwriting-verification-${report.verdict.toLowerCase()}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const VerdictIcon = verdictConfig.Icon;
  const displaySrcA = viewerLayer === 'preprocessed' ? report.preprocessedPreviewA : imageAUrl;
  const displaySrcB = viewerLayer === 'preprocessed' ? report.preprocessedPreviewB : imageBUrl;

  return (
    <div className="space-y-6" data-testid="comparison-report-view">
      {/* Verdict Banner */}
      <section
        className={`rounded-lg border p-6 ${verdictConfig.container}`}
        aria-labelledby="verdict-heading"
      >
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <VerdictIcon className={`mt-0.5 h-8 w-8 shrink-0 ${verdictConfig.iconClass}`} />
            <div>
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 id="verdict-heading" className="text-2xl font-bold tracking-tight">
                  {verdictConfig.label}
                </h2>
                <span className="font-mono text-xs opacity-80">
                  Profile: {report.calibrationProfile} · Threshold {report.decisionThreshold} / 100
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-sm opacity-90">{verdictConfig.subtitle}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-6 border-t border-current/15 pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div>
              <div className="text-xs opacity-75">Calibrated Index</div>
              <div className="mt-0.5 font-mono text-2xl font-bold">
                {report.calibratedScore}
                <span className="text-xs font-normal opacity-75"> / 100</span>
              </div>
            </div>
            <div>
              <div className="text-xs opacity-75">Uncertainty Band</div>
              <div className="mt-0.5 font-mono text-lg font-semibold">
                {report.scoreInterval[0]}–{report.scoreInterval[1]}
              </div>
            </div>
            <div>
              <div className="text-xs opacity-75">CV Feature Dist.</div>
              <div className="mt-0.5 font-mono text-lg font-semibold">{report.cvDistance}</div>
            </div>
          </div>
        </div>

        {/* Calibrated threshold gauge */}
        <div className="mt-5">
          <div className="relative h-2 w-full overflow-hidden rounded-sm bg-black/10 dark:bg-white/10">
            <div
              className={`h-full transition-all ${verdictConfig.barClass}`}
              style={{ width: `${report.calibratedScore}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
              style={{ left: `${report.decisionThreshold}%` }}
              title={`Calibrated decision threshold (${report.decisionThreshold})`}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs opacity-80">
            <span>0 · Divergent</span>
            <span className="font-mono">
              Decision Threshold: {report.decisionThreshold} (±5 abstention band)
            </span>
            <span>100 · Consistent</span>
          </div>
        </div>

        {report.inconclusiveReasons.length > 0 && (
          <div className="mt-4 rounded border border-amber-400/50 bg-white/60 p-4 text-sm text-amber-950 dark:border-amber-700/60 dark:bg-slate-950/40 dark:text-amber-100">
            <div className="font-semibold">Reasons for Inconclusive Classification</div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed">
              {report.inconclusiveReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Action & Case Persistence Bar */}
      <section className="print-hidden flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Edit Samples
          </button>
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            data-testid="open-print-pdf-modal"
            className="inline-flex items-center gap-1.5 rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Report
          </button>
          <button
            type="button"
            onClick={onPurgeAndReset}
            className="inline-flex items-center gap-1.5 rounded border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Permanently Delete Images
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSignedIn ? (
            caseSavedId ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <BookmarkCheck className="h-4 w-4" />
                Saved to Case Archive (#{caseSavedId})
              </span>
            ) : (
              <>
                <input
                  type="text"
                  value={caseTitle}
                  onChange={(e) => setCaseTitle(e.target.value)}
                  aria-label="Case archive title"
                  placeholder="Case title"
                  className="w-48 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={retainImagesOnSave}
                    onChange={(e) => setRetainImagesOnSave(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-cyan-600"
                  />
                  Store images
                </label>
                <button
                  type="button"
                  disabled={isSavingCase || !caseTitle.trim()}
                  onClick={() => onSaveCase(caseTitle.trim(), retainImagesOnSave)}
                  className="rounded bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {isSavingCase ? 'Saving...' : 'Save to Archive'}
                </button>
              </>
            )
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Sign in via top bar to save cases to encrypted PostgreSQL archive
            </span>
          )}
        </div>
      </section>

      {/* Side-by-Side Visual Comparison */}
      <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Side-by-Side Forensic Comparison
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inspect localized character matches, divergent formations, or deskewed binary ink segmentation
            </p>
          </div>

          <div className="print-hidden flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-900">
              {(['highlights', 'preprocessed', 'original'] as ViewerLayer[]).map((layer) => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => setViewerLayer(layer)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    viewerLayer === layer
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {layer === 'highlights'
                    ? 'Highlights Overlay'
                    : layer === 'preprocessed'
                      ? 'Preprocessed Ink Mask'
                      : 'Original Scan'}
                </button>
              ))}
            </div>

            {viewerLayer === 'highlights' && (
              <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-900">
                {(['all', 'match', 'difference'] as HighlightFilter[]).map((hf) => (
                  <button
                    key={hf}
                    type="button"
                    onClick={() => setHighlightFilter(hf)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      highlightFilter === hf
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {hf === 'all' ? 'All Regions' : hf === 'match' ? 'Matching' : 'Divergent'}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3 dark:border-slate-700">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoomPct((z) => Math.max(100, z - 25))}
                className="rounded p-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-10 text-center font-mono text-xs text-slate-700 dark:text-slate-300">
                {zoomPct}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoomPct((z) => Math.min(225, z + 25))}
                className="rounded p-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200 dark:divide-slate-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {[
            {
              title: 'Reference Handwriting (Image A)',
              src: displaySrcA,
              highlights: filteredHighlightsA,
              metrics: report.cvMetricsA,
            },
            {
              title: 'Test Handwriting (Image B)',
              src: displaySrcB,
              highlights: filteredHighlightsB,
              metrics: report.cvMetricsB,
            },
          ].map((pane) => (
            <div key={pane.title} className="p-5">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{pane.title}</span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  Slant {pane.metrics.meanSlantDeg}° · Stroke {pane.metrics.meanStrokeWidthPx}px · Skew{' '}
                  {pane.metrics.estimatedSkewDeg}°
                </span>
              </div>

              <div className="relative h-80 overflow-auto rounded border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#0B0E17]">
                <div
                  className="relative mx-auto flex min-h-full items-center justify-center"
                  style={{ width: `${zoomPct}%` }}
                >
                  <div className="relative inline-block w-full">
                    <img
                      src={pane.src}
                      alt={pane.title}
                      referrerPolicy="no-referrer"
                      className="block w-full object-contain"
                    />
                    {viewerLayer === 'highlights' &&
                      pane.highlights.map((hl, idx) => {
                        const [ymin, xmin, ymax, xmax] = hl.box;
                        const isSelected = activeHighlight?.id === hl.id;
                        const colorClasses =
                          hl.kind === 'match'
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-950 dark:text-emerald-100'
                            : 'border-rose-500 bg-rose-500/15 text-rose-950 dark:text-rose-100';
                        return (
                          <button
                            key={hl.id}
                            type="button"
                            onClick={() => setActiveHighlight(hl)}
                            aria-label={`${hl.kind === 'match' ? 'Match' : 'Difference'}: ${hl.label}`}
                            style={{
                              top: `${ymin / 10}%`,
                              left: `${xmin / 10}%`,
                              height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                              width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                            }}
                            className={`absolute border-2 transition-transform ${colorClasses} ${
                              isSelected ? 'ring-2 ring-cyan-500 ring-offset-1 z-10' : 'hover:scale-[1.02]'
                            }`}
                          >
                            <span
                              className={`absolute -top-4 left-0 px-1 py-0.2 font-mono text-[10px] font-bold leading-tight whitespace-nowrap ${
                                hl.kind === 'match'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>

              {viewerLayer === 'highlights' && pane.highlights.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  {pane.highlights.map((hl, idx) => (
                    <button
                      key={hl.id}
                      type="button"
                      onClick={() => setActiveHighlight(hl)}
                      className={`inline-flex items-center gap-1 hover:underline ${
                        activeHighlight?.id === hl.id
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : ''
                      }`}
                    >
                      <span
                        className={`font-mono font-bold ${
                          hl.kind === 'match'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span>{hl.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {viewerLayer === 'highlights' && activeHighlight && (
          <div className="flex items-start justify-between gap-4 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
            <div>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Sample {activeHighlight.sample} · {activeHighlight.label} (
                {activeHighlight.kind === 'match' ? 'Matching Feature' : 'Divergent Feature'}):
              </span>{' '}
              <span className="text-slate-600 dark:text-slate-300">{activeHighlight.detail}</span>
            </div>
            <span className="font-mono text-slate-400 whitespace-nowrap">
              Box [{activeHighlight.box.join(', ')}]
            </span>
          </div>
        )}
      </section>

      {/* Letter Shape & Spacing/Alignment Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Letter Shape & Repeated Character Comparison
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Glyph</th>
                  <th className="px-4 py-2.5 font-medium">Sample A vs Sample B Formation</th>
                  <th className="px-4 py-2.5 text-right font-medium">Index</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.letterShapeComparisons.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                      “{item.character}”
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      <div>
                        <span className="font-medium text-slate-800 dark:text-slate-200">A:</span>{' '}
                        {item.noteA}
                      </div>
                      <div className="mt-0.5">
                        <span className="font-medium text-slate-800 dark:text-slate-200">B:</span>{' '}
                        {item.noteB}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <span
                        className={
                          item.status === 'match'
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : 'font-semibold text-rose-700 dark:text-rose-400'
                        }
                      >
                        {item.similarity}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Spacing, Baseline & Geometric CV Telemetry
            </h3>
          </div>
          <div className="p-5">
            <p className="mb-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {report.spacingAndAlignment.summary}
            </p>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Measured Metric</th>
                  <th className="py-2 text-right font-medium">Sample A</th>
                  <th className="py-2 text-right font-medium">Sample B</th>
                  <th className="py-2 text-right font-medium">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono dark:divide-slate-800">
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Dominant Stroke Slant
                  </td>
                  <td className="py-2 text-right">{report.cvMetricsA.meanSlantDeg}°</td>
                  <td className="py-2 text-right">{report.cvMetricsB.meanSlantDeg}°</td>
                  <td className="py-2 text-right">{report.spacingAndAlignment.slantDeltaDeg}°</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Baseline Skew Angle
                  </td>
                  <td className="py-2 text-right">{report.cvMetricsA.estimatedSkewDeg}°</td>
                  <td className="py-2 text-right">{report.cvMetricsB.estimatedSkewDeg}°</td>
                  <td className="py-2 text-right">
                    {report.spacingAndAlignment.baselineDeltaDeg}°
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Mean Stroke Width
                  </td>
                  <td className="py-2 text-right">{report.cvMetricsA.meanStrokeWidthPx} px</td>
                  <td className="py-2 text-right">{report.cvMetricsB.meanStrokeWidthPx} px</td>
                  <td className="py-2 text-right">
                    {report.spacingAndAlignment.strokeWidthDeltaPx} px
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Word Spacing / Line H Ratio
                  </td>
                  <td className="py-2 text-right">{report.cvMetricsA.interWordSpacingRatio}</td>
                  <td className="py-2 text-right">{report.cvMetricsB.interWordSpacingRatio}</td>
                  <td className="py-2 text-right">
                    {report.spacingAndAlignment.wordSpacingDeltaRatio}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Curvature Index
                  </td>
                  <td className="py-2 text-right">{report.cvMetricsA.curvatureIndex}</td>
                  <td className="py-2 text-right">{report.cvMetricsB.curvatureIndex}</td>
                  <td className="py-2 text-right">{report.spacingAndAlignment.curvatureDelta}</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Character Component Aspect
                  </td>
                  <td className="py-2 text-right">{report.cvMetricsA.aspectRatioMean}</td>
                  <td className="py-2 text-right">{report.cvMetricsB.aspectRatioMean}</td>
                  <td className="py-2 text-right">
                    {Math.abs(
                      report.cvMetricsA.aspectRatioMean - report.cvMetricsB.aspectRatioMean,
                    ).toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                    Segmented Ink Clusters / SNR
                  </td>
                  <td className="py-2 text-right">
                    {report.cvMetricsA.estimatedComponentCount} / {report.cvMetricsA.contrastSnr}
                  </td>
                  <td className="py-2 text-right">
                    {report.cvMetricsB.estimatedComponentCount} / {report.cvMetricsB.contrastSnr}
                  </td>
                  <td className="py-2 text-right">—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 14-Feature Analytical Matrix */}
      <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              14-Characteristic Forensic Feature Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Writer-independent structural, kinematic, spacing, and habitual feature comparison
            </p>
          </div>
          <div className="print-hidden flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-900">
            {(
              [
                ['all', 'All 14'],
                ['geometry', 'Geometry'],
                ['dynamics', 'Stroke & Pen'],
                ['layout', 'Spacing & Layout'],
                ['idiosyncratic', 'Habits'],
              ] as Array<[FeatureCategoryFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {filteredCharacteristics.map((feat) => {
            const st = statusText(feat.status);
            return (
              <div
                key={feat.id}
                className="grid grid-cols-1 gap-4 px-5 py-4 lg:grid-cols-12 lg:items-center"
              >
                <div className="lg:col-span-4">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-400">
                      {String(feat.id).padStart(2, '0')}.
                    </span>
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {feat.name}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span className={`font-medium ${st.cls}`}>{st.text}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      Index {feat.similarityIndex}/100
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2 lg:col-span-5">
                  <div>
                    <span className="font-medium text-slate-800 dark:text-slate-200">Sample A: </span>
                    {feat.sampleAObservation}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800 dark:text-slate-200">Sample B: </span>
                    {feat.sampleBObservation}
                  </div>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 lg:col-span-3">
                  {feat.forensicNote}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Detailed Analysis Report & Limitations */}
      <section className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Detailed Forensic Summary & Limitations
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {report.executiveSummary}
        </p>
        <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {report.methodologyNote}
        </p>
        <div className="mt-4 flex items-start gap-2.5 rounded border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
          <span>{report.limitationsNotice}</span>
        </div>
      </section>

      {showPrintModal && (
        <PrintableReportModal
          report={report}
          imageAUrl={imageAUrl}
          imageBUrl={imageBUrl}
          caseTitle={caseTitle}
          caseSavedId={caseSavedId}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
};
