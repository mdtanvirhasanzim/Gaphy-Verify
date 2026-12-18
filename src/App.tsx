import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Moon,
  Sun,
  Shield,
  Play,
  Trash2,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { compressDataUrlForUpload } from './lib/client-image.ts';
import { loadPresetPair } from './lib/sample-presets.ts';
import { SampleUploadCard } from './components/SampleUploadCard.tsx';
import { ImageEditorModal } from './components/ImageEditorModal.tsx';
import { ComparisonReportView } from './components/ComparisonReportView.tsx';
import { MethodologyView } from './components/MethodologyView.tsx';
import { ArchiveView } from './components/ArchiveView.tsx';
import type {
  CalibrationProfile,
  ImageAdjustments,
  SampleSlot,
  SavedCaseSummary,
  VerificationReport,
} from './types/verification.ts';

type AppTab = 'workspace' | 'comparison' | 'methodology' | 'archive';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AppTab>('workspace');

  const [sampleA, setSampleA] = useState<SampleSlot | null>(null);
  const [sampleB, setSampleB] = useState<SampleSlot | null>(null);
  const [editingSlot, setEditingSlot] = useState<'A' | 'B' | null>(null);

  const [calibrationProfile, setCalibrationProfile] = useState<CalibrationProfile>('balanced');
  const [trainingConsent, setTrainingConsent] = useState<boolean>(false);

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [caseSavedId, setCaseSavedId] = useState<number | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [cases, setCases] = useState<SavedCaseSummary[]>([]);
  const [casesLoading, setCasesLoading] = useState<boolean>(false);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [isSavingCase, setIsSavingCase] = useState<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        void refreshArchive();
      } else {
        setCases([]);
      }
    });
    return () => unsub();
  }, []);

  const refreshArchive = async () => {
    setCasesLoading(true);
    setCasesError(null);
    try {
      const res = await authFetch('/api/cases');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load archive.');
      setCases(data.cases ?? []);
    } catch (err: unknown) {
      setCasesError(err instanceof Error ? err.message : 'Failed to load archive.');
    } finally {
      setCasesLoading(false);
    }
  };

  const handleLoadPreset = async (preset: 'matched' | 'mismatched' | 'inconclusive') => {
    setErrorMessage(null);
    setReport(null);
    setCaseSavedId(null);
    try {
      const loaded = await loadPresetPair(preset);
      setSampleA(loaded.sampleA);
      setSampleB(loaded.sampleB);
      setActiveTab('workspace');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load sample preset.');
    }
  };

  const handleRunVerification = async () => {
    if (!sampleA || !sampleB) {
      setErrorMessage('Upload both Reference Handwriting (Image A) and Test Handwriting (Image B) before running verification.');
      return;
    }

    setErrorMessage(null);
    setIsAnalyzing(true);
    setCaseSavedId(null);

    try {
      const [payloadA, payloadB] = await Promise.all([
        compressDataUrlForUpload(sampleA.editedDataUrl),
        compressDataUrlForUpload(sampleB.editedDataUrl),
      ]);
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageA: payloadA,
          imageB: payloadB,
          calibrationProfile,
          trainingConsent,
        }),
      });
      const rawBody = await res.text();
      let data: { error?: string; report?: VerificationReport } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as { error?: string; report?: VerificationReport }) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'Received an unexpected response format from the verification server.'
            : `Verification server returned HTTP ${res.status}. Please try again.`,
        );
      }
      if (!res.ok || !data.report) {
        throw new Error(data.error || `Verification request failed (HTTP ${res.status}).`);
      }
      setReport(data.report);
      setActiveTab('comparison');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Verification engine returned an error.',
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePurgeSamples = () => {
    setSampleA(null);
    setSampleB(null);
    setReport(null);
    setCaseSavedId(null);
    setErrorMessage(null);
    setActiveTab('workspace');
  };

  const handleSaveCase = async (title: string, retainImages: boolean) => {
    if (!report) return;
    setIsSavingCase(true);
    setErrorMessage(null);
    try {
      const [storedA, storedB] = retainImages
        ? await Promise.all([
            sampleA ? compressDataUrlForUpload(sampleA.editedDataUrl) : Promise.resolve(null),
            sampleB ? compressDataUrlForUpload(sampleB.editedDataUrl) : Promise.resolve(null),
          ])
        : [null, null];
      const res = await authFetch('/api/cases', {
        method: 'POST',
        body: JSON.stringify({
          title,
          report,
          imageADataUrl: storedA,
          imageBDataUrl: storedB,
          retainImages,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save case.');
      setCaseSavedId(data.saved?.id ?? null);
      await refreshArchive();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save case.');
    } finally {
      setIsSavingCase(false);
    }
  };

  const handleOpenSavedCase = async (caseId: number) => {
    setCasesError(null);
    try {
      const res = await authFetch(`/api/cases/${caseId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to open case.');
      const rec = data.caseRecord;
      const loadedReport = rec.report as VerificationReport;
      setReport(loadedReport);
      setCaseSavedId(rec.id);

      const fallbackImg = loadedReport.preprocessedPreviewA;
      setSampleA({
        id: 'A',
        label: 'Reference Handwriting (Image A)',
        fileName: `${rec.title} — Reference`,
        mimeType: 'image/png',
        fileSizeBytes: 0,
        originalDataUrl: rec.imageADataUrl || fallbackImg,
        editedDataUrl: rec.imageADataUrl || fallbackImg,
        adjustments: { rotation: 0, brightness: 100, contrast: 100, crop: null, grayscale: false },
      });
      setSampleB({
        id: 'B',
        label: 'Test Handwriting (Image B)',
        fileName: `${rec.title} — Test`,
        mimeType: 'image/png',
        fileSizeBytes: 0,
        originalDataUrl: rec.imageBDataUrl || loadedReport.preprocessedPreviewB,
        editedDataUrl: rec.imageBDataUrl || loadedReport.preprocessedPreviewB,
        adjustments: { rotation: 0, brightness: 100, contrast: 100, crop: null, grayscale: false },
      });
      setActiveTab('comparison');
    } catch (err: unknown) {
      setCasesError(err instanceof Error ? err.message : 'Could not open saved case.');
    }
  };

  const handlePurgeSavedImages = async (caseId: number) => {
    try {
      const res = await authFetch(`/api/cases/${caseId}/purge-images`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to purge images.');
      await refreshArchive();
    } catch (err: unknown) {
      setCasesError(err instanceof Error ? err.message : 'Could not purge images.');
    }
  };

  const handleDeleteSavedCase = async (caseId: number) => {
    try {
      const res = await authFetch(`/api/cases/${caseId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete case.');
      if (caseSavedId === caseId) setCaseSavedId(null);
      await refreshArchive();
    } catch (err: unknown) {
      setCasesError(err instanceof Error ? err.message : 'Could not delete case.');
    }
  };

  const handleApplyEditor = (editedDataUrl: string, adjustments: ImageAdjustments) => {
    if (editingSlot === 'A' && sampleA) {
      setSampleA({ ...sampleA, editedDataUrl, adjustments });
    } else if (editingSlot === 'B' && sampleB) {
      setSampleB({ ...sampleB, editedDataUrl, adjustments });
    }
    setEditingSlot(null);
  };

  const handleAuthAction = async () => {
    try {
      if (user) {
        await logOut();
      } else {
        await signInWithGoogle();
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const activeEditorSample =
    editingSlot === 'A' ? sampleA : editingSlot === 'B' ? sampleB : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0B0E17] dark:text-slate-100">
      {/* Top Bar Contract: Zone 1 Brand — Zone 2 Nav Links — Zone 3 Primary Action */}
      <header className="print-hidden border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-6 py-3.5">
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('workspace');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            GraphoVerify
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-sm font-medium md:flex"
          >
            {(
              [
                ['workspace', 'Workspace'],
                ['comparison', 'Comparison'],
                ['methodology', 'Methodology'],
                ['archive', 'Archive'],
              ] as Array<[AppTab, string]>
            ).map(([tabId, label]) => {
              const disabled = tabId === 'comparison' && !report;
              const isActive = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  disabled={disabled}
                  onClick={() => setActiveTab(tabId)}
                  className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-cyan-600 text-slate-900 dark:border-cyan-400 dark:text-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleAuthAction}
              className="rounded bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
            >
              {user ? `Sign Out` : 'Sign In'}
            </button>
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex items-center justify-between gap-2 border-t border-slate-100 px-6 py-2 text-xs font-medium dark:border-slate-800 md:hidden"
        >
          {(
            [
              ['workspace', 'Workspace'],
              ['comparison', 'Comparison'],
              ['methodology', 'Methodology'],
              ['archive', 'Archive'],
            ] as Array<[AppTab, string]>
          ).map(([tabId, label]) => {
            const disabled = tabId === 'comparison' && !report;
            const isActive = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                disabled={disabled}
                onClick={() => setActiveTab(tabId)}
                className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-cyan-600 text-slate-900 dark:border-cyan-400 dark:text-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Secondary Workspace Controls Bar */}
      <div className="print-hidden border-b border-slate-200 bg-white/70 dark:border-slate-800 dark:bg-[#0E1320]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
            <span>Forensic Handwriting Verification</span>
            <span aria-hidden="true">·</span>
            <span>Writer-Independent Calibration</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white whitespace-nowrap"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {darkMode ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">Load Benchmark Pair:</span>
            <button
              type="button"
              onClick={() => void handleLoadPreset('matched')}
              className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Same Writer
            </button>
            <button
              type="button"
              onClick={() => void handleLoadPreset('mismatched')}
              className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Different Writer
            </button>
            <button
              type="button"
              onClick={() => void handleLoadPreset('inconclusive')}
              className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Insufficient Sample
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-[1280px] px-6 py-8">
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {activeTab === 'workspace' && (
          <div className="space-y-6" data-testid="workspace-view">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Handwriting Sample Comparison
                </h1>
                <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
                  Upload a known Reference sample and a questioned Test sample to evaluate 14
                  morphological, kinematic, and structural handwriting characteristics.
                </p>
              </div>
              {(sampleA || sampleB) && (
                <button
                  type="button"
                  onClick={handlePurgeSamples}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear & Purge Samples
                </button>
              )}
            </div>

            {/* Dual Upload Cards */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <SampleUploadCard
                slotId="A"
                title="Reference Handwriting (Image A)"
                subtitle="Known baseline specimen"
                sample={sampleA}
                onSelectSample={(s) => {
                  setErrorMessage(null);
                  setSampleA(s);
                }}
                onRemoveSample={() => setSampleA(null)}
                onOpenEditor={() => setEditingSlot('A')}
                onValidationError={setErrorMessage}
              />

              <SampleUploadCard
                slotId="B"
                title="Test Handwriting (Image B)"
                subtitle="Questioned specimen under examination"
                sample={sampleB}
                onSelectSample={(s) => {
                  setErrorMessage(null);
                  setSampleB(s);
                }}
                onRemoveSample={() => setSampleB(null)}
                onOpenEditor={() => setEditingSlot('B')}
                onValidationError={setErrorMessage}
              />
            </div>

            {/* Calibration & Privacy Execution Bar */}
            <section className="flex flex-col justify-between gap-5 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827] lg:flex-row lg:items-center">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Calibration Threshold:
                  </span>
                  <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-900">
                    {(
                      [
                        ['strict', 'Strict (68)'],
                        ['balanced', 'Balanced (58)'],
                        ['tolerant', 'Tolerant (48)'],
                      ] as Array<[CalibrationProfile, string]>
                    ).map(([prof, label]) => (
                      <button
                        key={prof}
                        type="button"
                        onClick={() => setCalibrationProfile(prof)}
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          calibrationProfile === prof
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={trainingConsent}
                    onChange={(e) => setTrainingConsent(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-cyan-600"
                  />
                  <Shield className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>
                    Optional: Consent to anonymized research calibration (unchecked by default;
                    samples are never used for training without consent).
                  </span>
                </label>
              </div>

              <button
                type="button"
                disabled={!sampleA || !sampleB || isAnalyzing}
                onClick={() => void handleRunVerification()}
                className="inline-flex items-center justify-center gap-2 rounded bg-cyan-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analyzing Preprocessing & Strokes...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Run Verification Analysis
                  </>
                )}
              </button>
            </section>
          </div>
        )}

        {activeTab === 'comparison' && report && sampleA && sampleB && (
          <ComparisonReportView
            report={report}
            imageAUrl={sampleA.editedDataUrl}
            imageBUrl={sampleB.editedDataUrl}
            isSignedIn={Boolean(user)}
            isSavingCase={isSavingCase}
            caseSavedId={caseSavedId}
            onSaveCase={handleSaveCase}
            onPurgeAndReset={handlePurgeSamples}
            onBackToWorkspace={() => setActiveTab('workspace')}
          />
        )}

        {activeTab === 'methodology' && <MethodologyView />}

        {activeTab === 'archive' && (
          <ArchiveView
            isSignedIn={Boolean(user)}
            userEmail={user?.email ?? null}
            cases={cases}
            loading={casesLoading}
            error={casesError}
            onSignIn={() => void handleAuthAction()}
            onOpenCase={(id) => void handleOpenSavedCase(id)}
            onPurgeImages={(id) => void handlePurgeSavedImages(id)}
            onDeleteCase={(id) => void handleDeleteSavedCase(id)}
          />
        )}
      </main>

      {activeEditorSample && (
        <ImageEditorModal
          sample={activeEditorSample}
          onClose={() => setEditingSlot(null)}
          onApply={handleApplyEditor}
        />
      )}
    </div>
  );
}
