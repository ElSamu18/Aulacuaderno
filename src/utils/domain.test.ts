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
} from './gradingUtils';
import {
  buildOriginalPagePath,
  buildCorrectedPagePath,
  appendCacheBuster,
  validateSupabaseUrl,
} from '../services/supabaseStorageService';
import type { Activity, AttendanceDoc, CourseMember, Submission } from '../types';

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

