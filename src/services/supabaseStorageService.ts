import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const CUADERNOS_BUCKET = 'cuadernos';

const rawSupabaseUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_URL as string | undefined)
    : undefined;

const rawSupabasePublishableKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
    : undefined;

const supabaseUrl = typeof rawSupabaseUrl === 'string' ? rawSupabaseUrl.trim() : '';
const supabasePublishableKey =
  typeof rawSupabasePublishableKey === 'string'
    ? rawSupabasePublishableKey.trim()
    : '';

const SUPABASE_ENV_SPEC = [
  {
    key: 'VITE_SUPABASE_URL',
    value: supabaseUrl,
  },
  {
    key: 'VITE_SUPABASE_PUBLISHABLE_KEY',
    value: supabasePublishableKey,
  },
] as const;

export const missingSupabaseEnvVars: string[] = SUPABASE_ENV_SPEC.filter(
  ({ value }) => !value || value.startsWith('MY_')
).map(({ key }) => key);

export function validateSupabaseUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return 'VITE_SUPABASE_URL debe empezar por https:// o http:// (por ejemplo, https://tu-proyecto.supabase.co).';
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname) {
      return 'VITE_SUPABASE_URL no contiene un dominio válido.';
    }
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return `VITE_SUPABASE_URL tiene formato inválido: ${msg}`;
  }
}

let supabaseClient: SupabaseClient | null = null;
let supabaseInitError: string | null = null;

if (missingSupabaseEnvVars.length === 0) {
  const urlValidationError = validateSupabaseUrl(supabaseUrl);
  if (urlValidationError) {
    supabaseInitError = urlValidationError;
  } else {
    try {
      supabaseClient = createClient(supabaseUrl, supabasePublishableKey);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      supabaseInitError = `VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY: ${msg}`;
      supabaseClient = null;
    }
  }
}

export const supabase: SupabaseClient | null = supabaseClient;
export { supabaseInitError };

export const isSupabaseConfigured =
  missingSupabaseEnvVars.length === 0 &&
  supabaseInitError === null &&
  supabase !== null;

export interface BatchUploadProgress {
  overallPercent: number;
  currentPage: number;
  totalPages: number;
  pagePercent: number;
}

export function buildOriginalPagePath(
  courseId: string,
  activityId: string,
  studentUid: string,
  pageNumber: number
): string {
  return `courses/${courseId}/activities/${activityId}/${studentUid}/original_${pageNumber}.jpg`;
}

export function buildCorrectedPagePath(
  courseId: string,
  activityId: string,
  studentUid: string,
  pageNumber: number
): string {
  return `courses/${courseId}/activities/${activityId}/${studentUid}/corrected_${pageNumber}.jpg`;
}

export function buildCourseLogoPath(
  courseId: string,
  timestamp: number = Date.now(),
  ext: 'webp' | 'png' | 'jpg' = 'webp'
): string {
  return `courses/${courseId}/logo/${timestamp}.${ext}`;
}

export function appendCacheBuster(
  publicUrl: string,
  version: number = Date.now()
): string {
  if (!publicUrl) return publicUrl;
  const separator = publicUrl.includes('?') ? '&' : '?';
  return `${publicUrl}${separator}v=${version}`;
}

function mapSupabaseStorageError(error: unknown): string {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('row-level security') ||
    lower.includes('policy') ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden') ||
    lower.includes('jwt')
  ) {
    return 'Las políticas del bucket "cuadernos" en Supabase Storage rechazaron la operación. Verifica que el bucket sea público y tenga políticas de subida habilitadas.';
  }
  if (lower.includes('bucket') && lower.includes('not found')) {
    return 'No se encontró el bucket "cuadernos" en Supabase Storage. Créalo como bucket público.';
  }
  if (
    lower.includes('payload') ||
    lower.includes('too large') ||
    lower.includes('size')
  ) {
    return 'La imagen supera el tamaño máximo permitido en Supabase Storage.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('fetch')
  ) {
    return 'Error de red al conectar con Supabase Storage. Revisa tu conexión e intenta nuevamente.';
  }
  return msg
    ? `Error de Supabase Storage: ${msg}`
    : 'No se pudo subir la foto a Supabase Storage.';
}

function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Faltan las variables de entorno de Supabase (VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY).'
    );
  }
  return supabase;
}

async function uploadJpegToBucket(
  path: string,
  blob: Blob
): Promise<string> {
  const client = requireSupabase();

  const { error } = await client.storage
    .from(CUADERNOS_BUCKET)
    .upload(path, blob, {
      contentType: 'image/jpeg',
      cacheControl: '3600',
      upsert: true,
    });

  if (error) {
    throw new Error(mapSupabaseStorageError(error));
  }

  const { data } = client.storage.from(CUADERNOS_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error(
      'No se pudo obtener la URL pública de la foto en Supabase Storage.'
    );
  }

  return appendCacheBuster(data.publicUrl, Date.now());
}

/**
 * Sube el logo de la institución/universidad al bucket público "cuadernos"
 * bajo courses/{courseId}/logo/{timestamp}.{ext}.
 */
export async function uploadCourseLogo(
  courseId: string,
  blob: Blob,
  contentType: 'image/webp' | 'image/png' | 'image/jpeg' = 'image/webp',
  ext: 'webp' | 'png' | 'jpg' = 'webp'
): Promise<string> {
  const client = requireSupabase();
  const path = buildCourseLogoPath(courseId, Date.now(), ext);

  const { error } = await client.storage
    .from(CUADERNOS_BUCKET)
    .upload(path, blob, {
      contentType,
      cacheControl: '3600',
      upsert: true,
    });

  if (error) {
    throw new Error(mapSupabaseStorageError(error));
  }

  const { data } = client.storage.from(CUADERNOS_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error(
      'No se pudo obtener la URL pública del logo en Supabase Storage.'
    );
  }

  return data.publicUrl;
}

export async function removeCourseLogoInSupabase(
  courseId: string
): Promise<void> {
  if (!supabase || !courseId) return;
  try {
    const prefix = `courses/${courseId}/logo`;
    const { data, error } = await supabase.storage
      .from(CUADERNOS_BUCKET)
      .list(prefix, { limit: 50 });
    if (error || !data || data.length === 0) return;
    const paths = data
      .filter((item) => Boolean(item.name) && item.id !== null)
      .map((item) => `${prefix}/${item.name}`);
    if (paths.length > 0) {
      await supabase.storage.from(CUADERNOS_BUCKET).remove(paths);
    }
  } catch (err) {
    console.warn('No se pudo limpiar el logo anterior en Storage:', err);
  }
}

/**
 * Intenta eliminar archivos en el bucket "cuadernos" de forma no bloqueante.
 */
export async function removeFilesFromCuadernos(paths: string[]): Promise<void> {
  if (!supabase || paths.length === 0) return;
  try {
    await supabase.storage.from(CUADERNOS_BUCKET).remove(paths);
  } catch (err) {
    console.warn('No se pudieron eliminar archivos sobrantes en Supabase:', err);
  }
}

/**
 * Limpia todas las posibles páginas (originales y corregidas) de una entrega al eliminarla.
 */
export async function removeSubmissionFilesInSupabase(
  courseId: string,
  activityId: string,
  studentUid: string,
  explicitPaths?: string[]
): Promise<void> {
  const paths =
    explicitPaths && explicitPaths.length > 0
      ? explicitPaths
      : [1, 2, 3].flatMap((page) => [
          buildOriginalPagePath(courseId, activityId, studentUid, page),
          buildCorrectedPagePath(courseId, activityId, studentUid, page),
        ]);
  await removeFilesFromCuadernos(paths);
}

/**
 * Intento secundario no bloqueante para limpiar archivos bajo courses/{courseId}/
 * al eliminar un salón completo. Nunca lanza errores ni bloquea la eliminación en Firestore.
 */
export async function removeCourseFilesInSupabase(courseId: string): Promise<void> {
  if (!supabase || !courseId) return;

  const collectedPaths: string[] = [];
  const collectRecursive = async (prefix: string, depth: number): Promise<void> => {
    if (depth > 4) return;
    let offset = 0;
    const pageSize = 100;

    while (true) {
      const { data, error } = await supabase.storage
        .from(CUADERNOS_BUCKET)
        .list(prefix, { limit: pageSize, offset });

      if (error || !data || data.length === 0) break;

      for (const item of data) {
        if (!item.name) continue;
        const fullPath = `${prefix}/${item.name}`;
        // En Supabase Storage, las carpetas virtuales suelen tener id === null
        if (item.id === null) {
          await collectRecursive(fullPath, depth + 1);
        } else {
          collectedPaths.push(fullPath);
        }
      }

      if (data.length < pageSize) break;
      offset += pageSize;
    }
  };

  try {
    await collectRecursive(`courses/${courseId}`, 0);
    for (let i = 0; i < collectedPaths.length; i += 100) {
      const chunk = collectedPaths.slice(i, i + 100);
      await supabase.storage.from(CUADERNOS_BUCKET).remove(chunk);
    }
  } catch (err) {
    console.warn(
      'Limpieza secundaria en Supabase Storage omitida o incompleta:',
      err
    );
  }
}

/**
 * Sube entre 1 y 3 fotos originales comprimidas al bucket "cuadernos"
 * y limpia páginas sobrantes si el estudiante redujo la cantidad de fotos.
 */
export async function uploadOriginalSubmissionPages(
  courseId: string,
  activityId: string,
  studentUid: string,
  blobs: Blob[],
  onProgress?: (info: BatchUploadProgress) => void
): Promise<{ publicUrls: string[]; storagePaths: string[] }> {
  const publicUrls: string[] = [];
  const storagePaths: string[] = [];
  const totalPages = blobs.length;

  for (let i = 0; i < totalPages; i++) {
    const pageNum = i + 1;
    onProgress?.({
      overallPercent: Math.round((i / totalPages) * 100),
      currentPage: pageNum,
      totalPages,
      pagePercent: 15,
    });

    const path = buildOriginalPagePath(
      courseId,
      activityId,
      studentUid,
      pageNum
    );
    const url = await uploadJpegToBucket(path, blobs[i]);
    publicUrls.push(url);
    storagePaths.push(path);

    onProgress?.({
      overallPercent: Math.round(((i + 1) / totalPages) * 100),
      currentPage: pageNum,
      totalPages,
      pagePercent: 100,
    });
  }

  // Limpiar páginas sobrantes si antes había más páginas (ej. pasó de 3 a 1)
  if (totalPages < 3) {
    const leftoverPaths: string[] = [];
    for (let p = totalPages + 1; p <= 3; p++) {
      leftoverPaths.push(
        buildOriginalPagePath(courseId, activityId, studentUid, p)
      );
    }
    await removeFilesFromCuadernos(leftoverPaths);
  }

  return { publicUrls, storagePaths };
}

/**
 * Sube las páginas corregidas (canvas exportado a JPEG) al bucket "cuadernos"
 * con upsert: true y cache-buster ?v=timestamp.
 */
export async function uploadCorrectedSubmissionPages(
  courseId: string,
  activityId: string,
  studentUid: string,
  blobs: Blob[],
  onProgress?: (info: BatchUploadProgress) => void
): Promise<{ publicUrls: string[]; storagePaths: string[] }> {
  const publicUrls: string[] = [];
  const storagePaths: string[] = [];
  const totalPages = blobs.length;

  for (let i = 0; i < totalPages; i++) {
    const pageNum = i + 1;
    onProgress?.({
      overallPercent: Math.round((i / totalPages) * 100),
      currentPage: pageNum,
      totalPages,
      pagePercent: 15,
    });

    const path = buildCorrectedPagePath(
      courseId,
      activityId,
      studentUid,
      pageNum
    );
    const url = await uploadJpegToBucket(path, blobs[i]);
    publicUrls.push(url);
    storagePaths.push(path);

    onProgress?.({
      overallPercent: Math.round(((i + 1) / totalPages) * 100),
      currentPage: pageNum,
      totalPages,
      pagePercent: 100,
    });
  }

  if (totalPages < 3) {
    const leftoverPaths: string[] = [];
    for (let p = totalPages + 1; p <= 3; p++) {
      leftoverPaths.push(
        buildCorrectedPagePath(courseId, activityId, studentUid, p)
      );
    }
    await removeFilesFromCuadernos(leftoverPaths);
  }

  return { publicUrls, storagePaths };
}
