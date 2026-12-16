import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  detail: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
    detail: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    let readableMessage = error.message || 'An unexpected application error occurred.';
    let detail: string | null = null;

    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && typeof parsed.error === 'string') {
        readableMessage = parsed.error.includes('Missing or insufficient permissions')
          ? 'Access restricted by hospital security rules for this operation.'
          : parsed.error;
        detail = `Operation: ${parsed.operationType || 'unknown'} · Resource: ${parsed.path || 'n/a'}`;
      }
    } catch {
      // Non-JSON runtime error
    }

    return { hasError: true, message: readableMessage, detail };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught ErrorBoundary exception:', error, errorInfo);
    const msg = error?.message || '';
    const isModuleVersionMismatch =
      /Invalid hook call|reading 'useRef'|reading 'useState'|reading 'useContext'|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
        msg
      );
    if (isModuleVersionMismatch && typeof window !== 'undefined') {
      try {
        const lastReload = Number(sessionStorage.getItem('lifepulse_chunk_recovery_ts') || '0');
        if (!lastReload || Date.now() - lastReload > 15_000) {
          sessionStorage.setItem('lifepulse_chunk_recovery_ts', String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore sessionStorage errors and let user click Reload Dashboard
      }
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '', detail: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  Something interrupted this view
                </h2>
                <p className="mt-1 text-sm text-slate-600">{this.state.message}</p>
                {this.state.detail && (
                  <p className="mt-2 font-mono text-xs text-slate-500 break-all">
                    {this.state.detail}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload Dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
