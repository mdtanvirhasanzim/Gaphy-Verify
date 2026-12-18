import React from 'react';
import { Trash2, ShieldOff, FolderOpen, Lock } from 'lucide-react';
import type { SavedCaseSummary } from '../types/verification.ts';

interface ArchiveViewProps {
  isSignedIn: boolean;
  userEmail: string | null;
  cases: SavedCaseSummary[];
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
  onOpenCase: (caseId: number) => void;
  onPurgeImages: (caseId: number) => void;
  onDeleteCase: (caseId: number) => void;
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  isSignedIn,
  userEmail,
  cases,
  loading,
  error,
  onSignIn,
  onOpenCase,
  onPurgeImages,
  onDeleteCase,
}) => {
  if (!isSignedIn) {
    return (
      <section
        className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#111827]"
        data-testid="archive-signin-prompt"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Private PostgreSQL Case Archive
        </h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Verification cases and stored handwriting samples are isolated per authenticated user and
          never exposed publicly. Sign in with Google to view, manage, or permanently delete saved
          records.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-5 rounded bg-cyan-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-cyan-700 whitespace-nowrap"
        >
          Sign In with Google
        </button>
      </section>
    );
  }

  return (
    <section
      className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]"
      data-testid="archive-list-view"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Saved Verification Archive
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Signed in as {userEmail} · Private PostgreSQL storage
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          {cases.length} {cases.length === 1 ? 'record' : 'records'}
        </span>
      </div>

      {error && (
        <div className="border-b border-rose-200 bg-rose-50 px-5 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 p-5">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : cases.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No saved verification cases yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Run a handwriting comparison in the Workspace and click “Save to Archive” to store a
            report here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-5 py-3 font-medium">Case Title</th>
                <th className="px-5 py-3 font-medium">Verdict</th>
                <th className="px-5 py-3 text-right font-medium">Score</th>
                <th className="px-5 py-3 text-right font-medium">CV Dist</th>
                <th className="px-5 py-3 font-medium">Image Retention</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {cases.map((c) => {
                const verdictColor =
                  c.verdict === 'MATCHED'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : c.verdict === 'MISMATCHED'
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-400';
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{c.title}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {new Date(c.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className={`px-5 py-3.5 font-semibold ${verdictColor}`}>{c.verdict}</td>
                    <td className="px-5 py-3.5 text-right font-mono">{c.calibratedScore}/100</td>
                    <td className="px-5 py-3.5 text-right font-mono">{c.cvDistance}</td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                      {c.hasImages ? 'Stored (Private)' : 'Purged'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenCase(c.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          Open
                        </button>
                        {c.hasImages && (
                          <button
                            type="button"
                            onClick={() => onPurgeImages(c.id)}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-900/60 dark:text-amber-300 dark:hover:bg-amber-950/30 whitespace-nowrap"
                          >
                            <ShieldOff className="h-3.5 w-3.5" />
                            Purge Images
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete case ${c.title}`}
                          onClick={() => onDeleteCase(c.id)}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
