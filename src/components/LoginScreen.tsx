import React, { useState } from 'react';
import { Building2, Moon, Sun } from 'lucide-react';
import { useERP } from '../context/ERPContext';

export const LoginScreen: React.FC = () => {
  const { signIn, darkMode, toggleDarkMode } = useERP();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleLogin = async () => {
    setBusy(true);
    setErr(null);
    try {
      await signIn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Sign-in cancelled or failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-800 text-white flex items-center justify-center font-display font-bold text-sm">
            MP
          </div>
          <span className="font-display font-semibold text-base tracking-tight whitespace-nowrap">
            MP RCC ERP
          </span>
        </div>
        <button
          type="button"
          onClick={toggleDarkMode}
          aria-label="Toggle theme"
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400">
              <Building2 className="w-4 h-4" />
              <span>RCC Contractor Accounting &amp; Site Finance</span>
            </div>
            <h1 className="text-2xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Sign in to MP RCC ERP
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Manage RA billing, material procurement, site expenses, party ledgers, bank reconciliation, and project-wise profit &amp; loss.
            </p>
          </div>

          <div className="border-t border-b border-slate-200 dark:border-slate-800 py-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center justify-between">
              <span>Currency &amp; Numbering</span>
              <span className="font-mono text-slate-900 dark:text-slate-200">INR (₹) · Lakh / Crore</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Financial Year Cycle</span>
              <span className="font-mono text-slate-900 dark:text-slate-200">April – March (DD-MM-YYYY)</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Access Control</span>
              <span className="font-mono text-slate-900 dark:text-slate-200">Admin · Accountant · Viewer</span>
            </div>
          </div>

          {err && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {err}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleLogin}
            className="w-full py-2.5 px-4 rounded-lg bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 font-medium text-sm transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60 shadow-xs"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>{busy ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>

          <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
            Role permissions are enforced automatically for your account upon sign-in.
          </p>
        </div>
      </main>
    </div>
  );
};
