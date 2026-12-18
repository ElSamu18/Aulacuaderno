import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorDetails {
  name: string;
  message: string;
  stackPreview: string;
}

function formatStackLines(raw?: string | null, maxLines = 8): string {
  if (!raw) return '';
  return raw
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .slice(0, maxLines)
    .join('\n');
}

function extractErrorDetails(
  error: unknown,
  fallbackName: string,
  fallbackMessage: string,
  extraStack?: string | null
): ErrorDetails {
  let name = fallbackName;
  let message = fallbackMessage;
  let stack = '';

  if (error instanceof Error) {
    name = error.name || fallbackName;
    message = error.message || fallbackMessage;
    stack = formatStackLines(error.stack, 6);
  } else if (typeof error === 'string' && error.trim()) {
    message = error;
  } else if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    if (typeof obj.name === 'string' && obj.name) name = obj.name;
    if (typeof obj.message === 'string' && obj.message) message = obj.message;
    if (typeof obj.stack === 'string') stack = formatStackLines(obj.stack, 6);
  }

  const componentPreview = formatStackLines(extraStack, 6);
  const stackPreview = [stack, componentPreview].filter(Boolean).join('\n\n');

  return { name, message, stackPreview };
}

function ErrorFallbackCard({ details }: { details: ErrorDetails }) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
      <div
        role="alert"
        className="max-w-lg w-full bg-white border border-red-200 rounded-2xl p-6 space-y-4 shadow-xs"
      >
        <div className="flex items-center gap-2.5">
          <img
            src="/assets/aistudio/1797528112628_5fc1803a.png"
            alt="Logo AulaCuaderno"
            className="w-8 h-8 rounded-lg object-contain"
          />
          <h1 className="text-base font-display font-bold text-[#131C2E]">
            Ocurrió un error inesperado
          </h1>
        </div>
        <p className="text-xs text-slate-600">
          La aplicación encontró un problema técnico y no pudo continuar con normalidad.
        </p>
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2 text-red-900">
          <p className="font-mono text-xs font-bold break-words">
            {details.name}: {details.message || 'Error desconocido en el navegador.'}
          </p>
          {details.stackPreview && (
            <pre className="font-mono text-[11px] leading-relaxed text-red-800 whitespace-pre-wrap break-words max-h-48 overflow-auto border-t border-red-200/80 pt-2">
              {details.stackPreview}
            </pre>
          )}
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full min-h-[44px] px-4 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          Recargar
        </button>
      </div>
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  details: ErrorDetails | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, details: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      details: extractErrorDetails(
        error,
        'ReactRenderError',
        'Error inesperado al renderizar la interfaz.'
      ),
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary capturó un fallo:', error, errorInfo);
    const updated = extractErrorDetails(
      error,
      'ReactRenderError',
      'Error inesperado al renderizar la interfaz.',
      errorInfo.componentStack
    );
    this.setState({ hasError: true, details: updated });
  }

  render() {
    if (this.state.hasError && this.state.details) {
      return <ErrorFallbackCard details={this.state.details} />;
    }
    return this.props.children;
  }
}

function GlobalErrorWrapper() {
  const [fatalDetails, setFatalDetails] = useState<ErrorDetails | null>(null);

  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      if (!event.error && event.message?.includes('ResizeObserver loop')) {
        return;
      }
      const locationInfo =
        event.filename && event.lineno
          ? `en ${event.filename}:${event.lineno}:${event.colno || 0}`
          : '';
      const details = extractErrorDetails(
        event.error,
        'Error',
        event.message || 'Error de ejecución en el navegador.',
        locationInfo
      );
      setFatalDetails(details);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const details = extractErrorDetails(
        event.reason,
        'UnhandledRejection',
        'Promesa rechazada sin manejar.'
      );
      setFatalDetails(details);
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  if (fatalDetails !== null) {
    return <ErrorFallbackCard details={fatalDetails} />;
  }

  return (
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}

createRoot(document.getElementById('root')!).render(<GlobalErrorWrapper />);
