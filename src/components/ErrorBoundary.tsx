import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { extractFriendlyErrorMessage } from '../lib/firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractFriendlyErrorMessage(
        error,
        'Ocorreu um erro inesperado ao exibir o sistema.'
      ),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6FA] dark:bg-[#07090E] p-4 text-slate-900 dark:text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] p-7 shadow-2xl">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/12 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="space-y-1">
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Algo saiu do esperado
              </h1>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {this.state.message}
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Recarregar Sistema
            </button>
          </div>
        </div>
      </div>
    );
  }
}
