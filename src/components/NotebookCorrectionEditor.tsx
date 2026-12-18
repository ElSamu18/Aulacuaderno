import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pen,
  Highlighter,
  Check,
  X,
  MessageSquarePlus,
  Undo2,
  Trash2,
  RotateCw,
  Save,
  ArrowLeft,
  AlertTriangle,
} from 'lucide-react';
import type {
  Activity,
  Course,
  EditorPageState,
  LiteralGrade,
  PageAnnotation,
  StrokeAnnotation,
  Submission,
} from '../types';
import {
  bakeCorrectedPageBlob,
  drawAnnotationsOnContext,
  drawRotatedBaseImage,
  loadImageForCanvas,
} from '../utils/imageCompression';
import {
  LITERAL_GRADES,
  formatCourseScaleLabel,
  literalToNumeric,
  mapClientPointToNormalized,
  normalizeDecimalInput,
  numericToLiteral,
  resolveCourseGrading,
  validateScoreInput,
} from '../utils/gradingUtils';
import {
  uploadCorrectedSubmissionPages,
  type BatchUploadProgress,
} from '../services/supabaseStorageService';
import { publishSubmissionGrade } from '../services/firestoreService';

type EditorTool = 'pen' | 'highlighter' | 'stamp-check' | 'stamp-cross' | 'text';

const QUICK_COMMENTS = [
  'Buen trabajo',
  'Revisar procedimiento',
  'Falta justificar respuesta',
  'Letra poco legible',
];

interface NotebookCorrectionEditorProps {
  course: Course;
  submission: Submission;
  activity: Activity;
  onPublished: () => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const NotebookCorrectionEditor: React.FC<
  NotebookCorrectionEditorProps
> = ({ course, submission, activity, onPublished, onClose, onNotify }) => {
  const [pages, setPages] = useState<EditorPageState[]>(() =>
    submission.originalImageUrls.map((url, idx) => ({
      index: idx,
      sourceUrl: url,
      rotation: 0,
      annotations: [],
    }))
  );
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [tool, setTool] = useState<EditorTool>('pen');
  const [highlighterColor, setHighlighterColor] = useState<'#facc15' | '#4ade80'>(
    '#facc15'
  );
  const [strokeThickness, setStrokeThickness] = useState<'fino' | 'medio'>(
    'fino'
  );

  const grading = resolveCourseGrading(course);
  const scaleLabel = formatCourseScaleLabel(course);

  const [scoreInput, setScoreInput] = useState<string>(
    submission.grade !== undefined ? String(submission.grade) : ''
  );
  const [literalGrade, setLiteralGrade] = useState<LiteralGrade | ''>(() => {
    if (grading.gradeType !== 'literal') return '';
    if (
      submission.gradeLabel &&
      LITERAL_GRADES.some(
        (g) => g.label === submission.gradeLabel?.trim().toUpperCase()
      )
    ) {
      return submission.gradeLabel.trim().toUpperCase() as LiteralGrade;
    }
    if (typeof submission.grade === 'number') {
      return numericToLiteral(submission.grade);
    }
    return '';
  });
  const [feedback, setFeedback] = useState<string>(
    submission.teacherFeedback || ''
  );
  const [scoreError, setScoreError] = useState<string>('');
  const [corsError, setCorsError] = useState<string>('');
  const [loadingPage, setLoadingPage] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<BatchUploadProgress | null>(
    null
  );
  const [isDirty, setIsDirty] = useState(false);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  const [pendingTextPoint, setPendingTextPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [pendingTextValue, setPendingTextValue] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const activeStrokeRef = useRef<StrokeAnnotation | null>(null);
  const isDrawingRef = useRef(false);

  const activePage = pages[activePageIndex];

  const redrawCanvas = useCallback(
    (overrideStroke?: StrokeAnnotation | null) => {
      const canvas = canvasRef.current;
      const img = loadedImageRef.current;
      if (!canvas || !img || !activePage) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height } = drawRotatedBaseImage(
        ctx,
        img,
        activePage.rotation
      );
      const list = overrideStroke
        ? [...activePage.annotations, overrideStroke]
        : activePage.annotations;
      drawAnnotationsOnContext(ctx, list, width, height);
    },
    [activePage]
  );

  useEffect(() => {
    let cancelled = false;
    if (!activePage) return;

    setLoadingPage(true);
    setCorsError('');
    loadedImageRef.current = null;

    loadImageForCanvas(activePage.sourceUrl)
      .then((img) => {
        if (cancelled) return;
        loadedImageRef.current = img;
        setLoadingPage(false);
        redrawCanvas();
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadingPage(false);
        setCorsError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la imagen desde Supabase Storage por políticas CORS.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [activePage?.index, activePage?.sourceUrl, redrawCanvas]);

  useEffect(() => {
    if (loadedImageRef.current) {
      redrawCanvas();
    }
  }, [activePage?.rotation, activePage?.annotations, redrawCanvas]);

  const updateActivePage = (
    updater: (page: EditorPageState) => EditorPageState
  ) => {
    setPages((prev) =>
      prev.map((p, idx) => (idx === activePageIndex ? updater(p) : p))
    );
    setIsDirty(true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !activePage || corsError || loadingPage) return;
    e.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const pt = mapClientPointToNormalized(e.clientX, e.clientY, rect);

    if (tool === 'stamp-check' || tool === 'stamp-cross') {
      const stamp: PageAnnotation = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'stamp',
        symbol: tool === 'stamp-check' ? 'check' : 'cross',
        x: pt.x,
        y: pt.y,
      };
      updateActivePage((p) => ({
        ...p,
        annotations: [...p.annotations, stamp],
      }));
      return;
    }

    if (tool === 'text') {
      setPendingTextPoint(pt);
      setPendingTextValue('');
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const widthVal =
      tool === 'highlighter'
        ? strokeThickness === 'fino'
          ? 18
          : 28
        : strokeThickness === 'fino'
        ? 4
        : 8;

    const stroke: StrokeAnnotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'stroke',
      tool: tool === 'highlighter' ? 'highlighter' : 'pen',
      color: tool === 'highlighter' ? highlighterColor : '#dc2626',
      width: widthVal,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    redrawCanvas(stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current || !canvasRef.current) {
      return;
    }
    e.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const pt = mapClientPointToNormalized(e.clientX, e.clientY, rect);
    activeStrokeRef.current.points.push(pt);
    redrawCanvas(activeStrokeRef.current);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalized = activeStrokeRef.current;
    activeStrokeRef.current = null;
    isDrawingRef.current = false;

    updateActivePage((p) => ({
      ...p,
      annotations: [...p.annotations, finalized],
    }));
  };

  const handleConfirmTextNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTextPoint || !pendingTextValue.trim()) {
      setPendingTextPoint(null);
      return;
    }
    const note: PageAnnotation = {
      id: `ann-${Date.now()}`,
      kind: 'text',
      text: pendingTextValue.trim(),
      x: pendingTextPoint.x,
      y: pendingTextPoint.y,
    };
    updateActivePage((p) => ({
      ...p,
      annotations: [...p.annotations, note],
    }));
    setPendingTextPoint(null);
    setPendingTextValue('');
  };

  const handleUndo = () => {
    if (!activePage || activePage.annotations.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      annotations: p.annotations.slice(0, -1),
    }));
  };

  const handleClearPage = () => {
    if (!activePage || activePage.annotations.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      annotations: [],
    }));
  };

  const handleRotate90 = () => {
    if (!activePage) return;
    const nextRot = ((activePage.rotation + 90) % 360) as 0 | 90 | 180 | 270;
    updateActivePage((p) => ({
      ...p,
      rotation: nextRot,
    }));
  };

  const handleAppendQuickComment = (phrase: string) => {
    setFeedback((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return phrase;
      if (trimmed.includes(phrase)) return prev;
      return `${trimmed}. ${phrase}`;
    });
    setIsDirty(true);
  };

  const handleRequestClose = () => {
    if (isDirty) {
      setShowUnsavedConfirm(true);
    } else {
      onClose();
    }
  };

  const handleSaveAndPublish = async () => {
    let gradeToSave: number;
    let gradeLabelToSave: string | undefined;

    if (grading.gradeType === 'literal') {
      if (!literalGrade) {
        setScoreError('Selecciona un literal (A, B, C, D o E).');
        return;
      }
      gradeToSave = literalToNumeric(literalGrade);
      gradeLabelToSave = literalGrade;
    } else {
      const check = validateScoreInput(scoreInput, activity.maxScore, {
        allowDecimals: grading.allowDecimals,
      });
      if (!check.valid || check.value === undefined) {
        setScoreError(check.error || 'Nota inválida.');
        return;
      }
      gradeToSave = check.value;
      gradeLabelToSave = undefined;
    }

    if (corsError) {
      onNotify('error', corsError);
      return;
    }

    setScoreError('');
    setIsSaving(true);
    setUploadProgress({
      overallPercent: 0,
      currentPage: 1,
      totalPages: pages.length,
      pagePercent: 0,
    });

    try {
      const bakedBlobs = await Promise.all(
        pages.map((p) =>
          bakeCorrectedPageBlob(p.sourceUrl, p.rotation, p.annotations, 0.78)
        )
      );

      const { publicUrls: correctedImageUrls } =
        await uploadCorrectedSubmissionPages(
          course.id,
          activity.id,
          submission.studentUid,
          bakedBlobs,
          (info) => setUploadProgress(info)
        );

      await publishSubmissionGrade(
        course.id,
        activity.id,
        submission.studentUid,
        {
          correctedImageUrls,
          grade: gradeToSave,
          gradeLabel: gradeLabelToSave,
          teacherFeedback: feedback.trim(),
          gradedAt: new Date().toISOString(),
        }
      );

      setIsDirty(false);
      onNotify('success', 'Corrección subida y calificación publicada.');
      onPublished();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la corrección en Supabase Storage o Firestore.';
      setCorsError(msg);
      onNotify('error', msg);
    } finally {
      setIsSaving(false);
      setUploadProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Editor de corrección de ${submission.memberName}`}
    >
      <header className="bg-slate-900 text-white px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleRequestClose}
            className="min-h-[40px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-display font-bold truncate">
              {submission.memberName}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {activity.title} ·{' '}
              {grading.gradeType === 'literal'
                ? scaleLabel
                : `Máx. ${activity.maxScore} pts (${scaleLabel})`}
            </p>
          </div>
        </div>

        {pages.length > 1 && (
          <div className="hidden sm:flex items-center gap-1 bg-slate-800 p-1 rounded-xl">
            {pages.map((p, idx) => (
              <button
                key={p.index}
                type="button"
                onClick={() => setActivePageIndex(idx)}
                className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  idx === activePageIndex
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Página {idx + 1}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveAndPublish}
          disabled={isSaving || !!corsError}
          className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>
            {isSaving && uploadProgress
              ? `Pág. ${uploadProgress.currentPage}/${uploadProgress.totalPages} · ${uploadProgress.overallPercent}%`
              : 'Publicar nota'}
          </span>
        </button>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-slate-100">
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTool('pen')}
              aria-pressed={tool === 'pen'}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer ${
                tool === 'pen'
                  ? 'bg-red-50 border-red-600 text-red-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Pen className="w-4 h-4" />
              <span>Lápiz rojo</span>
            </button>

            <button
              type="button"
              onClick={() => setTool('highlighter')}
              aria-pressed={tool === 'highlighter'}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer ${
                tool === 'highlighter'
                  ? 'bg-amber-50 border-amber-500 text-amber-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Highlighter className="w-4 h-4" />
              <span>Resaltar</span>
            </button>

            {tool === 'highlighter' && (
              <div className="flex items-center gap-1 px-1">
                <button
                  type="button"
                  aria-label="Resaltador amarillo"
                  onClick={() => setHighlighterColor('#facc15')}
                  className={`w-7 h-7 rounded-md bg-yellow-300 border-2 cursor-pointer ${
                    highlighterColor === '#facc15'
                      ? 'border-slate-900'
                      : 'border-transparent'
                  }`}
                />
                <button
                  type="button"
                  aria-label="Resaltador verde"
                  onClick={() => setHighlighterColor('#4ade80')}
                  className={`w-7 h-7 rounded-md bg-green-400 border-2 cursor-pointer ${
                    highlighterColor === '#4ade80'
                      ? 'border-slate-900'
                      : 'border-transparent'
                  }`}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setTool('stamp-check')}
              aria-pressed={tool === 'stamp-check'}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1 cursor-pointer ${
                tool === 'stamp-check'
                  ? 'bg-emerald-50 border-emerald-600 text-emerald-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Check className="w-4 h-4 text-emerald-600" />
              <span>Correcto</span>
            </button>

            <button
              type="button"
              onClick={() => setTool('stamp-cross')}
              aria-pressed={tool === 'stamp-cross'}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1 cursor-pointer ${
                tool === 'stamp-cross'
                  ? 'bg-red-50 border-red-600 text-red-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <X className="w-4 h-4 text-red-600" />
              <span>Error</span>
            </button>

            <button
              type="button"
              onClick={() => setTool('text')}
              aria-pressed={tool === 'text'}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer ${
                tool === 'text'
                  ? 'bg-indigo-50 border-indigo-600 text-indigo-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>Nota</span>
            </button>

            <div className="h-6 w-px bg-slate-200 mx-1 hidden sm:block" />

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
              {(['fino', 'medio'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setStrokeThickness(g)}
                  className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    strokeThickness === g
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!activePage || activePage.annotations.length === 0}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span>Deshacer</span>
            </button>

            <button
              type="button"
              onClick={handleClearPage}
              disabled={!activePage || activePage.annotations.length === 0}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Limpiar</span>
            </button>

            <button
              type="button"
              onClick={handleRotate90}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Rotar 90°</span>
            </button>
          </div>

          {pages.length > 1 && (
            <div className="sm:hidden bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center gap-2 overflow-x-auto">
              {pages.map((p, idx) => (
                <button
                  key={p.index}
                  type="button"
                  onClick={() => setActivePageIndex(idx)}
                  className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                    idx === activePageIndex
                      ? 'bg-indigo-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  Página {idx + 1}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-5 flex flex-col items-center justify-center bg-slate-200/70 relative">
            {corsError ? (
              <div
                className="bg-white border border-red-300 rounded-2xl p-6 max-w-md text-center space-y-3"
                role="alert"
              >
                <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
                <h3 className="text-base font-display font-bold text-red-800">
                  No se pudo cargar o exportar la imagen
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {corsError}
                </p>
              </div>
            ) : (
              <>
                {loadingPage && (
                  <p className="text-xs font-medium text-slate-600 mb-2">
                    Cargando foto del cuaderno...
                  </p>
                )}
                <canvas
                  ref={canvasRef}
                  data-testid="correction-canvas"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                  style={{ touchAction: 'none' }}
                  className="block max-w-full max-h-[60vh] lg:max-h-[78vh] w-auto h-auto rounded-lg shadow-md bg-white border border-slate-300 cursor-crosshair touch-none"
                />
              </>
            )}
          </div>
        </div>

        <aside className="w-full lg:w-80 xl:w-96 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4 overflow-y-auto max-h-[38vh] lg:max-h-none shrink-0">
          <div className="space-y-4">
            {submission.comment && (
              <div className="bg-slate-50 rounded-xl p-3">
                <p className="text-xs font-medium text-slate-500">
                  Nota del estudiante:
                </p>
                <p className="text-xs text-slate-800 mt-1">
                  “{submission.comment}”
                </p>
              </div>
            )}

            {grading.gradeType === 'literal' ? (
              <div>
                <p className="block text-xs font-semibold text-slate-700 mb-2">
                  Calificación literal ({scaleLabel})
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {LITERAL_GRADES.map((item) => {
                    const selected = literalGrade === item.label;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setLiteralGrade(item.label);
                          setScoreError('');
                          setIsDirty(true);
                        }}
                        aria-pressed={selected}
                        title={`${item.label} (${item.value}) — ${item.description}`}
                        className={`min-h-[52px] rounded-xl border flex flex-col items-center justify-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-indigo-700 border-indigo-700 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-indigo-50'
                        }`}
                      >
                        <span className="text-base font-display font-bold leading-none">
                          {item.label}
                        </span>
                        <span
                          className={`text-[10px] font-mono mt-1 ${
                            selected ? 'text-indigo-100' : 'text-slate-500'
                          }`}
                        >
                          {item.value}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {literalGrade && (
                  <p className="text-[11px] text-slate-600 mt-1.5">
                    Literal seleccionado: <strong>{literalGrade}</strong> (
                    {
                      LITERAL_GRADES.find((g) => g.label === literalGrade)
                        ?.description
                    }
                    )
                  </p>
                )}
                {scoreError && (
                  <p className="text-xs text-red-700 font-medium mt-1" role="alert">
                    {scoreError}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label
                  htmlFor="correction-score"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Calificación (0 a {activity.maxScore} · escala {scaleLabel})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="correction-score"
                    type="text"
                    inputMode="decimal"
                    value={scoreInput}
                    onChange={(e) => {
                      setScoreInput(normalizeDecimalInput(e.target.value));
                      setScoreError('');
                      setIsDirty(true);
                    }}
                    placeholder={
                      grading.allowDecimals
                        ? `Ej. ${
                            activity.maxScore <= 5
                              ? '4.5'
                              : Math.round(activity.maxScore * 0.85)
                          }`
                        : `Ej. ${Math.round(activity.maxScore * 0.85)}`
                    }
                    className="w-28 min-h-[46px] px-3 py-2 text-lg font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                  <span className="text-sm font-mono text-slate-500">
                    / {activity.maxScore}
                  </span>
                </div>
                {!grading.allowDecimals && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Este salón está configurado para notas enteras.
                  </p>
                )}
                {scoreError && (
                  <p className="text-xs text-red-700 font-medium mt-1" role="alert">
                    {scoreError}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="correction-feedback"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Observación general
              </label>
              <textarea
                id="correction-feedback"
                rows={3}
                value={feedback}
                onChange={(e) => {
                  setFeedback(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Escribe una retroalimentación clara para el alumno..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />

              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_COMMENTS.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => handleAppendQuickComment(phrase)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                  >
                    + {phrase}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveAndPublish}
            disabled={isSaving || !!corsError}
            className="w-full min-h-[48px] px-4 py-3 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving && uploadProgress
                ? `Subiendo página ${uploadProgress.currentPage} de ${uploadProgress.totalPages}... ${uploadProgress.overallPercent}%`
                : 'Guardar corrección y publicar nota'}
            </span>
          </button>
        </aside>
      </div>

      {pendingTextPoint && (
        <div
          className="fixed inset-0 z-60 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Agregar nota en la hoja"
        >
          <form
            onSubmit={handleConfirmTextNote}
            className="bg-white rounded-2xl border border-slate-200 p-5 w-full max-w-sm space-y-4 shadow-xl"
          >
            <h3 className="text-base font-display font-bold text-slate-900">
              Agregar comentario en este punto
            </h3>
            <input
              type="text"
              autoFocus
              maxLength={80}
              value={pendingTextValue}
              onChange={(e) => setPendingTextValue(e.target.value)}
              placeholder="Ej. Revisar signo aquí"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingTextPoint(null)}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-indigo-700 rounded-xl cursor-pointer"
              >
                Colocar nota
              </button>
            </div>
          </form>
        </div>
      )}

      {showUnsavedConfirm && (
        <div
          className="fixed inset-0 z-60 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar salida sin guardar"
        >
          <div className="bg-white rounded-2xl border border-slate-200 p-6 w-full max-w-sm space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  ¿Descartar cambios sin guardar?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Tienes marcas o cambios en la nota que aún no se han publicado.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnsavedConfirm(false)}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl cursor-pointer"
              >
                Seguir editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnsavedConfirm(false);
                  onClose();
                }}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-xl cursor-pointer"
              >
                Descartar y salir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
