import type {
  Activity,
  AttendanceDoc,
  CourseMember,
  GradingScale,
  Submission,
} from '../types';

export function getScaleMax(scale: GradingScale): number {
  return scale === '0-100' ? 100 : 20;
}

export function getDefaultPassingGrade(scale: GradingScale): number {
  return scale === '0-100' ? 60 : 10;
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

export function validateScoreInput(
  rawValue: string,
  maxScore: number
): { valid: boolean; value?: number; error?: string } {
  const trimmed = rawValue.trim().replace(',', '.');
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
  return { valid: true, value: rounded };
}

export function normalizeScoreToScale(
  score: number,
  activityMaxScore: number,
  scale: GradingScale
): number {
  const targetMax = getScaleMax(scale);
  if (activityMaxScore <= 0) return 0;
  return (score / activityMaxScore) * targetMax;
}

export function calculateStudentAverage(
  member: Pick<CourseMember, 'id' | 'studentUid'>,
  activities: Activity[],
  submissions: Submission[],
  scale: GradingScale
): number | null {
  const activityMap = new Map(activities.map((a) => [a.id, a]));
  const matchId = member.studentUid || member.id;
  const graded = submissions.filter(
    (s) =>
      (s.studentUid === matchId || s.id === member.id) &&
      s.status === 'graded' &&
      typeof s.grade === 'number' &&
      activityMap.has(s.activityId)
  );

  if (graded.length === 0) return null;

  const totalNormalized = graded.reduce((acc, sub) => {
    const act = activityMap.get(sub.activityId)!;
    return acc + normalizeScoreToScale(sub.grade!, act.maxScore, scale);
  }, 0);

  return Math.round((totalNormalized / graded.length) * 10) / 10;
}

export function calculateCourseAverage(
  members: CourseMember[],
  activities: Activity[],
  submissions: Submission[],
  scale: GradingScale
): number | null {
  const activeMembers = members.filter((m) => m.active);
  const averages: number[] = [];

  for (const member of activeMembers) {
    const avg = calculateStudentAverage(member, activities, submissions, scale);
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
