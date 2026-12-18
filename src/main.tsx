import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorFallbackProps {
  message: string;
}

function ErrorFallbackCard({ message }: ErrorFallbackProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
      <div
        role="alert"
        className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-6 space-y-4 shadow-xs"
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
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 font-mono text-xs text-red-900 break-words">
          {message || 'Error desconocido en el navegador.'}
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
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Error inesperado al renderizar la interfaz.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('ErrorBoundary capturó un fallo:', error);
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallbackCard message={this.state.message} />;
    }
    return this.props.children;
  }
}

function GlobalErrorWrapper() {
  const [fatalMessage, setFatalMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const msg =
        event.error instanceof Error
          ? event.error.message
          : event.message || 'Error de ejecución en el navegador.';
      setFatalMessage(msg);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
          ? reason
          : 'Promesa rechazada sin manejar.';
      setFatalMessage(msg);
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  if (fatalMessage !== null) {
    return <ErrorFallbackCard message={fatalMessage} />;
  }

  return (
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}

createRoot(document.getElementById('root')!).render(<GlobalErrorWrapper />);
