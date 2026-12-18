import React, { useEffect, useRef, useState } from 'react';
import {
  Save,
  UserPlus,
  UserCheck,
  UserX,
  Copy,
  Share2,
  Plus,
  Trash2,
  AlertTriangle,
  ImagePlus,
} from 'lucide-react';
import type {
  Course,
  CourseMember,
  GradeType,
  GradingScalePreset,
  LiteralGrade,
  UserProfile,
} from '../types';
import {
  GRADE_SCALE_PRESETS,
  LITERAL_GRADES,
  buildCourseInviteUrl,
  getPresetConfig,
  literalToNumeric,
  normalizeDecimalInput,
  numericToLiteral,
  resolveCourseGrading,
} from '../utils/gradingUtils';
import {
  compressLogoFile,
  type LogoBlobResult,
} from '../utils/imageCompression';
import {
  removeCourseLogoInSupabase,
  uploadCourseLogo,
} from '../services/supabaseStorageService';
import { CourseLogo } from './CourseLogo';

interface SettingsViewProps {
  profile: UserProfile;
  course: Course;
  members: CourseMember[];
  onUpdateCourse: (
    updates: Partial<
      Pick<
        Course,
        | 'name'
        | 'section'
        | 'institution'
        | 'gradeScale'
        | 'gradeType'
        | 'minScore'
        | 'maxScore'
        | 'passingGrade'
        | 'allowDecimals'
        | 'teacherName'
      >
    > & { institutionLogoUrl?: string | null }
  ) => Promise<void>;
  onAddManualMember: (name: string, idCode?: string) => Promise<void>;
  onToggleMemberActive: (memberId: string, active: boolean) => Promise<void>;
  onOpenNewCourseModal: () => void;
  onDeleteCourse: (course: Course) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  course,
  members,
  onUpdateCourse,
  onAddManualMember,
  onToggleMemberActive,
  onOpenNewCourseModal,
  onDeleteCourse,
  onNotify,
}) => {
  const initialResolved = resolveCourseGrading(course);

  const [name, setName] = useState(course.name);
  const [section, setSection] = useState(course.section);
  const [institution, setInstitution] = useState(course.institution);
  const [teacherName, setTeacherName] = useState(
    course.teacherName || profile.name
  );
  const [presetId, setPresetId] = useState<GradingScalePreset>(
    initialResolved.presetId
  );
  const [gradeType, setGradeType] = useState<GradeType>(
    initialResolved.gradeType
  );
  const [minScore, setMinScore] = useState<string>(
    String(initialResolved.minScore)
  );
  const [maxScore, setMaxScore] = useState<string>(
    String(initialResolved.maxScore)
  );
  const [passingGrade, setPassingGrade] = useState<string>(
    String(initialResolved.passingGrade)
  );
  const [passingLiteral, setPassingLiteral] = useState<LiteralGrade>(
    initialResolved.gradeType === 'literal'
      ? numericToLiteral(initialResolved.passingGrade)
      : 'C'
  );
  const [allowDecimals, setAllowDecimals] = useState<boolean>(
    initialResolved.allowDecimals
  );
  const [stagedLogo, setStagedLogo] = useState<LogoBlobResult | null>(null);
  const [removeExistingLogo, setRemoveExistingLogo] = useState(false);
  const [processingLogo, setProcessingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState('');

  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [studentError, setStudentError] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingCourse, setDeletingCourse] = useState(false);

  useEffect(() => {
    return () => {
      if (stagedLogo) {
        URL.revokeObjectURL(stagedLogo.previewUrl);
      }
    };
  }, [stagedLogo]);

  useEffect(() => {
    const resolved = resolveCourseGrading(course);
    setName(course.name);
    setSection(course.section);
    setInstitution(course.institution);
    setTeacherName(course.teacherName || profile.name);
    setPresetId(resolved.presetId);
    setGradeType(resolved.gradeType);
    setMinScore(String(resolved.minScore));
    setMaxScore(String(resolved.maxScore));
    setPassingGrade(String(resolved.passingGrade));
    setPassingLiteral(
      resolved.gradeType === 'literal'
        ? numericToLiteral(resolved.passingGrade)
        : 'C'
    );
    setAllowDecimals(resolved.allowDecimals);
    setStagedLogo((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setRemoveExistingLogo(false);
    setConfigError('');
    setShowDeleteModal(false);
  }, [course, profile.name]);

  useEffect(() => {
    if (!showDeleteModal || deletingCourse) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDeleteModal(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showDeleteModal, deletingCourse]);

  const handleScaleChange = (nextPreset: GradingScalePreset) => {
    const cfg = getPresetConfig(nextPreset);
    setPresetId(nextPreset);
    setGradeType(cfg.gradeType);
    setMinScore(String(cfg.minScore));
    setMaxScore(String(cfg.maxScore));
    setPassingGrade(String(cfg.passingGrade));
    setPassingLiteral('C');
    setAllowDecimals(cfg.allowDecimals);
    setConfigError('');
  };

  const handleLogoFileSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setConfigError('');
    setProcessingLogo(true);
    try {
      const compressed = await compressLogoFile(files[0], 400);
      setStagedLogo((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return compressed;
      });
      setRemoveExistingLogo(false);
    } catch (err) {
      setConfigError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el logo seleccionado.'
      );
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleClearLogo = () => {
    setStagedLogo((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    if (course.institutionLogoUrl) {
      setRemoveExistingLogo(true);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError('');

    if (!name.trim()) {
      setConfigError('El nombre del salón es obligatorio.');
      return;
    }

    let finalGradeScale = presetId as string;
    let finalGradeType: GradeType = gradeType;
    let finalMin = 0;
    let finalMax = 20;
    let finalPassing = 10;
    let finalAllowDecimals = allowDecimals;

    if (presetId === 'A-E') {
      finalGradeScale = 'A-E';
      finalGradeType = 'literal';
      finalMin = 1;
      finalMax = 5;
      finalPassing = literalToNumeric(passingLiteral);
      finalAllowDecimals = false;
    } else {
      const parsedMin = Number(normalizeDecimalInput(minScore.trim()));
      const parsedMax = Number(normalizeDecimalInput(maxScore.trim()));
      const parsedPassing = Number(normalizeDecimalInput(passingGrade.trim()));

      if (
        Number.isNaN(parsedMin) ||
        !Number.isFinite(parsedMin) ||
        parsedMin < 0 ||
        parsedMin > 1000
      ) {
        setConfigError('El puntaje mínimo debe estar entre 0 y 1000.');
        return;
      }
      if (
        Number.isNaN(parsedMax) ||
        !Number.isFinite(parsedMax) ||
        parsedMax <= 0 ||
        parsedMax > 1000 ||
        parsedMax <= parsedMin
      ) {
        setConfigError(
          'El puntaje máximo debe ser mayor al mínimo y hasta 1000.'
        );
        return;
      }
      if (
        Number.isNaN(parsedPassing) ||
        !Number.isFinite(parsedPassing) ||
        parsedPassing < parsedMin ||
        parsedPassing > parsedMax
      ) {
        setConfigError(
          `La nota mínima aprobatoria debe estar entre ${parsedMin} y ${parsedMax}.`
        );
        return;
      }

      finalGradeType = 'numeric';
      finalMin = Math.round(parsedMin * 100) / 100;
      finalMax = Math.round(parsedMax * 100) / 100;
      finalPassing = Math.round(parsedPassing * 100) / 100;
      finalGradeScale = presetId === 'custom' ? 'custom' : presetId;
    }

    setSavingConfig(true);
    try {
      let logoUpdatePayload: { institutionLogoUrl?: string | null } = {};
      if (stagedLogo) {
        const publicUrl = await uploadCourseLogo(
          course.id,
          stagedLogo.blob,
          stagedLogo.contentType,
          stagedLogo.ext
        );
        logoUpdatePayload = { institutionLogoUrl: publicUrl };
      } else if (removeExistingLogo) {
        try {
          await removeCourseLogoInSupabase(course.id);
        } catch {
          // No bloquea la limpieza del campo en Firestore
        }
        logoUpdatePayload = { institutionLogoUrl: null };
      }

      await onUpdateCourse({
        name: name.trim(),
        section: section.trim(),
        institution: institution.trim(),
        teacherName: teacherName.trim() || profile.name,
        gradeScale: finalGradeScale,
        gradeType: finalGradeType,
        minScore: finalMin,
        maxScore: finalMax,
        passingGrade: finalPassing,
        allowDecimals: finalAllowDecimals,
        ...logoUpdatePayload,
      });
      setStagedLogo((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      setRemoveExistingLogo(false);
      onNotify('success', 'Ajustes del salón actualizados.');
    } catch (err) {
      setConfigError(
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los ajustes del salón.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError('');

    if (!newStudentName.trim()) {
      setStudentError('Ingresa el nombre completo del estudiante.');
      return;
    }

    setAddingMember(true);
    try {
      await onAddManualMember(newStudentName.trim(), newStudentCode.trim());
      setNewStudentName('');
      setNewStudentCode('');
      onNotify('success', 'Estudiante agregado a la lista.');
    } finally {
      setAddingMember(false);
    }
  };

  const inviteUrl = buildCourseInviteUrl(
    window.location.origin,
    course.joinCode
  );

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(course.joinCode);
      onNotify('success', `Código ${course.joinCode} copiado.`);
    } catch {
      onNotify('info', `Código: ${course.joinCode}`);
    }
  };

  const handleCopyWhatsAppInvite = async () => {
    const message = `Hola, únete al salón "${course.name}${
      course.section ? ` (${course.section})` : ''
    }" en AulaCuaderno.\nCódigo: ${course.joinCode}\nEnlace: ${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(message);
      onNotify('success', 'Enlace e invitación copiados para WhatsApp.');
    } catch {
      onNotify('info', inviteUrl);
    }
  };

  const handleConfirmDeleteCourse = async () => {
    setDeletingCourse(true);
    try {
      await onDeleteCourse(course);
      setShowDeleteModal(false);
    } catch {
      // El controlador en App.tsx muestra el aviso correspondiente
    } finally {
      setDeletingCourse(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Ajustes del Salón y Estudiantes
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Configura el curso activo, comparte el código de acceso y gestiona tu
            lista de estudiantes.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewCourseModal}
          className="min-h-[44px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-xl flex items-center gap-2 whitespace-nowrap self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Crear otro salón</span>
        </button>
      </div>

      {/* Invitación y código del salón */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900">
              Código de invitación para estudiantes
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Cuando un alumno se registra o ingresa este código, aparece
              automáticamente en este salón.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3.5 py-2 bg-indigo-50 border border-indigo-200 rounded-xl font-mono text-base font-bold text-indigo-800 tracking-wider">
              {course.joinCode}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[42px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </button>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs font-mono text-slate-600 truncate">
            {inviteUrl}
          </span>
          <button
            type="button"
            onClick={handleCopyWhatsAppInvite}
            className="min-h-[38px] px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Copiar invitación para WhatsApp</span>
          </button>
        </div>
      </section>

      {/* Configuración del curso */}
      <form
        onSubmit={handleSaveGeneral}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <h2 className="text-base font-display font-bold text-slate-900">
          Datos del curso y escala de evaluación
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="cfg-course-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nombre del salón / grado *
            </label>
            <input
              id="cfg-course-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label
              htmlFor="cfg-course-section"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Sección / paralelo
            </label>
            <input
              id="cfg-course-section"
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="Ej. Sección A"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label
              htmlFor="cfg-inst-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Institución educativa
            </label>
            <input
              id="cfg-inst-name"
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label
              htmlFor="cfg-teacher-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nombre del docente (para firma)
            </label>
            <input
              id="cfg-teacher-name"
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label
              htmlFor="cfg-scale"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Escala de calificación
            </label>
            <select
              id="cfg-scale"
              value={presetId}
              onChange={(e) =>
                handleScaleChange(e.target.value as GradingScalePreset)
              }
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {GRADE_SCALE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          {presetId === 'A-E' ? (
            <div>
              <label
                htmlFor="cfg-passing-literal"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Literal mínimo aprobatorio
              </label>
              <select
                id="cfg-passing-literal"
                value={passingLiteral}
                onChange={(e) =>
                  setPassingLiteral(e.target.value as LiteralGrade)
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                {LITERAL_GRADES.map((g) => (
                  <option key={g.label} value={g.label}>
                    {g.label} ({g.value}) — {g.description}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label
                htmlFor="cfg-passing"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nota mínima aprobatoria
              </label>
              <input
                id="cfg-passing"
                type="text"
                inputMode="decimal"
                value={passingGrade}
                onChange={(e) =>
                  setPassingGrade(normalizeDecimalInput(e.target.value))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          )}
        </div>

        {presetId === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <label
                htmlFor="cfg-min-score"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Puntaje mínimo de la escala
              </label>
              <input
                id="cfg-min-score"
                type="text"
                inputMode="decimal"
                value={minScore}
                onChange={(e) =>
                  setMinScore(normalizeDecimalInput(e.target.value))
                }
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label
                htmlFor="cfg-max-score"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Puntaje máximo de la escala
              </label>
              <input
                id="cfg-max-score"
                type="text"
                inputMode="decimal"
                value={maxScore}
                onChange={(e) =>
                  setMaxScore(normalizeDecimalInput(e.target.value))
                }
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
              />
            </div>
          </div>
        )}

        {presetId === 'A-E' ? (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
            Educación primaria (Literales A–E): internamente A=5, B=4, C=3,
            D=2 y E=1 para calcular promedios sin perder claridad.
          </p>
        ) : (
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowDecimals}
              onChange={(e) => setAllowDecimals(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <span>Permitir notas con decimales (ej. 3.5 o 17.5)</span>
          </label>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-slate-700">
                Logo de la institución / universidad (opcional)
              </p>
              <p className="text-[11px] text-slate-500">
                PNG, JPG o WebP · Se redimensiona automáticamente a máx. 400×400 px.
              </p>
            </div>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                handleLogoFileSelected(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {(() => {
            const activePreviewUrl = stagedLogo
              ? stagedLogo.previewUrl
              : !removeExistingLogo
              ? course.institutionLogoUrl
              : undefined;
            return (
              <div className="flex flex-wrap items-center gap-3">
                {activePreviewUrl && (
                  <CourseLogo
                    src={activePreviewUrl}
                    alt={`Logo de ${institution || name || 'la institución'}`}
                    className="w-14 h-14 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={processingLogo || savingConfig}
                    onClick={() => logoInputRef.current?.click()}
                    className="min-h-[40px] px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 text-indigo-700" />
                    <span>
                      {processingLogo
                        ? 'Optimizando...'
                        : activePreviewUrl
                        ? 'Cambiar logo'
                        : 'Subir logo'}
                    </span>
                  </button>
                  {activePreviewUrl && (
                    <button
                      type="button"
                      disabled={savingConfig}
                      onClick={handleClearLogo}
                      className="min-h-[40px] px-3 py-1.5 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar logo</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {configError && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {configError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig || processingLogo}
            className="min-h-[44px] px-5 py-2.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingConfig ? 'Guardando...' : 'Guardar ajustes'}</span>
          </button>
        </div>
      </form>

      {/* Nómina mixta de estudiantes */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900">
            Lista de estudiantes ({members.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Agrega alumnos manualmente (para pasar lista sin esperar su registro) o
            activa/desactiva miembros existentes.
          </p>
        </div>

        <form
          onSubmit={handleAddStudent}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-slate-50 p-4 rounded-xl border border-slate-200"
        >
          <div className="sm:col-span-6">
            <label
              htmlFor="new-st-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nombre y apellido *
            </label>
            <input
              id="new-st-name"
              type="text"
              value={newStudentName}
              onChange={(e) => setNewStudentName(e.target.value)}
              placeholder="Ej. Lucas Navarro"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
            />
          </div>
          <div className="sm:col-span-3">
            <label
              htmlFor="new-st-id"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              ID / N.º lista (opcional)
            </label>
            <input
              id="new-st-id"
              type="text"
              value={newStudentCode}
              onChange={(e) => setNewStudentCode(e.target.value)}
              placeholder="Ej. 01"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={addingMember}
              className="w-full min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{addingMember ? 'Agregando...' : 'Agregar alumno'}</span>
            </button>
          </div>
        </form>

        {studentError && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {studentError}
          </p>
        )}

        {members.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-4">
            Todavía no hay estudiantes inscritos en este salón.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {members.map((member) => (
              <li
                key={member.id}
                className="py-3 flex items-center justify-between gap-4"
              >
                <div className={!member.active ? 'opacity-50' : ''}>
                  <p className="text-sm font-medium text-slate-900">
                    {member.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {member.studentUid ? 'Cuenta conectada' : 'Registro manual'}
                    {member.studentIdCode ? ` · ${member.studentIdCode}` : ''}
                    {' · '}
                    {member.active ? 'Activo' : 'Inactivo'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onToggleMemberActive(member.id, !member.active)
                  }
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-xl border flex items-center gap-1.5 cursor-pointer ${
                    member.active
                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  {member.active ? (
                    <>
                      <UserX className="w-3.5 h-3.5" />
                      <span>Desactivar</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Reactivar</span>
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Zona discreta de eliminación del salón */}
      <section className="bg-white border border-red-200/80 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-display font-bold text-red-800">
            Eliminar este salón
          </h2>
          <p className="text-xs text-slate-600">
            Borra permanentemente este salón, su código de acceso, asistencia,
            actividades y entregas registradas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDeleteModal(true)}
          className="min-h-[44px] px-4 py-2 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs sm:text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span>Eliminar salón</span>
        </button>
      </section>

      {/* Modal de confirmación para eliminar salón */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-60 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-course-modal-title"
          onClick={() => {
            if (!deletingCourse) setShowDeleteModal(false);
          }}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h2
                  id="delete-course-modal-title"
                  className="text-base sm:text-lg font-display font-bold text-slate-900 leading-snug"
                >
                  ¿Eliminar el salón “{course.name}
                  {course.section ? ` — ${course.section}` : ''}”?
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Se eliminarán de forma definitiva el salón, su código de acceso (
                  <span className="font-mono font-semibold">{course.joinCode}</span>
                  ), los registros de asistencia, las actividades y todas las
                  entregas asociadas.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingCourse}
                onClick={() => setShowDeleteModal(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingCourse}
                onClick={handleConfirmDeleteCourse}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {deletingCourse
                    ? 'Eliminando...'
                    : 'Eliminar definitivamente'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
