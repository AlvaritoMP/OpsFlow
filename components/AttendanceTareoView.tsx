import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  ClipboardList,
  Settings2,
  Download,
  Wand2,
  X,
  Table2,
  ChevronRight,
  ChevronDown,
  BookOpen,
  Eraser,
  Upload,
  Plus,
  Trash2,
} from 'lucide-react';
import { Unit } from '../types';
import {
  attendanceTareoService,
  AttendanceTareoKey,
  AttendanceTareoNovedad,
  TareoWorkerTotals,
  personnelForTareoRange,
  eachDateInRange,
  totalsToExportRow,
  TAREO_EXPORT_HEADERS,
  hourLinesOf,
} from '../services/attendanceTareoService';
import { SafeImage } from './SafeImage';
import { AttendanceTareoKeysEditor, KeyGlyph } from './AttendanceTareoKeysEditor';
import { SiaTareoImportModal } from './SiaTareoImportModal';
import { siaMarkCode } from '../services/siaTareoParser';
import { DateInput } from './DateInput';

interface AttendanceTareoViewProps {
  unit: Unit;
  importsKey: string;
  canEdit?: boolean;
}

type Step = 'novedades' | 'tareo';

const TAREO_NUMERIC_COLS = TAREO_EXPORT_HEADERS.filter(
  (h) =>
    ![
      'EMPRESA',
      'UNIDAD',
      'TIPO DE TAREO',
      'FECHA INGRESO',
      'FECHA DE CESE',
      'TIPO DOC.',
      'NRO DOC.',
      'APELLIDOS Y NOMBRES',
    ].includes(h)
);

export const AttendanceTareoView: React.FC<AttendanceTareoViewProps> = ({
  unit,
  importsKey,
  canEdit = false,
}) => {
  const [step, setStep] = useState<Step>('novedades');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [keys, setKeys] = useState<AttendanceTareoKey[]>([]);
  const [novedades, setNovedades] = useState<AttendanceTareoNovedad[]>([]);
  const [keysOpen, setKeysOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [clearingRange, setClearingRange] = useState(false);
  const [siaOpen, setSiaOpen] = useState(false);
  const [siaReload, setSiaReload] = useState(0);
  const [tipoTareo, setTipoTareo] = useState('MENSUAL');
  const [selectedCells, setSelectedCells] = useState<Set<string>>(() => new Set());
  const [selectionAnchor, setSelectionAnchor] = useState<string | null>(null);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [pickDayKeyId, setPickDayKeyId] = useState('');
  const [pickHourLines, setPickHourLines] = useState<{ keyId: string; hours: string }[]>([]);
  const [pickComment, setPickComment] = useState('');
  const [savingCell, setSavingCell] = useState(false);
  const [isDraggingSelect, setIsDraggingSelect] = useState(false);
  const dragMovedRef = React.useRef(false);

  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(() => {
    const d = new Date();
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return last.toISOString().slice(0, 10);
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [k, n] = await Promise.all([
        attendanceTareoService.listKeys(false),
        attendanceTareoService.listNovedades(unit.id, dateFrom, dateTo),
      ]);
      setKeys(k);
      setNovedades(n);
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? `${e.message} Si acabas de migrar, ejecuta también alter_attendance_tareo_two_keys_and_value.sql`
          : 'Error al cargar. ¿Ejecutaste las migraciones de tareo?'
      );
      setKeys([]);
      setNovedades([]);
    } finally {
      setLoading(false);
    }
  }, [unit.id, dateFrom, dateTo, siaReload]);

  useEffect(() => {
    void load();
  }, [load, importsKey]);

  const workers = useMemo(
    () => personnelForTareoRange(unit, dateFrom, dateTo, novedades),
    [unit, dateFrom, dateTo, novedades]
  );
  const dates = useMemo(() => eachDateInRange(dateFrom, dateTo), [dateFrom, dateTo]);
  const dayKeys = useMemo(() => keys.filter((k) => k.valueKind !== 'hours'), [keys]);
  const hoursKeys = useMemo(() => keys.filter((k) => k.valueKind === 'hours'), [keys]);
  const keyById = useMemo(() => new Map(keys.map((k) => [k.id, k])), [keys]);

  const novedadMap = useMemo(() => {
    const m = new Map<string, AttendanceTareoNovedad>();
    for (const n of novedades) m.set(`${n.resourceId}|${n.day}`, n);
    return m;
  }, [novedades]);

  const totalsMap = useMemo(
    () => attendanceTareoService.aggregateTotals(workers, novedades, keys),
    [workers, novedades, keys]
  );

  const cellKey = (resourceId: string, day: string) => `${resourceId}|${day}`;

  const parseCellKey = (key: string): { resourceId: string; day: string } => {
    const i = key.indexOf('|');
    return { resourceId: key.slice(0, i), day: key.slice(i + 1) };
  };

  const rangeCellKeys = useCallback(
    (fromKey: string, toKey: string): string[] => {
      const a = parseCellKey(fromKey);
      const b = parseCellKey(toKey);
      const ri1 = workers.findIndex((w) => w.id === a.resourceId);
      const ri2 = workers.findIndex((w) => w.id === b.resourceId);
      const di1 = dates.indexOf(a.day);
      const di2 = dates.indexOf(b.day);
      if (ri1 < 0 || ri2 < 0 || di1 < 0 || di2 < 0) return [toKey];
      const rMin = Math.min(ri1, ri2);
      const rMax = Math.max(ri1, ri2);
      const dMin = Math.min(di1, di2);
      const dMax = Math.max(di1, di2);
      const out: string[] = [];
      for (let r = rMin; r <= rMax; r++) {
        for (let d = dMin; d <= dMax; d++) {
          out.push(cellKey(workers[r].id, dates[d]));
        }
      }
      return out;
    },
    [workers, dates]
  );

  const clearSelection = useCallback(() => {
    setSelectedCells(new Set());
    setSelectionAnchor(null);
  }, []);

  useEffect(() => {
    clearSelection();
  }, [dateFrom, dateTo, unit.id, clearSelection]);

  useEffect(() => {
    if (!isDraggingSelect) return;
    const stop = () => setIsDraggingSelect(false);
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, [isDraggingSelect]);

  const openBulkEditor = (cells?: Set<string>) => {
    if (!canEdit) return;
    const set = cells || selectedCells;
    if (set.size === 0) return;
    const first = parseCellKey([...set][0]);
    const existing = novedadMap.get(cellKey(first.resourceId, first.day));
    setPickDayKeyId(existing?.dayKeyId || '');
    setPickHourLines(
      existing
        ? hourLinesOf(existing).map((line) => ({ keyId: line.keyId, hours: String(line.hours) }))
        : []
    );
    setPickComment(set.size === 1 ? existing?.comment || '' : '');
    setBulkEditOpen(true);
  };

  const handleCellMouseDown = (e: React.MouseEvent, resourceId: string, day: string) => {
    if (!canEdit || e.button !== 0) return;
    e.preventDefault();
    const key = cellKey(resourceId, day);
    dragMovedRef.current = false;

    if (e.shiftKey && selectionAnchor) {
      setSelectedCells(new Set(rangeCellKeys(selectionAnchor, key)));
      setIsDraggingSelect(false);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      setSelectedCells((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      setSelectionAnchor(key);
      setIsDraggingSelect(false);
      return;
    }

    setSelectedCells(new Set([key]));
    setSelectionAnchor(key);
    setIsDraggingSelect(true);
  };

  const handleCellMouseEnter = (resourceId: string, day: string) => {
    if (!canEdit || !isDraggingSelect || !selectionAnchor) return;
    dragMovedRef.current = true;
    const key = cellKey(resourceId, day);
    setSelectedCells(new Set(rangeCellKeys(selectionAnchor, key)));
  };

  const handleCellClick = (e: React.MouseEvent, resourceId: string, day: string) => {
    if (!canEdit) return;
    // Evitar abrir editor si fue selección por arrastre
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    const key = cellKey(resourceId, day);
    // Segundo clic en la única celda seleccionada → editar
    if (selectedCells.size === 1 && selectedCells.has(key) && !isDraggingSelect) {
      openBulkEditor(new Set([key]));
    }
  };

  const handleCellDoubleClick = (resourceId: string, day: string) => {
    if (!canEdit) return;
    const key = cellKey(resourceId, day);
    setSelectedCells(new Set([key]));
    setSelectionAnchor(key);
    openBulkEditor(new Set([key]));
  };

  const saveBulk = async () => {
    if (selectedCells.size === 0) return;
    setSavingCell(true);
    setError(null);
    try {
      const { authService } = await import('../services/authService');
      const u = await authService.getCurrentUser();
      const linesByKey = new Map<string, number>();
      for (const line of pickHourLines) {
        if (!line.keyId) throw new Error('Elige la clave de cada marca de horas.');
        const hours = line.hours.trim() === '' ? NaN : Number(line.hours);
        if (!Number.isFinite(hours) || hours < 0) {
          throw new Error('Indica horas válidas (≥ 0) en cada marca.');
        }
        linesByKey.set(line.keyId, (linesByKey.get(line.keyId) || 0) + hours);
      }
      const hourLines = [...linesByKey.entries()].map(([keyId, hours]) => ({ keyId, hours }));
      if (!pickDayKeyId && hourLines.length === 0) {
        throw new Error('Elige la asistencia del día o al menos una marca de horas.');
      }

      let ok = 0;
      for (const key of selectedCells) {
        const { resourceId, day } = parseCellKey(key);
        const prev = novedadMap.get(key);
        await attendanceTareoService.upsertNovedad({
          unitId: unit.id,
          resourceId,
          day,
          dayKeyId: pickDayKeyId || null,
          hourLines,
          comment: pickComment.trim() ? pickComment.trim() : selectedCells.size === 1 ? null : prev?.comment || null,
          source: 'manual',
          updatedBy: u?.id || null,
        });
        ok += 1;
      }
      setBulkEditOpen(false);
      clearSelection();
      setMessage(
        ok === 1 ? 'Novedad guardada' : `Clave aplicada a ${ok} celdas`
      );
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setSavingCell(false);
    }
  };

  const clearBulk = useCallback(async () => {
    if (selectedCells.size === 0) return;
    if (
      selectedCells.size > 1 &&
      !confirm(`¿Limpiar novedades de ${selectedCells.size} celdas?`)
    ) {
      return;
    }
    setSavingCell(true);
    try {
      for (const key of selectedCells) {
        const { resourceId, day } = parseCellKey(key);
        await attendanceTareoService.clearNovedad(unit.id, resourceId, day);
      }
      setBulkEditOpen(false);
      const n = selectedCells.size;
      clearSelection();
      setMessage(n === 1 ? 'Celda limpiada' : `Se limpiaron ${n} celdas`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo limpiar');
    } finally {
      setSavingCell(false);
    }
  }, [selectedCells, unit.id, clearSelection, load]);

  const clearOneCell = useCallback(
    async (resourceId: string, day: string) => {
      if (!canEdit) return;
      setSavingCell(true);
      setError(null);
      try {
        await attendanceTareoService.clearNovedad(unit.id, resourceId, day);
        setSelectedCells((prev) => {
          const next = new Set(prev);
          next.delete(cellKey(resourceId, day));
          return next;
        });
        setMessage('Celda limpiada');
        await load();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'No se pudo limpiar');
      } finally {
        setSavingCell(false);
      }
    },
    [canEdit, unit.id, load]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (bulkEditOpen) setBulkEditOpen(false);
        else clearSelection();
        return;
      }
      if (bulkEditOpen || keysOpen || !canEdit) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedCells.size > 0) {
        e.preventDefault();
        void clearBulk();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bulkEditOpen, keysOpen, canEdit, selectedCells.size, clearSelection, clearBulk]);

  const headerLabel = (iso: string) => {
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso;
    return `${m[3]}/${m[2]}`;
  };

  const handleSuggest = async () => {
    if (!canEdit) return;
    setSuggesting(true);
    setError(null);
    try {
      const { authService } = await import('../services/authService');
      const u = await authService.getCurrentUser();
      const n = await attendanceTareoService.suggestFromConsolidated(
        unit,
        dateFrom,
        dateTo,
        u?.id || null
      );
      setMessage(
        n > 0
          ? `Se autocompletaron ${n} celda(s) vacía(s). Las celdas que ya tenían tareo no se modificaron.`
          : 'No había celdas vacías para sugerir (o no hay datos de consolidado/vacaciones). El tareo ya cargado se mantiene.'
      );
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al autocompletar');
    } finally {
      setSuggesting(false);
    }
  };

  const handleClearRange = async () => {
    if (!canEdit || !dateFrom || !dateTo || dateFrom > dateTo) return;
    setClearingRange(true);
    setError(null);
    try {
      const plan = await attendanceTareoService.planClearRange(unit.id, dateFrom, dateTo);
      const total = plan.clearIds.length + plan.stripDayIds.length;
      const kept = `Se conservan ${plan.keptMattermost} de Mattermost, ${plan.keptSia} de SIA y ${plan.keptOther} de otras novedades.`;
      if (total === 0) {
        setMessage(
          plan.keptMattermost + plan.keptSia + plan.keptOther === 0
            ? 'No hay marcas de importación en este rango.'
            : `No hay marcas de importación para limpiar. ${kept}`
        );
        return;
      }
      const fromLabel = dateFrom.split('-').reverse().join('/');
      const toLabel = dateTo.split('-').reverse().join('/');
      const ok = window.confirm(
        `¿Limpiar ${total} marca${total === 1 ? '' : 's'} de asistencia del ${fromLabel} al ${toLabel}?\n\nSolo se quitan las que autocompletó el Consolidado o las que se cargaron a mano como turno. No se borran Mattermost ni las novedades importadas de SIA. ${kept}`
      );
      if (!ok) return;
      await attendanceTareoService.applyClearRange(unit.id, dateFrom, dateTo, plan);
      const hoursNote =
        plan.stripDayIds.length > 0
          ? ` En ${plan.stripDayIds.length} se quitó la clave del día y se dejaron las horas.`
          : '';
      setMessage(`Se limpiaron ${total} celdas. ${kept}${hoursNote}`);
      clearSelection();
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo limpiar el rango');
    } finally {
      setClearingRange(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await attendanceTareoService.exportNominaTareo({
        unit,
        dateFrom,
        dateTo,
        tipoTareo,
      });
      setMessage('Excel de Tareo para nóminas descargado.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al exportar');
    } finally {
      setExporting(false);
    }
  };

  const handleExportNovedades = async () => {
    setExporting(true);
    setError(null);
    try {
      await attendanceTareoService.exportNovedades({
        unit,
        dateFrom,
        dateTo,
      });
      setMessage('Excel de Novedades descargado (Matriz con emoticonos y totales por marca + Detalle + Leyenda).');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al exportar novedades');
    } finally {
      setExporting(false);
    }
  };

  const workerName = (id: string) => workers.find((w) => w.id === id)?.name || id;

  const exportPreviewRows = useMemo(() => {
    const empresa = unit.clientName || '';
    return workers.map((w) => {
      const t = totalsMap.get(w.id) as TareoWorkerTotals;
      return totalsToExportRow(w, t, { empresa, unidad: unit.name, tipoTareo });
    });
  }, [workers, totalsMap, unit.clientName, unit.name, tipoTareo]);

  return (
    <div className="space-y-4 p-4 md:p-6 border-t border-slate-100 bg-slate-50/50">
      <div className="flex flex-col gap-1">
        <h4 className="font-bold text-slate-800 flex items-center gap-2 text-lg">
          <ClipboardList size={22} className="text-teal-700" />
          Tareo
        </h4>
        <p className="text-sm text-slate-600 max-w-3xl">
          <strong>Paso 1 — Novedades:</strong> marca cada día con hasta 2 iconos/claves (días + horas).{' '}
          <strong>Paso 2 — Tareo:</strong> suma los valores de esas claves en las columnas de nóminas. El informe
          asistencial de SIA se importa aquí con las claves de OpsFlow; los días sin novedad quedan libres para
          Autocompletar vacías.
        </p>
      </div>

      <div className="flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 w-full md:w-fit gap-1 shadow-sm">
        <button
          type="button"
          onClick={() => setStep('novedades')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium ${
            step === 'novedades' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          1. Novedades
        </button>
        <ChevronRight size={16} className="self-center text-slate-300 hidden sm:block" />
        <button
          type="button"
          onClick={() => setStep('tareo')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium ${
            step === 'tareo' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Table2 size={16} /> 2. Tareo
        </button>
      </div>

      <div className="flex flex-wrap gap-3 items-end bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Desde</label>
          <DateInput
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            value={dateFrom}
            max={dateTo}
            onChange={setDateFrom}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Hasta</label>
          <DateInput
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            value={dateTo}
            min={dateFrom}
            onChange={setDateTo}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo de tareo</label>
          <input
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-36"
            value={tipoTareo}
            onChange={(e) => setTipoTareo(e.target.value)}
          />
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 text-sm font-medium text-teal-800 hover:text-teal-950 px-3 py-2 rounded-lg border border-teal-200 bg-teal-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          Actualizar
        </button>
        <button
          type="button"
          onClick={() => setKeysOpen(true)}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900 px-3 py-2 rounded-lg border border-slate-200 bg-white"
        >
          <Settings2 size={16} />
          Editor de claves
        </button>
        {step === 'novedades' && keys.length > 0 && (
          <button
            type="button"
            onClick={() => setLegendOpen((v) => !v)}
            className={`inline-flex items-center gap-2 text-sm font-medium px-3 py-2 rounded-lg border ${
              legendOpen
                ? 'border-teal-300 bg-teal-50 text-teal-900'
                : 'border-slate-200 bg-white text-slate-700 hover:text-slate-900'
            }`}
          >
            <BookOpen size={16} />
            Leyenda
            <ChevronDown size={14} className={`transition ${legendOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
        {step === 'novedades' && canEdit && (
          <button
            type="button"
            onClick={() => void handleSuggest()}
            disabled={suggesting || loading}
            title="Solo rellena celdas vacías con el Consolidado. No modifica el tareo ya cargado ni lo importado de SIA."
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-800 hover:text-indigo-950 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 disabled:opacity-50"
          >
            <Wand2 size={16} />
            {suggesting ? 'Autocompletando…' : 'Autocompletar vacías'}
          </button>
        )}
        {step === 'novedades' && canEdit && (
          <button
            type="button"
            onClick={() => setSiaOpen(true)}
            disabled={loading || suggesting}
            title="Importa el informe asistencial de SIA. No pisa el tareo manual. Los días sin novedad quedan para el Consolidado."
            className="inline-flex items-center gap-2 text-sm font-medium text-teal-900 hover:text-teal-950 px-3 py-2 rounded-lg border border-teal-300 bg-white disabled:opacity-50"
          >
            <Upload size={16} />
            Importar SIA
          </button>
        )}
        {step === 'novedades' && canEdit && (
          <button
            type="button"
            onClick={() => void handleClearRange()}
            disabled={clearingRange || loading || suggesting || !dateFrom || !dateTo}
            title="Quita las marcas de asistencia del rango, autocompletadas o puestas a mano. No borra Mattermost ni lo importado de SIA."
            className="inline-flex items-center gap-2 text-sm font-medium text-red-800 hover:text-red-950 px-3 py-2 rounded-lg border border-red-200 bg-red-50 disabled:opacity-50"
          >
            <Eraser size={16} />
            {clearingRange ? 'Limpiando…' : 'Limpiar rango'}
          </button>
        )}
        {step === 'novedades' && (
          <button
            type="button"
            onClick={() => void handleExportNovedades()}
            disabled={exporting || loading || workers.length === 0}
            className="inline-flex items-center gap-2 text-sm font-medium text-white px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50"
          >
            <Download size={16} />
            {exporting ? 'Exportando…' : 'Exportar novedades'}
          </button>
        )}
        {step === 'tareo' && (
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting || loading || workers.length === 0}
            className="inline-flex items-center gap-2 text-sm font-medium text-white px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50"
          >
            <Download size={16} />
            {exporting ? 'Exportando…' : 'Exportar Excel nómina'}
          </button>
        )}
      </div>

      {legendOpen && keys.length > 0 && step === 'novedades' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h5 className="text-sm font-bold text-slate-700">Leyenda de claves</h5>
            <button
              type="button"
              onClick={() => setLegendOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Ocultar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {keys.map((k) => (
              <div
                key={k.id}
                className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-2.5 py-2 text-sm"
              >
                <KeyGlyph icon={k.icon} size="lg" title={k.name} />
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-700">{k.code}</div>
                  <div className="text-xs text-slate-500 truncate">{k.name}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {message && (
        <div className="rounded-lg px-4 py-3 text-sm bg-emerald-50 text-emerald-900 border border-emerald-200">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg px-4 py-3 text-sm bg-red-50 text-red-900 border border-red-200">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 py-10 text-center">Cargando…</p>
      ) : workers.length === 0 ? (
        <p className="text-sm text-slate-500 py-6">No hay personal activo en esta unidad.</p>
      ) : step === 'novedades' ? (
        dates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-slate-500 text-sm">
            Elige un rango de fechas válido.
          </div>
        ) : (
          <div className="space-y-3">
            {canEdit && (
              <p className="text-xs text-slate-500">
                Selección: clic / arrastrar / Shift / Ctrl+clic · doble clic o «Aplicar clave» ·{' '}
                <strong>Limpiar celdas</strong> o tecla Supr/Backspace · icono goma en celda con dato.
              </p>
            )}
            {canEdit && selectedCells.size > 0 && (
              <div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 shadow-sm">
                <span className="text-sm font-semibold text-teal-900">
                  {selectedCells.size} celda{selectedCells.size === 1 ? '' : 's'} seleccionada
                  {selectedCells.size === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() => openBulkEditor()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"
                >
                  Aplicar clave
                </button>
                <button
                  type="button"
                  onClick={() => void clearBulk()}
                  disabled={savingCell}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <Eraser size={14} />
                  Limpiar celdas
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
                >
                  Limpiar selección
                </button>
              </div>
            )}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto select-none">
              <table className="text-sm w-full border-collapse min-w-max">
                <thead>
                  <tr className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <th className="sticky left-0 z-20 bg-slate-50 text-left px-3 py-2 border-r border-slate-200 min-w-[200px] shadow-[2px_0_0_0_rgb(226,232,240)]">
                      Trabajador
                    </th>
                    {dates.map((iso) => (
                      <th
                        key={iso}
                        className="px-1.5 py-2 text-center font-semibold text-slate-600 whitespace-nowrap"
                        title={iso}
                      >
                        <span className="font-mono text-[11px]">{headerLabel(iso)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workers.map((w) => (
                    <tr key={w.id} className="group hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 px-3 py-2 border-r border-slate-100 min-w-[200px] max-w-[260px] shadow-[2px_0_0_0_rgb(241,245,249)]">
                        <div className="flex items-center gap-2 min-w-0">
                          {w.image ? (
                            <SafeImage
                              src={w.image}
                              alt={w.name}
                              className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
                              bucket={undefined}
                              fallback={
                                <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-600">
                                  {(w.name || '?')
                                    .split(/\s+/)
                                    .slice(0, 2)
                                    .map((x) => x[0]?.toUpperCase())
                                    .join('')}
                                </div>
                              }
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-600 shrink-0">
                              {(w.name || '?')
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((x) => x[0]?.toUpperCase())
                                .join('')}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{w.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono truncate">{w.dni || '—'}</div>
                          </div>
                        </div>
                      </td>
                      {dates.map((iso) => {
                        const key = cellKey(w.id, iso);
                        const selected = selectedCells.has(key);
                        const n = novedadMap.get(key);
                        const dayKey = n?.dayKeyId ? keyById.get(n.dayKeyId) || n.dayKey : undefined;
                        const hoursKey = n?.hoursKeyId
                          ? keyById.get(n.hoursKeyId) || n.hoursKey
                          : undefined;
                        const hourParts = (n?.hourLines?.length ? n.hourLines : hoursKey
                          ? [{ keyId: hoursKey.id, hours: n?.hoursValue ?? 0 }]
                          : []
                        )
                          .map((line) => {
                            const key = keyById.get(line.keyId) || (line.keyId === hoursKey?.id ? hoursKey : undefined);
                            return key ? { key, hours: line.hours } : null;
                          })
                          .filter((line): line is { key: AttendanceTareoKey; hours: number } => !!line);
                        return (
                          <td
                            key={iso}
                            className={`px-0.5 py-1 text-center align-middle relative ${
                              selected ? 'bg-teal-100/80' : ''
                            }`}
                            onMouseEnter={() => handleCellMouseEnter(w.id, iso)}
                          >
                            <div className="relative inline-flex flex-col items-center group/cell">
                              <button
                                type="button"
                                disabled={!canEdit}
                                onMouseDown={(e) => handleCellMouseDown(e, w.id, iso)}
                                onClick={(e) => handleCellClick(e, w.id, iso)}
                                onDoubleClick={() => handleCellDoubleClick(w.id, iso)}
                                className={`mx-auto flex flex-col items-center gap-0.5 rounded-md px-0.5 py-0.5 transition ${
                                  canEdit ? 'cursor-pointer' : 'cursor-default'
                                } ${
                                  selected
                                    ? 'ring-2 ring-teal-500 bg-teal-50'
                                    : canEdit
                                      ? 'hover:ring-2 hover:ring-teal-300'
                                      : ''
                                }`}
                                title={
                                  dayKey || hourParts.length
                                    ? [
                                        dayKey ? `${dayKey.name} (${dayKey.valueAmount} d)` : null,
                                        ...hourParts.map((part) => `${part.key.name} (${part.hours} h)`),
                                        n?.source === 'sia'
                                          ? `SIA${siaMarkCode(n.comment) ? ` · código ${siaMarkCode(n.comment)}` : ''}`
                                          : n?.source === 'suggested'
                                            ? 'Autocompletado del Consolidado'
                                            : null,
                                        (n?.comment || '')
                                          .replace(/\s*\[mm:[0-9a-f-]+\]/gi, '')
                                          .replace(/\s*\[sia:[^\]]+\]/gi, '')
                                          .trim() || null,
                                      ]
                                        .filter(Boolean)
                                        .join('\n')
                                    : canEdit
                                      ? 'Clic para seleccionar · doble clic para editar'
                                      : 'Sin novedad'
                                }
                              >
                                {dayKey || hourParts.length ? (
                                  <>
                                    {dayKey ? (
                                      <KeyGlyph icon={dayKey.icon} size="md" title={dayKey.name} />
                                    ) : (
                                      <span className="h-4 w-4" />
                                    )}
                                    {hourParts.map((part) => (
                                      <span
                                        key={part.key.id}
                                        className="inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums text-slate-600"
                                      >
                                        <KeyGlyph icon={part.key.icon} size="sm" title={part.key.name} />
                                        {part.hours}h
                                      </span>
                                    ))}
                                  </>
                                ) : (
                                  <span className="inline-flex items-center justify-center min-w-[1.75rem] h-7 px-1 rounded-md text-xs text-slate-300 border border-dashed border-slate-200">
                                    —
                                  </span>
                                )}
                              </button>
                              {canEdit && (dayKey || hourParts.length) ? (
                                <button
                                  type="button"
                                  title="Limpiar celda"
                                  disabled={savingCell}
                                  className="absolute -top-1 -right-1 hidden group-hover/cell:inline-flex h-5 w-5 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 shadow-sm"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                  }}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    void clearOneCell(w.id, iso);
                                  }}
                                >
                                  <Eraser size={11} />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        )
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 text-sm text-slate-600">
            Tareo consolidado: cada columna suma los <strong>valores de las claves</strong> de las novedades del
            período (no son las claves mismas).
          </div>
          <div className="overflow-x-auto">
            <table className="text-xs w-full border-collapse min-w-max">
              <thead>
                <tr className="bg-emerald-50 text-[10px] uppercase text-emerald-900 border-b border-emerald-100">
                  <th className="sticky left-0 z-20 bg-emerald-50 text-left px-3 py-2 border-r border-emerald-100 min-w-[160px]">
                    Trabajador
                  </th>
                  <th className="px-2 py-2 text-left whitespace-nowrap">NRO DOC.</th>
                  {TAREO_NUMERIC_COLS.map((h) => (
                    <th key={h} className="px-2 py-2 text-center whitespace-nowrap max-w-[7rem]" title={h}>
                      <span className="line-clamp-3 leading-tight">{h}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exportPreviewRows.map((row, idx) => {
                  const w = workers[idx];
                  return (
                    <tr key={w.id} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-100 font-medium text-slate-800 max-w-[200px] truncate">
                        {String(row['APELLIDOS Y NOMBRES'] || w.name)}
                      </td>
                      <td className="px-2 py-2 font-mono text-slate-600 whitespace-nowrap">
                        {String(row['NRO DOC.'] || '')}
                      </td>
                      {TAREO_NUMERIC_COLS.map((h) => (
                        <td key={h} className="px-2 py-2 text-center tabular-nums text-slate-800">
                          {Number(row[h] || 0)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {bulkEditOpen && selectedCells.size > 0 && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div>
                <h5 className="font-bold text-slate-800">
                  {selectedCells.size === 1 ? 'Novedad del día' : `Aplicar clave a ${selectedCells.size} celdas`}
                </h5>
                <p className="text-xs text-slate-500">
                  {selectedCells.size === 1
                    ? (() => {
                        const c = parseCellKey([...selectedCells][0]);
                        return `${workerName(c.resourceId)} · ${headerLabel(c.day)}`;
                      })()
                    : 'Estas marcas se escriben en todas las celdas seleccionadas'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkEditOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Asistencia del día
                </label>
                <select
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  value={pickDayKeyId}
                  onChange={(e) => setPickDayKeyId(e.target.value)}
                >
                  <option value="">— Sin asistencia —</option>
                  {dayKeys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.code} — {k.name} (valor {k.valueAmount})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-600">
                    Horas del mismo día
                  </label>
                  <button
                    type="button"
                    className="text-xs font-medium text-teal-800 hover:text-teal-950 inline-flex items-center gap-1"
                    onClick={() =>
                      setPickHourLines((lines) => [
                        ...lines,
                        { keyId: hoursKeys[0]?.id || '', hours: '' },
                      ])
                    }
                  >
                    <Plus size={13} />
                    Agregar marca
                  </button>
                </div>
                {pickHourLines.length === 0 ? (
                  <p className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg px-3 py-2">
                    Sin horas. Agrega una marca por cada tipo: 25%, 35%, nocturna o feriado.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pickHourLines.map((line, index) => (
                      <div key={index} className="flex gap-2 items-center">
                        <select
                          className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-2 text-sm"
                          value={line.keyId}
                          onChange={(e) =>
                            setPickHourLines((lines) =>
                              lines.map((item, i) => (i === index ? { ...item, keyId: e.target.value } : item))
                            )
                          }
                        >
                          <option value="">— Clave de horas —</option>
                          {hoursKeys.map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.code} — {k.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          placeholder="h"
                          className="w-20 border border-slate-300 rounded-lg px-2 py-2 text-sm"
                          value={line.hours}
                          onChange={(e) =>
                            setPickHourLines((lines) =>
                              lines.map((item, i) => (i === index ? { ...item, hours: e.target.value } : item))
                            )
                          }
                        />
                        <button
                          type="button"
                          title="Quitar esta marca"
                          className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50"
                          onClick={() => setPickHourLines((lines) => lines.filter((_, i) => i !== index))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Comentario (opcional)</label>
                <textarea
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm min-h-[70px]"
                  value={pickComment}
                  onChange={(e) => setPickComment(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2 justify-between pt-1">
                <button
                  type="button"
                  onClick={() => void clearBulk()}
                  disabled={savingCell}
                  className="text-sm text-red-700 hover:text-red-900 disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <Eraser size={14} />
                  Limpiar celda{selectedCells.size > 1 ? 's' : ''}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkEditOpen(false)}
                    className="px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveBulk()}
                    disabled={savingCell || (!pickDayKeyId && pickHourLines.length === 0)}
                    className="px-3 py-2 text-sm rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {savingCell
                      ? 'Guardando…'
                      : selectedCells.size === 1
                        ? 'Guardar'
                        : `Aplicar a ${selectedCells.size}`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <AttendanceTareoKeysEditor
        open={keysOpen}
        onClose={() => setKeysOpen(false)}
        canEdit={canEdit}
        onKeysChanged={() => void load()}
      />
      <SiaTareoImportModal
        open={siaOpen}
        unit={unit}
        canEdit={canEdit}
        onClose={() => setSiaOpen(false)}
        onImported={(result, text) => {
          setDateFrom(result.periodFrom);
          setDateTo(result.periodTo);
          setMessage(text);
          setSiaOpen(false);
          setSiaReload((value) => value + 1);
        }}
      />
    </div>
  );
};
