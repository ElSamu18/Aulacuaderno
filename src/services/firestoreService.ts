import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  removeCourseFilesInSupabase,
  uploadCourseLogo,
} from './supabaseStorageService';
import type {
  Activity,
  AttendanceDoc,
  AttendanceEntry,
  Course,
  CourseMember,
  GradeType,
  GradingScale,
  Submission,
  UserProfile,
} from '../types';
import {
  chunkItemsForBatch,
  generateJoinCode,
  MAX_FIRESTORE_BATCH_OPS,
} from '../utils/gradingUtils';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const message = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: message,
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw error instanceof Error ? error : new Error(message);
}

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore no está inicializado.');
  }
  return db;
}

// --- Perfiles de usuario ---

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const database = requireDb();
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(database, 'users', uid));
    if (!snap.exists()) return null;
    return { uid: snap.id, ...(snap.data() as Omit<UserProfile, 'uid'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(profile: UserProfile): Promise<void> {
  const database = requireDb();
  const path = `users/${profile.uid}`;
  try {
    const payload: Record<string, unknown> = {
      name: profile.name,
      email: profile.email,
      role: profile.role,
      createdAt: profile.createdAt,
    };
    if (profile.institution) {
      payload.institution = profile.institution;
    }
    await setDoc(doc(database, 'users', profile.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Salones / Cursos (Docente y Estudiante) ---

export function subscribeTeacherCourses(
  teacherId: string,
  onData: (courses: Course[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  const path = 'courses';
  const q = query(
    collection(database, path),
    where('teacherId', '==', teacherId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Course[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Course, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export interface CourseLogoUploadInput {
  blob: Blob;
  contentType: 'image/webp' | 'image/png' | 'image/jpeg';
  ext: 'webp' | 'png' | 'jpg';
}

export async function createCourse(input: {
  name: string;
  section: string;
  institution: string;
  institutionLogoUrl?: string;
  logoUpload?: CourseLogoUploadInput | null;
  gradeScale: GradingScale;
  gradeType?: GradeType;
  minScore?: number;
  maxScore?: number;
  passingGrade: number;
  allowDecimals?: boolean;
  teacherId: string;
  teacherName: string;
}): Promise<Course> {
  const database = requireDb();
  const courseRef = doc(collection(database, 'courses'));
  const joinCode = generateJoinCode(6);
  const createdAt = new Date().toISOString();

  let uploadedLogoUrl = input.institutionLogoUrl?.trim() || undefined;
  if (input.logoUpload) {
    uploadedLogoUrl = await uploadCourseLogo(
      courseRef.id,
      input.logoUpload.blob,
      input.logoUpload.contentType,
      input.logoUpload.ext
    );
  }

  const courseData: Omit<Course, 'id'> = {
    name: input.name.trim(),
    section: input.section.trim(),
    institution: input.institution.trim(),
    joinCode,
    gradeScale: input.gradeScale,
    passingGrade: input.passingGrade,
    teacherId: input.teacherId,
    teacherName: input.teacherName.trim(),
    createdAt,
  };

  if (uploadedLogoUrl) {
    courseData.institutionLogoUrl = uploadedLogoUrl;
  }
  if (input.gradeType !== undefined) {
    courseData.gradeType = input.gradeType;
  }
  if (input.minScore !== undefined) {
    courseData.minScore = input.minScore;
  }
  if (input.maxScore !== undefined) {
    courseData.maxScore = input.maxScore;
  }
  if (input.allowDecimals !== undefined) {
    courseData.allowDecimals = input.allowDecimals;
  }

  try {
    const batch = writeBatch(database);
    batch.set(courseRef, courseData);
    batch.set(doc(database, 'courseCodes', joinCode), {
      courseId: courseRef.id,
      teacherId: input.teacherId,
      name: courseData.name,
      section: courseData.section,
      institution: courseData.institution,
      createdAt,
    });
    await batch.commit();
    return { id: courseRef.id, ...courseData };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `courses/${courseRef.id}`);
  }
}

export async function updateCourseSettings(
  courseId: string,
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
  > & { institutionLogoUrl?: string | null },
  joinCode?: string
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}`;
  try {
    const batch = writeBatch(database);
    const firestoreUpdates: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(updates)) {
      if (key === 'institutionLogoUrl') {
        if (val === null) {
          firestoreUpdates.institutionLogoUrl = deleteField();
        } else if (typeof val === 'string' && val.trim()) {
          firestoreUpdates.institutionLogoUrl = val.trim();
        }
      } else if (val !== undefined) {
        firestoreUpdates[key] = val;
      }
    }

    batch.update(doc(database, 'courses', courseId), firestoreUpdates);
    if (joinCode && (updates.name || updates.section || updates.institution)) {
      const codeUpdates: Record<string, string> = {};
      if (updates.name !== undefined) codeUpdates.name = updates.name;
      if (updates.section !== undefined) codeUpdates.section = updates.section;
      if (updates.institution !== undefined) {
        codeUpdates.institution = updates.institution;
      }
      batch.update(doc(database, 'courseCodes', joinCode), codeUpdates);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function deleteDocRefsInBatches(refs: DocumentReference[]): Promise<void> {
  const database = requireDb();
  const chunks = chunkItemsForBatch(refs, MAX_FIRESTORE_BATCH_OPS);
  for (const chunk of chunks) {
    const batch = writeBatch(database);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

/**
 * Elimina un salón completo respetando firestore.rules:
 * 1. Subcolecciones en lotes <= 450 mientras courses/{courseId} sigue existiendo:
 *    submissions -> activities -> attendance -> members
 * 2. courseCodes/{joinCode} si existe
 * 3. courses/{courseId}
 * 4. Limpieza secundaria no bloqueante en Supabase Storage bajo courses/{courseId}/
 * No intenta borrar users/{studentUid}/enrollments/{courseId}.
 */
export async function deleteCourseAndSubcollections(
  courseId: string,
  joinCode?: string
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}`;

  try {
    const activitiesSnap = await getDocs(
      collection(database, 'courses', courseId, 'activities')
    );

    const submissionRefs: DocumentReference[] = [];
    for (const actDoc of activitiesSnap.docs) {
      const subsSnap = await getDocs(
        collection(
          database,
          'courses',
          courseId,
          'activities',
          actDoc.id,
          'submissions'
        )
      );
      for (const subDoc of subsSnap.docs) {
        submissionRefs.push(subDoc.ref);
      }
    }

    const activityRefs = activitiesSnap.docs.map((d) => d.ref);

    const attendanceSnap = await getDocs(
      collection(database, 'courses', courseId, 'attendance')
    );
    const attendanceRefs = attendanceSnap.docs.map((d) => d.ref);

    const membersSnap = await getDocs(
      collection(database, 'courses', courseId, 'members')
    );
    const memberRefs = membersSnap.docs.map((d) => d.ref);

    await deleteDocRefsInBatches(submissionRefs);
    await deleteDocRefsInBatches(activityRefs);
    await deleteDocRefsInBatches(attendanceRefs);
    await deleteDocRefsInBatches(memberRefs);

    const normalizedCode = (joinCode || '').trim().toUpperCase();
    if (normalizedCode) {
      const codeRef = doc(database, 'courseCodes', normalizedCode);
      const codeSnap = await getDoc(codeRef);
      if (codeSnap.exists()) {
        await deleteDoc(codeRef);
      }
    }

    await deleteDoc(doc(database, 'courses', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  try {
    await removeCourseFilesInSupabase(courseId);
  } catch (storageErr) {
    console.warn('No se pudieron limpiar archivos de Storage del salón:', storageErr);
  }
}

/**
 * Permite a un estudiante salirse de un salón borrando únicamente:
 * - courses/{courseId}/members/{studentUid}
 * - users/{studentUid}/enrollments/{courseId}
 * Conserva las entregas (submissions) en el historial del docente.
 */
export async function leaveCourseAsStudent(
  courseId: string,
  studentUid: string
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}/members/${studentUid}`;
  try {
    const batch = writeBatch(database);
    batch.delete(doc(database, 'courses', courseId, 'members', studentUid));
    batch.delete(doc(database, 'users', studentUid, 'enrollments', courseId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Elimina únicamente la inscripción local del estudiante (por ejemplo, cuando el salón fue borrado por el docente).
 */
export async function deleteStudentEnrollment(
  studentUid: string,
  courseId: string
): Promise<void> {
  const database = requireDb();
  const path = `users/${studentUid}/enrollments/${courseId}`;
  try {
    await deleteDoc(doc(database, 'users', studentUid, 'enrollments', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Permite a un estudiante unirse a un salón usando su código de 6 caracteres.
 */
export async function joinCourseByCode(
  studentUid: string,
  studentName: string,
  rawCode: string
): Promise<{ courseId: string; courseName: string }> {
  const database = requireDb();
  const code = rawCode.trim().toUpperCase();
  if (!code || code.length < 4) {
    throw new Error('Ingresa un código de salón válido.');
  }

  const codePath = `courseCodes/${code}`;
  let codeSnap;
  try {
    codeSnap = await getDoc(doc(database, 'courseCodes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, codePath);
  }

  if (!codeSnap.exists()) {
    throw new Error(`No existe ningún salón con el código "${code}".`);
  }

  const codeData = codeSnap.data() as {
    courseId: string;
    name: string;
    section?: string;
  };
  const courseId = codeData.courseId;
  const joinedAt = new Date().toISOString();

  try {
    const batch = writeBatch(database);
    batch.set(
      doc(database, 'courses', courseId, 'members', studentUid),
      {
        name: studentName.trim(),
        studentUid,
        active: true,
        joinedAt,
      },
      { merge: true }
    );
    batch.set(doc(database, 'users', studentUid, 'enrollments', courseId), {
      courseId,
      joinedAt,
    });
    await batch.commit();
    return {
      courseId,
      courseName: codeData.section
        ? `${codeData.name} — ${codeData.section}`
        : codeData.name,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `courses/${courseId}/members/${studentUid}`
    );
  }
}

export function subscribeStudentEnrollments(
  studentUid: string,
  onData: (courseIds: string[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  const q = query(
    collection(database, 'users', studentUid, 'enrollments'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.id));
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export function subscribeCourseDoc(
  courseId: string,
  onData: (course: Course | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  return onSnapshot(
    doc(database, 'courses', courseId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<Course, 'id'>) });
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

// --- Miembros del Salón (Estudiantes con cuenta + manuales) ---

export function subscribeCourseMembers(
  courseId: string,
  onData: (members: CourseMember[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  const q = query(
    collection(database, 'courses', courseId, 'members'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CourseMember[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CourseMember, 'id'>),
      }));
      list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
      onData(list);
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export async function addManualMember(
  courseId: string,
  name: string,
  studentIdCode?: string
): Promise<void> {
  const database = requireDb();
  const memberRef = doc(collection(database, 'courses', courseId, 'members'));
  const path = `courses/${courseId}/members/${memberRef.id}`;
  try {
    const payload: Record<string, unknown> = {
      name: name.trim(),
      active: true,
      joinedAt: new Date().toISOString(),
    };
    if (studentIdCode?.trim()) {
      payload.studentIdCode = studentIdCode.trim();
    }
    await setDoc(memberRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleMemberActive(
  courseId: string,
  memberId: string,
  active: boolean
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}/members/${memberId}`;
  try {
    await updateDoc(doc(database, 'courses', courseId, 'members', memberId), {
      active,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Asistencia ---

export function subscribeCourseAttendance(
  courseId: string,
  onData: (docs: AttendanceDoc[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  const q = query(
    collection(database, 'courses', courseId, 'attendance'),
    limit(120)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AttendanceDoc[] = snapshot.docs.map((d) => {
        const data = d.data() as {
          records?: Record<string, AttendanceEntry>;
          updatedAt?: string;
        };
        return {
          date: d.id,
          records: data.records || {},
          updatedAt: data.updatedAt || '',
        };
      });
      list.sort((a, b) => b.date.localeCompare(a.date));
      onData(list);
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export async function saveAttendanceDayRecords(
  courseId: string,
  dateKey: string,
  records: Record<string, AttendanceEntry>
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}/attendance/${dateKey}`;
  try {
    await setDoc(
      doc(database, 'courses', courseId, 'attendance', dateKey),
      {
        records,
        updatedAt: new Date().toISOString(),
        serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Actividades ---

export function subscribeCourseActivities(
  courseId: string,
  onData: (activities: Activity[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  const q = query(
    collection(database, 'courses', courseId, 'activities'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Activity[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Activity, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export async function saveCourseActivity(
  courseId: string,
  activity: Omit<Activity, 'id'> & { id?: string }
): Promise<string> {
  const database = requireDb();
  const actRef = activity.id
    ? doc(database, 'courses', courseId, 'activities', activity.id)
    : doc(collection(database, 'courses', courseId, 'activities'));
  const path = `courses/${courseId}/activities/${actRef.id}`;
  try {
    const payload: Record<string, unknown> = {
      title: activity.title,
      subject: activity.subject,
      description: activity.description,
      dueDate: activity.dueDate,
      maxScore: activity.maxScore,
      status: activity.status,
      createdAt: activity.createdAt,
    };

    if (
      typeof activity.weightPercent === 'number' &&
      !Number.isNaN(activity.weightPercent)
    ) {
      payload.weightPercent = activity.weightPercent;
    } else if (activity.id) {
      payload.weightPercent = deleteField();
    }

    await setDoc(actRef, payload, { merge: true });
    return actRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Entregas (Submissions) ---

export function subscribeActivitySubmissions(
  courseId: string,
  activityId: string,
  onData: (submissions: Submission[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  const q = query(
    collection(
      database,
      'courses',
      courseId,
      'activities',
      activityId,
      'submissions'
    ),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Submission[] = snapshot.docs.map((d) => ({
        id: d.id,
        activityId,
        ...(d.data() as Omit<Submission, 'id' | 'activityId'>),
      }));
      onData(list);
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export function subscribeStudentSubmissionDoc(
  courseId: string,
  activityId: string,
  studentUid: string,
  onData: (submission: Submission | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const database = requireDb();
  return onSnapshot(
    doc(
      database,
      'courses',
      courseId,
      'activities',
      activityId,
      'submissions',
      studentUid
    ),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({
        id: snap.id,
        activityId,
        ...(snap.data() as Omit<Submission, 'id' | 'activityId'>),
      });
    },
    (err) => {
      console.error('Firestore Error:', err);
      onError?.(err);
    }
  );
}

export async function saveStudentSubmission(
  courseId: string,
  activityId: string,
  submission: Omit<Submission, 'id' | 'activityId'>
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}/activities/${activityId}/submissions/${submission.studentUid}`;
  try {
    await setDoc(
      doc(
        database,
        'courses',
        courseId,
        'activities',
        activityId,
        'submissions',
        submission.studentUid
      ),
      {
        studentUid: submission.studentUid,
        memberName: submission.memberName,
        comment: submission.comment,
        submittedAt: submission.submittedAt,
        status: submission.status,
        originalImageUrls: submission.originalImageUrls,
        correctedImageUrls: submission.correctedImageUrls,
        originalBytes: submission.originalBytes ?? 0,
        compressedBytes: submission.compressedBytes ?? 0,
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function publishSubmissionGrade(
  courseId: string,
  activityId: string,
  studentUid: string,
  payload: {
    correctedImageUrls: string[];
    grade: number;
    gradeLabel?: string;
    teacherFeedback: string;
    gradedAt: string;
  }
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}/activities/${activityId}/submissions/${studentUid}`;
  try {
    const cleanLabel = payload.gradeLabel?.trim();
    await updateDoc(
      doc(
        database,
        'courses',
        courseId,
        'activities',
        activityId,
        'submissions',
        studentUid
      ),
      {
        status: 'graded',
        correctedImageUrls: payload.correctedImageUrls,
        grade: payload.grade,
        gradeLabel: cleanLabel ? cleanLabel : deleteField(),
        teacherFeedback: payload.teacherFeedback,
        gradedAt: payload.gradedAt,
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSubmissionDoc(
  courseId: string,
  activityId: string,
  studentUid: string
): Promise<void> {
  const database = requireDb();
  const path = `courses/${courseId}/activities/${activityId}/submissions/${studentUid}`;
  try {
    await deleteDoc(
      doc(
        database,
        'courses',
        courseId,
        'activities',
        activityId,
        'submissions',
        studentUid
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
