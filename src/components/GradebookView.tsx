import React, { useMemo, useState } from 'react';
import { Download, Printer, X, PenLine } from 'lucide-react';
import type {
  Activity,
  AttendanceDoc,
  Course,
  CourseMember,
  Submission,
  UserProfile,
} from '../types';
import { formatDateKeyNumeric, toLocalDateKey } from '../utils/dateUtils';
import {
  buildGradesExportCsv,
  calculateAttendancePercentage,
  calculateStudentEvaluationSummary,
  calculateTotalPlannedWeight,
  formatAverageDisplay,
  formatCourseScaleLabel,
  formatPassingGradeDisplay,
  formatSubmissionGrade,
  hasWeightedEvaluationPlan,
  isAveragePassing,
  isSubmissionPassing,
  resolveCourseGrading,
  triggerCsvDownload,
} from '../utils/gradingUtils';
import { CourseLogo } from './CourseLogo';

interface GradebookViewProps {
  profile: UserProfile;
  course: Course;
  members: CourseMember[];
  activities: Activity[];
  submissions: Submission[];
  attendanceDocs: AttendanceDoc[];
  onOpenCorrection: (submission: Submission) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const GradebookView: React.FC<GradebookViewProps> = ({
  profile,
  course,
  members,
  activities,
  submissions,
  attendanceDocs,
  onOpenCorrection,
  onNotify,
}) => {
  const [previewSubmission, setPreviewSubmission] = useState<Submission | null>(
    null
  );
  const [previewTab, setPreviewTab] = useState<'corregida' | 'original'>(
    'corregida'
  );
  const [previewPageIdx, setPreviewPageIdx] = useState(0);

  const activeMembers = useMemo(
    () => members.filter((m) => m.active),
    [members]
  );

  const sortedActivities = useMemo(
    () => [...activities].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [activities]
  );

  const subLookup = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const s of submissions) {
      map.set(`${s.studentUid}_${s.activityId}`, s);
    }
    return map;
  }, [submissions]);

  const grading = resolveCourseGrading(course);
  const scaleLabel = formatCourseScaleLabel(course);
  const passingLabel = formatPassingGradeDisplay(course);
  const isWeighted = hasWeightedEvaluationPlan(activities);
  const totalPlannedWeight = calculateTotalPlannedWeight(activities);

  const handleExportCsv = () => {
    const { filename, csv } = buildGradesExportCsv(
      course,
      members,
      activities,
      submissions
    );
    triggerCsvDownload(filename, csv);
    onNotify('success', `Calificaciones exportadas (${filename}).`);
  };

  const previewActivity = previewSubmission
    ? activities.find((a) => a.id === previewSubmission.activityId)
    : null;

  return (
    <div className="space-y-6">
      <div className="hidden print-only mb-6 border-b-2 border-slate-800 pb-4">
        <div className="flex justify-between items-end gap-4">
          <div className="flex items-center gap-3">
            <CourseLogo
              src={course.institutionLogoUrl}
              alt={course.institution || course.name}
              className="w-12 h-12 rounded-lg object-contain border border-slate-300 bg-white p-0.5 shrink-0"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {course.institution || profile.institution || 'Institución Educativa'}
              </p>
              <h1 className="text-xl font-bold text-slate-900">
                Sábana de Calificaciones — {course.name}
                {course.section ? ` (${course.section})` : ''}
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                Docente: {course.teacherName || profile.name} · Escala{' '}
                {scaleLabel} · Mínima aprobatoria: {passingLabel}
                {isWeighted ? ` · Plan ponderado (${totalPlannedWeight}%)` : ''}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Fecha de emisión: {formatDateKeyNumeric(toLocalDateKey())}
          </p>
        </div>
      </div>

      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Notas e Historial
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Haz clic en cualquier nota para ver la foto corregida del cuaderno.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activeMembers.length === 0}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Exportar Sábana CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={activeMembers.length === 0}
            className="min-h-[44px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {activeMembers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
          Todavía no hay estudiantes inscritos para mostrar en la sábana de notas.
        </div>
      ) : (
        <div className="print-container bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <th className="py-3 px-4 whitespace-nowrap">Estudiante</th>
                {sortedActivities.map((act) => (
                  <th key={act.id} className="py-3 px-3 text-right min-w-[130px]">
                    <span className="block truncate max-w-[160px] ml-auto">
                      {act.title}
                    </span>
                    <span className="block text-[11px] font-normal text-slate-500 font-mono">
                      {grading.gradeType === 'literal'
                        ? 'A–E'
                        : `/${act.maxScore} pts`}
                      {typeof act.weightPercent === 'number' &&
                      act.weightPercent > 0
                        ? ` · ${act.weightPercent}%`
                        : ''}
                    </span>
                  </th>
                ))}
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  {isWeighted ? 'Acumulado' : 'Promedio'}
                  <span className="block text-[11px] font-normal text-slate-500 font-mono">
                    {grading.gradeType === 'literal'
                      ? 'A–E'
                      : `/${grading.maxScore}`}
                  </span>
                </th>
                {isWeighted && (
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    Proyectado
                    <span className="block text-[11px] font-normal text-slate-500 font-mono">
                      Sobre evaluado
                    </span>
                  </th>
                )}
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  % Asistencia
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-sm">
              {activeMembers.map((member) => {
                const summary = calculateStudentEvaluationSummary(
                  member,
                  activities,
                  submissions,
                  course
                );
                const avg = summary.finalScore;
                const attPct = calculateAttendancePercentage(
                  member.id,
                  attendanceDocs
                );
                const isPassing = isAveragePassing(avg, course);

                return (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{member.name}</p>
                      <p className="text-xs text-slate-500">
                        {member.studentUid ? 'Con cuenta' : 'Manual'}
                        {member.studentIdCode ? ` · ${member.studentIdCode}` : ''}
                      </p>
                    </td>

                    {sortedActivities.map((act) => {
                      const sub = member.studentUid
                        ? subLookup.get(`${member.studentUid}_${act.id}`)
                        : undefined;
                      if (!sub) {
                        return (
                          <td
                            key={act.id}
                            className="py-3 px-3 text-right text-xs text-slate-400"
                          >
                            —
                          </td>
                        );
                      }
                      if (sub.status === 'submitted') {
                        return (
                          <td key={act.id} className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenCorrection(sub)}
                              className="text-xs font-medium text-amber-700 hover:underline cursor-pointer"
                            >
                              Por corregir
                            </button>
                          </td>
                        );
                      }

                      const subPassing = isSubmissionPassing(
                        sub,
                        act.maxScore,
                        course
                      );

                      return (
                        <td key={act.id} className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewSubmission(sub);
                              setPreviewTab('corregida');
                              setPreviewPageIdx(0);
                            }}
                            className={`inline-flex items-center justify-end font-mono font-semibold tabular-nums px-2 py-1 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer ${
                              subPassing ? 'text-emerald-700' : 'text-red-700'
                            }`}
                            title="Clic para ver foto corregida"
                          >
                            {formatSubmissionGrade(sub, act.maxScore, course)}
                          </button>
                        </td>
                      );
                    })}

                    <td
                      className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                        avg === null
                          ? 'text-slate-400'
                          : isPassing
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {formatAverageDisplay(avg, course)}
                    </td>

                    {isWeighted && (
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap text-slate-700">
                        {summary.projectedScore !== null
                          ? formatAverageDisplay(summary.projectedScore, course)
                          : '—'}
                      </td>
                    )}

                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {attPct !== null ? `${attPct}%` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="hidden print-only mt-12 pt-8">
        <div className="flex justify-between items-end">
          <div className="text-xs text-slate-600">
            Documento generado desde AulaCuaderno
          </div>
          <div className="w-64 border-t border-slate-800 pt-2 text-center text-xs text-slate-800">
            Firma del Docente ({course.teacherName || profile.name})
          </div>
        </div>
      </div>

      {previewSubmission && previewActivity && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalle de entrega corregida"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-display font-bold text-slate-900">
                  {previewSubmission.memberName} · {previewActivity.title}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Nota:{' '}
                  {formatSubmissionGrade(
                    previewSubmission,
                    previewActivity.maxScore,
                    course
                  )}
                  {previewSubmission.teacherFeedback &&
                    ` · ${previewSubmission.teacherFeedback}`}
                </p>
              </div>

              <button
                type="button"
                aria-label="Cerrar vista"
                onClick={() => setPreviewSubmission(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPreviewTab('corregida')}
                  className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                    previewTab === 'corregida'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Ver foto corregida
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('original')}
                  className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                    previewTab === 'original'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Ver foto original
                </button>
              </div>

              <div className="flex items-center gap-2">
                {previewSubmission.originalImageUrls.length > 1 &&
                  previewSubmission.originalImageUrls.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPreviewPageIdx(idx)}
                      className={`min-h-[32px] px-2.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        idx === previewPageIdx
                          ? 'bg-indigo-700 text-white border-indigo-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Pág. {idx + 1}
                    </button>
                  ))}

                <button
                  type="button"
                  onClick={() => {
                    const target = previewSubmission;
                    setPreviewSubmission(null);
                    onOpenCorrection(target);
                  }}
                  className="min-h-[36px] px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-medium rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Volver a corregir</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-100 flex items-center justify-center">
              {(() => {
                const url =
                  previewTab === 'corregida' &&
                  previewSubmission.correctedImageUrls[previewPageIdx]
                    ? previewSubmission.correctedImageUrls[previewPageIdx]
                    : previewSubmission.originalImageUrls[previewPageIdx];
                if (!url) return null;
                return (
                  <img
                    src={url}
                    alt={`Cuaderno ${previewTab} de ${previewSubmission.memberName}`}
                    crossOrigin="anonymous"
                    className="max-w-full max-h-[62vh] rounded-lg border border-slate-300 shadow-sm bg-white"
                    referrerPolicy="no-referrer"
                  />
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
