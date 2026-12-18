import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Heart,
  Landmark,
  MessageCircle,
  Wallet,
  X,
} from 'lucide-react';

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type CopyFieldKey =
  | 'binance-id'
  | 'pm-bank'
  | 'pm-ci'
  | 'pm-phone'
  | 'pm-all'
  | 'wa-phone';

const WHATSAPP_URL =
  'https://wa.me/584262181760?text=Hola%2C%20tengo%20una%20sugerencia%20para%20AulaCuaderno%3A';

const PAGO_MOVIL_ALL_TEXT = [
  'Pago Móvil AulaCuaderno',
  'Banco: 0191 (BNC)',
  'CI: 32597074',
  'TLF: 04262181760',
].join('\n');

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Continuar al fallback con textarea temporal
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const SupportModal: React.FC<SupportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [copiedKey, setCopiedKey] = useState<CopyFieldKey | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const handleCopy = async (key: CopyFieldKey, value: string) => {
    const copied = await copyTextWithFallback(value);
    if (!copied) return;
    setCopiedKey(key);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedKey(null);
      timerRef.current = null;
    }, 2000);
  };

  return (
    <div
      className="no-print fixed inset-0 z-70 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#F8FAFC] w-full sm:max-w-lg max-h-[90vh] rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera fija con cierre */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="support-modal-title"
                className="text-base sm:text-lg font-display font-bold text-[#131C2E] leading-snug"
              >
                Apoya el talento venezolano 🇻🇪
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                AulaCuaderno es gratuito y hecho en Venezuela. Si esta herramienta
                te ayuda y deseas agradecer el trabajo detrás del proyecto,
                cualquier aporte voluntario o sugerencia es bienvenido.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de apoyo"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cuerpo con scroll interno */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
          {/* Tarjeta 1 — Binance Pay */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-indigo-700 shrink-0" />
              <h3 className="text-sm font-display font-bold text-[#131C2E]">
                Binance Pay
              </h3>
            </div>

            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 min-w-0">
              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500">
                  Binance ID
                </span>
                <span className="block font-mono text-sm font-bold text-[#131C2E] tabular-nums break-all">
                  1273639870
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleCopy('binance-id', '1273639870')}
                className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  copiedKey === 'binance-id'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-indigo-700 hover:bg-indigo-800 border-indigo-700 text-white'
                }`}
              >
                {copiedKey === 'binance-id' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar ID</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Tarjeta 2 — Pago Móvil (Venezuela) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-indigo-700 shrink-0" />
              <h3 className="text-sm font-display font-bold text-[#131C2E]">
                Pago Móvil (Venezuela)
              </h3>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/70">
              <div className="px-3 py-2.5 flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500">
                    Banco
                  </span>
                  <span className="block text-sm font-semibold text-[#131C2E] break-words">
                    0191 (BNC)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('pm-bank', '0191')}
                  aria-label="Copiar código de banco 0191"
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    copiedKey === 'pm-bank'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  {copiedKey === 'pm-bank' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-indigo-700" />
                      <span className="font-mono">0191</span>
                    </>
                  )}
                </button>
              </div>

              <div className="px-3 py-2.5 flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500">
                    C.I.
                  </span>
                  <span className="block font-mono text-sm font-semibold text-[#131C2E] tabular-nums">
                    32.597.074
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('pm-ci', '32597074')}
                  aria-label="Copiar cédula 32597074"
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    copiedKey === 'pm-ci'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  {copiedKey === 'pm-ci' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-indigo-700" />
                      <span className="font-mono">32597074</span>
                    </>
                  )}
                </button>
              </div>

              <div className="px-3 py-2.5 flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500">
                    Teléfono
                  </span>
                  <span className="block font-mono text-sm font-semibold text-[#131C2E] tabular-nums">
                    04262181760
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('pm-phone', '04262181760')}
                  aria-label="Copiar teléfono 04262181760"
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    copiedKey === 'pm-phone'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  {copiedKey === 'pm-phone' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-indigo-700" />
                      <span className="font-mono">04262181760</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleCopy('pm-all', PAGO_MOVIL_ALL_TEXT)}
              className={`w-full min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                copiedKey === 'pm-all'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-800'
              }`}
            >
              {copiedKey === 'pm-all' ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>¡Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copiar todos los datos</span>
                </>
              )}
            </button>
          </section>

          {/* Tarjeta 3 — Sugerencias y contacto */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-indigo-700 shrink-0" />
              <h3 className="text-sm font-display font-bold text-[#131C2E]">
                Sugerencias y contacto
              </h3>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              ¿Tienes ideas, mejoras o encontraste algún detalle? Escríbeme al{' '}
              <span className="font-mono font-semibold text-[#131C2E]">
                04262181760
              </span>
              .
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Escribir por WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => handleCopy('wa-phone', '04262181760')}
                className={`min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                  copiedKey === 'wa-phone'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                {copiedKey === 'wa-phone' ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0 text-indigo-700" />
                    <span>Copiar número</span>
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
