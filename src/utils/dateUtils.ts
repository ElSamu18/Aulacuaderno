const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const WEEKDAY_SHORT_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/**
 * Devuelve la clave YYYY-MM-DD en la hora LOCAL del dispositivo.
 * Nunca utiliza toISOString() para evitar desfases por zona horaria UTC.
 */
export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parsea una clave YYYY-MM-DD en un objeto Date a medianoche local.
 */
export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/**
 * Devuelve las últimas `count` fechas escolares (lunes a viernes),
 * terminando en `referenceDate` (o el día hábil inmediatamente anterior si es fin de semana).
 */
export function getRecentSchoolDays(
  count: number,
  referenceDate: Date = new Date()
): string[] {
  const result: string[] = [];
  const cursor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  while (result.length < count) {
    const dayOfWeek = cursor.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      result.unshift(toLocalDateKey(cursor));
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return result;
}

/**
 * Suma días a una clave YYYY-MM-DD en hora local.
 */
export function addDaysToLocalKey(dateKey: string, deltaDays: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateKey(d);
}

/**
 * Formatea una clave YYYY-MM-DD de forma legible en español (ej. "jue 17 dic").
 */
export function formatDateKeyShortEs(dateKey: string): string {
  const d = parseLocalDateKey(dateKey);
  const weekday = WEEKDAY_SHORT_ES[d.getDay()];
  const day = d.getDate();
  const month = MONTH_SHORT_ES[d.getMonth()];
  return `${weekday} ${day} ${month}`;
}

/**
 * Formatea una fecha YYYY-MM-DD completa (ej. "17/12/2026").
 */
export function formatDateKeyNumeric(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}/${m}/${y}`;
}

/**
 * Formatea un timestamp ISO o local a fecha y hora legible en hora local del dispositivo.
 */
export function formatDateTimeLocalEs(isoOrDateString: string): string {
  const d = new Date(isoOrDateString);
  if (Number.isNaN(d.getTime())) return isoOrDateString;
  const day = d.getDate();
  const month = MONTH_SHORT_ES[d.getMonth()];
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month}, ${hours}:${mins}`;
}

/**
 * Devuelve la clave YYYY-MM del mes actual en hora local.
 */
export function getLocalMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
