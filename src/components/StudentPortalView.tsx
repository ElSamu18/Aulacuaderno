import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  RotateCw,
  Trash2,
  Send,
  CheckCircle2,
  Clock,
  BookOpen,
  ArrowLeft,
  Eye,
  KeyRound,
  RefreshCw,
  LogOut,
  AlertCircle,
  Percent,
  AlertTriangle,
} from 'lucide-react';
import type { Unsubscribe } from 'firebase/firestore';
import type {
  Activity,
  AttendanceDoc,
  Course,
  DraftUploadPage,
  Submission,
  UserProfile,
} from '../types';
import {
  formatDateKeyNumeric,
  formatDateTimeLocalEs,
} from '../utils/dateUtils';
import {
  calculateActivityWeightedContribution,
  calculateAttendancePercentage,
  calculateStudentEvaluationSummary,
  calculateTotalPlannedWeight,
  formatAverageDisplay,
  formatBytes,
  formatCourseScaleLabel,
  formatSubmissionGrade,
  isSubmissionPassing,
  literalToNumeric,
  resolveCourseGrading,
} from '../utils/gradingUtils';
import {
  compressImageFile,
  rotatePreviewImage90,
} from '../utils/imageCompression';
import {
  deleteSubmissionDoc,
  joinCourseByCode,
  saveStudentSubmission,
  subscribeCourseActivities,
  subscribeCourseAttendance,
  subscribeStudentSubmissionDoc,
} from '../services/firestoreService';
import {
  removeSubmissionFilesInSupabase,
  uploadOriginalSubmissionPages,
  type BatchUploadProgress,
} from '../services/supabaseStorageService';
import { CourseLogo } from './CourseLogo';

interface StudentPortalViewProps {
  profile: UserProfile;
  courses: Course[];
  deletedCourseIds: string[];
  selectedCourseId: string | null;
  onSelectCourse: (courseId: string) => void;
  onLeaveCourse: (courseId: string) => Promise<void>;
  onRemoveDeletedCourse: (courseId: string) => Promise<void>;
  initialJoinCode?: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type StudentTab = 'pendientes' | 'revision' | 'corregidas' | 'plan';

export const StudentPortalView: React.FC<StudentPortalViewProps> = ({
  profile,
  courses,
  deletedCourseIds,
  selectedCourseId,
  onSelectCourse,
  onLeaveCourse,
  onRemoveDeletedCourse,
  initialJoinCode = '',
  onNotify,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode);
  const [joining, setJoining] = useState(false);
  const [showJoinForm, setShowJoinForm] = useState(false);

  const [activities, setActivities] = useState<Activity[]>([]);
  const [attendanceDocs, setAttendanceDocs] = useState<AttendanceDoc[]>([]);
  const [submissionsByAct, setSubmissionsByAct] = useState<
    Record<string, Submission>
  >({});

  const [activeTab, setActiveTab] = useState<StudentTab>('pendientes');
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    null
  );

  // Estado del cargador de fotos
  const [draftPages, setDraftPages] = useState<DraftUploadPage[]>([]);
  const [studentComment, setStudentComment] = useState('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<BatchUploadProgress | null>(
    null
  );
  const [replacingExisting, setReplacingExisting] = useState(false);
  const [deletingExisting, setDeletingExisting] = useState(false);

  // Comparador de correcciones
  const [compareMode, setCompareMode] = useState<'corregida' | 'original'>(
    'corregida'
  );
  const [viewPageIndex, setViewPageIndex] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const courseListenersRef = useRef<Unsubscribe[]>([]);
  const submissionListenersRef = useRef<Unsubscribe[]>([]);

  const [courseToLeave, setCourseToLeave] = useState<Course | null>(null);
  const [leavingCourse, setLeavingCourse] = useState(false);
  const [removingDeletedId, setRemovingDeletedId] = useState<string | null>(
    null
  );

  const activeCourse =
    courses.find((c) => c.id === selectedCourseId) || courses[0] || null;

  const unsubscribeCourseDataListeners = () => {
    courseListenersRef.current.forEach((fn) => fn());
    courseListenersRef.current = [];
    submissionListenersRef.current.forEach((fn) => fn());
    submissionListenersRef.current = [];
  };

  useEffect(() => {
    setSelectedActivityId(null);
  }, [activeCourse?.id]);

  useEffect(() => {
    if (!courseToLeave || leavingCourse) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCourseToLeave(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [courseToLeave, leavingCourse]);

  // Suscripción en tiempo real a actividades y asistencia del salón activo
  useEffect(() => {
    unsubscribeCourseDataListeners();

    if (!activeCourse) {
      setActivities([]);
      setAttendanceDocs([]);
      setSubmissionsByAct({});
      return;
    }

    const unsubActs = subscribeCourseActivities(
      activeCourse.id,
      (list) => {
        setActivities(list);
      },
      (err) => {
        onNotify('error', `Error cargando actividades: ${err.message}`);
      }
    );
    const unsubAtt = subscribeCourseAttendance(
      activeCourse.id,
      (docs) => {
        setAttendanceDocs(docs);
      },
      (err) => {
        onNotify('error', `Error cargando asistencia: ${err.message}`);
      }
    );

    courseListenersRef.current = [unsubActs, unsubAtt];

    return () => {
      courseListenersRef.current.forEach((fn) => fn());
      courseListenersRef.current = [];
    };
  }, [activeCourse?.id]);

  // Suscripción en tiempo real a las entregas propias del estudiante por actividad
  const activityIdsKey = activities.map((a) => a.id).join(',');
  useEffect(() => {
    submissionListenersRef.current.forEach((fn) => fn());
    submissionListenersRef.current = [];

    if (!activeCourse || activities.length === 0) {
      setSubmissionsByAct({});
      return;
    }

    const unsubs = activities.map((act) =>
      subscribeStudentSubmissionDoc(
        activeCourse.id,
        act.id,
        profile.uid,
        (sub) => {
          setSubmissionsByAct((prev) => {
            const next = { ...prev };
            if (sub) {
              next[act.id] = sub;
            } else {
              delete next[act.id];
            }
            return next;
          });
        },
        (err) => {
          onNotify('error', `Error cargando entrega: ${err.message}`);
        }
      )
    );

    submissionListenersRef.current = unsubs;

    return () => {
      submissionListenersRef.current.forEach((fn) => fn());
      submissionListenersRef.current = [];
    };
  }, [activeCourse?.id, profile.uid, activityIdsKey]);

  const allSubmissions = useMemo(
    () => Object.values(submissionsByAct),
    [submissionsByAct]
  );

  const evaluationSummary = useMemo(() => {
    if (!activeCourse) return null;
    return calculateStudentEvaluationSummary(
      { id: profile.uid, studentUid: profile.uid },
      activities,
      allSubmissions,
      activeCourse
    );
  }, [profile.uid, activities, allSubmissions, activeCourse]);

  const studentAvg = evaluationSummary?.finalScore ?? null;

  const totalPlannedWeight = useMemo(
    () => calculateTotalPlannedWeight(activities),
    [activities]
  );

  const planActivities = useMemo(
    () =>
      [...activities].sort((a, b) =>
        (a.dueDate || a.createdAt).localeCompare(b.dueDate || b.createdAt)
      ),
    [activities]
  );

  const attendancePct = useMemo(
    () => calculateAttendancePercentage(profile.uid, attendanceDocs),
    [profile.uid, attendanceDocs]
  );

  const { pendingList, reviewList, gradedList } = useMemo(() => {
    const pendingList: Activity[] = [];
    const reviewList: Array<{ activity: Activity; submission: Submission }> = [];
    const gradedList: Array<{ activity: Activity; submission: Submission }> = [];

    const sorted = [...activities].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    for (const act of sorted) {
      const sub = submissionsByAct[act.id];
      if (!sub) {
        if (act.status === 'open') pendingList.push(act);
      } else if (sub.status === 'submitted') {
        reviewList.push({ activity: act, submission: sub });
      } else {
        gradedList.push({ activity: act, submission: sub });
      }
    }
    return { pendingList, reviewList, gradedList };
  }, [activities, submissionsByAct]);

  const handleJoinCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) {
      onNotify('error', 'Ingresa el código de 6 caracteres de tu salón.');
      return;
    }
    setJoining(true);
    try {
      const res = await joinCourseByCode(
        profile.uid,
        profile.name,
        joinCodeInput.trim()
      );
      setJoinCodeInput('');
      setShowJoinForm(false);
      onSelectCourse(res.courseId);
      onNotify('success', `Te uniste a ${res.courseName}.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'No se pudo unir al salón.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleRemoveDeletedCourse = async (courseId: string) => {
    setRemovingDeletedId(courseId);
    try {
      await onRemoveDeletedCourse(courseId);
    } finally {
      setRemovingDeletedId(null);
    }
  };

  const handleConfirmLeaveCourse = async () => {
    if (!courseToLeave) return;
    const leavingId = courseToLeave.id;
    setLeavingCourse(true);
    // 1. Cancelar listeners activos del salón antes de perder membresía
    unsubscribeCourseDataListeners();
    setActivities([]);
    setAttendanceDocs([]);
    setSubmissionsByAct({});
    setSelectedActivityId(null);
    try {
      await onLeaveCourse(leavingId);
      setCourseToLeave(null);
    } catch {
      // El controlador en App.tsx muestra el aviso correspondiente
    } finally {
      setLeavingCourse(false);
    }
  };

  const deletedCoursesNotice =
    deletedCourseIds.length > 0 ? (
      <div className="space-y-3">
        {deletedCourseIds.map((cid) => (
          <div
            key={cid}
            className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-900">
                  Este salón fue eliminado por el docente
                </p>
                <p className="text-xs text-slate-600">
                  Ya no está disponible para nuevas entregas ni asistencia.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={removingDeletedId === cid}
              onClick={() => handleRemoveDeletedCourse(cid)}
              className="min-h-[40px] px-4 py-2 bg-white hover:bg-amber-100/70 disabled:opacity-60 border border-amber-300 text-amber-900 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              {removingDeletedId === cid
                ? 'Quitando...'
                : 'Quitar de mi lista'}
            </button>
          </div>
        ))}
      </div>
    ) : null;

  // Estado vacío si aún no está inscrito en ningún salón activo
  if (!activeCourse) {
    return (
      <div className="max-w-lg mx-auto py-8 space-y-4">
        {deletedCoursesNotice}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 text-center">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-display font-bold text-slate-900">
              Aún no estás inscrito en ningún salón
            </h1>
            <p className="text-sm text-slate-600">
              Pídele a tu docente el código de 6 caracteres (o entra desde el
              enlace de WhatsApp) para ver tus actividades y subir tu cuaderno.
            </p>
          </div>

          <form onSubmit={handleJoinCourse} className="space-y-3 text-left">
            <label
              htmlFor="empty-join-code"
              className="block text-xs font-medium text-slate-700"
            >
              Código del salón
            </label>
            <div className="flex gap-2">
              <input
                id="empty-join-code"
                type="text"
                maxLength={10}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Ej. K7P9M2"
                className="flex-1 min-h-[46px] px-3 py-2 text-base font-mono uppercase bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <button
                type="submit"
                disabled={joining}
                className="min-h-[46px] px-5 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-semibold rounded-xl whitespace-nowrap cursor-pointer"
              >
                {joining ? 'Uniéndote...' : 'Unirse'}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  const grading = resolveCourseGrading(activeCourse);
  const scaleLabel = formatCourseScaleLabel(activeCourse);

  const clearDraftUrls = (pages: DraftUploadPage[]) => {
    pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
  };

  const openActivity = (actId: string) => {
    clearDraftUrls(draftPages);
    setSelectedActivityId(actId);
    setDraftPages([]);
    setStudentComment('');
    setReplacingExisting(false);
    setCompareMode('corregida');
    setViewPageIndex(0);
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = 3 - draftPages.length;
    if (remainingSlots <= 0) {
      onNotify('info', 'Puedes adjuntar un máximo de 3 fotos por entrega.');
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    setIsCompressing(true);

    try {
      const newPages: DraftUploadPage[] = [];
      for (const file of picked) {
        const res = await compressImageFile(file, 1000, 0.72);
        newPages.push({
          id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          previewUrl: res.previewUrl,
          blob: res.blob,
          originalBytes: res.originalBytes,
          compressedBytes: res.compressedBytes,
          width: res.width,
          height: res.height,
        });
      }
      setDraftPages((prev) => [...prev, ...newPages]);
      onNotify('success', `${newPages.length} foto(s) comprimida(s) a JPEG.`);
    } catch {
      onNotify('error', 'No se pudo procesar una de las imágenes.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleRotateDraftPage = async (pageId: string) => {
    const target = draftPages.find((p) => p.id === pageId);
    if (!target) return;
    try {
      const rotated = await rotatePreviewImage90(target.previewUrl);
      URL.revokeObjectURL(target.previewUrl);
      setDraftPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                previewUrl: rotated.previewUrl,
                blob: rotated.blob,
                width: rotated.width,
                height: rotated.height,
                compressedBytes: rotated.compressedBytes,
              }
            : p
        )
      );
    } catch {
      onNotify('error', 'No se pudo rotar la imagen.');
    }
  };

  const handleRemoveDraftPage = (pageId: string) => {
    const target = draftPages.find((p) => p.id === pageId);
    if (target) URL.revokeObjectURL(target.previewUrl);
    setDraftPages((prev) => prev.filter((p) => p.id !== pageId));
  };

  const selectedActivity =
    activities.find((a) => a.id === selectedActivityId) || null;
  const existingSubmission = selectedActivity
    ? submissionsByAct[selectedActivity.id]
    : undefined;

  const handleSendSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedActivity) return;
    if (draftPages.length === 0) {
      onNotify('error', 'Adjunta al menos 1 foto de tu cuaderno.');
      return;
    }

    setIsUploading(true);
    setUploadProgress({
      overallPercent: 0,
      currentPage: 1,
      totalPages: draftPages.length,
      pagePercent: 0,
    });
    try {
      const { publicUrls } = await uploadOriginalSubmissionPages(
        activeCourse.id,
        selectedActivity.id,
        profile.uid,
        draftPages.map((p) => p.blob),
        (info) => setUploadProgress(info)
      );

      const originalBytes = draftPages.reduce(
        (acc, p) => acc + p.originalBytes,
        0
      );
      const compressedBytes = draftPages.reduce(
        (acc, p) => acc + p.compressedBytes,
        0
      );

      await saveStudentSubmission(activeCourse.id, selectedActivity.id, {
        studentUid: profile.uid,
        memberName: profile.name,
        comment: studentComment.trim(),
        submittedAt: new Date().toISOString(),
        status: 'submitted',
        originalImageUrls: publicUrls,
        correctedImageUrls: [],
        originalBytes,
        compressedBytes,
      });

      clearDraftUrls(draftPages);
      setDraftPages([]);
      setStudentComment('');
      setReplacingExisting(false);
      onNotify('success', '¡Entrega enviada! Tu docente la recibirá al instante.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Error al subir las fotos a Supabase Storage.'
      );
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const handleDeleteSubmission = async () => {
    if (!selectedActivity || !existingSubmission) return;
    setDeletingExisting(true);
    try {
      await removeSubmissionFilesInSupabase(
        activeCourse.id,
        selectedActivity.id,
        profile.uid,
        existingSubmission.originalStoragePaths
      );
      await deleteSubmissionDoc(
        activeCourse.id,
        selectedActivity.id,
        profile.uid
      );
      onNotify('info', 'Entrega eliminada. Puedes subir nuevas fotos si deseas.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'No se pudo eliminar la entrega.'
      );
    } finally {
      setDeletingExisting(false);
    }
  };

  // Vista detalle de actividad para el estudiante
  if (selectedActivity) {
    const showUploadForm =
      (!existingSubmission && selectedActivity.status === 'open') ||
      (replacingExisting &&
        existingSubmission?.status === 'submitted' &&
        selectedActivity.status === 'open');

    return (
      <div className="space-y-6 max-w-3xl mx-auto">
        <button
          type="button"
          onClick={() => {
            clearDraftUrls(draftPages);
            setDraftPages([]);
            setSelectedActivityId(null);
          }}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a mis actividades</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-indigo-700">
              {selectedActivity.subject}
            </span>
            <span aria-hidden="true">·</span>
            <span>Vence {formatDateKeyNumeric(selectedActivity.dueDate)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {grading.gradeType === 'literal'
                ? 'Escala A–E'
                : `${selectedActivity.maxScore} pts`}
            </span>
            {typeof selectedActivity.weightPercent === 'number' &&
              selectedActivity.weightPercent > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-indigo-700">
                    Ponderación: {selectedActivity.weightPercent}%
                  </span>
                </>
              )}
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900">
            {selectedActivity.title}
          </h1>
          {selectedActivity.description && (
            <p className="text-sm text-slate-700 leading-relaxed pt-1">
              {selectedActivity.description}
            </p>
          )}
        </div>

        {/* Caso 1: Ya corregida */}
        {existingSubmission && existingSubmission.status === 'graded' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-500">
                  Calificación obtenida ({scaleLabel})
                </p>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-4xl font-display font-extrabold tabular-nums ${
                      isSubmissionPassing(
                        existingSubmission,
                        selectedActivity.maxScore,
                        activeCourse
                      )
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {grading.gradeType === 'literal'
                      ? formatSubmissionGrade(
                          existingSubmission,
                          selectedActivity.maxScore,
                          activeCourse
                        )
                      : existingSubmission.grade}
                  </span>
                  {grading.gradeType !== 'literal' && (
                    <span className="text-lg font-mono text-slate-500">
                      / {selectedActivity.maxScore}
                    </span>
                  )}
                </div>
                {existingSubmission.gradedAt && (
                  <p className="text-xs text-slate-500">
                    Revisado el{' '}
                    {formatDateTimeLocalEs(existingSubmission.gradedAt)}
                  </p>
                )}
              </div>

              {existingSubmission.teacherFeedback && (
                <div className="sm:max-w-md border-t sm:border-t-0 sm:border-l border-slate-200 pt-4 sm:pt-0 sm:pl-6">
                  <p className="text-xs font-semibold text-slate-700 mb-1">
                    Observación del docente:
                  </p>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    {existingSubmission.teacherFeedback}
                  </p>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 bg-slate-200/80 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCompareMode('corregida')}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      compareMode === 'corregida'
                        ? 'bg-white text-indigo-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ver foto corregida
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareMode('original')}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      compareMode === 'original'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ver foto original
                  </button>
                </div>

                {existingSubmission.originalImageUrls.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {existingSubmission.originalImageUrls.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setViewPageIndex(idx)}
                        className={`min-h-[34px] px-3 text-xs font-medium rounded-lg border cursor-pointer ${
                          idx === viewPageIndex
                            ? 'bg-indigo-700 text-white border-indigo-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        Página {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 bg-slate-100 flex justify-center">
                {(() => {
                  const url =
                    compareMode === 'corregida' &&
                    existingSubmission.correctedImageUrls[viewPageIndex]
                      ? existingSubmission.correctedImageUrls[viewPageIndex]
                      : existingSubmission.originalImageUrls[viewPageIndex];
                  if (!url) return null;
                  return (
                    <img
                      src={url}
                      alt={`Cuaderno ${compareMode} página ${
                        viewPageIndex + 1
                      }`}
                      crossOrigin="anonymous"
                      className="max-w-full max-h-[70vh] rounded-xl border border-slate-300 shadow-sm bg-white"
                      referrerPolicy="no-referrer"
                    />
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Caso 2: En revisión (puede reemplazar o eliminar mientras esté abierta) */}
        {existingSubmission &&
          existingSubmission.status === 'submitted' &&
          !replacingExisting && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base font-display font-bold text-slate-900">
                      Tarea entregada · En revisión por tu docente
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Enviada el{' '}
                      {formatDateTimeLocalEs(existingSubmission.submittedAt)} ·{' '}
                      {existingSubmission.originalImageUrls.length} foto(s)
                      {existingSubmission.compressedBytes
                        ? ` · ${formatBytes(existingSubmission.compressedBytes)}`
                        : ''}
                    </p>
                    {existingSubmission.comment && (
                      <p className="text-sm text-slate-700 mt-2">
                        Tu comentario: “{existingSubmission.comment}”
                      </p>
                    )}
                  </div>
                </div>

                {selectedActivity.status === 'open' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReplacingExisting(true);
                        setStudentComment(existingSubmission.comment || '');
                      }}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-800 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reemplazar</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingExisting}
                      onClick={handleDeleteSubmission}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{deletingExisting ? 'Borrando...' : 'Eliminar'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {existingSubmission.originalImageUrls.map((url, idx) => (
                  <div
                    key={url}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50"
                  >
                    <img
                      src={url}
                      alt={`Foto entregada ${idx + 1}`}
                      crossOrigin="anonymous"
                      className="w-full h-48 object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <p className="px-3 py-1.5 text-xs text-slate-600 font-mono">
                      Página {idx + 1}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Caso 3: Formulario para subir / reemplazar fotos */}
        {showUploadForm && (
          <form
            onSubmit={handleSendSubmission}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-display font-bold text-slate-900">
                  {replacingExisting
                    ? 'Reemplazar fotos de tu entrega (1 a 3 páginas)'
                    : 'Subir foto de tu cuaderno (1 a 3 páginas)'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Las fotos se comprimen automáticamente (máx. 1000 px) antes de
                  subirse.
                </p>
              </div>
              {replacingExisting && (
                <button
                  type="button"
                  onClick={() => {
                    clearDraftUrls(draftPages);
                    setDraftPages([]);
                    setReplacingExisting(false);
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                disabled={isCompressing || isUploading || draftPages.length >= 3}
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[52px] px-4 py-3 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 border border-indigo-200 text-indigo-800 text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-5 h-5" />
                <span>Tomar foto</span>
              </button>

              <button
                type="button"
                disabled={isCompressing || isUploading || draftPages.length >= 3}
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[52px] px-4 py-3 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <ImagePlus className="w-5 h-5 text-indigo-700" />
                <span>Elegir de galería</span>
              </button>
            </div>

            {isCompressing && (
              <p className="text-xs font-medium text-indigo-700">
                Optimizando imagen en tu dispositivo...
              </p>
            )}

            {draftPages.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {draftPages.map((pg, idx) => {
                  const savedPct =
                    pg.originalBytes > 0
                      ? Math.max(
                          0,
                          Math.round(
                            (1 - pg.compressedBytes / pg.originalBytes) * 100
                          )
                        )
                      : 0;

                  return (
                    <div
                      key={pg.id}
                      className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col"
                    >
                      <img
                        src={pg.previewUrl}
                        alt={`Vista previa página ${idx + 1}`}
                        className="w-full h-44 object-cover bg-white"
                      />
                      <div className="p-3 space-y-2">
                        <div className="text-xs font-mono text-slate-700">
                          <p className="font-semibold">Página {idx + 1}</p>
                          <p className="text-[11px] text-slate-500">
                            Original: {formatBytes(pg.originalBytes)}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-semibold">
                            Optimizado: {formatBytes(pg.compressedBytes)}
                            {savedPct > 0 ? ` (-${savedPct}%)` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRotateDraftPage(pg.id)}
                            className="flex-1 min-h-[36px] px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            <span>Girar</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Eliminar página ${idx + 1}`}
                            onClick={() => handleRemoveDraftPage(pg.id)}
                            className="min-h-[36px] min-w-[36px] px-2 py-1 text-xs font-medium bg-red-50 border border-red-200 rounded-lg text-red-700 hover:bg-red-100 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div>
              <label
                htmlFor="student-comment"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Comentario para el docente (opcional)
              </label>
              <textarea
                id="student-comment"
                rows={2}
                value={studentComment}
                onChange={(e) => setStudentComment(e.target.value)}
                placeholder="Ej. Profe, aquí envío los ejercicios resueltos."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            {isUploading && uploadProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-indigo-700">
                  <span>
                    Subiendo página {uploadProgress.currentPage} de{' '}
                    {uploadProgress.totalPages}...
                  </span>
                  <span className="font-mono">
                    {uploadProgress.overallPercent}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-700 transition-all"
                    style={{ width: `${uploadProgress.overallPercent}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isUploading || draftPages.length === 0}
              className="w-full min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>
                {isUploading && uploadProgress
                  ? `Subiendo página ${uploadProgress.currentPage} de ${uploadProgress.totalPages}... ${uploadProgress.overallPercent}%`
                  : replacingExisting
                  ? 'Guardar nueva entrega'
                  : 'Entregar tarea'}
              </span>
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {deletedCoursesNotice}

      {courses.length > 1 && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
          {courses.map((c) => {
            const selected = c.id === activeCourse.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCourse(c.id)}
                className={`min-w-[200px] max-w-[260px] shrink-0 text-left px-3.5 py-2.5 rounded-2xl border transition-colors flex items-center gap-3 cursor-pointer ${
                  selected
                    ? 'bg-indigo-50/70 border-indigo-300 shadow-2xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <CourseLogo
                  src={c.institutionLogoUrl}
                  alt={c.institution || c.name}
                  className="w-10 h-10 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {c.name}
                    {c.section ? ` — ${c.section}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {c.institution || 'Salón'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Encabezado simple del estudiante + cambio de salón o unirse a otro */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <CourseLogo
              src={activeCourse.institutionLogoUrl}
              alt={activeCourse.institution || activeCourse.name}
              className="w-14 h-14 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-indigo-700 truncate">
                {activeCourse.name}
                {activeCourse.section ? ` — ${activeCourse.section}` : ''} ·{' '}
                {activeCourse.institution || 'Salón'}
              </p>
              <h1 className="text-2xl font-display font-bold text-slate-900 mt-0.5 truncate">
                Hola, {profile.name}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Asistencia reciente</p>
              <p className="text-xl font-display font-bold text-slate-900 tabular-nums">
                {attendancePct !== null ? `${attendancePct}%` : '—'}
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            {evaluationSummary?.isWeighted ? (
              <>
                <div>
                  <p className="text-xs text-slate-500">
                    Nota acumulada ({evaluationSummary.evaluatedWeightPercent}%)
                  </p>
                  <p className="text-xl font-display font-bold text-indigo-700 tabular-nums">
                    {formatAverageDisplay(
                      evaluationSummary.accumulatedScore,
                      activeCourse
                    )}
                  </p>
                </div>
                <div className="h-8 w-px bg-slate-200" />
                <div>
                  <p className="text-xs text-slate-500">Proyectada</p>
                  <p className="text-xl font-display font-bold text-slate-800 tabular-nums">
                    {formatAverageDisplay(
                      evaluationSummary.projectedScore,
                      activeCourse
                    )}
                  </p>
                </div>
              </>
            ) : (
              <div>
                <p className="text-xs text-slate-500">
                  Promedio actual ({scaleLabel})
                </p>
                <p className="text-xl font-display font-bold text-indigo-700 tabular-nums">
                  {formatAverageDisplay(studentAvg, activeCourse)}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          {courses.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="student-course-select"
                className="text-xs font-medium text-slate-600"
              >
                Salón:
              </label>
              <select
                id="student-course-select"
                value={activeCourse.id}
                onChange={(e) => onSelectCourse(e.target.value)}
                className="min-h-[36px] px-3 py-1 text-xs font-medium bg-slate-50 border border-slate-300 rounded-xl"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.section ? ` — ${c.section}` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCourseToLeave(activeCourse)}
                className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir del salón</span>
              </button>
            </div>
          ) : (
            <span className="text-xs text-slate-500 font-mono">
              Código del salón: {activeCourse.joinCode}
            </span>
          )}

          <div className="flex flex-wrap items-center gap-3 ml-auto">
            {courses.length === 1 && (
              <button
                type="button"
                onClick={() => setCourseToLeave(activeCourse)}
                className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir del salón</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowJoinForm((v) => !v)}
              className="min-h-[36px] px-2 py-1 text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap cursor-pointer"
            >
              {showJoinForm ? 'Ocultar' : '+ Unirme a otro salón'}
            </button>
          </div>
        </div>

        {showJoinForm && (
          <form
            onSubmit={handleJoinCourse}
            className="pt-2 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              maxLength={10}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="Código del salón (ej. K7P9M2)"
              className="flex-1 min-h-[42px] px-3 py-2 text-sm font-mono uppercase bg-slate-50 border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={joining}
              className="min-h-[42px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              {joining ? 'Uniéndote...' : 'Unirse al salón'}
            </button>
          </form>
        )}
      </section>

      {/* Tabs segmentadas */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('pendientes')}
          className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'pendientes'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Pendientes ({pendingList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('revision')}
          className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'revision'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          En revisión ({reviewList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('corregidas')}
          className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'corregidas'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Corregidas ({gradedList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plan')}
          className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'plan'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Percent className="w-3.5 h-3.5" />
          <span>Plan de evaluación</span>
        </button>
      </div>

      {activeTab === 'pendientes' && (
        <div className="space-y-3">
          {pendingList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-medium text-slate-800">
                No tienes actividades pendientes en este salón.
              </p>
            </div>
          ) : (
            pendingList.map((act) => (
              <div
                key={act.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-indigo-700">
                      {act.subject}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Vence {formatDateKeyNumeric(act.dueDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {grading.gradeType === 'literal'
                        ? 'Escala A–E'
                        : `${act.maxScore} pts`}
                    </span>
                    {typeof act.weightPercent === 'number' &&
                      act.weightPercent > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-indigo-700">
                            {act.weightPercent}%
                          </span>
                        </>
                      )}
                  </div>
                  <h2 className="text-base font-display font-bold text-slate-900">
                    {act.title}
                  </h2>
                  {act.description && (
                    <p className="text-sm text-slate-600 line-clamp-2">
                      {act.description}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openActivity(act.id)}
                  className="min-h-[44px] px-4 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Subir cuaderno</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'revision' && (
        <div className="space-y-3">
          {reviewList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <Clock className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                No tienes entregas esperando revisión en este momento.
              </p>
            </div>
          ) : (
            reviewList.map(({ activity: act, submission: sub }) => (
              <div
                key={act.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-amber-700">
                      En revisión
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{act.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>Enviado {formatDateTimeLocalEs(sub.submittedAt)}</span>
                  </div>
                  <h2 className="text-base font-display font-bold text-slate-900">
                    {act.title}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {sub.originalImageUrls.length} foto(s) adjunta(s)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openActivity(act.id)}
                  className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Ver / Editar entrega</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'corregidas' && (
        <div className="space-y-3">
          {gradedList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                Aún no tienes actividades corregidas.
              </p>
            </div>
          ) : (
            gradedList.map(({ activity: act, submission: sub }) => {
              const thumb =
                sub.correctedImageUrls[0] || sub.originalImageUrls[0];
              return (
                <div
                  key={act.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    {thumb && (
                      <img
                        src={thumb}
                        alt={`Corrección de ${act.title}`}
                        crossOrigin="anonymous"
                        className="w-12 h-14 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-50"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-emerald-700">
                          Corregida
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{act.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-bold text-slate-900">
                          Nota {formatSubmissionGrade(sub, act.maxScore, activeCourse)}
                        </span>
                        {typeof act.weightPercent === 'number' &&
                          act.weightPercent > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-indigo-700">
                                {act.weightPercent}%
                              </span>
                            </>
                          )}
                      </div>
                      <h2 className="text-base font-display font-bold text-slate-900 truncate">
                        {act.title}
                      </h2>
                      {sub.teacherFeedback && (
                        <p className="text-xs text-slate-600 truncate">
                          “{sub.teacherFeedback}”
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openActivity(act.id)}
                    className="min-h-[44px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Ver corrección y nota</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'plan' && (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-display font-bold text-slate-900">
                Plan de evaluación del salón
              </h2>
              <p className="text-xs text-slate-600">
                {evaluationSummary?.isWeighted
                  ? `Escala ${scaleLabel} · Tu nota acumulada se calcula según la ponderación de cada actividad.`
                  : `Escala ${scaleLabel} · Actualmente se calcula promedio simple entre las actividades corregidas.`}
              </p>
            </div>
            {evaluationSummary?.isWeighted && (
              <div
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold tabular-nums whitespace-nowrap self-start sm:self-center ${
                  totalPlannedWeight > 100
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : totalPlannedWeight === 100
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                }`}
              >
                Total asignado: {totalPlannedWeight}% / 100%
              </div>
            )}
          </div>

          {totalPlannedWeight > 100 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                El plan supera actualmente el 100% ({totalPlannedWeight}%). El
                docente puede ajustar los porcentajes en cualquier momento.
              </p>
            </div>
          )}

          {evaluationSummary?.isWeighted && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">
                  Nota acumulada ({evaluationSummary.evaluatedWeightPercent}% evaluado)
                </p>
                <p className="mt-1 text-2xl font-display font-bold text-indigo-700 tabular-nums">
                  {formatAverageDisplay(
                    evaluationSummary.accumulatedScore,
                    activeCourse
                  )}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">
                  Nota proyectada (rendimiento sobre lo evaluado)
                </p>
                <p className="mt-1 text-2xl font-display font-bold text-slate-900 tabular-nums">
                  {formatAverageDisplay(
                    evaluationSummary.projectedScore,
                    activeCourse
                  )}
                </p>
              </div>
            </div>
          )}

          {planActivities.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                Tu docente aún no ha publicado evaluaciones en este salón.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                    <th className="py-3 px-4">Evaluación</th>
                    <th className="py-3 px-3 whitespace-nowrap">Fecha límite</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      Puntaje máx.
                    </th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      Ponderación
                    </th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      Tu nota
                    </th>
                    {evaluationSummary?.isWeighted && (
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        Aporte
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {planActivities.map((act) => {
                    const sub = submissionsByAct[act.id];
                    const hasWeight =
                      typeof act.weightPercent === 'number' &&
                      act.weightPercent > 0;
                    const rawScore =
                      sub && sub.status === 'graded'
                        ? typeof sub.grade === 'number'
                          ? sub.grade
                          : sub.gradeLabel
                          ? literalToNumeric(sub.gradeLabel)
                          : null
                        : null;
                    const contribution =
                      rawScore !== null && hasWeight
                        ? Math.round(
                            calculateActivityWeightedContribution(
                              rawScore,
                              act.maxScore,
                              act.weightPercent!,
                              grading.maxScore
                            ) * 10
                          ) / 10
                        : null;

                    return (
                      <tr
                        key={act.id}
                        onClick={() => openActivity(act.id)}
                        className="hover:bg-slate-50/70 cursor-pointer"
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">
                            {act.title}
                          </p>
                          <p className="text-xs text-slate-500">{act.subject}</p>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-slate-600 whitespace-nowrap">
                          {formatDateKeyNumeric(act.dueDate)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap">
                          {grading.gradeType === 'literal'
                            ? 'A–E'
                            : `${act.maxScore} pts`}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold whitespace-nowrap">
                          {hasWeight ? (
                            <span className="text-indigo-700">
                              {act.weightPercent}%
                            </span>
                          ) : (
                            <span className="text-slate-400 font-normal">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs whitespace-nowrap">
                          {!sub ? (
                            <span className="text-slate-400">Sin entregar</span>
                          ) : sub.status === 'submitted' ? (
                            <span className="text-amber-700 font-medium">
                              En revisión
                            </span>
                          ) : (
                            <span className="font-bold text-slate-900">
                              {formatSubmissionGrade(sub, act.maxScore, activeCourse)}
                            </span>
                          )}
                        </td>
                        {evaluationSummary?.isWeighted && (
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-indigo-700 whitespace-nowrap">
                            {contribution !== null
                              ? `+${contribution} pts`
                              : '—'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {/* Modal de confirmación para salirse del salón */}
      {courseToLeave && (
        <div
          className="fixed inset-0 z-60 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-course-modal-title"
          onClick={() => {
            if (!leavingCourse) setCourseToLeave(null);
          }}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h2
                  id="leave-course-modal-title"
                  className="text-base sm:text-lg font-display font-bold text-slate-900 leading-snug"
                >
                  ¿Salir de “{courseToLeave.name}
                  {courseToLeave.section ? ` — ${courseToLeave.section}` : ''}”?
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Dejarás de ver este salón en tu panel. Si necesitas volver a
                  entrar más adelante, podrás hacerlo usando el código que te
                  comparta tu docente.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={leavingCourse}
                onClick={() => setCourseToLeave(null)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={leavingCourse}
                onClick={handleConfirmLeaveCourse}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>
                  {leavingCourse ? 'Saliendo...' : 'Salir del salón'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
