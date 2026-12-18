import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';
import {
  LayoutDashboard,
  ClipboardCheck,
  BookOpen,
  TableProperties,
  Settings,
  LogOut,
  Plus,
  School,
  Heart,
  ImagePlus,
  Trash2,
} from 'lucide-react';
import {
  auth,
  firebaseInitError,
  isFirebaseConfigured,
  missingFirebaseEnvVars,
  testFirestoreConnection,
} from './services/firebase';
import {
  isSupabaseConfigured,
  missingSupabaseEnvVars,
  supabaseInitError,
} from './services/supabaseStorageService';
import {
  addManualMember,
  createCourse,
  deleteCourseAndSubcollections,
  deleteStudentEnrollment,
  getUserProfile,
  joinCourseByCode,
  leaveCourseAsStudent,
  saveAttendanceDayRecords,
  saveCourseActivity,
  subscribeActivitySubmissions,
  subscribeCourseActivities,
  subscribeCourseAttendance,
  subscribeCourseDoc,
  subscribeCourseMembers,
  subscribeStudentEnrollments,
  subscribeTeacherCourses,
  toggleMemberActive,
  updateCourseSettings,
} from './services/firestoreService';
import type {
  Activity,
  AttendanceDoc,
  AttendanceEntry,
  Course,
  CourseMember,
  GradeType,
  GradingScalePreset,
  LiteralGrade,
  Submission,
  TeacherSection,
  ToastMessage,
  UserProfile,
} from './types';
import {
  GRADE_SCALE_PRESETS,
  LITERAL_GRADES,
  getPresetConfig,
  literalToNumeric,
  normalizeDecimalInput,
} from './utils/gradingUtils';
import {
  compressLogoFile,
  type LogoBlobResult,
} from './utils/imageCompression';
import { FirebaseConfigNotice } from './components/FirebaseConfigNotice';
import { AuthScreen } from './components/AuthScreen';
import { TeacherDashboard } from './components/TeacherDashboard';
import { AttendanceView } from './components/AttendanceView';
import { ActivitiesView } from './components/ActivitiesView';
import { NotebookCorrectionEditor } from './components/NotebookCorrectionEditor';
import { GradebookView } from './components/GradebookView';
import { SettingsView } from './components/SettingsView';
import { StudentPortalView } from './components/StudentPortalView';
import { SupportModal } from './components/SupportModal';
import { CourseLogo } from './components/CourseLogo';

const TEACHER_NAV: Array<{
  id: TeacherSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'inicio', label: 'Inicio', shortLabel: 'Inicio', icon: LayoutDashboard },
  {
    id: 'asistencia',
    label: 'Asistencia',
    shortLabel: 'Lista',
    icon: ClipboardCheck,
  },
  {
    id: 'actividades',
    label: 'Actividades',
    shortLabel: 'Tareas',
    icon: BookOpen,
  },
  {
    id: 'notas',
    label: 'Notas e Historial',
    shortLabel: 'Notas',
    icon: TableProperties,
  },
  { id: 'ajustes', label: 'Ajustes', shortLabel: 'Ajustes', icon: Settings },
];

export default function App() {
  const servicesConfigured = isFirebaseConfigured && isSupabaseConfigured;
  const [authReady, setAuthReady] = useState(!servicesConfigured);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Estado Docente
  const [teacherCourses, setTeacherCourses] = useState<Course[]>([]);
  const [coursesLoaded, setCoursesLoaded] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);

  const [members, setMembers] = useState<CourseMember[]>([]);
  const [attendanceDocs, setAttendanceDocs] = useState<AttendanceDoc[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [submissionsByActivity, setSubmissionsByActivity] = useState<
    Record<string, Submission[]>
  >({});

  // Estado Estudiante
  const [enrolledCourseIds, setEnrolledCourseIds] = useState<string[]>([]);
  const [studentCoursesMap, setStudentCoursesMap] = useState<
    Record<string, Course>
  >({});
  const [deletedStudentCourseIds, setDeletedStudentCourseIds] = useState<
    string[]
  >([]);
  const [selectedStudentCourseId, setSelectedStudentCourseId] = useState<
    string | null
  >(null);

  // Refs para desuscribir listeners síncronamente antes de eliminar/salirse de un salón
  const teacherCourseUnsubsRef = useRef<Unsubscribe[]>([]);
  const teacherSubUnsubsRef = useRef<Unsubscribe[]>([]);
  const deletingCourseIdRef = useRef<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);

  const studentCourseUnsubsRef = useRef<Record<string, Unsubscribe>>({});
  const leavingStudentCourseIdsRef = useRef<Set<string>>(new Set());

  // Navegación y modales
  const [teacherSection, setTeacherSection] = useState<TeacherSection>('inicio');
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    null
  );
  const [showCreateActivityModal, setShowCreateActivityModal] = useState(false);
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [editingSubmission, setEditingSubmission] = useState<Submission | null>(
    null
  );
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Campos modal nuevo salón
  const [newCourseName, setNewCourseName] = useState('');
  const [newCourseSection, setNewCourseSection] = useState('');
  const [newCourseInstitution, setNewCourseInstitution] = useState('');
  const [newCoursePreset, setNewCoursePreset] =
    useState<GradingScalePreset>('0-20');
  const [newCourseGradeType, setNewCourseGradeType] =
    useState<GradeType>('numeric');
  const [newCourseMin, setNewCourseMin] = useState('0');
  const [newCourseMax, setNewCourseMax] = useState('20');
  const [newCoursePassing, setNewCoursePassing] = useState('10');
  const [newCoursePassingLiteral, setNewCoursePassingLiteral] =
    useState<LiteralGrade>('C');
  const [newCourseAllowDecimals, setNewCourseAllowDecimals] = useState(false);
  const [newCourseLogo, setNewCourseLogo] = useState<LogoBlobResult | null>(
    null
  );
  const [processingNewLogo, setProcessingNewLogo] = useState(false);
  const newLogoInputRef = useRef<HTMLInputElement | null>(null);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [courseFormError, setCourseFormError] = useState('');

  const initialJoinCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('join') || params.get('code') || '').trim().toUpperCase();
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], text: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setToasts((prev) => [...prev, { id, type, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Validar conexión inicial a Firestore si está configurado
  useEffect(() => {
    if (!servicesConfigured) return;
    testFirestoreConnection();
  }, [servicesConfigured]);

  // Gate de autenticación Firebase
  useEffect(() => {
    if (!servicesConfigured || !auth) return;

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setProfile(null);
        setTeacherCourses([]);
        setCoursesLoaded(false);
        setSelectedCourseId(null);
        setEnrolledCourseIds([]);
        setStudentCoursesMap({});
        setDeletedStudentCourseIds([]);
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      try {
        const loadedProfile = await getUserProfile(fbUser.uid);
        if (loadedProfile) {
          setProfile(loadedProfile);
          if (loadedProfile.institution && !newCourseInstitution) {
            setNewCourseInstitution(loadedProfile.institution);
          }
          // Si el estudiante inició sesión desde un enlace con ?join=CODE
          if (loadedProfile.role === 'student' && initialJoinCode) {
            try {
              const joined = await joinCourseByCode(
                loadedProfile.uid,
                loadedProfile.name,
                initialJoinCode
              );
              setSelectedStudentCourseId(joined.courseId);
            } catch {
              // Ignoramos si ya estaba unido o el código es inválido
            }
          }
        }
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? err.message
            : 'No se pudo cargar tu perfil desde Firestore.'
        );
      } finally {
        setProfileLoading(false);
        setAuthReady(true);
      }
    });

    return unsub;
  }, [initialJoinCode]);

  // Suscripción a cursos según el rol del usuario autenticado
  useEffect(() => {
    if (!profile) return;

    if (profile.role === 'teacher') {
      setCoursesLoaded(false);
      return subscribeTeacherCourses(
        profile.uid,
        (courses) => {
          const filtered = courses.filter(
            (c) => c.id !== deletingCourseIdRef.current
          );
          setTeacherCourses(filtered);
          setCoursesLoaded(true);
          setSelectedCourseId((prev) => {
            if (prev && filtered.some((c) => c.id === prev)) return prev;
            return filtered[0]?.id || null;
          });
        },
        (err) => {
          setCoursesLoaded(true);
          notify('error', `Error cargando salones: ${err.message}`);
        }
      );
    }

    return subscribeStudentEnrollments(
      profile.uid,
      (ids) => {
        const filteredIds = ids.filter(
          (id) => !leavingStudentCourseIdsRef.current.has(id)
        );
        setEnrolledCourseIds(filteredIds);
        setDeletedStudentCourseIds((prev) =>
          prev.filter((id) => filteredIds.includes(id))
        );
        setSelectedStudentCourseId((prev) => {
          if (prev && filteredIds.includes(prev)) return prev;
          return filteredIds[0] || null;
        });
      },
      (err) => notify('error', `Error cargando inscripciones: ${err.message}`)
    );
  }, [profile?.uid, profile?.role]);

  // Para estudiantes: escuchar los documentos Course de sus inscripciones
  const enrolledIdsKey = enrolledCourseIds.join(',');
  useEffect(() => {
    Object.values(studentCourseUnsubsRef.current).forEach((fn) => fn());
    studentCourseUnsubsRef.current = {};

    if (!profile || profile.role !== 'student' || enrolledCourseIds.length === 0) {
      setStudentCoursesMap({});
      setDeletedStudentCourseIds([]);
      return;
    }

    const activeSubscriptions: Record<string, Unsubscribe> = {};
    for (const cid of enrolledCourseIds) {
      if (leavingStudentCourseIdsRef.current.has(cid)) continue;
      activeSubscriptions[cid] = subscribeCourseDoc(
        cid,
        (course) => {
          if (course) {
            setStudentCoursesMap((prev) => ({ ...prev, [cid]: course }));
            setDeletedStudentCourseIds((prev) =>
              prev.filter((id) => id !== cid)
            );
          } else {
            setStudentCoursesMap((prev) => {
              const next = { ...prev };
              delete next[cid];
              return next;
            });
            if (!leavingStudentCourseIdsRef.current.has(cid)) {
              setDeletedStudentCourseIds((prev) =>
                prev.includes(cid) ? prev : [...prev, cid]
              );
            }
          }
        },
        (err) => {
          notify('error', `Error cargando salón: ${err.message}`);
        }
      );
    }
    studentCourseUnsubsRef.current = activeSubscriptions;

    return () => {
      Object.values(studentCourseUnsubsRef.current).forEach((fn) => fn());
      studentCourseUnsubsRef.current = {};
    };
  }, [profile?.uid, profile?.role, enrolledIdsKey]);

  // Para docentes: escuchar miembros, asistencia y actividades del salón seleccionado
  const activeCourse =
    teacherCourses.find((c) => c.id === selectedCourseId) || null;

  const unsubscribeTeacherCourseListeners = useCallback(() => {
    teacherCourseUnsubsRef.current.forEach((fn) => fn());
    teacherCourseUnsubsRef.current = [];
    teacherSubUnsubsRef.current.forEach((fn) => fn());
    teacherSubUnsubsRef.current = [];
  }, []);

  useEffect(() => {
    teacherCourseUnsubsRef.current.forEach((fn) => fn());
    teacherCourseUnsubsRef.current = [];

    if (
      !profile ||
      profile.role !== 'teacher' ||
      !activeCourse ||
      activeCourse.id === deletingCourseId
    ) {
      setMembers([]);
      setAttendanceDocs([]);
      setActivities([]);
      setSubmissionsByActivity({});
      return;
    }

    const unsubMembers = subscribeCourseMembers(activeCourse.id, setMembers);
    const unsubAtt = subscribeCourseAttendance(
      activeCourse.id,
      setAttendanceDocs
    );
    const unsubActs = subscribeCourseActivities(activeCourse.id, setActivities);

    teacherCourseUnsubsRef.current = [unsubMembers, unsubAtt, unsubActs];

    return () => {
      teacherCourseUnsubsRef.current.forEach((fn) => fn());
      teacherCourseUnsubsRef.current = [];
    };
  }, [profile?.uid, profile?.role, activeCourse?.id, deletingCourseId]);

  // Para docentes: escuchar entregas en tiempo real de todas las actividades del salón activo
  const teacherActivityIdsKey = activities.map((a) => a.id).join(',');
  useEffect(() => {
    teacherSubUnsubsRef.current.forEach((fn) => fn());
    teacherSubUnsubsRef.current = [];

    if (
      !profile ||
      profile.role !== 'teacher' ||
      !activeCourse ||
      activeCourse.id === deletingCourseId ||
      activities.length === 0
    ) {
      setSubmissionsByActivity({});
      return;
    }

    const unsubs = activities.map((act) =>
      subscribeActivitySubmissions(activeCourse.id, act.id, (subs) => {
        setSubmissionsByActivity((prev) => ({
          ...prev,
          [act.id]: subs,
        }));
      })
    );
    teacherSubUnsubsRef.current = unsubs;

    return () => {
      teacherSubUnsubsRef.current.forEach((fn) => fn());
      teacherSubUnsubsRef.current = [];
    };
  }, [
    profile?.uid,
    profile?.role,
    activeCourse?.id,
    deletingCourseId,
    teacherActivityIdsKey,
  ]);

  const allSubmissions = useMemo(
    () => Object.values(submissionsByActivity).flat(),
    [submissionsByActivity]
  );

  const handleSignOut = async () => {
    if (!auth) return;
    await signOut(auth);
    setSelectedActivityId(null);
    setEditingSubmission(null);
    setTeacherSection('inicio');
  };

  const handleNewCoursePresetChange = (presetId: GradingScalePreset) => {
    const cfg = getPresetConfig(presetId);
    setNewCoursePreset(presetId);
    setNewCourseGradeType(cfg.gradeType);
    setNewCourseMin(String(cfg.minScore));
    setNewCourseMax(String(cfg.maxScore));
    setNewCoursePassing(String(cfg.passingGrade));
    setNewCoursePassingLiteral('C');
    setNewCourseAllowDecimals(cfg.allowDecimals);
    setCourseFormError('');
  };

  const clearNewCourseLogo = useCallback(() => {
    setNewCourseLogo((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (newCourseLogo) {
        URL.revokeObjectURL(newCourseLogo.previewUrl);
      }
    };
  }, [newCourseLogo]);

  const handleNewCourseLogoSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setCourseFormError('');
    setProcessingNewLogo(true);
    try {
      const compressed = await compressLogoFile(file, 400);
      setNewCourseLogo((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return compressed;
      });
    } catch (err) {
      setCourseFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el logo seleccionado.'
      );
    } finally {
      setProcessingNewLogo(false);
    }
  };

  const resetCreateCourseForm = () => {
    const cfg = getPresetConfig('0-20');
    setNewCourseName('');
    setNewCourseSection('');
    setNewCoursePreset('0-20');
    setNewCourseGradeType(cfg.gradeType);
    setNewCourseMin(String(cfg.minScore));
    setNewCourseMax(String(cfg.maxScore));
    setNewCoursePassing(String(cfg.passingGrade));
    setNewCoursePassingLiteral('C');
    setNewCourseAllowDecimals(cfg.allowDecimals);
    clearNewCourseLogo();
    setCourseFormError('');
  };

  const handleCreateCourseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setCourseFormError('');

    if (!newCourseName.trim()) {
      setCourseFormError('Ingresa el nombre del salón o grado.');
      return;
    }

    let finalGradeScale = newCoursePreset as string;
    let finalGradeType: GradeType = newCourseGradeType;
    let finalMin = 0;
    let finalMax = 20;
    let finalPassing = 10;
    let finalAllowDecimals = newCourseAllowDecimals;

    if (newCoursePreset === 'A-E') {
      finalGradeScale = 'A-E';
      finalGradeType = 'literal';
      finalMin = 1;
      finalMax = 5;
      finalPassing = literalToNumeric(newCoursePassingLiteral);
      finalAllowDecimals = false;
    } else {
      const parsedMin = Number(normalizeDecimalInput(newCourseMin.trim()));
      const parsedMax = Number(normalizeDecimalInput(newCourseMax.trim()));
      const parsedPassing = Number(
        normalizeDecimalInput(newCoursePassing.trim())
      );

      if (
        Number.isNaN(parsedMin) ||
        !Number.isFinite(parsedMin) ||
        parsedMin < 0 ||
        parsedMin > 1000
      ) {
        setCourseFormError('El puntaje mínimo debe estar entre 0 y 1000.');
        return;
      }
      if (
        Number.isNaN(parsedMax) ||
        !Number.isFinite(parsedMax) ||
        parsedMax <= 0 ||
        parsedMax > 1000 ||
        parsedMax <= parsedMin
      ) {
        setCourseFormError(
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
        setCourseFormError(
          `La nota aprobatoria debe estar entre ${parsedMin} y ${parsedMax}.`
        );
        return;
      }

      finalGradeType = 'numeric';
      finalMin = Math.round(parsedMin * 100) / 100;
      finalMax = Math.round(parsedMax * 100) / 100;
      finalPassing = Math.round(parsedPassing * 100) / 100;
      finalGradeScale =
        newCoursePreset === 'custom' ? 'custom' : newCoursePreset;
    }

    setCreatingCourse(true);
    try {
      const created = await createCourse({
        name: newCourseName.trim(),
        section: newCourseSection.trim(),
        institution:
          newCourseInstitution.trim() || profile.institution || '',
        logoUpload: newCourseLogo
          ? {
              blob: newCourseLogo.blob,
              contentType: newCourseLogo.contentType,
              ext: newCourseLogo.ext,
            }
          : null,
        gradeScale: finalGradeScale,
        gradeType: finalGradeType,
        minScore: finalMin,
        maxScore: finalMax,
        passingGrade: finalPassing,
        allowDecimals: finalAllowDecimals,
        teacherId: profile.uid,
        teacherName: profile.name,
      });
      setSelectedCourseId(created.id);
      setShowCreateCourseModal(false);
      resetCreateCourseForm();
      notify(
        'success',
        `Salón creado. Código para alumnos: ${created.joinCode}`
      );
    } catch (err) {
      setCourseFormError(
        err instanceof Error ? err.message : 'No se pudo crear el salón.'
      );
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleDeleteCourse = async (courseToDelete: Course) => {
    // 1. Cancelar listeners activos de este salón y limpiar el salón seleccionado
    unsubscribeTeacherCourseListeners();
    deletingCourseIdRef.current = courseToDelete.id;
    setDeletingCourseId(courseToDelete.id);

    setEditingSubmission(null);
    setSelectedActivityId(null);
    setMembers([]);
    setAttendanceDocs([]);
    setActivities([]);
    setSubmissionsByActivity({});

    const nextCourseId =
      teacherCourses.find((c) => c.id !== courseToDelete.id)?.id || null;
    if (selectedCourseId === courseToDelete.id) {
      setSelectedCourseId(nextCourseId);
    }
    setTeacherSection('inicio');

    try {
      await deleteCourseAndSubcollections(
        courseToDelete.id,
        courseToDelete.joinCode
      );
      setTeacherCourses((prev) =>
        prev.filter((c) => c.id !== courseToDelete.id)
      );
      notify(
        'success',
        `Salón "${courseToDelete.name}" eliminado definitivamente.`
      );
    } catch (err) {
      setSelectedCourseId((prev) => prev ?? courseToDelete.id);
      notify(
        'error',
        err instanceof Error
          ? `No se pudo eliminar el salón: ${err.message}`
          : 'No se pudo eliminar el salón.'
      );
      throw err;
    } finally {
      deletingCourseIdRef.current = null;
      setDeletingCourseId(null);
    }
  };

  const handleLeaveCourse = async (courseId: string) => {
    if (!profile) return;
    // 1. Desuscribir listener del documento courses/{courseId} y quitar de la vista activa
    leavingStudentCourseIdsRef.current.add(courseId);
    studentCourseUnsubsRef.current[courseId]?.();
    delete studentCourseUnsubsRef.current[courseId];

    setStudentCoursesMap((prev) => {
      const next = { ...prev };
      delete next[courseId];
      return next;
    });
    setDeletedStudentCourseIds((prev) => prev.filter((id) => id !== courseId));
    if (selectedStudentCourseId === courseId) {
      const remaining = enrolledCourseIds
        .filter((id) => id !== courseId && Boolean(studentCoursesMap[id]))
        .slice(0, 1)[0];
      setSelectedStudentCourseId(remaining || null);
    }

    try {
      await leaveCourseAsStudent(courseId, profile.uid);
      setEnrolledCourseIds((prev) => prev.filter((id) => id !== courseId));
      notify('info', 'Saliste del salón.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? `No pudiste salir del salón: ${err.message}`
          : 'No pudiste salir del salón.'
      );
      throw err;
    } finally {
      leavingStudentCourseIdsRef.current.delete(courseId);
    }
  };

  const handleRemoveDeletedCourse = async (courseId: string) => {
    if (!profile) return;
    studentCourseUnsubsRef.current[courseId]?.();
    delete studentCourseUnsubsRef.current[courseId];
    try {
      await deleteStudentEnrollment(profile.uid, courseId);
      setDeletedStudentCourseIds((prev) => prev.filter((id) => id !== courseId));
      setEnrolledCourseIds((prev) => prev.filter((id) => id !== courseId));
      notify('info', 'Salón quitado de tu lista.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? `No se pudo quitar de tu lista: ${err.message}`
          : 'No se pudo quitar de tu lista.'
      );
    }
  };

  // 1. Variables de entorno faltantes -> tarjeta clara de configuración pendiente
  if (!servicesConfigured) {
    return (
      <FirebaseConfigNotice
        missingFirebaseVars={missingFirebaseEnvVars}
        missingSupabaseVars={missingSupabaseEnvVars}
        firebaseInitError={firebaseInitError}
        supabaseInitError={supabaseInitError}
      />
    );
  }

  // 2. Cargando Auth / Perfil
  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2.5">
          <img
            src="/assets/aistudio/1797528112628_5fc1803a.png"
            alt="AulaCuaderno"
            className="w-12 h-12 rounded-2xl object-contain mx-auto"
          />
          <p className="text-sm font-medium text-[#131C2E]">
            Conectando con AulaCuaderno...
          </p>
        </div>
      </div>
    );
  }

  // 3. Sin sesión -> Pantalla de Login / Registro / Recuperación
  if (!profile) {
    return (
      <>
        {toasts.length > 0 && (
          <div
            className="fixed top-4 left-4 right-4 sm:left-auto sm:w-80 z-70 space-y-2 pointer-events-none"
            aria-live="polite"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`px-4 py-3 rounded-xl border text-xs font-medium shadow-md ${
                  t.type === 'success'
                    ? 'bg-emerald-900 text-white border-emerald-800'
                    : t.type === 'error'
                    ? 'bg-red-700 text-white border-red-800'
                    : 'bg-slate-900 text-white border-slate-800'
                }`}
              >
                {t.text}
              </div>
            ))}
          </div>
        )}
        <AuthScreen
          initialJoinCode={initialJoinCode}
          onAuthenticated={(p) => setProfile(p)}
          onNotify={notify}
          onOpenSupport={() => setShowSupportModal(true)}
        />
        <SupportModal
          isOpen={showSupportModal}
          onClose={() => setShowSupportModal(false)}
        />
      </>
    );
  }

  const pendingCorrectionsCount = allSubmissions.filter(
    (s) => s.status === 'submitted'
  ).length;

  const studentCourses = enrolledCourseIds
    .map((id) => studentCoursesMap[id])
    .filter((c): c is Course => Boolean(c));

  const editingActivity = editingSubmission
    ? activities.find((a) => a.id === editingSubmission.activityId) || null
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {toasts.length > 0 && (
        <div
          className="no-print fixed top-16 left-4 right-4 sm:left-auto sm:w-80 z-70 space-y-2 pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-4 py-3 rounded-xl border text-xs font-medium shadow-md ${
                t.type === 'success'
                  ? 'bg-emerald-900 text-white border-emerald-800'
                  : t.type === 'error'
                  ? 'bg-red-700 text-white border-red-800'
                  : 'bg-slate-900 text-white border-slate-800'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}

      <div className="min-h-screen flex flex-col">
        {/* Encabezado compacto 3 zonas */}
        <header className="no-print sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-[#131C2E] font-display font-bold text-base sm:text-lg tracking-tight whitespace-nowrap shrink-0">
            <img
              src="/assets/aistudio/1797528112628_5fc1803a.png"
              alt="Logo AulaCuaderno"
              className="w-8 h-8 rounded-lg object-contain"
            />
            <span>AulaCuaderno</span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
            {profile.role === 'teacher' && teacherCourses.length > 0 ? (
              <div className="flex items-center gap-2">
                <label htmlFor="header-course-select" className="sr-only">
                  Cambiar salón
                </label>
                <select
                  id="header-course-select"
                  value={activeCourse?.id || ''}
                  onChange={(e) => {
                    setSelectedCourseId(e.target.value);
                    setSelectedActivityId(null);
                  }}
                  className="py-1 px-2.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                >
                  {teacherCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.section ? ` — ${c.section}` : ''} ({c.joinCode})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowCreateCourseModal(true)}
                  className="px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer"
                >
                  + Nuevo salón
                </button>
              </div>
            ) : (
              <span>
                {profile.name} ·{' '}
                {profile.role === 'teacher' ? 'Docente' : 'Estudiante'}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </header>

        {profile.role === 'teacher' ? (
          !coursesLoaded ? (
            <main className="flex-1 flex items-center justify-center p-8 text-sm text-slate-600">
              Cargando tus salones...
            </main>
          ) : teacherCourses.length === 0 || !activeCourse ? (
            <main className="flex-1 flex flex-col items-center justify-center p-6 gap-6">
              <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
                  <School className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-display font-bold text-slate-900">
                    Aún no tienes salones creados
                  </h1>
                  <p className="text-sm text-slate-600">
                    Crea tu primer salón para generar un código de invitación,
                    pasar asistencia y recibir fotos de cuadernos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateCourseModal(true)}
                  className="w-full min-h-[46px] px-5 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Crear mi primer salón</span>
                </button>
              </section>

              <button
                type="button"
                onClick={() => setShowSupportModal(true)}
                className="no-print min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-indigo-700 hover:bg-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                <span>Apoyar proyecto</span>
              </button>
            </main>
          ) : (
            <div className="flex-1 flex">
              <aside className="no-print hidden lg:flex w-60 shrink-0 bg-white border-r border-slate-200 flex-col justify-between p-4">
                <nav className="space-y-1" aria-label="Navegación docente">
                  {TEACHER_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = teacherSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTeacherSection(item.id);
                          if (item.id !== 'actividades') {
                            setSelectedActivityId(null);
                          }
                        }}
                        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-50 text-indigo-800 font-semibold'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'actividades' &&
                          pendingCorrectionsCount > 0 && (
                            <span className="text-xs font-mono font-semibold text-amber-700 tabular-nums">
                              {pendingCorrectionsCount}
                            </span>
                          )}
                      </button>
                    );
                  })}
                </nav>

                <div className="pt-4 border-t border-slate-100 space-y-3 text-[11px] text-slate-500">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-700 truncate">
                      {profile.name}
                    </p>
                    <p className="truncate">{profile.email}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSupportModal(true)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-indigo-700 hover:bg-indigo-50/70 transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Heart className="w-3.5 h-3.5 shrink-0" />
                    <span>Apoyar proyecto</span>
                  </button>
                </div>
              </aside>

              <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-6xl w-full mx-auto space-y-4">
                {/* Selector móvil de salón si hay varios o botón crear */}
                <div className="no-print md:hidden flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl p-2.5">
                  <select
                    aria-label="Seleccionar salón"
                    value={activeCourse.id}
                    onChange={(e) => {
                      setSelectedCourseId(e.target.value);
                      setSelectedActivityId(null);
                    }}
                    className="flex-1 min-h-[38px] px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {teacherCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.joinCode})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowCreateCourseModal(true)}
                    className="min-h-[38px] px-3 text-xs font-semibold text-indigo-700 bg-indigo-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    + Salón
                  </button>
                </div>

                {/* Tarjetas de salones cuando el docente tiene más de 1 salón */}
                {teacherCourses.length > 1 && teacherSection === 'inicio' && (
                  <div className="no-print flex items-center gap-2.5 overflow-x-auto pb-1">
                    {teacherCourses.map((c) => {
                      const selected = c.id === activeCourse.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCourseId(c.id);
                            setSelectedActivityId(null);
                          }}
                          className={`min-w-[200px] max-w-[260px] shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-colors flex items-center gap-3 cursor-pointer ${
                            selected
                              ? 'bg-indigo-50/70 border-indigo-300 shadow-2xs'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <CourseLogo
                            src={c.institutionLogoUrl}
                            alt={c.institution || c.name}
                            className="w-10 h-10 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {c.name}
                              {c.section ? ` · ${c.section}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {c.institution || 'Salón'} ·{' '}
                              <span className="font-mono">{c.joinCode}</span>
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {teacherSection === 'inicio' && (
                  <TeacherDashboard
                    profile={profile}
                    course={activeCourse}
                    members={members}
                    attendanceDocs={attendanceDocs}
                    activities={activities}
                    submissions={allSubmissions}
                    onNavigate={(sec) => setTeacherSection(sec)}
                    onOpenCorrection={(sub) => setEditingSubmission(sub)}
                    onOpenNewActivity={() => {
                      setTeacherSection('actividades');
                      setSelectedActivityId(null);
                      setShowCreateActivityModal(true);
                    }}
                    onNotify={notify}
                  />
                )}

                {teacherSection === 'asistencia' && (
                  <AttendanceView
                    course={activeCourse}
                    members={members}
                    attendanceDocs={attendanceDocs}
                    onSaveDayRecords={(dateKey, records) =>
                      saveAttendanceDayRecords(activeCourse.id, dateKey, records)
                    }
                    onAddManualMember={(name, idCode) =>
                      addManualMember(activeCourse.id, name, idCode)
                    }
                    onNotify={notify}
                  />
                )}

                {teacherSection === 'actividades' && (
                  <ActivitiesView
                    course={activeCourse}
                    activities={activities}
                    members={members}
                    submissions={allSubmissions}
                    selectedActivityId={selectedActivityId}
                    onSelectActivity={setSelectedActivityId}
                    onSaveActivity={async (act) => {
                      await saveCourseActivity(activeCourse.id, act);
                      notify('success', `Actividad "${act.title}" guardada.`);
                    }}
                    onOpenCorrection={(sub) => setEditingSubmission(sub)}
                    showCreateModal={showCreateActivityModal}
                    onSetShowCreateModal={setShowCreateActivityModal}
                  />
                )}

                {teacherSection === 'notas' && (
                  <GradebookView
                    profile={profile}
                    course={activeCourse}
                    members={members}
                    activities={activities}
                    submissions={allSubmissions}
                    attendanceDocs={attendanceDocs}
                    onOpenCorrection={(sub) => setEditingSubmission(sub)}
                    onNotify={notify}
                  />
                )}

                {teacherSection === 'ajustes' && (
                  <SettingsView
                    profile={profile}
                    course={activeCourse}
                    members={members}
                    onUpdateCourse={(updates) =>
                      updateCourseSettings(
                        activeCourse.id,
                        updates,
                        activeCourse.joinCode
                      )
                    }
                    onAddManualMember={(name, idCode) =>
                      addManualMember(activeCourse.id, name, idCode)
                    }
                    onToggleMemberActive={(memberId, active) =>
                      toggleMemberActive(activeCourse.id, memberId, active)
                    }
                    onOpenNewCourseModal={() => setShowCreateCourseModal(true)}
                    onDeleteCourse={handleDeleteCourse}
                    onNotify={notify}
                  />
                )}

                <div className="no-print lg:hidden pt-4 border-t border-slate-200/70 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowSupportModal(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-indigo-700 hover:bg-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>Apoyar proyecto</span>
                  </button>
                </div>
              </main>

              <nav
                className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-16 pb-safe"
                aria-label="Navegación móvil docente"
              >
                {TEACHER_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = teacherSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTeacherSection(item.id);
                        if (item.id !== 'actividades') {
                          setSelectedActivityId(null);
                        }
                      }}
                      className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                        active
                          ? 'text-indigo-700 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="truncate max-w-full px-1">
                        {item.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>
          )
        ) : (
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto">
            <StudentPortalView
              profile={profile}
              courses={studentCourses}
              deletedCourseIds={deletedStudentCourseIds}
              selectedCourseId={selectedStudentCourseId}
              onSelectCourse={(cid) => setSelectedStudentCourseId(cid)}
              onLeaveCourse={handleLeaveCourse}
              onRemoveDeletedCourse={handleRemoveDeletedCourse}
              initialJoinCode={initialJoinCode}
              onNotify={notify}
            />

            <footer className="no-print mt-8 pt-4 border-t border-slate-200/70 flex justify-center">
              <button
                type="button"
                onClick={() => setShowSupportModal(true)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-indigo-700 hover:bg-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                <span>Apoyar proyecto</span>
              </button>
            </footer>
          </main>
        )}
      </div>

      {/* Modal Crear Salón */}
      {showCreateCourseModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-course-title"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2
                id="create-course-title"
                className="text-lg font-display font-bold text-slate-900"
              >
                Crear nuevo salón
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowCreateCourseModal(false);
                  resetCreateCourseForm();
                }}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleCreateCourseSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="new-course-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Grado o materia del salón *
                </label>
                <input
                  id="new-course-name"
                  type="text"
                  value={newCourseName}
                  onChange={(e) => setNewCourseName(e.target.value)}
                  placeholder="Ej. 5.º Grado"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-course-section"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Sección (opcional)
                  </label>
                  <input
                    id="new-course-section"
                    type="text"
                    value={newCourseSection}
                    onChange={(e) => setNewCourseSection(e.target.value)}
                    placeholder="Ej. Sección A"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-course-inst"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Institución
                  </label>
                  <input
                    id="new-course-inst"
                    type="text"
                    value={newCourseInstitution}
                    onChange={(e) => setNewCourseInstitution(e.target.value)}
                    placeholder="Nombre del colegio"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="new-course-scale"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Escala de calificación
                    </label>
                    <select
                      id="new-course-scale"
                      value={newCoursePreset}
                      onChange={(e) =>
                        handleNewCoursePresetChange(
                          e.target.value as GradingScalePreset
                        )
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

                  {newCoursePreset === 'A-E' ? (
                    <div>
                      <label
                        htmlFor="new-course-passing-literal"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Literal mínimo aprobatorio
                      </label>
                      <select
                        id="new-course-passing-literal"
                        value={newCoursePassingLiteral}
                        onChange={(e) =>
                          setNewCoursePassingLiteral(
                            e.target.value as LiteralGrade
                          )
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
                        htmlFor="new-course-passing"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Nota aprobatoria
                      </label>
                      <input
                        id="new-course-passing"
                        type="text"
                        inputMode="decimal"
                        value={newCoursePassing}
                        onChange={(e) =>
                          setNewCoursePassing(
                            normalizeDecimalInput(e.target.value)
                          )
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  )}
                </div>

                {newCoursePreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="new-course-min"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Puntaje mínimo
                      </label>
                      <input
                        id="new-course-min"
                        type="text"
                        inputMode="decimal"
                        value={newCourseMin}
                        onChange={(e) =>
                          setNewCourseMin(normalizeDecimalInput(e.target.value))
                        }
                        className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="new-course-max"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Puntaje máximo
                      </label>
                      <input
                        id="new-course-max"
                        type="text"
                        inputMode="decimal"
                        value={newCourseMax}
                        onChange={(e) =>
                          setNewCourseMax(normalizeDecimalInput(e.target.value))
                        }
                        className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                {newCoursePreset === 'A-E' ? (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Escala literal de primaria: A=5, B=4, C=3, D=2, E=1 para el
                    cálculo automático de promedios.
                  </p>
                ) : (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={newCourseAllowDecimals}
                      onChange={(e) =>
                        setNewCourseAllowDecimals(e.target.checked)
                      }
                      className="w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                    />
                    <span>Permitir notas con decimales (ej. 3.5 o 17.5)</span>
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Logo de la institución / universidad (opcional)
                </label>
                <input
                  ref={newLogoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleNewCourseLogoSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="flex items-center gap-3">
                  {newCourseLogo && (
                    <img
                      src={newCourseLogo.previewUrl}
                      alt="Vista previa del logo"
                      className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={processingNewLogo || creatingCourse}
                      onClick={() => newLogoInputRef.current?.click()}
                      className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-indigo-700" />
                      <span>
                        {processingNewLogo
                          ? 'Optimizando...'
                          : newCourseLogo
                          ? 'Cambiar logo'
                          : 'Subir logo'}
                      </span>
                    </button>
                    {newCourseLogo && (
                      <button
                        type="button"
                        onClick={clearNewCourseLogo}
                        className="min-h-[40px] px-2.5 py-1.5 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-medium rounded-xl inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Quitar</span>
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  PNG, JPG o WebP · Se redimensiona a máx. 400×400 px.
                </p>
              </div>

              {courseFormError && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {courseFormError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateCourseModal(false);
                    resetCreateCourseForm();
                  }}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingCourse || processingNewLogo}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-xl cursor-pointer"
                >
                  {creatingCourse ? 'Creando...' : 'Crear salón'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Editor Visual de Corrección */}
      {activeCourse && editingSubmission && editingActivity && (
        <NotebookCorrectionEditor
          course={activeCourse}
          submission={editingSubmission}
          activity={editingActivity}
          onPublished={() => setEditingSubmission(null)}
          onClose={() => setEditingSubmission(null)}
          onNotify={notify}
        />
      )}

      {/* Modal opcional de agradecimiento y sugerencias */}
      <SupportModal
        isOpen={showSupportModal}
        onClose={() => setShowSupportModal(false)}
      />
    </div>
  );
}
