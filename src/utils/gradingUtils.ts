import type {
  Activity,
  AttendanceDoc,
  Course,
  CourseMember,
  GradeType,
  GradingScale,
  GradingScalePreset,
  LiteralGrade,
  Submission,
} from '../types';

export interface GradeScalePresetConfig {
  id: GradingScalePreset;
  label: string;
  gradeScale: string;
  gradeType: GradeType;
  minScore: number;
  maxScore: number;
  passingGrade: number;
  allowDecimals: boolean;
}

export const GRADE_SCALE_PRESETS: ReadonlyArray<GradeScalePresetConfig> = [
  {
    id: '0-20',
    label: '0 – 20 (Estándar)',
    gradeScale: '0-20',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 20,
    passingGrade: 10,
    allowDecimals: false,
  },
  {
    id: '1-5',
    label: '1 – 5 (Con decimales)',
    gradeScale: '1-5',
    gradeType: 'numeric',
    minScore: 1,
    maxScore: 5,
    passingGrade: 3,
    allowDecimals: true,
  },
  {
    id: '0-10',
    label: '0 – 10',
    gradeScale: '0-10',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 10,
    passingGrade: 5,
    allowDecimals: false,
  },
  {
    id: '0-100',
    label: '0 – 100',
    gradeScale: '0-100',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 100,
    passingGrade: 60,
    allowDecimals: false,
  },
  {
    id: 'A-E',
    label: 'Literales A – E (Primaria)',
    gradeScale: 'A-E',
    gradeType: 'literal',
    minScore: 1,
    maxScore: 5,
    passingGrade: 3,
    allowDecimals: false,
  },
  {
    id: 'custom',
    label: 'Personalizada',
    gradeScale: 'custom',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 20,
    passingGrade: 10,
    allowDecimals: true,
  },
];

export const LITERAL_GRADES: ReadonlyArray<{
  label: LiteralGrade;
  value: number;
  description: string;
}> = [
  { label: 'A', value: 5, description: 'Excelente' },
  { label: 'B', value: 4, description: 'Muy bien' },
  { label: 'C', value: 3, description: 'Aprobado' },
  { label: 'D', value: 2, description: 'En proceso' },
  { label: 'E', value: 1, description: 'Requiere apoyo' },
];

export function literalToNumeric(label: string): number {
  const upper = label.trim().toUpperCase();
  const found = LITERAL_GRADES.find((g) => g.label === upper);
  return found ? found.value : 1;
}

export function numericToLiteral(score: number): LiteralGrade {
  const rounded = Math.min(5, Math.max(1, Math.round(score)));
  const found = LITERAL_GRADES.find((g) => g.value === rounded);
  return found ? found.label : 'E';
}

export interface ResolvedCourseGrading {
  presetId: GradingScalePreset;
  gradeScale: string;
  gradeType: GradeType;
  minScore: number;
  maxScore: number;
  passingGrade: number;
  allowDecimals: boolean;
}

export type CourseGradingLike =
  | Pick<
      Course,
      | 'gradeScale'
      | 'gradeType'
      | 'minScore'
      | 'maxScore'
      | 'passingGrade'
      | 'allowDecimals'
    >
  | GradingScale;

export function getPresetConfig(presetId: GradingScalePreset): GradeScalePresetConfig {
  return (
    GRADE_SCALE_PRESETS.find((p) => p.id === presetId) ||
    GRADE_SCALE_PRESETS[0]
  );
}

export function detectCoursePresetId(
  course: Pick<Course, 'gradeScale' | 'gradeType' | 'minScore' | 'maxScore'>
): GradingScalePreset {
  if (course.gradeType === 'literal' || course.gradeScale === 'A-E') {
    return 'A-E';
  }
  if (course.gradeScale === '1-5') return '1-5';
  if (course.gradeScale === '0-10') return '0-10';
  if (course.gradeScale === '0-100') return '0-100';
  if (course.gradeScale === '0-20') return '0-20';
  return 'custom';
}

export function resolveCourseGrading(
  courseOrScale: CourseGradingLike
): ResolvedCourseGrading {
  if (typeof courseOrScale === 'string') {
    const preset = GRADE_SCALE_PRESETS.find(
      (p) => p.gradeScale === courseOrScale || p.id === courseOrScale
    );
    if (preset) {
      return {
        presetId: preset.id,
        gradeScale: preset.gradeScale,
        gradeType: preset.gradeType,
        minScore: preset.minScore,
        maxScore: preset.maxScore,
        passingGrade: preset.passingGrade,
        allowDecimals:
          preset.id === '0-20' || preset.id === '0-10' || preset.id === '0-100'
            ? true
            : preset.allowDecimals,
      };
    }
    return {
      presetId: 'custom',
      gradeScale: courseOrScale || '0-20',
      gradeType: 'numeric',
      minScore: 0,
      maxScore: 20,
      passingGrade: 10,
      allowDecimals: true,
    };
  }

  const presetId = detectCoursePresetId(courseOrScale);
  const preset = getPresetConfig(presetId);

  const gradeType: GradeType =
    courseOrScale.gradeType === 'literal' || presetId === 'A-E'
      ? 'literal'
      : 'numeric';

  const minScore =
    typeof courseOrScale.minScore === 'number'
      ? courseOrScale.minScore
      : preset.minScore;

  const maxScore =
    typeof courseOrScale.maxScore === 'number' && courseOrScale.maxScore > 0
      ? courseOrScale.maxScore
      : preset.maxScore;

  const passingGrade =
    typeof courseOrScale.passingGrade === 'number'
      ? courseOrScale.passingGrade
      : preset.passingGrade;

  // Salones antiguos sin campo allowDecimals siguen admitiendo decimales por compatibilidad
  const allowDecimals =
    gradeType === 'literal'
      ? false
      : typeof courseOrScale.allowDecimals === 'boolean'
      ? courseOrScale.allowDecimals
      : true;

  return {
    presetId,
    gradeScale: courseOrScale.gradeScale || preset.gradeScale,
    gradeType,
    minScore,
    maxScore,
    passingGrade,
    allowDecimals,
  };
}

export function getScaleMax(courseOrScale: CourseGradingLike): number {
  return resolveCourseGrading(courseOrScale).maxScore;
}

export function getDefaultPassingGrade(
  scaleOrPreset: GradingScalePreset | string
): number {
  return resolveCourseGrading(scaleOrPreset).passingGrade;
}

export function formatCourseScaleLabel(courseOrScale: CourseGradingLike): string {
  const resolved = resolveCourseGrading(courseOrScale);
  if (resolved.gradeType === 'literal') {
    return 'Literales A–E';
  }
  return `${resolved.minScore} – ${resolved.maxScore}`;
}

export function formatPassingGradeDisplay(courseOrScale: CourseGradingLike): string {
  const resolved = resolveCourseGrading(courseOrScale);
  if (resolved.gradeType === 'literal') {
    return numericToLiteral(resolved.passingGrade);
  }
  return String(resolved.passingGrade);
}

export function formatSubmissionGrade(
  submission: Pick<Submission, 'grade' | 'gradeLabel'>,
  activityMaxScore: number,
  courseOrScale: CourseGradingLike
): string {
  const resolved = resolveCourseGrading(courseOrScale);
  if (resolved.gradeType === 'literal') {
    if (submission.gradeLabel) return submission.gradeLabel;
    if (typeof submission.grade === 'number') {
      return numericToLiteral(submission.grade);
    }
    return '—';
  }
  if (typeof submission.grade !== 'number') return '—';
  return `${submission.grade} / ${activityMaxScore}`;
}

export function formatAverageDisplay(
  avg: number | null,
  courseOrScale: CourseGradingLike
): string {
  if (avg === null) return '—';
  const resolved = resolveCourseGrading(courseOrScale);
  if (resolved.gradeType === 'literal') {
    return numericToLiteral(avg);
  }
  return `${avg} / ${resolved.maxScore}`;
}

export function isSubmissionPassing(
  submission: Pick<Submission, 'grade' | 'gradeLabel'>,
  activityMaxScore: number,
  courseOrScale: CourseGradingLike
): boolean {
  const resolved = resolveCourseGrading(courseOrScale);
  if (resolved.gradeType === 'literal') {
    const val =
      typeof submission.grade === 'number'
        ? submission.grade
        : submission.gradeLabel
        ? literalToNumeric(submission.gradeLabel)
        : 0;
    return val >= resolved.passingGrade;
  }
  if (typeof submission.grade !== 'number') return false;
  return (
    normalizeScoreToScale(submission.grade, activityMaxScore, resolved.maxScore) >=
    resolved.passingGrade
  );
}

export function isAveragePassing(
  avg: number | null,
  courseOrScale: CourseGradingLike
): boolean {
  if (avg === null) return false;
  const resolved = resolveCourseGrading(courseOrScale);
  return avg >= resolved.passingGrade;
}

const JOIN_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Genera un código de salón corto (6 caracteres alfanuméricos sin caracteres ambiguos).
 */
export function generateJoinCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * JOIN_CODE_CHARS.length);
    code += JOIN_CODE_CHARS[idx];
  }
  return code;
}

export function normalizeDecimalInput(rawValue: string): string {
  return rawValue.replace(/,/g, '.');
}

export function validateScoreInput(
  rawValue: string,
  maxScore: number,
  options?: { allowDecimals?: boolean }
): { valid: boolean; value?: number; error?: string } {
  const trimmed = normalizeDecimalInput(rawValue.trim());
  if (trimmed === '') {
    return { valid: false, error: 'Ingresa una calificación numérica.' };
  }
  const num = Number(trimmed);
  if (Number.isNaN(num) || !Number.isFinite(num)) {
    return { valid: false, error: 'La calificación debe ser un número válido.' };
  }
  if (num < 0 || num > maxScore) {
    return {
      valid: false,
      error: `La nota debe estar entre 0 y ${maxScore}.`,
    };
  }
  const rounded = Math.round(num * 100) / 100;
  if (options?.allowDecimals === false && !Number.isInteger(rounded)) {
    return {
      valid: false,
      error: 'Esta escala admite únicamente notas enteras (sin decimales).',
    };
  }
  return { valid: true, value: rounded };
}

export function normalizeScoreToScale(
  score: number,
  activityMaxScore: number,
  courseOrScale: CourseGradingLike | number
): number {
  const targetMax =
    typeof courseOrScale === 'number'
      ? courseOrScale
      : getScaleMax(courseOrScale);
  if (activityMaxScore <= 0) return 0;
  return (score / activityMaxScore) * targetMax;
}

export function calculateStudentAverage(
  member: Pick<CourseMember, 'id' | 'studentUid'>,
  activities: Activity[],
  submissions: Submission[],
  courseOrScale: CourseGradingLike
): number | null {
  const activityMap = new Map(activities.map((a) => [a.id, a]));
  const matchId = member.studentUid || member.id;
  const graded = submissions.filter(
    (s) =>
      (s.studentUid === matchId || s.id === member.id) &&
      s.status === 'graded' &&
      (typeof s.grade === 'number' || Boolean(s.gradeLabel)) &&
      activityMap.has(s.activityId)
  );

  if (graded.length === 0) return null;

  const targetMax = getScaleMax(courseOrScale);
  const totalNormalized = graded.reduce((acc, sub) => {
    const act = activityMap.get(sub.activityId)!;
    const rawGrade =
      typeof sub.grade === 'number'
        ? sub.grade
        : sub.gradeLabel
        ? literalToNumeric(sub.gradeLabel)
        : 0;
    return acc + normalizeScoreToScale(rawGrade, act.maxScore, targetMax);
  }, 0);

  return Math.round((totalNormalized / graded.length) * 10) / 10;
}

export function calculateCourseAverage(
  members: CourseMember[],
  activities: Activity[],
  submissions: Submission[],
  courseOrScale: CourseGradingLike
): number | null {
  const activeMembers = members.filter((m) => m.active);
  const averages: number[] = [];

  for (const member of activeMembers) {
    const avg = calculateStudentAverage(
      member,
      activities,
      submissions,
      courseOrScale
    );
    if (avg !== null) {
      averages.push(avg);
    }
  }

  if (averages.length === 0) return null;
  const sum = averages.reduce((a, b) => a + b, 0);
  return Math.round((sum / averages.length) * 10) / 10;
}

/**
 * Calcula el porcentaje de asistencia (Presente, Tarde, Justificado) de un miembro
 * a partir de la colección de documentos diarios de asistencia.
 */
export function calculateAttendancePercentage(
  memberId: string,
  attendanceDocs: AttendanceDoc[]
): number | null {
  let total = 0;
  let attended = 0;

  for (const dayDoc of attendanceDocs) {
    const entry = dayDoc.records?.[memberId];
    if (!entry) continue;
    total++;
    if (
      entry.status === 'presente' ||
      entry.status === 'tarde' ||
      entry.status === 'justificado'
    ) {
      attended++;
    }
  }

  if (total === 0) return null;
  return Math.round((attended / total) * 100);
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvWithBom(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
}

export function mapClientPointToNormalized(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  const rawX = (clientX - rect.left) / rect.width;
  const rawY = (clientY - rect.top) / rect.height;
  return {
    x: Math.min(1, Math.max(0, rawX)),
    y: Math.min(1, Math.max(0, rawY)),
  };
}

export function buildCourseInviteUrl(origin: string, joinCode: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/?join=${encodeURIComponent(joinCode.trim().toUpperCase())}`;
}

export const MAX_FIRESTORE_BATCH_OPS = 450;

export function chunkItemsForBatch<T>(
  items: T[],
  maxBatchSize: number = MAX_FIRESTORE_BATCH_OPS
): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, Math.min(maxBatchSize, MAX_FIRESTORE_BATCH_OPS));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}
