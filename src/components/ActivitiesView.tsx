import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  PenLine,
  Edit3,
  ChevronLeft,
  CheckCircle2,
  Clock,
  AlertCircle,
  BookOpen,
  AlertTriangle,
  Percent,
} from 'lucide-react';
import type {
  Activity,
  ActivityStatus,
  Course,
  CourseMember,
  Submission,
} from '../types';
import { formatDateKeyNumeric, toLocalDateKey } from '../utils/dateUtils';
import {
  calculateTotalPlannedWeight,
  formatCourseScaleLabel,
  formatSubmissionGrade,
  normalizeDecimalInput,
  resolveCourseGrading,
} from '../utils/gradingUtils';

interface ActivitiesViewProps {
  course: Course;
  activities: Activity[];
  members: CourseMember[];
  submissions: Submission[];
  selectedActivityId: string | null;
  onSelectActivity: (activityId: string | null) => void;
  onSaveActivity: (
    activity: Omit<Activity, 'id'> & { id?: string }
  ) => Promise<void>;
  onOpenCorrection: (submission: Submission) => void;
  showCreateModal: boolean;
  onSetShowCreateModal: (open: boolean) => void;
}

export const ActivitiesView: React.FC<ActivitiesViewProps> = ({
  course,
  activities,
  members,
  submissions,
  selectedActivityId,
  onSelectActivity,
  onSaveActivity,
  onOpenCorrection,
  showCreateModal,
  onSetShowCreateModal,
}) => {
  const grading = resolveCourseGrading(course);
  const scaleLabel = formatCourseScaleLabel(course);
  const [viewTab, setViewTab] = useState<'actividades' | 'plan'>('actividades');
  const [filterStatus, setFilterStatus] = useState<'todas' | ActivityStatus>(
    'todas'
  );
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(() => toLocalDateKey(new Date()));
  const [maxScore, setMaxScore] = useState(String(grading.maxScore));
  const [weightPercent, setWeightPercent] = useState('');
  const [status, setStatus] = useState<ActivityStatus>('open');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const prevShowModalRef = useRef(showCreateModal);

  useEffect(() => {
    const justOpened = showCreateModal && !prevShowModalRef.current;
    prevShowModalRef.current = showCreateModal;
    if (justOpened && !editingActivity) {
      setTitle('');
      setSubject('');
      setDescription('');
      setDueDate(toLocalDateKey(new Date()));
      setMaxScore(String(grading.maxScore));
      setWeightPercent('');
      setStatus('open');
      setFormError('');
    }
  }, [showCreateModal, editingActivity, grading.maxScore]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.active),
    [members]
  );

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

  const openCreateForm = () => {
    setEditingActivity(null);
    setTitle('');
    setSubject('');
    setDescription('');
    setDueDate(toLocalDateKey(new Date()));
    setMaxScore(String(grading.maxScore));
    setWeightPercent('');
    setStatus('open');
    setFormError('');
    onSetShowCreateModal(true);
  };

  const openEditForm = (act: Activity) => {
    setEditingActivity(act);
    setTitle(act.title);
    setSubject(act.subject);
    setDescription(act.description);
    setDueDate(act.dueDate);
    setMaxScore(String(act.maxScore));
    setWeightPercent(
      typeof act.weightPercent === 'number' && act.weightPercent > 0
        ? String(act.weightPercent)
        : ''
    );
    setStatus(act.status);
    setFormError('');
    onSetShowCreateModal(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!title.trim()) {
      setFormError('El título de la actividad es obligatorio.');
      return;
    }
    if (!subject.trim()) {
      setFormError('La materia es obligatoria.');
      return;
    }
    const parsedMax = Number(normalizeDecimalInput(maxScore.trim()));
    if (
      Number.isNaN(parsedMax) ||
      !Number.isFinite(parsedMax) ||
      parsedMax <= 0 ||
      parsedMax > 1000
    ) {
      setFormError('El puntaje máximo debe ser mayor a 0 y hasta 1000.');
      return;
    }
    const normalizedMax = Math.round(parsedMax * 100) / 100;

    let normalizedWeight: number | undefined;
    const rawWeight = normalizeDecimalInput(weightPercent.trim());
    if (rawWeight !== '') {
      const parsedWeight = Number(rawWeight);
      if (
        Number.isNaN(parsedWeight) ||
        !Number.isFinite(parsedWeight) ||
        parsedWeight < 0 ||
        parsedWeight > 100
      ) {
        setFormError('La ponderación (%) debe ser un número entre 0 y 100.');
        return;
      }
      normalizedWeight = Math.round(parsedWeight * 100) / 100;
    }

    setSaving(true);
    try {
      await onSaveActivity({
        id: editingActivity ? editingActivity.id : undefined,
        title: title.trim(),
        subject: subject.trim(),
        description: description.trim(),
        dueDate: dueDate || toLocalDateKey(new Date()),
        maxScore: normalizedMax,
        weightPercent: normalizedWeight,
        status,
        createdAt: editingActivity
          ? editingActivity.createdAt
          : new Date().toISOString(),
      });
      onSetShowCreateModal(false);
      setEditingActivity(null);
    } finally {
      setSaving(false);
    }
  };

  const selectedActivity =
    activities.find((a) => a.id === selectedActivityId) || null;

  const filteredActivities = useMemo(() => {
    const sorted = [...activities].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    if (filterStatus === 'todas') return sorted;
    return sorted.filter((a) => a.status === filterStatus);
  }, [activities, filterStatus]);

  const renderModal = () => {
    if (!showCreateModal) return null;
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-modal-title"
      >
        <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2
              id="activity-modal-title"
              className="text-lg font-display font-bold text-slate-900"
            >
              {editingActivity ? 'Editar actividad' : 'Nueva actividad'}
            </h2>
            <button
              type="button"
              onClick={() => onSetShowCreateModal(false)}
              className="min-h-[36px] px-3 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              Cerrar
            </button>
          </div>

          <form onSubmit={handleSubmitForm} className="space-y-4">
            <div>
              <label
                htmlFor="act-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Título de la actividad *
              </label>
              <input
                id="act-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Ejercicios de fracciones"
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="act-subject"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Materia *
                </label>
                <input
                  id="act-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ej. Matemática"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label
                  htmlFor="act-due"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Fecha límite
                </label>
                <input
                  id="act-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="act-max"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Puntaje máximo ({scaleLabel})
                </label>
                <input
                  id="act-max"
                  type="text"
                  inputMode="decimal"
                  value={maxScore}
                  onChange={(e) =>
                    setMaxScore(normalizeDecimalInput(e.target.value))
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label
                  htmlFor="act-weight"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Ponderación % (opcional)
                </label>
                <input
                  id="act-weight"
                  type="text"
                  inputMode="decimal"
                  value={weightPercent}
                  onChange={(e) =>
                    setWeightPercent(normalizeDecimalInput(e.target.value))
                  }
                  placeholder="Ej. 25"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label
                  htmlFor="act-status"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Estado
                </label>
                <select
                  id="act-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ActivityStatus)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                >
                  <option value="open">Abierta</option>
                  <option value="closed">Cerrada</option>
                </select>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Plan de evaluación: asignado actualmente{' '}
              <span className="font-mono font-semibold text-slate-700">
                {totalPlannedWeight}%
              </span>{' '}
              de 100%. Déjalo vacío si usas promedio simple.
            </p>

            <div>
              <label
                htmlFor="act-desc"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Descripción / Instrucciones
              </label>
              <textarea
                id="act-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Indica qué ejercicios realizar en el cuaderno y cuántas fotos subir."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            {formError && (
              <p className="text-xs font-medium text-red-700" role="alert">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onSetShowCreateModal(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
              >
                {saving
                  ? 'Guardando...'
                  : editingActivity
                  ? 'Guardar cambios'
                  : 'Crear actividad'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  if (selectedActivity) {
    const actSubmissions = submissions.filter(
      (s) => s.activityId === selectedActivity.id
    );
    const subByUid = new Map(actSubmissions.map((s) => [s.studentUid, s]));

    return (
      <div className="space-y-6">
        {renderModal()}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectActivity(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Volver a actividades</span>
            </button>
            <h1 className="text-2xl font-display font-bold text-slate-900">
              {selectedActivity.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">
                {selectedActivity.subject}
              </span>
              <span aria-hidden="true">·</span>
              <span>Límite: {formatDateKeyNumeric(selectedActivity.dueDate)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {grading.gradeType === 'literal'
                  ? 'Escala A–E'
                  : `Máx. ${selectedActivity.maxScore} pts`}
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
              <span aria-hidden="true">·</span>
              <span
                className={
                  selectedActivity.status === 'open'
                    ? 'text-emerald-700 font-medium'
                    : 'text-slate-600 font-medium'
                }
              >
                {selectedActivity.status === 'open' ? 'Abierta' : 'Cerrada'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openEditForm(selectedActivity)}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-xl transition-colors flex items-center gap-2 self-start cursor-pointer"
          >
            <Edit3 className="w-4 h-4" />
            <span>Editar actividad</span>
          </button>
        </div>

        {selectedActivity.description && (
          <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-xl p-4 leading-relaxed">
            {selectedActivity.description}
          </p>
        )}

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-slate-900">
              Entregas por estudiante
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {actSubmissions.length} de {activeMembers.length} entregaron
            </span>
          </div>

          {activeMembers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600">
              Todavía no hay estudiantes inscritos en este salón.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activeMembers.map((member) => {
                const sub = member.studentUid
                  ? subByUid.get(member.studentUid)
                  : undefined;
                const thumbUrl =
                  sub?.status === 'graded' && sub.correctedImageUrls[0]
                    ? sub.correctedImageUrls[0]
                    : sub?.originalImageUrls[0];

                return (
                  <li
                    key={member.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={`Foto de ${member.name}`}
                          crossOrigin="anonymous"
                          className="w-11 h-14 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-100"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-11 h-14 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 text-slate-300">
                          <BookOpen className="w-4 h-4" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {member.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {!sub && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-md">
                              <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
                              <span>Sin entregar</span>
                            </span>
                          )}
                          {sub && sub.status === 'submitted' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md">
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                              <span>Entregado (por corregir)</span>
                            </span>
                          )}
                          {sub && sub.status === 'graded' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md tabular-nums">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>
                                Corregido (nota{' '}
                                {formatSubmissionGrade(
                                  sub,
                                  selectedActivity.maxScore,
                                  course
                                )}
                                )
                              </span>
                            </span>
                          )}
                          {sub && (
                            <span className="text-xs text-slate-500">
                              {sub.originalImageUrls.length} pág.
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {sub && (
                      <button
                        type="button"
                        onClick={() => onOpenCorrection(sub)}
                        className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                          sub.status === 'submitted'
                            ? 'bg-indigo-700 hover:bg-indigo-800 text-white'
                            : 'bg-white hover:bg-slate-50 border border-slate-300 text-slate-800'
                        }`}
                      >
                        <PenLine className="w-4 h-4" />
                        <span>
                          {sub.status === 'submitted'
                            ? 'Corregir cuaderno'
                            : 'Volver a corregir'}
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {renderModal()}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Actividades y Entregas
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Crea tareas para el cuaderno y corrige en vivo las fotos recibidas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setViewTab('actividades')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                viewTab === 'actividades'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Actividades ({activities.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('plan')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                viewTab === 'plan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Percent className="w-3.5 h-3.5" />
              <span>Plan de evaluación</span>
            </button>
          </div>

          {viewTab === 'actividades' && (
            <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
              {(['todas', 'open', 'closed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    filterStatus === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'todas'
                    ? 'Todas'
                    : st === 'open'
                    ? 'Abiertas'
                    : 'Cerradas'}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={openCreateForm}
            className="min-h-[44px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva actividad</span>
          </button>
        </div>
      </div>

      {viewTab === 'plan' ? (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-display font-bold text-slate-900">
                Plan de evaluación ponderado
              </h2>
              <p className="text-xs text-slate-600">
                Define el porcentaje (%) de cada evaluación. Si ninguna actividad
                tiene porcentaje asignado, se aplica promedio simple.
              </p>
            </div>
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
          </div>

          {totalPlannedWeight > 100 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                La suma de ponderaciones asignadas supera el 100% (
                <span className="font-mono font-semibold">
                  {totalPlannedWeight}%
                </span>
                ). Puedes editar las actividades abajo para ajustarlo.
              </p>
            </div>
          )}

          {planActivities.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <BookOpen className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                Todavía no hay evaluaciones registradas en el plan
              </p>
              <button
                type="button"
                onClick={openCreateForm}
                className="min-h-[44px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
              >
                Crear primera actividad
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                    <th className="py-3 px-4">Evaluación / Actividad</th>
                    <th className="py-3 px-3">Materia</th>
                    <th className="py-3 px-3 whitespace-nowrap">Fecha límite</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      Puntaje máx.
                    </th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      Ponderación
                    </th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {planActivities.map((act) => {
                    const hasWeight =
                      typeof act.weightPercent === 'number' &&
                      act.weightPercent > 0;
                    return (
                      <tr key={act.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">
                            {act.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {act.status === 'open' ? 'Abierta' : 'Cerrada'}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700">
                          {act.subject}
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
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openEditForm(act)}
                            className="min-h-[34px] px-3 py-1 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
                          >
                            Editar %
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : filteredActivities.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <BookOpen className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            {activities.length === 0
              ? 'Todavía no has publicado actividades en este salón'
              : 'No hay actividades con este filtro'}
          </p>
          <button
            type="button"
            onClick={openCreateForm}
            className="min-h-[44px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            Crear primera actividad
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredActivities.map((act) => {
            const actSubs = submissions.filter((s) => s.activityId === act.id);
            const pendingCount = actSubs.filter(
              (s) => s.status === 'submitted'
            ).length;
            const gradedCount = actSubs.filter(
              (s) => s.status === 'graded'
            ).length;

            return (
              <div
                key={act.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-indigo-300 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-display font-bold text-slate-900">
                      {act.title}
                    </h2>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-md shrink-0 ${
                        act.status === 'open'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {act.status === 'open' ? 'Abierta' : 'Cerrada'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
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

                  {act.description && (
                    <p className="text-sm text-slate-600 line-clamp-2">
                      {act.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 tabular-nums space-x-2">
                    <span>
                      {actSubs.length}/{activeMembers.length} entregas
                    </span>
                    {pendingCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-semibold">
                          {pendingCount} por corregir
                        </span>
                      </>
                    )}
                    {gradedCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-medium">
                          {gradedCount} corregidas
                        </span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectActivity(act.id)}
                    className="min-h-[40px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Abrir entregas
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
