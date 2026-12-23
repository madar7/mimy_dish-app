import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Cloud, LogOut, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  firebaseProjectId,
  firestoreDatabaseId,
  listMyFeatureChecks,
  runAndSaveFeatureCheck,
  signInWithGoogleFirebase,
  signOutGoogleFirebase,
  subscribeFirebaseAuth,
  type SavedFeatureCheckReport,
} from '../lib/firebase';

interface FirebaseCheckPanelProps {
  open: boolean;
  onClose: () => void;
}

export function FirebaseCheckPanel({ open, onClose }: FirebaseCheckPanelProps) {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestReport, setLatestReport] = useState<SavedFeatureCheckReport | null>(null);
  const [history, setHistory] = useState<SavedFeatureCheckReport[]>([]);

  useEffect(() => {
    const unsub = subscribeFirebaseAuth((u) => {
      setFbUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!open || !authReady || !fbUser) return;
    listMyFeatureChecks()
      .then((reports) => setHistory(reports))
      .catch(() => {
        // Ignore if index is still building
      });
  }, [open, authReady, fbUser]);

  if (!open) return null;

  async function handleGoogleSignIn() {
    setError(null);
    try {
      await signInWithGoogleFirebase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  }

  async function handleRunCheck() {
    setError(null);
    setRunning(true);
    try {
      const report = await runAndSaveFeatureCheck();
      setLatestReport(report);
      setHistory((prev) => [report, ...prev.filter((r) => r.reportId !== report.reportId)].slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run Firebase feature check.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1D1B18] border border-[#ECE7E0] dark:border-[#2E2A25] shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2 text-[#1A1D26] dark:text-[#F5F0E8]">
              <ShieldCheck className="w-5 h-5 text-[#FF6A00]" />
              Firebase Feature Check
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Project: <span className="font-mono">{firebaseProjectId}</span>
            </p>
            <p className="text-[11px] text-[#8C939E] font-mono break-all">
              DB: {firestoreDatabaseId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-xl hover:bg-[#F5F1EC] dark:hover:bg-[#2A2622]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[#FFF3EE] border border-[#FFC6B0] px-3 py-2 text-xs text-[#B33300]">
            {error}
          </div>
        )}

        {!fbUser ? (
          <div className="rounded-2xl bg-[#FFF9F2] dark:bg-[#25221E] border border-[#F0EAE2] dark:border-[#322E29] p-4 space-y-3 text-center">
            <Cloud className="w-8 h-8 text-[#FF6A00] mx-auto" />
            <p className="text-sm font-semibold text-[#1A1D26] dark:text-[#F5F0E8]">
              Sign in with Google to run & save live Firestore feature verification reports.
            </p>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full rounded-xl bg-[#FF6A00] hover:bg-[#E85E00] text-white font-bold text-sm py-2.5 transition-colors"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#FBF8F4] dark:bg-[#25221E] border border-[#EFEAE3] dark:border-[#322E29] px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{fbUser.displayName || 'Verified User'}</p>
                <p className="text-xs text-[#6B7280] truncate">{fbUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => signOutGoogleFirebase()}
                className="flex items-center gap-1 text-xs font-semibold text-[#6B7280] hover:text-[#1A1D26]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>

            <button
              type="button"
              disabled={running}
              onClick={handleRunCheck}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#174D38] hover:bg-[#123D2C] disabled:opacity-60 text-white font-bold text-sm py-3 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />
              {running ? 'Checking endpoints & saving to Firestore...' : 'Run Firebase Feature Check'}
            </button>

            {latestReport && (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#ECFDF5] dark:bg-[#162922] border border-[#A7F3D0] dark:border-[#244D3D] p-3 text-xs font-semibold text-[#065F46] dark:text-[#A7F3D0]">
                  Saved {latestReport.reportId} to Firestore — {latestReport.summary}
                </div>
                <div className="space-y-2">
                  {latestReport.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#EFEAE3] dark:border-[#2E2A25] p-3 flex items-start gap-2.5"
                    >
                      {item.state === 'done' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#174D38] shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#1A1D26] dark:text-[#F5F0E8]">{item.label}</p>
                          <span className="text-[10px] font-bold uppercase text-[#6B7280] shrink-0">
                            {item.state}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B7280] mt-0.5">{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {history.length > 0 && (
              <div className="pt-2 border-t border-[#EFEAE3] dark:border-[#2E2A25] space-y-2">
                <p className="text-xs font-bold text-[#6B7280] uppercase">Saved Firestore Reports</p>
                {history.slice(0, 5).map((rep) => (
                  <div
                    key={rep.reportId}
                    className="rounded-xl bg-[#FBF8F4] dark:bg-[#25221E] px-3 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-[11px] truncate">{rep.reportId}</span>
                    <span className="font-semibold text-[#174D38] shrink-0">
                      {rep.passedChecks}/{rep.totalChecks} done
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
