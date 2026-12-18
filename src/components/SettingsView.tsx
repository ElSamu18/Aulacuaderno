import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import type {
  Course,
  CourseMember,
  GradingScale,
  UserProfile,
} from '../types';
import {
  buildCourseInviteUrl,
  getDefaultPassingGrade,
  getScaleMax,
} from '../utils/gradingUtils';

interface SettingsViewProps {
  profile: UserProfile;
  course: Course;
  members: CourseMember[];
  onUpdateCourse: (
    updates: Partial<
      Pick<
        Course,
        'name' | 'section' | 'institution' | 'gradeScale' | 'passingGrade' | 'teacherName'
      >
    >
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
  const [name, setName] = useState(course.name);
  const [section, setSection] = useState(course.section);
  const [institution, setInstitution] = useState(course.institution);
  const [teacherName, setTeacherName] = useState(
    course.teacherName || profile.name
  );
  const [gradeScale, setGradeScale] = useState<GradingScale>(course.gradeScale);
  const [passingGrade, setPassingGrade] = useState<string>(
    String(course.passingGrade)
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState('');

  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [studentError, setStudentError] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingCourse, setDeletingCourse] = useState(false);

  useEffect(() => {
    setName(course.name);
    setSection(course.section);
    setInstitution(course.institution);
    setTeacherName(course.teacherName || profile.name);
    setGradeScale(course.gradeScale);
    setPassingGrade(String(course.passingGrade));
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

  const handleScaleChange = (nextScale: GradingScale) => {
    setGradeScale(nextScale);
    setPassingGrade(String(getDefaultPassingGrade(nextScale)));
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError('');

    if (!name.trim()) {
      setConfigError('El nombre del salón es obligatorio.');
      return;
    }

    const scaleMax = getScaleMax(gradeScale);
    const parsedPassing = Number(passingGrade);
    if (
      Number.isNaN(parsedPassing) ||
      parsedPassing < 1 ||
      parsedPassing > scaleMax
    ) {
      setConfigError(
        `La nota mínima aprobatoria debe estar entre 1 y ${scaleMax}.`
      );
      return;
    }

    setSavingConfig(true);
    try {
      await onUpdateCourse({
        name: name.trim(),
        section: section.trim(),
        institution: institution.trim(),
        teacherName: teacherName.trim() || profile.name,
        gradeScale,
        passingGrade: parsedPassing,
      });
      onNotify('success', 'Ajustes del salón actualizados.');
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
              value={gradeScale}
              onChange={(e) =>
                handleScaleChange(e.target.value as GradingScale)
              }
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              <option value="0-20">0 – 20</option>
              <option value="0-100">0 – 100</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="cfg-passing"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nota mínima aprobatoria
            </label>
            <input
              id="cfg-passing"
              type="number"
              min={1}
              max={getScaleMax(gradeScale)}
              value={passingGrade}
              onChange={(e) => setPassingGrade(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
        </div>

        {configError && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {configError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig}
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
