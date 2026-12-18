export type GradingScalePreset =
  | '0-20'
  | '1-5'
  | '0-10'
  | '0-100'
  | 'A-E'
  | 'custom';

export type GradingScale = string;

export type GradeType = 'numeric' | 'literal';

export type LiteralGrade = 'A' | 'B' | 'C' | 'D' | 'E';

export type AttendanceStatus = 'presente' | 'tarde' | 'ausente' | 'justificado';

export type ActivityStatus = 'open' | 'closed';

export type SubmissionStatus = 'submitted' | 'graded';

export type UserRole = 'teacher' | 'student';

export type TeacherSection =
  | 'inicio'
  | 'asistencia'
  | 'actividades'
  | 'notas'
  | 'ajustes';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  institution?: string;
  createdAt: string;
}

export interface Course {
  id: string;
  name: string;
  section: string;
  institution: string;
  institutionLogoUrl?: string;
  joinCode: string;
  gradeScale: GradingScale;
  gradeType?: GradeType;
  minScore?: number;
  maxScore?: number;
  passingGrade: number;
  allowDecimals?: boolean;
  teacherId: string;
  teacherName?: string;
  createdAt: string;
}

export interface CourseMember {
  id: string;
  name: string;
  studentUid?: string;
  studentIdCode?: string;
  active: boolean;
  joinedAt: string;
}

export interface AttendanceEntry {
  status: AttendanceStatus;
  note?: string;
}

export interface AttendanceDoc {
  date: string; // YYYY-MM-DD en hora local
  records: Record<string, AttendanceEntry>;
  updatedAt: string;
}

export interface Activity {
  id: string;
  title: string;
  subject: string;
  description: string;
  dueDate: string; // YYYY-MM-DD en hora local
  maxScore: number;
  weightPercent?: number;
  status: ActivityStatus;
  createdAt: string;
}

export type AnnotationStrokeTool = 'pen' | 'highlighter';

export interface StrokeAnnotation {
  id: string;
  kind: 'stroke';
  tool: AnnotationStrokeTool;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export interface StampAnnotation {
  id: string;
  kind: 'stamp';
  symbol: 'check' | 'cross';
  x: number;
  y: number;
}

export interface TextAnnotation {
  id: string;
  kind: 'text';
  text: string;
  x: number;
  y: number;
}

export type PageAnnotation = StrokeAnnotation | StampAnnotation | TextAnnotation;

export interface Submission {
  id: string; // studentUid o memberId
  activityId: string;
  studentUid: string;
  memberName: string;
  comment: string;
  submittedAt: string;
  status: SubmissionStatus;
  originalImageUrls: string[];
  correctedImageUrls: string[];
  originalStoragePaths?: string[];
  correctedStoragePaths?: string[];
  originalBytes?: number;
  compressedBytes?: number;
  grade?: number;
  gradeLabel?: string;
  teacherFeedback?: string;
  gradedAt?: string;
}

export interface DraftUploadPage {
  id: string;
  previewUrl: string;
  blob: Blob;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

export interface EditorPageState {
  index: number;
  sourceUrl: string;
  rotation: 0 | 90 | 180 | 270;
  annotations: PageAnnotation[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
