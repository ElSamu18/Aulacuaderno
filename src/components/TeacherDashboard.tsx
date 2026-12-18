import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardCheck,
  FilePlus2,
  PenLine,
  Users,
  CheckCircle2,
  Clock,
  TrendingUp,
  ArrowRight,
  Copy,
  Share2,
  Download,
  ChevronDown,
  FileSpreadsheet,
  ClipboardList,
} from 'lucide-react';
import type {
  Activity,
  AttendanceDoc,
  Course,
  CourseMember,
  Submission,
  TeacherSection,
  UserProfile,
} from '../types';
import {
  formatDateKeyShortEs,
  formatDateTimeLocalEs,
  toLocalDateKey,
} from '../utils/dateUtils';
import {
  buildAttendanceExportCsv,
  buildCourseInviteUrl,
  buildGradesExportCsv,
  calculateCourseAverage,
  calculateTotalPlannedWeight,
  formatCourseScaleLabel,
  formatPassingGradeDisplay,
  hasWeightedEvaluationPlan,
  numericToLiteral,
  resolveCourseGrading,
  triggerCsvDownload,
} from '../utils/gradingUtils';
import { CourseLogo } from './CourseLogo';

interface TeacherDashboardProps {
  profile: UserProfile;
  course: Course;
  members: CourseMember[];
  attendanceDocs: AttendanceDoc[];
  activities: Activity[];
  submissions: Submission[];
  onNavigate: (section: TeacherSection) => void;
  onOpenCorrection: (submission: Submission) => void;
  onOpenNewActivity: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  profile,
  course,
  members,
  attendanceDocs,
  activities,
  submissions,
  onNavigate,
  onOpenCorrection,
  onOpenNewActivity,
  onNotify,
}) => {
  const todayKey = toLocalDateKey(new Date());
  const activeMembers = members.filter((m) => m.active);
  const activityMap = new Map(activities.map((a) => [a.id, a]));

  const todayDoc = attendanceDocs.find((d) => d.date === todayKey);
  const todayEntries = todayDoc ? Object.values(todayDoc.records) : [];
  const presentToday = todayEntries.filter(
    (r) => r.status === 'presente' || r.status === 'tarde'
  ).length;
  const absentToday = todayEntries.filter((r) => r.status === 'ausente').length;

  const pendingSubmissions = submissions
    .filter((s) => s.status === 'submitted')
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showExportMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setShowExportMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowExportMenu(false);
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showExportMenu]);

  const grading = resolveCourseGrading(course);
  const scaleLabel = formatCourseScaleLabel(course);
  const passingLabel = formatPassingGradeDisplay(course);
  const isWeighted = hasWeightedEvaluationPlan(activities);
  const totalPlannedWeight = calculateTotalPlannedWeight(activities);

  const courseAverage = calculateCourseAverage(
    members,
    activities,
    submissions,
    course
  );

  const handleExportGrades = () => {
    setShowExportMenu(false);
    const { filename, csv } = buildGradesExportCsv(
      course,
      members,
      activities,
      submissions
    );
    triggerCsvDownload(filename, csv);
    onNotify('success', `Calificaciones exportadas (${filename}).`);
  };

  const handleExportAttendance = () => {
    setShowExportMenu(false);
    const { filename, csv } = buildAttendanceExportCsv(
      course,
      members,
      attendanceDocs
    );
    triggerCsvDownload(filename, csv);
    onNotify('success', `Asistencia exportada (${filename}).`);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(course.joinCode);
      onNotify('success', `Código ${course.joinCode} copiado.`);
    } catch {
      onNotify('info', `Código del salón: ${course.joinCode}`);
    }
  };

  const handleCopyWhatsAppInvite = async () => {
    const inviteUrl = buildCourseInviteUrl(
      window.location.origin,
      course.joinCode
    );
    const text = `Hola, únete a nuestro salón "${course.name}${
      course.section ? ` (${course.section})` : ''
    }" en AulaCuaderno.\nCódigo de acceso: ${course.joinCode}\nEnlace directo: ${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      onNotify(
        'success',
        'Mensaje de invitación copiado listo para pegar en WhatsApp.'
      );
    } catch {
      onNotify('info', inviteUrl);
    }
  };

  return (
    <div className="space-y-8">
      {/* Cabecera contextual */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start gap-3.5 min-w-0">
          <CourseLogo
            src={course.institutionLogoUrl}
            alt={course.institution || course.name}
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-indigo-700">
              <span>{course.institution || profile.institution || 'Salón'}</span>
              <span aria-hidden="true">·</span>
              <span>
                Código{' '}
                <strong className="font-mono font-bold">{course.joinCode}</strong>
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 mt-1">
              {course.name}
              {course.section ? ` — ${course.section}` : ''}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Hoy ({formatDateKeyShortEs(todayKey)}) · {profile.name}
            </p>
          </div>
        </div>

        {/* Accesos rápidos */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCode}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-indigo-700" />
            <span>Copiar código</span>
          </button>
          <button
            type="button"
            onClick={handleCopyWhatsAppInvite}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-700" />
            <span>Invitar por WhatsApp</span>
          </button>

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              disabled={activeMembers.length === 0}
              onClick={() => setShowExportMenu((v) => !v)}
              aria-expanded={showExportMenu}
              aria-haspopup="menu"
              className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>Exportar</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            {showExportMenu && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportGrades}
                  className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-indigo-700 shrink-0" />
                  <div>
                    <p className="font-semibold">Exportar Calificaciones</p>
                    <p className="text-[11px] text-slate-500">
                      Plan de evaluación CSV para Excel
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportAttendance}
                  className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <ClipboardList className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <p className="font-semibold">Exportar Asistencia</p>
                    <p className="text-[11px] text-slate-500">
                      Registro diario P/T/A/J y totales CSV
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('asistencia')}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4 text-indigo-700" />
            <span>Pasar lista</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewActivity}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4 text-indigo-700" />
            <span>Nueva actividad</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (pendingSubmissions.length > 0) {
                onOpenCorrection(pendingSubmissions[0]);
              } else {
                onNavigate('actividades');
              }
            }}
            className="min-h-[42px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs sm:text-sm font-medium rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <PenLine className="w-4 h-4" />
            <span>Corregir pendientes ({pendingSubmissions.length})</span>
          </button>
        </div>
      </div>

      {/* 4 Tarjetas KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Estudiantes activos</span>
            <Users className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">
            {activeMembers.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeMembers.length === 0
              ? 'Comparte el código o agrega alumnos'
              : 'Inscritos en este salón'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Asistencia de hoy</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          {todayEntries.length === 0 ? (
            <>
              <p className="mt-3 text-xl sm:text-2xl font-display font-bold text-amber-700">
                Sin pasar
              </p>
              <button
                type="button"
                onClick={() => onNavigate('asistencia')}
                className="mt-1 text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
              >
                Registrar asistencia ahora
              </button>
            </>
          ) : (
            <>
              <p className="mt-3 text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">
                <span className="text-emerald-700">{presentToday}</span>
                <span className="text-slate-400 font-normal mx-1">/</span>
                <span className="text-red-700">{absentToday}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Presentes / Ausentes hoy
              </p>
            </>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Entregas por corregir</span>
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p
            className={`mt-3 text-2xl sm:text-3xl font-display font-bold tabular-nums ${
              pendingSubmissions.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {pendingSubmissions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {pendingSubmissions.length === 0
              ? 'Todo al día'
              : 'Fotos esperando revisión'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>
              {isWeighted ? 'Promedio acumulado' : 'Promedio general'}
            </span>
            <TrendingUp className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">
            {courseAverage !== null ? (
              grading.gradeType === 'literal' ? (
                <>
                  {numericToLiteral(courseAverage)}
                  <span className="text-sm font-normal text-slate-500">
                    {' '}
                    ({courseAverage})
                  </span>
                </>
              ) : (
                <>
                  {courseAverage}
                  <span className="text-sm font-normal text-slate-500">
                    {' '}
                    / {grading.maxScore}
                  </span>
                </>
              )
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isWeighted
              ? `Plan ${totalPlannedWeight}% asignado · Mín. ${passingLabel}`
              : `Escala ${scaleLabel} · Mín. ${passingLabel}`}
          </p>
        </div>
      </div>

      {/* Estado guiado si aún no hay estudiantes */}
      {activeMembers.length === 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-bold text-slate-900">
              Todavía no hay estudiantes inscritos
            </h2>
            <p className="text-xs text-slate-600">
              Comparte el código{' '}
              <span className="font-mono font-bold text-indigo-700">
                {course.joinCode}
              </span>{' '}
              con tus alumnos o agrégalos manualmente para pasar lista desde hoy.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyWhatsAppInvite}
              className="min-h-[42px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-xl cursor-pointer"
            >
              Compartir enlace WhatsApp
            </button>
            <button
              type="button"
              onClick={() => onNavigate('asistencia')}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-xl cursor-pointer"
            >
              Agregar alumno manual
            </button>
          </div>
        </section>
      )}

      {/* Cola prioritaria de cuadernos por corregir */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900">
              Cuadernos pendientes de revisión
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Las entregas enviadas por los alumnos aparecen aquí en tiempo real.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('actividades')}
            className="text-xs font-medium text-indigo-700 hover:text-indigo-800 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>Ver actividades</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {pendingSubmissions.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <p className="text-sm font-medium text-slate-800">
              No hay entregas por corregir
            </p>
            <p className="text-xs text-slate-500">
              {activities.length === 0
                ? 'Crea tu primera actividad para recibir fotos de cuadernos.'
                : 'Cuando tus estudiantes envíen sus fotos aparecerán aquí automáticamente.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pendingSubmissions.map((sub) => {
              const activity = activityMap.get(sub.activityId);
              return (
                <li
                  key={`${sub.activityId}_${sub.id}`}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    {sub.originalImageUrls[0] && (
                      <img
                        src={sub.originalImageUrls[0]}
                        alt={`Cuaderno de ${sub.memberName}`}
                        crossOrigin="anonymous"
                        className="w-12 h-14 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-100"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {sub.memberName}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                        <span className="font-medium text-slate-700">
                          {activity?.title || 'Actividad'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{sub.originalImageUrls.length} pág.</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTimeLocalEs(sub.submittedAt)}</span>
                      </div>
                      {sub.comment && (
                        <p className="text-xs text-slate-600 mt-1 truncate">
                          “{sub.comment}”
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCorrection(sub)}
                    className="min-h-[44px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PenLine className="w-4 h-4" />
                    <span>Corregir cuaderno</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
