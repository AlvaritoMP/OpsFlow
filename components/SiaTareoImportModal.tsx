import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Save, Upload, X } from 'lucide-react';
import { Unit } from '../types';
import {
  attendanceTareoService,
  AttendanceTareoKey,
  AttendanceTareoNovedad,
  TAREO_PAYROLL_FIELD_OPTIONS,
  TareoPayrollField,
  resolveKeyEmoji,
} from '../services/attendanceTareoService';
import {
  buildSiaImportPlan,
  catalogHoursRule,
  formatSiaImportMessage,
  homologatedResolutions,
  siaTareoImportService,
  SiaImportResult,
  SiaResolution,
  stationMatchesUnit,
} from '../services/siaTareoImport';
import {
  compareSiaCodes,
  normalizeSiaCode,
  ParsedSiaTareoReport,
  parseSiaTareoFile,
} from '../services/siaTareoParser';
interface SiaTareoImportModalProps {
  open: boolean;
  unit: Unit;
  canEdit: boolean;
  onClose: () => void;
  onImported: (result: SiaImportResult, message: string) => void;
}

interface NomenclatureRow extends SiaResolution {
  count: number;
  inFile: boolean;
}

const EMPTY_DRAFT = {
  code: '',
  name: '',
  payrollField: 'none' as TareoPayrollField,
  countsAsPresentismo: false,
};

function formatIso(iso: string | null): string {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function toRow(resolution: SiaResolution, count = 0, inFile = false): NomenclatureRow {
  return { ...resolution, count, inFile };
}

export const SiaTareoImportModal: React.FC<SiaTareoImportModalProps> = ({
  open,
  unit,
  canEdit,
  onClose,
  onImported,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [keys, setKeys] = useState<AttendanceTareoKey[]>([]);
  const [rows, setRows] = useState<NomenclatureRow[]>([]);
  const [parsed, setParsed] = useState<ParsedSiaTareoReport | null>(null);
  const [fileName, setFileName] = useState('');
  const [existing, setExisting] = useState<AttendanceTareoNovedad[]>([]);
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    setParsed(null);
    setFileName('');
    setExisting([]);
    setCreatingFor(null);
    void (async () => {
      try {
        const [codes, catalog] = await Promise.all([
          siaTareoImportService.listCodes(),
          attendanceTareoService.listKeys(true),
        ]);
        if (cancel) return;
        setKeys(catalog);
        setRows(
          homologatedResolutions(codes, catalog)
            .map((code) => toRow(code))
            .sort((a, b) => compareSiaCodes(a.code, b.code))
        );
      } catch (e: unknown) {
        if (!cancel) setError(e instanceof Error ? e.message : 'No se pudo cargar la nomenclatura SIA');
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [open, unit.id]);

  useEffect(() => {
    if (!open || !parsed) return;
    const from = parsed.periodFrom || parsed.days[0];
    const to = parsed.periodTo || parsed.days[parsed.days.length - 1];
    if (!from || !to) return;
    let cancel = false;
    void attendanceTareoService.listNovedades(unit.id, from, to).then(
      (list) => {
        if (!cancel) setExisting(list);
      },
      (e: unknown) => {
        if (!cancel) setError(e instanceof Error ? e.message : 'No se pudieron leer las novedades actuales');
      }
    );
    return () => {
      cancel = true;
    };
  }, [open, parsed, unit.id]);

  const dayKeys = useMemo(
    () => keys.filter((key) => key.isActive && key.valueKind !== 'hours'),
    [keys]
  );
  const hoursKeys = useMemo(
    () => keys.filter((key) => key.isActive && key.valueKind === 'hours'),
    [keys]
  );

  const plan = useMemo(() => {
    if (!parsed) return null;
    return buildSiaImportPlan(unit, parsed, rows, existing, keys);
  }, [parsed, unit, rows, existing, keys]);

  if (!open) return null;

  const fileRows = rows.filter((row) => row.inFile);
  const otherRows = rows.filter((row) => !row.inFile);
  const stationOk = !parsed?.stationLabel || stationMatchesUnit(parsed.stationLabel, unit.name);
  const pendingFileCodes = fileRows.filter(
    (row) => !row.treatAsEmpty && !row.tareoKeyId && !row.hoursKeyId && !row.hoursRule
  );
  const invalidFileCodes = (plan?.unresolvedCodes || []).filter((item) => item.reason !== 'Sin clave de OpsFlow');
  const blockedByNomenclature = pendingFileCodes.length > 0 || invalidFileCodes.length > 0;

  const patchRow = (code: string, patch: Partial<NomenclatureRow>) => {
    setRows((prev) => prev.map((row) => (row.code === code ? { ...row, ...patch } : row)));
    setNotice(null);
  };

  const onSelectKey = (code: string, value: string) => {
    if (value === '__empty__') {
      patchRow(code, { treatAsEmpty: true, tareoKeyId: null, hoursKeyId: null, hoursAmount: null, hoursRule: null });
      return;
    }
    patchRow(code, { treatAsEmpty: false, tareoKeyId: value || null });
  };

  const onSelectHours = (code: string, value: string, currentAmount: number | null) => {
    if (value === '__rule__') {
      patchRow(code, { hoursKeyId: null, hoursAmount: null, hoursRule: catalogHoursRule(code), treatAsEmpty: false });
      return;
    }
    if (!value) {
      patchRow(code, { hoursKeyId: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false });
      return;
    }
    patchRow(code, {
      hoursKeyId: value,
      hoursAmount: currentAmount != null && currentAmount >= 0 ? currentAmount : 1,
      hoursRule: null,
      treatAsEmpty: false,
    });
  };

  const onFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    setFileName(file.name);
    try {
      const report = await parseSiaTareoFile(file);
      setParsed(report);
      setRows((current) => {
        const byCode = new Map<string, NomenclatureRow>();
        for (const row of current) byCode.set(row.code, { ...row, inFile: false, count: 0 });
        for (const item of report.codeCounts) {
          const prev = byCode.get(item.code);
          byCode.set(item.code, {
            code: item.code,
            name: prev?.name ?? '',
            tareoKeyId: prev?.tareoKeyId ?? null,
            hoursKeyId: prev?.hoursKeyId ?? null,
            hoursAmount: prev?.hoursAmount ?? null,
            hoursRule: prev?.hoursRule ?? null,
            treatAsEmpty: prev?.treatAsEmpty ?? false,
            count: item.count,
            inFile: true,
          });
        }
        return [...byCode.values()].sort((a, b) => compareSiaCodes(a.code, b.code));
      });
    } catch (e: unknown) {
      setParsed(null);
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo');
    }
  };

  const addCode = () => {
    const code = normalizeSiaCode(newCode);
    if (!code) {
      setError('Escribe el código de tipo de marca de SIA.');
      return;
    }
    setError(null);
    setRows((prev) => {
      if (prev.some((row) => row.code === code)) return prev;
      return [...prev, toRow({ code, name: newName.trim(), tareoKeyId: null, hoursKeyId: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false })].sort((a, b) =>
        compareSiaCodes(a.code, b.code)
      );
    });
    setNewCode('');
    setNewName('');
    setNotice(`Código ${code} agregado. Asigna su clave de OpsFlow y guarda.`);
  };

  const saveNomenclature = async () => {
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    try {
      await siaTareoImportService.saveResolutions(rows);
      setNotice('Nomenclatura guardada. Los códigos sin clave siguen pendientes y no se importan.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la nomenclatura');
    } finally {
      setSaving(false);
    }
  };

  const createKeyFor = async () => {
    if (!canEdit || !creatingFor) return;
    if (!draft.code.trim() || !draft.name.trim()) {
      setError('La clave nueva necesita código y nombre.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await attendanceTareoService.createKey({
        code: draft.code,
        name: draft.name,
        icon: '✅',
        valueKind: 'day',
        valueAmount: 1,
        countsAsPresentismo: draft.countsAsPresentismo,
        payrollField: draft.payrollField,
      });
      setKeys((prev) => [...prev, created].sort((a, b) => a.sortOrder - b.sortOrder));
      patchRow(creatingFor, { treatAsEmpty: false, tareoKeyId: created.id });
      setCreatingFor(null);
      setDraft(EMPTY_DRAFT);
      setNotice(`Clave ${created.code} creada y asignada al código SIA ${creatingFor}.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la clave');
    } finally {
      setSaving(false);
    }
  };

  const importFile = async () => {
    if (!canEdit || !parsed || !plan) return;
    if (blockedByNomenclature || plan.matchedWorkers === 0) return;
    setSaving(true);
    setError(null);
    try {
      const { authService } = await import('../services/authService');
      const user = await authService.getCurrentUser();
      const result = await siaTareoImportService.apply(unit, parsed, rows, user?.id || null);
      onImported(result, formatSiaImportMessage(result, unit.name));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo importar el informe');
    } finally {
      setSaving(false);
    }
  };

  const renderSelect = (row: NomenclatureRow) => {
    const selected = keys.find((key) => key.id === row.tareoKeyId);
    const orphan = selected && !dayKeys.some((key) => key.id === selected.id) ? selected : null;
    const hoursSelected = keys.find((key) => key.id === row.hoursKeyId);
    const hoursOrphan =
      hoursSelected && !hoursKeys.some((key) => key.id === hoursSelected.id) ? hoursSelected : null;
    return (
      <div className="space-y-2 min-w-[240px]">
        <label className="block text-[11px] font-semibold text-slate-500">
          Asistencia del día
          <select
            className="mt-0.5 block w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm bg-white font-normal text-slate-800"
            value={row.treatAsEmpty ? '__empty__' : row.tareoKeyId || ''}
            disabled={!canEdit || saving}
            onChange={(event) => onSelectKey(row.code, event.target.value)}
          >
            <option value="">{row.hoursRule === 'rest_double_12' ? 'Turno de la ficha' : 'Falta asignar'}</option>
            <option value="__empty__">Dejar vacío (no escribe el día)</option>
            {orphan ? (
              <option value={orphan.id}>
                {resolveKeyEmoji(orphan.icon)} {orphan.code} — {orphan.name}
              </option>
            ) : null}
            {dayKeys.map((key) => (
              <option key={key.id} value={key.id}>
                {resolveKeyEmoji(key.icon)} {key.code} — {key.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-[11px] font-semibold text-slate-500">
          Horas del mismo día
          <span className="mt-0.5 flex gap-1">
            <select
              className="block flex-1 border border-slate-300 rounded-lg px-2 py-1.5 text-sm bg-white font-normal text-slate-800 disabled:opacity-50"
              value={row.treatAsEmpty ? '' : row.hoursRule ? '__rule__' : row.hoursKeyId || ''}
              disabled={!canEdit || saving || row.treatAsEmpty}
              onChange={(event) => onSelectHours(row.code, event.target.value, row.hoursAmount)}
            >
              <option value="">Sin horas</option>
              {catalogHoursRule(row.code) || row.hoursRule ? (
                <option value="__rule__">Según la traducción del código</option>
              ) : null}
              {hoursOrphan ? (
                <option value={hoursOrphan.id}>
                  {resolveKeyEmoji(hoursOrphan.icon)} {hoursOrphan.code} — {hoursOrphan.name}
                </option>
              ) : null}
              {hoursKeys.map((key) => (
                <option key={key.id} value={key.id}>
                  {resolveKeyEmoji(key.icon)} {key.code} — {key.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              step={0.5}
              className="w-16 border border-slate-300 rounded-lg px-2 py-1.5 text-sm disabled:opacity-50"
              value={row.hoursKeyId && !row.treatAsEmpty && !row.hoursRule ? row.hoursAmount ?? '' : ''}
              disabled={!canEdit || saving || row.treatAsEmpty || !row.hoursKeyId || !!row.hoursRule}
              placeholder="h"
              onChange={(event) => {
                const amount = event.target.value === '' ? null : Number(event.target.value);
                patchRow(row.code, { hoursAmount: amount != null && Number.isFinite(amount) ? amount : null });
              }}
            />
          </span>
          {row.hoursRule === 'overtime4' ? (
            <span className="mt-1 block font-normal text-slate-500">
              Turno de 8 h, más 4 h extra: 2 al 25% y 2 al 35%. Noche si el turno es noche; si no, diurnas. La entrada y la salida no miden esas horas.
            </span>
          ) : null}
          {row.hoursRule === 'rest_double_12' ? (
            <span className="mt-1 block font-normal text-slate-500">
              Feriado: el turno, 8 h en HT y 4 h extra (2 al 25% y 2 al 35%). Noche si el turno es noche. Así se distingue un día de 12 h. La entrada y la salida no miden esas horas.
            </span>
          ) : null}
        </label>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col border border-slate-200">
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-200">
          <div>
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Upload size={18} className="text-teal-700" />
              Importar novedades de SIA
            </h3>
            <p className="text-sm text-slate-600 mt-1 max-w-3xl">
              El informe trae el código de tipo de marca de cada día, sin la marcación del reloj. Si SIA junta en un
              solo código la asistencia del turno y unas horas extra, OpsFlow las separa: la asistencia del turno es
              una marca y las horas de ese mismo día son otra. No quedan como un solo criterio. Si un código no tiene
              marca, hay que asignarla, cambiarla o crear una nueva. Un código marcado como vacío no ocupa la celda:{' '}
              <strong>Autocompletar vacías</strong> sigue pudiendo traer el Consolidado en esos días, y no borra lo que
              ya haya autocompletado. Si SIA trae una novedad, reemplaza solo esa marca autocompletada. El tareo
              cargado a mano no se modifica.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="text-sm rounded-lg bg-red-50 text-red-900 border border-red-200 px-3 py-2">{error}</div>
          )}
          {notice && (
            <div className="text-sm rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 px-3 py-2">
              {notice}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium text-slate-700">
              Informe asistencial (.xlsx)
              <input
                type="file"
                accept=".xlsx,.xls"
                disabled={loading || saving}
                className="mt-1 block text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-700 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-teal-800"
                onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  event.target.value = '';
                  void onFile(file);
                }}
              />
            </label>
            {fileName ? <span className="text-xs text-slate-500 pb-2">{fileName}</span> : null}
          </div>

          {parsed && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 space-y-1">
              <p>
                <strong>{parsed.stationLabel || 'Unidad del archivo'}</strong>
                {' · '}
                {formatIso(parsed.periodFrom)} al {formatIso(parsed.periodTo)}
                {' · '}
                {parsed.workers.length} filas · {parsed.days.length} días
              </p>
              {!stationOk && (
                <p className="text-amber-800">
                  El archivo indica «{parsed.stationLabel}» y esta pantalla es «{unit.name}». Se cruzará por
                  documento, no por el nombre de la unidad.
                </p>
              )}
            </div>
          )}

          {parsed && blockedByNomenclature && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 flex gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <p>
                {pendingFileCodes.length > 0
                  ? `Faltan ${pendingFileCodes.length} código(s) de SIA: ${pendingFileCodes
                      .map((row) => row.code)
                      .join(', ')}. `
                  : ''}
                {invalidFileCodes.length > 0
                  ? `${invalidFileCodes.map((item) => `${item.code}: ${item.reason}`).join('; ')}. `
                  : ''}
                Asigna una clave de OpsFlow, márcalos como vacío o crea una clave nueva. Hasta entonces no se importa
                el archivo.
              </p>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500">Cargando nomenclatura…</p>
          ) : (
            <NomenclatureTable
              title={parsed ? 'Códigos de este archivo' : 'Nomenclatura SIA'}
              rows={parsed ? fileRows : rows}
              canEdit={canEdit}
              saving={saving}
              renderSelect={renderSelect}
              onName={(code, name) => patchRow(code, { name })}
              onCreate={(code) => {
                setCreatingFor(code);
                setDraft(EMPTY_DRAFT);
                setError(null);
              }}
            />
          )}

          {creatingFor && (
            <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 space-y-2">
              <p className="text-sm font-medium text-teal-950">Nueva clave de OpsFlow para el código SIA {creatingFor}</p>
              <div className="flex flex-wrap gap-2 items-end">
                <label className="text-xs text-slate-600">
                  Código
                  <input
                    className="mt-1 block border border-slate-300 rounded-lg px-2 py-1.5 text-sm w-28"
                    value={draft.code}
                    onChange={(event) => setDraft((prev) => ({ ...prev, code: event.target.value }))}
                  />
                </label>
                <label className="text-xs text-slate-600 flex-1 min-w-[180px]">
                  Nombre
                  <input
                    className="mt-1 block w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                    value={draft.name}
                    onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Suma en tareo
                  <select
                    className="mt-1 block border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                    value={draft.payrollField}
                    onChange={(event) =>
                      setDraft((prev) => ({ ...prev, payrollField: event.target.value as TareoPayrollField }))
                    }
                  >
                    {TAREO_PAYROLL_FIELD_OPTIONS.filter((option) => option.unit !== 'HORAS').map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs text-slate-600 flex items-center gap-2 pb-2">
                  <input
                    type="checkbox"
                    checked={draft.countsAsPresentismo}
                    onChange={(event) => setDraft((prev) => ({ ...prev, countsAsPresentismo: event.target.checked }))}
                  />
                  Presentismo
                </label>
                <button
                  type="button"
                  onClick={() => void createKeyFor()}
                  disabled={saving}
                  className="px-3 py-1.5 text-sm rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Crear y asignar
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingFor(null)}
                  className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 text-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {parsed && otherRows.length > 0 && (
            <NomenclatureTable
              title="Otras nomenclaturas guardadas"
              rows={otherRows}
              canEdit={canEdit}
              saving={saving}
              renderSelect={renderSelect}
              onName={(code, name) => patchRow(code, { name })}
              onCreate={(code) => {
                setCreatingFor(code);
                setDraft(EMPTY_DRAFT);
              }}
            />
          )}

          <div className="flex flex-wrap gap-2 items-end">
            <label className="text-xs text-slate-600">
              Agregar código SIA
              <input
                className="mt-1 block border border-slate-300 rounded-lg px-2 py-1.5 text-sm w-28"
                value={newCode}
                placeholder="135"
                onChange={(event) => setNewCode(event.target.value)}
              />
            </label>
            <label className="text-xs text-slate-600 flex-1 min-w-[180px]">
              Nombre en SIA (si ya lo tienes)
              <input
                className="mt-1 block w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={addCode}
              disabled={!canEdit}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Plus size={14} />
              Agregar
            </button>
          </div>

          {plan && (
            <div className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 space-y-1">
              <p>
                {plan.matchedWorkers} trabajador(es) coinciden por documento. Se escribirían {plan.writes.length}{' '}
                celda(s). {plan.skippedOccupied} con tareo manual no se tocan. {plan.unchanged} ya estaban igual.
                {plan.clearIds.length + plan.stripDayIds.length > 0
                  ? ` Se retirarían ${plan.clearIds.length + plan.stripDayIds.length} marca(s) SIA anteriores que ahora quedan vacías.`
                  : ''}
              </p>
              {plan.unmatchedWorkers.length > 0 && (
                <p className="text-slate-600">
                  Sin ficha en esta unidad:{' '}
                  {plan.unmatchedWorkers
                    .slice(0, 8)
                    .map((worker) => `${worker.name} (${worker.dni})`)
                    .join(', ')}
                  {plan.unmatchedWorkers.length > 8 ? ` y ${plan.unmatchedWorkers.length - 8} más` : ''}.
                </p>
              )}
              {plan.ambiguousWorkers.length > 0 && (
                <p className="text-amber-800">
                  No se cargan por documento repetido:{' '}
                  {plan.ambiguousWorkers
                    .slice(0, 6)
                    .map((worker) => `${worker.name} (${worker.dni})`)
                    .join(', ')}
                  .
                </p>
              )}
              {plan.matchedWorkers === 0 && (
                <p className="text-amber-800">Ningún documento del archivo está en el personal de esta unidad.</p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 px-4 py-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-700"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => void saveNomenclature()}
            disabled={!canEdit || saving || loading || rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-teal-200 text-teal-900 bg-teal-50 disabled:opacity-50"
          >
            <Save size={14} />
            Guardar nomenclatura
          </button>
          <button
            type="button"
            onClick={() => void importFile()}
            disabled={
              !canEdit ||
              saving ||
              !parsed ||
              !plan ||
              blockedByNomenclature ||
              plan.matchedWorkers === 0
            }
            className="px-3 py-2 text-sm rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {saving ? 'Importando…' : 'Importar a novedades'}
          </button>
        </div>
      </div>
    </div>
  );
};

function NomenclatureTable({
  title,
  rows,
  canEdit,
  saving,
  renderSelect,
  onName,
  onCreate,
}: {
  title: string;
  rows: NomenclatureRow[];
  canEdit: boolean;
  saving: boolean;
  renderSelect: (row: NomenclatureRow) => React.ReactNode;
  onName: (code: string, name: string) => void;
  onCreate: (code: string) => void;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">Todavía no hay códigos SIA. Sube un informe o agrega uno.</p>;
  }
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-bold text-slate-700">{title}</h4>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm min-w-[760px]">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-2 py-2 text-left">Código SIA</th>
              <th className="px-2 py-2 text-left">En el archivo</th>
              <th className="px-2 py-2 text-left">Nombre en SIA</th>
              <th className="px-2 py-2 text-left">Marcas en OpsFlow</th>
              <th className="px-2 py-2 text-right"> </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const pending = !row.treatAsEmpty && !row.tareoKeyId && !row.hoursKeyId && !row.hoursRule;
              return (
                <tr key={row.code} className={pending ? 'bg-amber-50/70' : ''}>
                  <td className="px-2 py-2 font-mono font-semibold text-slate-800">{row.code}</td>
                  <td className="px-2 py-2 text-slate-500">{row.inFile ? row.count : '—'}</td>
                  <td className="px-2 py-2">
                    <input
                      className="border border-slate-200 rounded px-2 py-1 w-full min-w-[140px]"
                      value={row.name}
                      disabled={!canEdit || saving}
                      placeholder="Cuando tengas el nombre de SIA"
                      onChange={(event) => onName(row.code, event.target.value)}
                    />
                  </td>
                  <td className="px-2 py-2">{renderSelect(row)}</td>
                  <td className="px-2 py-2 text-right">
                    <button
                      type="button"
                      disabled={!canEdit || saving}
                      onClick={() => onCreate(row.code)}
                      className="text-xs font-medium text-teal-800 hover:text-teal-950 disabled:opacity-50"
                    >
                      Nueva clave
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
