import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  X,
  FileCheck2,
  Download,
  CheckCheck,
  Calendar,
  UserPlus,
} from 'lucide-react';
import type {
  AttendanceDoc,
  AttendanceEntry,
  AttendanceStatus,
  Course,
  CourseMember,
} from '../types';
import {
  formatDateKeyNumeric,
  formatDateKeyShortEs,
  getLocalMonthKey,
  toLocalDateKey,
} from '../utils/dateUtils';
import {
  buildCsvWithBom,
  calculateAttendancePercentage,
} from '../utils/gradingUtils';

interface AttendanceViewProps {
  course: Course;
  members: CourseMember[];
  attendanceDocs: AttendanceDoc[];
  onSaveDayRecords: (
    dateKey: string,
    records: Record<string, AttendanceEntry>
  ) => Promise<void>;
  onAddManualMember: (name: string, idCode?: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  activeClass: string;
  icon: React.ReactNode;
}> = [
  {
    value: 'presente',
    label: 'Presente',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
    icon: <Check className="w-4 h-4" />,
  },
  {
    value: 'tarde',
    label: 'Tarde',
    activeClass: 'bg-amber-600 text-white border-amber-600',
    icon: <Clock className="w-4 h-4" />,
  },
  {
    value: 'ausente',
    label: 'Ausente',
    activeClass: 'bg-red-600 text-white border-red-600',
    icon: <X className="w-4 h-4" />,
  },
  {
    value: 'justificado',
    label: 'Justificado',
    activeClass: 'bg-indigo-600 text-white border-indigo-600',
    icon: <FileCheck2 className="w-4 h-4" />,
  },
];

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  course,
  members,
  attendanceDocs,
  onSaveDayRecords,
  onAddManualMember,
  onNotify,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    toLocalDateKey(new Date())
  );
  const [viewMode, setViewMode] = useState<'diario' | 'mensual'>('diario');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getLocalMonthKey(new Date())
  );
  const [quickName, setQuickName] = useState('');
  const [quickIdCode, setQuickIdCode] = useState('');
  const [addingManual, setAddingManual] = useState(false);

  const activeMembers = useMemo(
    () => members.filter((m) => m.active),
    [members]
  );

  const currentDayRecords = useMemo(() => {
    const found = attendanceDocs.find((d) => d.date === selectedDate);
    return found?.records || {};
  }, [attendanceDocs, selectedDate]);

  const handleSetStatus = async (memberId: string, status: AttendanceStatus) => {
    const existing = currentDayRecords[memberId];
    const nextRecords: Record<string, AttendanceEntry> = {
      ...currentDayRecords,
      [memberId]: {
        status,
        note: existing?.note || '',
      },
    };
    await onSaveDayRecords(selectedDate, nextRecords);
  };

  const handleNoteChange = async (memberId: string, note: string) => {
    const existing = currentDayRecords[memberId];
    const nextRecords: Record<string, AttendanceEntry> = {
      ...currentDayRecords,
      [memberId]: {
        status: existing?.status || 'presente',
        note,
      },
    };
    await onSaveDayRecords(selectedDate, nextRecords);
  };

  const handleMarkAllPresent = async () => {
    if (activeMembers.length === 0) return;
    const nextRecords: Record<string, AttendanceEntry> = { ...currentDayRecords };
    for (const member of activeMembers) {
      nextRecords[member.id] = {
        status: 'presente',
        note: currentDayRecords[member.id]?.note || '',
      };
    }
    await onSaveDayRecords(selectedDate, nextRecords);
    onNotify(
      'success',
      `Se marcaron ${activeMembers.length} estudiantes como presentes.`
    );
  };

  const handleQuickAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) {
      onNotify('error', 'Ingresa el nombre del estudiante.');
      return;
    }
    setAddingManual(true);
    try {
      await onAddManualMember(quickName.trim(), quickIdCode.trim());
      setQuickName('');
      setQuickIdCode('');
      onNotify('success', 'Estudiante agregado a la lista del salón.');
    } finally {
      setAddingManual(false);
    }
  };

  const handleExportCsv = () => {
    const sortedDocs = [...attendanceDocs].sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    const headers = [
      'ID / Cuenta',
      'Estudiante',
      ...sortedDocs.map((d) => formatDateKeyNumeric(d.date)),
      '% Asistencia',
    ];

    const rows = activeMembers.map((member) => {
      const pct = calculateAttendancePercentage(member.id, attendanceDocs);
      return [
        member.studentIdCode || (member.studentUid ? 'Con cuenta' : 'Manual'),
        member.name,
        ...sortedDocs.map((dayDoc) => {
          const entry = dayDoc.records?.[member.id];
          if (!entry) return '-';
          const mapLabel: Record<AttendanceStatus, string> = {
            presente: 'Presente',
            tarde: 'Tarde',
            ausente: 'Ausente',
            justificado: 'Justificado',
          };
          return entry.note
            ? `${mapLabel[entry.status]} (${entry.note})`
            : mapLabel[entry.status];
        }),
        pct !== null ? `${pct}%` : '-',
      ];
    });

    const csv = buildCsvWithBom(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `asistencia_${course.joinCode}_${selectedDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'CSV de asistencia exportado (UTF-8 para Excel).');
  };

  const dayStats = useMemo(() => {
    let presente = 0;
    let tarde = 0;
    let ausente = 0;
    let justificado = 0;
    for (const m of activeMembers) {
      const st = currentDayRecords[m.id]?.status;
      if (st === 'presente') presente++;
      else if (st === 'tarde') tarde++;
      else if (st === 'ausente') ausente++;
      else if (st === 'justificado') justificado++;
    }
    return { presente, tarde, ausente, justificado };
  }, [activeMembers, currentDayRecords]);

  const monthlySummary = useMemo(() => {
    const monthDocs = attendanceDocs.filter((d) =>
      d.date.startsWith(selectedMonth)
    );
    return activeMembers.map((member) => {
      let presente = 0;
      let tarde = 0;
      let ausente = 0;
      let justificado = 0;
      for (const dayDoc of monthDocs) {
        const entry = dayDoc.records?.[member.id];
        if (!entry) continue;
        if (entry.status === 'presente') presente++;
        else if (entry.status === 'tarde') tarde++;
        else if (entry.status === 'ausente') ausente++;
        else if (entry.status === 'justificado') justificado++;
      }
      const pct = calculateAttendancePercentage(member.id, monthDocs);
      return { member, presente, tarde, ausente, justificado, pct };
    });
  }, [attendanceDocs, activeMembers, selectedMonth]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Asistencia del Salón
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {course.name}
            {course.section ? ` — ${course.section}` : ''} · Lista mixta (alumnos con
            cuenta y registros manuales)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('diario')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'diario'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Registro diario
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mensual')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'mensual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resumen mensual
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activeMembers.length === 0}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-800 text-sm font-medium rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Agregar estudiante manual desde el día 1 */}
      <form
        onSubmit={handleQuickAddStudent}
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3"
      >
        <div className="flex-1">
          <label
            htmlFor="quick-manual-name"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Agregar estudiante manual a la lista (sin cuenta aún)
          </label>
          <input
            id="quick-manual-name"
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder="Nombre y apellido del estudiante"
            className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>
        <div className="sm:w-36">
          <label
            htmlFor="quick-manual-id"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            ID / Lista (opcional)
          </label>
          <input
            id="quick-manual-id"
            type="text"
            value={quickIdCode}
            onChange={(e) => setQuickIdCode(e.target.value)}
            placeholder="Ej. N.º 12"
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>
        <button
          type="submit"
          disabled={addingManual}
          className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>{addingManual ? 'Agregando...' : 'Agregar a lista'}</span>
        </button>
      </form>

      {viewMode === 'diario' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="attendance-date"
                className="text-sm font-medium text-slate-700 flex items-center gap-2"
              >
                <Calendar className="w-4 h-4 text-indigo-700" />
                <span>Fecha:</span>
              </label>
              <input
                id="attendance-date"
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <span className="text-xs text-slate-500">
                {formatDateKeyShortEs(selectedDate)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
              <div className="text-xs text-slate-600 tabular-nums flex items-center gap-2">
                <span className="text-emerald-700 font-medium">
                  {dayStats.presente} P
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-medium">
                  {dayStats.tarde} T
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-red-700 font-medium">
                  {dayStats.ausente} A
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-indigo-700 font-medium">
                  {dayStats.justificado} J
                </span>
              </div>
              <button
                type="button"
                disabled={activeMembers.length === 0}
                onClick={handleMarkAllPresent}
                className="min-h-[44px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Marcar todos presentes</span>
              </button>
            </div>
          </div>

          {activeMembers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-800">
                Todavía no hay estudiantes inscritos
              </p>
              <p className="text-xs text-slate-500">
                Agrega un estudiante arriba para comenzar a pasar lista o comparte el
                código <span className="font-mono font-bold">{course.joinCode}</span>.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {activeMembers.map((member) => {
                const entry = currentDayRecords[member.id];
                const currentStatus = entry?.status;
                return (
                  <div
                    key={member.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {member.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {member.studentUid ? 'Cuenta vinculada' : 'Registro manual'}
                        {member.studentIdCode ? ` · ${member.studentIdCode}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div
                        className="grid grid-cols-2 sm:flex items-center gap-1.5"
                        role="group"
                        aria-label={`Asistencia de ${member.name}`}
                      >
                        {STATUS_OPTIONS.map((opt) => {
                          const isSelected = currentStatus === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleSetStatus(member.id, opt.value)}
                              aria-pressed={isSelected}
                              className={`min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                                isSelected
                                  ? opt.activeClass
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {opt.icon}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="text"
                        aria-label={`Observación de asistencia para ${member.name}`}
                        value={entry?.note || ''}
                        onChange={(e) => handleNoteChange(member.id, e.target.value)}
                        placeholder="Observación breve..."
                        className="min-h-[44px] sm:w-48 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label
                htmlFor="attendance-month"
                className="text-sm font-medium text-slate-700"
              >
                Mes de consulta:
              </label>
              <input
                id="attendance-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <p className="text-xs text-slate-500">
              Porcentaje incluye Presente, Tarde y Justificado sobre días registrados.
            </p>
          </div>

          {activeMembers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              Todavía no hay estudiantes inscritos.
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Estudiante</th>
                    <th className="py-3 px-3 text-right">Presente</th>
                    <th className="py-3 px-3 text-right">Tarde</th>
                    <th className="py-3 px-3 text-right">Ausente</th>
                    <th className="py-3 px-3 text-right">Justificado</th>
                    <th className="py-3 px-4 text-right">% Asistencia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {monthlySummary.map((row) => (
                    <tr key={row.member.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">
                          {row.member.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {row.member.studentUid ? 'Con cuenta' : 'Manual'}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-emerald-700 font-medium">
                        {row.presente}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-amber-700 font-medium">
                        {row.tarde}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-red-700 font-medium">
                        {row.ausente}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-indigo-700 font-medium">
                        {row.justificado}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900">
                        {row.pct !== null ? `${row.pct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
