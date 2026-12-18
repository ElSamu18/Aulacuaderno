import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  GraduationCap,
  UserCheck,
  ArrowRight,
  Mail,
  Lock,
  User,
  Building2,
  KeyRound,
  CheckCircle2,
  Camera,
  ClipboardCheck,
  Heart,
} from 'lucide-react';
import { auth } from '../services/firebase';
import {
  createUserProfile,
  joinCourseByCode,
} from '../services/firestoreService';
import type { UserProfile, UserRole } from '../types';

interface AuthScreenProps {
  initialJoinCode?: string;
  onAuthenticated: (profile: UserProfile) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onOpenSupport?: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera un momento e intenta de nuevo.';
    default:
      return error instanceof Error
        ? error.message
        : 'No se pudo completar la operación.';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialJoinCode = '',
  onAuthenticated,
  onNotify,
  onOpenSupport,
}) => {
  const [mode, setMode] = useState<AuthMode>(
    initialJoinCode ? 'register' : 'login'
  );
  const [registerRole, setRegisterRole] = useState<UserRole>(
    initialJoinCode ? 'student' : 'teacher'
  );

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setErrorMsg('');
    setResetSent(false);

    if (!email.trim()) {
      setErrorMsg('Ingresa tu correo electrónico.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setResetSent(true);
        onNotify(
          'success',
          'Enviamos un enlace de recuperación a tu correo.'
        );
        return;
      }

      if (mode === 'login') {
        if (!password) {
          setErrorMsg('Ingresa tu contraseña.');
          return;
        }
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return;
      }

      // Registro
      if (!name.trim()) {
        setErrorMsg('Ingresa tu nombre completo.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
        return;
      }

      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      const profile: UserProfile = {
        uid: cred.user.uid,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role: registerRole,
        institution:
          registerRole === 'teacher' && institution.trim()
            ? institution.trim()
            : undefined,
        createdAt: new Date().toISOString(),
      };

      await createUserProfile(profile);

      if (registerRole === 'student' && joinCode.trim()) {
        try {
          const joined = await joinCourseByCode(
            cred.user.uid,
            profile.name,
            joinCode.trim()
          );
          onNotify(
            'success',
            `Cuenta creada e inscrito en ${joined.courseName}.`
          );
        } catch (joinErr) {
          onNotify(
            'info',
            joinErr instanceof Error
              ? `Cuenta creada, pero no pudimos unirte al salón: ${joinErr.message}`
              : 'Cuenta creada. Puedes unirte a un salón desde tu panel.'
          );
        }
      } else {
        onNotify('success', 'Cuenta creada correctamente.');
      }

      onAuthenticated(profile);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Identidad y vista previa visual (desktop) */}
        <div className="hidden lg:flex lg:col-span-6 flex-col space-y-5">
          <div className="inline-flex items-center gap-3">
            <img
              src="/assets/aistudio/1797528112628_5fc1803a.png"
              alt="Logo AulaCuaderno"
              className="w-11 h-11 rounded-2xl object-contain"
            />
            <div>
              <span className="font-display font-extrabold text-2xl text-[#131C2E] tracking-tight block leading-none">
                AulaCuaderno
              </span>
              <span className="text-xs font-medium text-slate-500">
                Plataforma escolar minimalista
              </span>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <img
              src="/assets/aistudio/1797528240597_5ff7831e.jpg"
              alt="AulaCuaderno — Asistencia, actividades y corrección visual de cuadernos"
              className="w-full h-auto object-cover"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ClipboardCheck className="w-4 h-4" />
              </div>
              <p className="text-xs font-display font-bold text-[#131C2E]">
                Asistencia diaria
              </p>
              <p className="text-[11px] text-slate-600 leading-snug">
                Pase de lista rápido y porcentaje automático.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </div>
              <p className="text-xs font-display font-bold text-[#131C2E]">
                Fotos ligeras
              </p>
              <p className="text-[11px] text-slate-600 leading-snug">
                Compresión automática antes de subir.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <p className="text-xs font-display font-bold text-[#131C2E]">
                Corrección visual
              </p>
              <p className="text-[11px] text-slate-600 leading-snug">
                Trazo rojo directo sobre el cuaderno.
              </p>
            </div>
          </div>
        </div>

        {/* Columna de acceso */}
        <div className="lg:col-span-6 max-w-md w-full mx-auto space-y-5">
          <div className="text-center space-y-2 lg:hidden">
            <div className="inline-flex items-center gap-2.5 text-[#131C2E] font-display font-extrabold text-2xl sm:text-3xl tracking-tight">
              <img
                src="/assets/aistudio/1797528112628_5fc1803a.png"
                alt="Logo AulaCuaderno"
                className="w-10 h-10 rounded-xl object-contain"
              />
              <span>AulaCuaderno</span>
            </div>
            <p className="text-sm text-slate-600">
              Asistencia, actividades y corrección visual de cuadernos.
            </p>
          </div>

          <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
          {mode !== 'reset' && (
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                className={`min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg('');
                }}
                className={`min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Crear cuenta
              </button>
            </div>
          )}

          {mode === 'reset' && (
            <div className="space-y-1">
              <h1 className="text-lg font-display font-bold text-slate-900">
                Recuperar contraseña
              </h1>
              <p className="text-xs text-slate-600">
                Te enviaremos un enlace a tu correo para restablecer tu clave.
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">
                    Tipo de cuenta
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRegisterRole('teacher')}
                      className={`min-h-[46px] px-3 py-2 text-xs font-semibold rounded-xl border flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        registerRole === 'teacher'
                          ? 'bg-indigo-50 border-indigo-600 text-indigo-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>Soy Docente</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegisterRole('student')}
                      className={`min-h-[46px] px-3 py-2 text-xs font-semibold rounded-xl border flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        registerRole === 'student'
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <GraduationCap className="w-4 h-4" />
                      <span>Soy Estudiante</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Nombre completo *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. María Fernanda López"
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                {registerRole === 'teacher' && (
                  <div>
                    <label
                      htmlFor="auth-institution"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Institución educativa (opcional)
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-institution"
                        type="text"
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                        placeholder="Ej. Colegio San José"
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  </div>
                )}

                {registerRole === 'student' && (
                  <div>
                    <label
                      htmlFor="auth-join-code"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Código de salón (opcional, puedes unirte luego)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-join-code"
                        type="text"
                        maxLength={10}
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="Ej. K7P9M2"
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Correo electrónico *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nombre@correo.com"
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Contraseña *
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg('');
                      }}
                      className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                    >
                      Olvidé mi contraseña
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <p className="text-xs font-medium text-red-700" role="alert">
                {errorMsg}
              </p>
            )}

            {resetSent && (
              <p className="text-xs font-medium text-emerald-700" role="status">
                Revisa tu bandeja de entrada o spam para restablecer tu clave.
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-4 py-3 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Procesando...'
                  : mode === 'login'
                  ? 'Entrar a AulaCuaderno'
                  : mode === 'register'
                  ? 'Crear cuenta'
                  : 'Enviar enlace de recuperación'}
              </span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                  setResetSent(false);
                }}
                className="w-full min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Volver a iniciar sesión
              </button>
            )}
          </form>
        </section>
        </div>
      </div>

      {onOpenSupport && (
        <footer className="max-w-5xl w-full mx-auto mt-8 pt-4 flex justify-center">
          <button
            type="button"
            onClick={onOpenSupport}
            className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-indigo-700 hover:bg-white/80 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5" />
            <span>Apoyar proyecto</span>
          </button>
        </footer>
      )}
    </div>
  );
};
