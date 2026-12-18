import React from 'react';
import { AlertCircle, AlertTriangle, KeyRound, ShieldCheck } from 'lucide-react';

interface FirebaseConfigNoticeProps {
  missingFirebaseVars: string[];
  missingSupabaseVars: string[];
  firebaseInitError?: string | null;
  supabaseInitError?: string | null;
}

export const FirebaseConfigNotice: React.FC<FirebaseConfigNoticeProps> = ({
  missingFirebaseVars,
  missingSupabaseVars,
  firebaseInitError,
  supabaseInitError,
}) => {
  const allMissing = [...missingFirebaseVars, ...missingSupabaseVars];
  const hasInitErrors = Boolean(firebaseInitError || supabaseInitError);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2.5 text-[#131C2E] font-display font-bold text-2xl tracking-tight">
            <img
              src="/assets/aistudio/1797528112628_5fc1803a.png"
              alt="Logo AulaCuaderno"
              className="w-10 h-10 rounded-xl object-contain"
            />
            <span>AulaCuaderno</span>
          </div>
          <h1 className="text-2xl font-display font-bold text-[#131C2E]">
            {hasInitErrors && allMissing.length === 0
              ? 'Error al inicializar los servicios'
              : 'Configuración pendiente de servicios'}
          </h1>
          <p className="text-sm text-slate-600">
            Para conectar la aplicación con Firebase (Authentication + Firestore) y
            Supabase Storage (bucket público{' '}
            <code className="font-mono text-xs bg-slate-200/70 px-1.5 py-0.5 rounded">
              cuadernos
            </code>
            ), verifica las variables en tu archivo{' '}
            <code className="font-mono text-xs bg-slate-200/70 px-1.5 py-0.5 rounded">
              .env
            </code>{' '}
            o en <strong>Environment Variables</strong> de Vercel.
          </p>
        </div>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          {hasInitErrors && (
            <div
              className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-2"
              role="alert"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-red-900">
                  <p className="font-display font-bold text-sm">
                    No se pudo iniciar uno de los servicios configurados
                  </p>
                  {firebaseInitError && (
                    <p className="break-words">{firebaseInitError}</p>
                  )}
                  {supabaseInitError && (
                    <p className="break-words">{supabaseInitError}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {allMissing.length > 0 && (
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-display font-bold text-[#131C2E]">
                  Variables de entorno faltantes ({allMissing.length})
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Obtén los valores de Firebase en Firebase Console y los de
                  Supabase en Project Settings → API Keys (clave pública /
                  publishable).
                </p>
              </div>
            </div>
          )}

          {missingFirebaseVars.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                Firebase (Auth y Firestore)
              </p>
              <ul className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3 sm:p-4 font-mono text-[11px] sm:text-xs text-slate-800 overflow-x-auto">
                {missingFirebaseVars.map((envKey) => (
                  <li key={envKey} className="flex items-start gap-2 min-w-0">
                    <KeyRound className="w-3.5 h-3.5 text-indigo-700 shrink-0 mt-0.5" />
                    <span className="break-all">{envKey}=&quot;...&quot;</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {missingSupabaseVars.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                Supabase Storage (Bucket público cuadernos)
              </p>
              <ul className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3 sm:p-4 font-mono text-[11px] sm:text-xs text-slate-800 overflow-x-auto">
                {missingSupabaseVars.map((envKey) => (
                  <li key={envKey} className="flex items-start gap-2 min-w-0">
                    <KeyRound className="w-3.5 h-3.5 text-indigo-700 shrink-0 mt-0.5" />
                    <span className="break-all">{envKey}=&quot;...&quot;</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Checklist rápido de configuración</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 pl-1">
              <li>
                En <strong>Firebase Console</strong>, activa{' '}
                <strong>Authentication</strong> (Correo/contraseña) y{' '}
                <strong>Cloud Firestore</strong> con tus reglas{' '}
                <code className="font-mono">firestore.rules</code>.
              </li>
              <li>
                En <strong>Supabase → Storage</strong>, crea el bucket público{' '}
                <code className="font-mono">cuadernos</code>, configura sus
                políticas de subida/lectura/borrado y usa solo{' '}
                <code className="font-mono">VITE_SUPABASE_URL</code> (con{' '}
                <code className="font-mono">https://</code>) y{' '}
                <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code>.
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
};
