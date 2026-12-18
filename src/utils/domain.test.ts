import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toLocalDateKey,
  parseLocalDateKey,
  getRecentSchoolDays,
  addDaysToLocalKey,
} from './dateUtils';
import {
  generateJoinCode,
  buildCourseInviteUrl,
  validateScoreInput,
  calculateStudentAverage,
  calculateCourseAverage,
  calculateAttendancePercentage,
  buildCsvWithBom,
  mapClientPointToNormalized,
  formatBytes,
  chunkItemsForBatch,
  MAX_FIRESTORE_BATCH_OPS,
  GRADE_SCALE_PRESETS,
  literalToNumeric,
  numericToLiteral,
  resolveCourseGrading,
  formatCourseScaleLabel,
  formatSubmissionGrade,
  formatAverageDisplay,
  isSubmissionPassing,
  hasWeightedEvaluationPlan,
  calculateTotalPlannedWeight,
  calculateActivityWeightedContribution,
  calculateStudentEvaluationSummary,
  buildExportFilename,
  buildGradesExportCsv,
  buildAttendanceExportCsv,
} from './gradingUtils';
import {
  buildOriginalPagePath,
  buildCorrectedPagePath,
  buildCourseLogoPath,
  appendCacheBuster,
  validateSupabaseUrl,
} from '../services/supabaseStorageService';
import type { Activity, AttendanceDoc, Course, CourseMember, Submission } from '../types';

test('toLocalDateKey usa hora local sin desfase UTC', () => {
  const lateNight = new Date(2026, 4, 10, 23, 30, 0);
  assert.equal(toLocalDateKey(lateNight), '2026-05-10');

  const parsed = parseLocalDateKey('2026-05-10');
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 4);
  assert.equal(parsed.getDate(), 10);
});

test('getRecentSchoolDays omite sábados y domingos', () => {
  const sunday = new Date(2026, 11, 20, 10, 0, 0);
  const days = getRecentSchoolDays(3, sunday);
  assert.deepEqual(days, ['2026-12-16', '2026-12-17', '2026-12-18']);

  assert.equal(addDaysToLocalKey('2026-12-18', 3), '2026-12-21');
});

test('generateJoinCode y buildCourseInviteUrl generan código e invitación válidos', () => {
  const code = generateJoinCode(6);
  assert.equal(code.length, 6);
  assert.match(code, /^[A-Z2-9]{6}$/);

  assert.equal(
    buildCourseInviteUrl('https://aulacuaderno.app/', 'k7p9m2'),
    'https://aulacuaderno.app/?join=K7P9M2'
  );
});

test('validateScoreInput valida rangos 0-20 y 0-100', () => {
  assert.deepEqual(validateScoreInput('18.5', 20), { valid: true, value: 18.5 });
  assert.deepEqual(validateScoreInput('16,5', 20), { valid: true, value: 16.5 });
  assert.equal(validateScoreInput('21', 20).valid, false);
  assert.equal(validateScoreInput('-1', 20).valid, false);
  assert.equal(validateScoreInput('', 20).valid, false);
  assert.deepEqual(validateScoreInput('85', 100), { valid: true, value: 85 });
});

test('cálculo de promedios del estudiante y del curso con tipos Firestore', () => {
  const members: CourseMember[] = [
    {
      id: 'uid-1',
      studentUid: 'uid-1',
      name: 'Ana Pérez',
      active: true,
      joinedAt: '2026-12-15T10:00:00.000Z',
    },
    {
      id: 'uid-2',
      studentUid: 'uid-2',
      name: 'Luis Gómez',
      active: true,
      joinedAt: '2026-12-15T10:00:00.000Z',
    },
  ];
  const activities: Activity[] = [
    {
      id: 'a1',
      title: 'Fracciones',
      subject: 'Matemática',
      description: '',
      dueDate: '2026-12-17',
      maxScore: 20,
      status: 'open',
      createdAt: '2026-12-15T08:00:00.000Z',
    },
    {
      id: 'a2',
      title: 'Multiplicación',
      subject: 'Matemática',
      description: '',
      dueDate: '2026-12-18',
      maxScore: 10,
      status: 'open',
      createdAt: '2026-12-15T09:00:00.000Z',
    },
  ];
  const submissions: Submission[] = [
    {
      id: 'uid-1',
      activityId: 'a1',
      studentUid: 'uid-1',
      memberName: 'Ana Pérez',
      comment: '',
      submittedAt: '2026-12-16T12:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/orig1.jpg'],
      correctedImageUrls: ['https://example.com/corr1.jpg'],
      grade: 16,
    },
    {
      id: 'uid-1',
      activityId: 'a2',
      studentUid: 'uid-1',
      memberName: 'Ana Pérez',
      comment: '',
      submittedAt: '2026-12-16T13:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/orig2.jpg'],
      correctedImageUrls: ['https://example.com/corr2.jpg'],
      grade: 9, // 9/10 = 18/20
    },
    {
      id: 'uid-2',
      activityId: 'a1',
      studentUid: 'uid-2',
      memberName: 'Luis Gómez',
      comment: '',
      submittedAt: '2026-12-16T14:00:00.000Z',
      status: 'submitted',
      originalImageUrls: ['https://example.com/orig3.jpg'],
      correctedImageUrls: [],
    },
  ];

  // uid-1 promedio en 0-20: (16 + 18) / 2 = 17
  assert.equal(calculateStudentAverage(members[0], activities, submissions, '0-20'), 17);
  // uid-2 sin notas calificadas
  assert.equal(calculateStudentAverage(members[1], activities, submissions, '0-20'), null);
  // promedio curso
  assert.equal(calculateCourseAverage(members, activities, submissions, '0-20'), 17);
});

test('porcentaje de asistencia desde documentos diarios', () => {
  const attendanceDocs: AttendanceDoc[] = [
    {
      date: '2026-12-15',
      updatedAt: '',
      records: { 'uid-1': { status: 'presente' } },
    },
    {
      date: '2026-12-16',
      updatedAt: '',
      records: { 'uid-1': { status: 'tarde' } },
    },
    {
      date: '2026-12-17',
      updatedAt: '',
      records: { 'uid-1': { status: 'ausente' } },
    },
    {
      date: '2026-12-18',
      updatedAt: '',
      records: { 'uid-1': { status: 'justificado' } },
    },
  ];
  assert.equal(calculateAttendancePercentage('uid-1', attendanceDocs), 75);
  assert.equal(calculateAttendancePercentage('uid-99', attendanceDocs), null);
});

test('buildCsvWithBom incluye BOM UTF-8 y escapa comas y tildes', () => {
  const csv = buildCsvWithBom(
    ['Estudiante', 'Observación'],
    [['Sofía Núñez', 'Presente, puntual']]
  );
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Sofía Núñez,"Presente, puntual"'));
});

test('mapClientPointToNormalized mapea y acota coordenadas correctamente', () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };
  assert.deepEqual(mapClientPointToNormalized(300, 150, rect), { x: 0.5, y: 0.5 });
  assert.deepEqual(mapClientPointToNormalized(50, 10, rect), { x: 0, y: 0 });
  assert.deepEqual(mapClientPointToNormalized(600, 400, rect), { x: 1, y: 1 });
});

test('formatBytes formatea KB y MB', () => {
  assert.equal(formatBytes(0), '0 KB');
  assert.equal(formatBytes(153600), '150 KB');
  assert.equal(formatBytes(1572864), '1.50 MB');
});

test('rutas deterministas y cache-buster ?v= para Supabase Storage', () => {
  assert.equal(
    buildOriginalPagePath('curso1', 'act2', 'uid3', 1),
    'courses/curso1/activities/act2/uid3/original_1.jpg'
  );
  assert.equal(
    buildCorrectedPagePath('curso1', 'act2', 'uid3', 2),
    'courses/curso1/activities/act2/uid3/corrected_2.jpg'
  );
  assert.equal(
    appendCacheBuster(
      'https://xyz.supabase.co/storage/v1/object/public/cuadernos/courses/curso1/activities/act2/uid3/original_1.jpg',
      1734450000000
    ),
    'https://xyz.supabase.co/storage/v1/object/public/cuadernos/courses/curso1/activities/act2/uid3/original_1.jpg?v=1734450000000'
  );
});

test('validateSupabaseUrl exige http:// o https:// y tolera espacios antes del trim', () => {
  assert.equal(validateSupabaseUrl('https://xyz.supabase.co'), null);
  assert.equal(validateSupabaseUrl('  http://localhost:54321  '), null);
  assert.match(
    validateSupabaseUrl('xyz.supabase.co') || '',
    /VITE_SUPABASE_URL/
  );
  assert.match(
    validateSupabaseUrl('ftp://xyz.supabase.co') || '',
    /VITE_SUPABASE_URL/
  );
});

test('chunkItemsForBatch respeta el límite de 450 operaciones por writeBatch', () => {
  assert.equal(MAX_FIRESTORE_BATCH_OPS, 450);
  assert.deepEqual(chunkItemsForBatch([]), []);

  const refs = Array.from({ length: 905 }, (_, i) => `doc-${i}`);
  const batches = chunkItemsForBatch(refs);
  assert.equal(batches.length, 3);
  assert.equal(batches[0].length, 450);
  assert.equal(batches[1].length, 450);
  assert.equal(batches[2].length, 5);
  assert.equal(batches[2][4], 'doc-904');

  // Incluso si se pasa un tamaño mayor a 450, queda acotado a 450
  const capped = chunkItemsForBatch(refs, 600);
  assert.equal(capped[0].length, 450);
});

test('validateScoreInput soporta 0, coma decimal y restricción de enteros', () => {
  assert.deepEqual(validateScoreInput('0', 20), { valid: true, value: 0 });
  assert.deepEqual(validateScoreInput('4,5', 5, { allowDecimals: true }), {
    valid: true,
    value: 4.5,
  });
  assert.equal(
    validateScoreInput('15.5', 20, { allowDecimals: false }).valid,
    false
  );
  assert.deepEqual(
    validateScoreInput('15', 20, { allowDecimals: false }),
    { valid: true, value: 15 }
  );
});

test('resolveCourseGrading mantiene compatibilidad con salones antiguos y soporta nuevas escalas', () => {
  assert.equal(GRADE_SCALE_PRESETS.length, 6);

  // Salón antiguo en 0-20 sin campos nuevos (gradeType, minScore, maxScore, allowDecimals)
  const legacyCourse: Pick<
    Course,
    'gradeScale' | 'gradeType' | 'minScore' | 'maxScore' | 'passingGrade' | 'allowDecimals'
  > = {
    gradeScale: '0-20',
    passingGrade: 10,
  };
  const resolvedLegacy = resolveCourseGrading(legacyCourse);
  assert.equal(resolvedLegacy.presetId, '0-20');
  assert.equal(resolvedLegacy.gradeType, 'numeric');
  assert.equal(resolvedLegacy.minScore, 0);
  assert.equal(resolvedLegacy.maxScore, 20);
  assert.equal(resolvedLegacy.allowDecimals, true);
  assert.equal(formatCourseScaleLabel(legacyCourse), '0 – 20');

  // Escala 1-5 con decimales
  const scale15: Pick<
    Course,
    'gradeScale' | 'gradeType' | 'minScore' | 'maxScore' | 'passingGrade' | 'allowDecimals'
  > = {
    gradeScale: '1-5',
    gradeType: 'numeric',
    minScore: 1,
    maxScore: 5,
    passingGrade: 3,
    allowDecimals: true,
  };
  assert.equal(formatCourseScaleLabel(scale15), '1 – 5');
  assert.equal(
    formatSubmissionGrade({ grade: 4.5 }, 5, scale15),
    '4.5 / 5'
  );
  assert.equal(isSubmissionPassing({ grade: 3 }, 5, scale15), true);
  assert.equal(isSubmissionPassing({ grade: 2.5 }, 5, scale15), false);

  // Escala personalizada 0-15
  const customCourse: Pick<
    Course,
    'gradeScale' | 'gradeType' | 'minScore' | 'maxScore' | 'passingGrade' | 'allowDecimals'
  > = {
    gradeScale: 'custom',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 15,
    passingGrade: 8,
    allowDecimals: false,
  };
  assert.equal(resolveCourseGrading(customCourse).presetId, 'custom');
  assert.equal(formatCourseScaleLabel(customCourse), '0 – 15');
  assert.equal(formatAverageDisplay(12.5, customCourse), '12.5 / 15');
});

test('escala literales A–E convierte letras a valores numéricos y calcula promedios', () => {
  assert.equal(literalToNumeric('A'), 5);
  assert.equal(literalToNumeric('b'), 4);
  assert.equal(literalToNumeric('C'), 3);
  assert.equal(literalToNumeric('D'), 2);
  assert.equal(literalToNumeric('E'), 1);

  assert.equal(numericToLiteral(4.6), 'A');
  assert.equal(numericToLiteral(4.2), 'B');
  assert.equal(numericToLiteral(3.0), 'C');
  assert.equal(numericToLiteral(1.6), 'D');
  assert.equal(numericToLiteral(1.2), 'E');

  const literalCourse: Pick<
    Course,
    'gradeScale' | 'gradeType' | 'minScore' | 'maxScore' | 'passingGrade' | 'allowDecimals'
  > = {
    gradeScale: 'A-E',
    gradeType: 'literal',
    minScore: 1,
    maxScore: 5,
    passingGrade: 3,
    allowDecimals: false,
  };

  const member: CourseMember = {
    id: 'uid-lit',
    studentUid: 'uid-lit',
    name: 'Sofía Rojas',
    active: true,
    joinedAt: '2026-12-15T10:00:00.000Z',
  };
  const activities: Activity[] = [
    {
      id: 'lit-a1',
      title: 'Lectura',
      subject: 'Lenguaje',
      description: '',
      dueDate: '2026-12-17',
      maxScore: 5,
      status: 'open',
      createdAt: '2026-12-15T08:00:00.000Z',
    },
    {
      id: 'lit-a2',
      title: 'Dictado',
      subject: 'Lenguaje',
      description: '',
      dueDate: '2026-12-18',
      maxScore: 5,
      status: 'open',
      createdAt: '2026-12-15T09:00:00.000Z',
    },
  ];
  const submissions: Submission[] = [
    {
      id: 'uid-lit',
      activityId: 'lit-a1',
      studentUid: 'uid-lit',
      memberName: 'Sofía Rojas',
      comment: '',
      submittedAt: '2026-12-16T12:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/1.jpg'],
      correctedImageUrls: ['https://example.com/1c.jpg'],
      grade: 5,
      gradeLabel: 'A',
    },
    {
      id: 'uid-lit',
      activityId: 'lit-a2',
      studentUid: 'uid-lit',
      memberName: 'Sofía Rojas',
      comment: '',
      submittedAt: '2026-12-16T13:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/2.jpg'],
      correctedImageUrls: ['https://example.com/2c.jpg'],
      grade: 3,
      gradeLabel: 'C',
    },
  ];

  // (5 + 3) / 2 = 4 -> B
  const avg = calculateStudentAverage(member, activities, submissions, literalCourse);
  assert.equal(avg, 4);
  assert.equal(formatAverageDisplay(avg, literalCourse), 'B');
  assert.equal(
    formatSubmissionGrade(submissions[0], 5, literalCourse),
    'A'
  );
  assert.equal(
    isSubmissionPassing(submissions[1], 5, literalCourse),
    true
  );
  assert.equal(
    isSubmissionPassing({ grade: 2, gradeLabel: 'D' }, 5, literalCourse),
    false
  );
});

test('buildCourseLogoPath genera ruta determinista bajo courses/{courseId}/logo/', () => {
  assert.equal(
    buildCourseLogoPath('curso-unellez', 1765987200000, 'webp'),
    'courses/curso-unellez/logo/1765987200000.webp'
  );
  assert.equal(
    buildCourseLogoPath('curso-unellez', 1765987200001, 'png'),
    'courses/curso-unellez/logo/1765987200001.png'
  );
});

test('plan de evaluación ponderado calcula nota acumulada y proyectada correctamente', () => {
  const course: Course = {
    id: 'c1',
    name: '2',
    section: 'Sección U',
    institution: 'Unellez',
    joinCode: 'ERFPEM',
    gradeScale: '0-20',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 20,
    passingGrade: 10,
    allowDecimals: true,
    teacherId: 't1',
    teacherName: 'Prof. García',
    createdAt: '2026-12-15T10:00:00.000Z',
  };

  const member: CourseMember = {
    id: 'st-1',
    studentUid: 'st-1',
    name: 'Samuel López',
    studentIdCode: 'V-30111222',
    active: true,
    joinedAt: '2026-12-15T11:00:00.000Z',
  };

  const weightedActivities: Activity[] = [
    {
      id: 'w1',
      title: 'Parcial 1',
      subject: 'Cálculo',
      description: '',
      dueDate: '2026-12-16',
      maxScore: 20,
      weightPercent: 25,
      status: 'open',
      createdAt: '2026-12-15T08:00:00.000Z',
    },
    {
      id: 'w2',
      title: 'Taller 1',
      subject: 'Cálculo',
      description: '',
      dueDate: '2026-12-18',
      maxScore: 20,
      weightPercent: 25,
      status: 'open',
      createdAt: '2026-12-15T09:00:00.000Z',
    },
    {
      id: 'w3',
      title: 'Proyecto Final',
      subject: 'Cálculo',
      description: '',
      dueDate: '2026-12-20',
      maxScore: 20,
      weightPercent: 50,
      status: 'open',
      createdAt: '2026-12-15T10:00:00.000Z',
    },
  ];

  assert.equal(hasWeightedEvaluationPlan(weightedActivities), true);
  assert.equal(calculateTotalPlannedWeight(weightedActivities), 100);
  // 16/20 * 25% * 20 = 4 puntos
  assert.equal(
    calculateActivityWeightedContribution(16, 20, 25, 20),
    4
  );

  const partialSubmissions: Submission[] = [
    {
      id: 'st-1',
      activityId: 'w1',
      studentUid: 'st-1',
      memberName: 'Samuel López',
      comment: '',
      submittedAt: '2026-12-16T12:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/1.jpg'],
      correctedImageUrls: ['https://example.com/1c.jpg'],
      grade: 16,
    },
    {
      id: 'st-1',
      activityId: 'w2',
      studentUid: 'st-1',
      memberName: 'Samuel López',
      comment: '',
      submittedAt: '2026-12-17T12:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/2.jpg'],
      correctedImageUrls: ['https://example.com/2c.jpg'],
      grade: 18,
    },
  ];

  const summary = calculateStudentEvaluationSummary(
    member,
    weightedActivities,
    partialSubmissions,
    course
  );
  // (16/20 * 0.25 * 20) + (18/20 * 0.25 * 20) = 4 + 4.5 = 8.5 sobre 50% evaluado
  // Proyectado = 8.5 / 0.5 = 17.0
  assert.equal(summary.isWeighted, true);
  assert.equal(summary.accumulatedScore, 8.5);
  assert.equal(summary.projectedScore, 17);
  assert.equal(summary.evaluatedWeightPercent, 50);
  assert.equal(summary.totalPlannedWeightPercent, 100);
  assert.equal(summary.finalScore, 8.5);
});

test('exportación CSV de calificaciones y asistencia incluye BOM UTF-8, nombres de archivo y totales', () => {
  const course: Course = {
    id: 'c-exp',
    name: '2',
    section: 'Sección U',
    institution: 'Unellez',
    joinCode: 'ERFPEM',
    gradeScale: '0-20',
    gradeType: 'numeric',
    minScore: 0,
    maxScore: 20,
    passingGrade: 10,
    allowDecimals: true,
    teacherId: 't1',
    teacherName: 'Prof. García',
    createdAt: '2026-12-15T10:00:00.000Z',
  };

  assert.equal(
    buildExportFilename('notas', course, '2026-12-17'),
    'notas_2_Seccion_U_2026-12-17.csv'
  );
  assert.equal(
    buildExportFilename('asistencia', course, '2026-12-17'),
    'asistencia_2_Seccion_U_2026-12-17.csv'
  );

  const members: CourseMember[] = [
    {
      id: 'st-1',
      studentUid: 'st-1',
      name: 'Samuel López',
      studentIdCode: 'V-30111222',
      active: true,
      joinedAt: '2026-12-15T11:00:00.000Z',
    },
    {
      id: 'st-2',
      studentUid: 'st-2',
      name: 'María Pérez',
      active: true,
      joinedAt: '2026-12-15T11:00:00.000Z',
    },
  ];

  const activities: Activity[] = [
    {
      id: 'a1',
      title: 'Parcial 1',
      subject: 'Física',
      description: '',
      dueDate: '2026-12-16',
      maxScore: 20,
      weightPercent: 50,
      status: 'open',
      createdAt: '2026-12-15T08:00:00.000Z',
    },
    {
      id: 'a2',
      title: 'Parcial 2',
      subject: 'Física',
      description: '',
      dueDate: '2026-12-17',
      maxScore: 20,
      weightPercent: 50,
      status: 'open',
      createdAt: '2026-12-15T09:00:00.000Z',
    },
  ];

  const submissions: Submission[] = [
    {
      id: 'st-1',
      activityId: 'a1',
      studentUid: 'st-1',
      memberName: 'Samuel López',
      comment: '',
      submittedAt: '2026-12-16T12:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/1.jpg'],
      correctedImageUrls: ['https://example.com/1c.jpg'],
      grade: 16,
    },
    {
      id: 'st-1',
      activityId: 'a2',
      studentUid: 'st-1',
      memberName: 'Samuel López',
      comment: '',
      submittedAt: '2026-12-17T12:00:00.000Z',
      status: 'graded',
      originalImageUrls: ['https://example.com/2.jpg'],
      correctedImageUrls: ['https://example.com/2c.jpg'],
      grade: 14,
    },
  ];

  const gradesExport = buildGradesExportCsv(
    course,
    members,
    activities,
    submissions,
    '2026-12-17'
  );
  assert.equal(gradesExport.filename, 'notas_2_Seccion_U_2026-12-17.csv');
  assert.ok(gradesExport.csv.startsWith('\uFEFF'));
  assert.ok(
    gradesExport.csv.includes(
      'Nombre,Correo / ID,Parcial 1 (/20 50%),Parcial 2 (/20 50%),Total acumulado ponderado (/20),Estado'
    )
  );
  assert.ok(
    gradesExport.csv.includes(
      'Samuel López,V-30111222,16 / 20,14 / 20,15,Aprobado'
    )
  );
  assert.ok(
    gradesExport.csv.includes(
      'María Pérez,st-2,Sin entregar,Sin entregar,-,Sin notas'
    )
  );

  const attendanceDocs: AttendanceDoc[] = [
    {
      date: '2026-12-16',
      updatedAt: '',
      records: {
        'st-1': { status: 'presente' },
        'st-2': { status: 'ausente' },
      },
    },
    {
      date: '2026-12-17',
      updatedAt: '',
      records: {
        'st-1': { status: 'tarde' },
      },
    },
  ];

  const attExport = buildAttendanceExportCsv(
    course,
    members,
    attendanceDocs,
    '2026-12-17'
  );
  assert.equal(attExport.filename, 'asistencia_2_Seccion_U_2026-12-17.csv');
  assert.ok(attExport.csv.startsWith('\uFEFF'));
  assert.ok(
    attExport.csv.includes(
      'Nombre,16/12/2026,17/12/2026,Total Presentes,Total Ausentes,% de Asistencia'
    )
  );
  assert.ok(attExport.csv.includes('Samuel López,P,T,2,0,100%'));
  assert.ok(attExport.csv.includes('María Pérez,A,-,0,1,0%'));
});



