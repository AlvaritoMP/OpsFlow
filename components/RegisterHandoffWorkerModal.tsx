import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Loader2, Sparkles, UserPlus, X } from 'lucide-react';
import { inboundWorkerHandoffService } from '../services/inboundWorkerHandoffService';
import { hrOutboundIngresoService } from '../services/hrOutboundIngresoService';
import { formatPersonnelDocumentAlert, PersonnelDocumentMatch, resourcesService } from '../services/resourcesService';
import { normalizeDocumentNumber } from '../utils/documentNumber';
import {
  InboundHandoffItem,
  ResourceType,
  StaffStatus,
  Unit,
} from '../types';
import { DateInput } from './DateInput';
import { formatDateDisplay } from '../utils/dateFormat';
import {
  HandoffWorkerPrefill,
  buildResourceInboundSourceData,
  countStoredAtsFields,
  mapHandoffItemToWorkerPrefill,
} from '../utils/workerSnapshotMapper';
import {
  extractHandoffNameParts,
  hasStructuredNameParts,
  resolveHandoffDisplayName,
} from '../utils/handoffNameParts';
import { jornadaOptionList } from './OpsflowIntakeForm';
import { getUnitRequiredPositionOptions } from '../utils/unitPositionOptions';
import { findUnitShiftByName, matchAssignedShiftToUnit } from '../utils/unitShifts';
import { UnitShiftSelect } from './UnitShiftSelect';

interface RegisterHandoffWorkerModalProps {
  item: InboundHandoffItem;
  units: Unit[];
  sourcePackageId?: string;
  sourceApp?: string;
  onClose: () => void;
  onSuccess: () => void;
}

function PrefillBadge({ source = 'ATS' }: { source?: 'ATS' | 'OpsFlow' }) {
  const isOps = source === 'OpsFlow';
  return (
    <span
      className={`ml-2 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
        isOps ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700'
      }`}
    >
      <Sparkles size={10} className="mr-0.5" />
      {source}
    </span>
  );
}

export const RegisterHandoffWorkerModal: React.FC<RegisterHandoffWorkerModalProps> = ({
  item,
  units,
  sourcePackageId,
  sourceApp,
  onClose,
  onSuccess,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateDniMatches, setDuplicateDniMatches] = useState<PersonnelDocumentMatch[]>([]);
  const [unitId, setUnitId] = useState(item.assignedWorkUnitId ?? '');
  const [selectedPositionKey, setSelectedPositionKey] = useState('');
  const [form, setForm] = useState<HandoffWorkerPrefill>(() =>
    mapHandoffItemToWorkerPrefill(item),
  );
  const [zones, setZones] = useState<string[]>([]);

  const selectedUnit = useMemo(
    () => units.find((u) => u.id === unitId) ?? null,
    [units, unitId],
  );

  const unitPositionOptions = useMemo(
    () => getUnitRequiredPositionOptions(selectedUnit),
    [selectedUnit],
  );

  const nameParts = useMemo(
    () => extractHandoffNameParts(item.workerSnapshot),
    [item.workerSnapshot],
  );
  const nameFromAtsParts = hasStructuredNameParts(nameParts);

  const toggleZone = (zoneName: string) => {
    setZones((prev) =>
      prev.includes(zoneName) ? prev.filter((z) => z !== zoneName) : [...prev, zoneName],
    );
  };

  const handleUnitChange = (nextUnitId: string) => {
    setUnitId(nextUnitId);
    setZones([]);
    setSelectedPositionKey('');
    const nextUnit = units.find((unit) => unit.id === nextUnitId);
    setForm((current) => {
      const mapped = matchAssignedShiftToUnit(current.shift, nextUnit?.unitShifts);
      return {
        ...current,
        puesto: '',
        shift: mapped?.name || '',
        entryTime: mapped?.startTime || current.entryTime,
        exitTime: mapped?.endTime || current.exitTime,
      };
    });
  };

  const handlePositionChange = (positionKey: string) => {
    setSelectedPositionKey(positionKey);
    const option = unitPositionOptions.find((entry) => entry.key === positionKey);
    setForm((current) => ({
      ...current,
      puesto: option?.positionName ?? '',
      shift: (() => {
        const suggested =
          current.prefilledFields.includes('shift') && current.shift
            ? current.shift
            : option?.suggestedShift ?? current.shift;
        return matchAssignedShiftToUnit(suggested, selectedUnit?.unitShifts)?.name || '';
      })(),
    }));
  };

  useEffect(() => {
    if (!selectedUnit) return;
    setForm((current) => {
      if (!current.shift) return current;
      const mapped = matchAssignedShiftToUnit(current.shift, selectedUnit.unitShifts);
      if (!mapped || mapped.name === current.shift) return current;
      return {
        ...current,
        shift: mapped.name,
        entryTime: mapped.startTime,
        exitTime: mapped.endTime,
      };
    });
  }, [selectedUnit]);

  useEffect(() => {
    const dni = normalizeDocumentNumber(form.dni);
    if (dni.length < 5) {
      setDuplicateDniMatches([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const matches = await resourcesService.findPersonnelByDocument(dni);
        if (!cancelled) setDuplicateDniMatches(matches);
      } catch (lookupError) {
        console.warn('No se pudo verificar DNI duplicado:', lookupError);
        if (!cancelled) setDuplicateDniMatches([]);
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.dni]);

  const isPrefilled = (field: string) => form.prefilledFields.includes(field);
  const storedAtsFieldCount = countStoredAtsFields(item.workerSnapshot);
  const displayName = resolveHandoffDisplayName({
    snapshot: item.workerSnapshot,
    workerName: item.workerName,
  });
  const atsProcessTitle =
    typeof item.workerSnapshot.fields?.processTitle === 'string'
      ? item.workerSnapshot.fields.processTitle.trim()
      : '';

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('El nombre es obligatorio.');
      return;
    }
    if (!unitId) {
      setError('Selecciona la unidad de destino.');
      return;
    }
    if (!form.puesto.trim()) {
      setError('Selecciona un puesto requerido de la unidad.');
      return;
    }
    if (form.shift && !findUnitShiftByName(selectedUnit?.unitShifts, form.shift)) {
      setError('Selecciona un turno de la unidad.');
      return;
    }
    if (!form.startDate) {
      setError('Indica la fecha de ingreso OpsFlow (la del contrato). La fecha del ATS es solo referencial.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const dni = normalizeDocumentNumber(form.dni);
      if (dni) {
        const matches = await resourcesService.findPersonnelByDocument(dni);
        setDuplicateDniMatches(matches);
        if (matches.length > 0) {
          const proceed = confirm(
            `${formatPersonnelDocumentAlert(dni, matches)}\n\nSi continúas, se creará otra ficha con el mismo documento.\n\n¿Registrar de todas formas?`
          );
          if (!proceed) {
            setSaving(false);
            return;
          }
        }
      }

      const resource = await resourcesService.create(
        {
          name: form.name.trim(),
          type: ResourceType.PERSONNEL,
          quantity: 1,
          status: StaffStatus.ACTIVE,
          assignedZones: zones,
          assignedShift: form.shift || undefined,
          compliancePercentage: 100,
          dni: dni || undefined,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          puesto: form.puesto.trim() || undefined,
          localidad: form.localidad.trim() || undefined,
          birthDate: form.birthDate || undefined,
          startDate: form.startDate || undefined,
          endDate: form.endDate || undefined,
          isShared: false,
          personnelStatus: 'activo',
          archived: false,
          monthlySalary: form.monthlySalary,
          workDays: form.workDays?.length ? form.workDays : undefined,
          entryTime: form.entryTime?.trim() || undefined,
          exitTime: form.exitTime?.trim() || undefined,
          jornadaType: form.jornadaType?.trim() || undefined,
          laborRegime: form.laborRegime?.trim() || undefined,
          mobilityBonus:
            form.mobilityBonus !== undefined && Number.isFinite(form.mobilityBonus)
              ? form.mobilityBonus
              : undefined,
          familyAllowance:
            form.familyAllowance === true || form.familyAllowance === false
              ? form.familyAllowance
              : undefined,
          externalId: form.externalId,
          inboundSourceData: buildResourceInboundSourceData(item, {
            sourcePackageId,
            sourceApp,
          }),
          trainings: [],
          assignedAssets: [],
        },
        unitId,
      );

      await inboundWorkerHandoffService.registerItemAsResource(item.id, unitId, resource.id);

      const unit = units.find((u) => u.id === unitId);
      if (unit) {
        try {
          await hrOutboundIngresoService.enqueueFromAssignment({
            resource,
            unit,
            handoffItem: item,
            sourcePackageId,
            sourceApp,
          });
        } catch (enqueueErr) {
          console.error('No se pudo encolar ingreso HR tras registrar colaborador:', enqueueErr);
          setError(
            `Colaborador registrado, pero no se encoló para Envío Opalosis: ${
              enqueueErr instanceof Error ? enqueueErr.message : String(enqueueErr)
            }. Usa «Sincronizar cola» en Envío Opalosis.`,
          );
          setSaving(false);
          onSuccess();
          return;
        }
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el colaborador.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between bg-blue-600 px-5 py-4 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <UserPlus size={20} className="shrink-0" />
            <div className="min-w-0">
              <h3 className="truncate font-bold">Registrar colaborador</h3>
              <p className="truncate text-sm text-blue-100">{displayName}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white">
            <X size={20} />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {storedAtsFieldCount > 0 && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <span className="font-medium">Datos ATS archivados:</span> {storedAtsFieldCount}{' '}
              campo(s) del paquete se guardarán en el expediente del colaborador.
            </div>
          )}

          <div>
            <label className="mb-1 flex items-center text-sm font-medium text-slate-700">
              <Building2 size={14} className="mr-1" />
              Unidad de destino *
            </label>
            <select
              value={unitId}
              onChange={(e) => handleUnitChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="">Seleccionar unidad...</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name} — {unit.clientName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Puesto en la unidad *
            </label>
            <select
              value={selectedPositionKey}
              onChange={(e) => handlePositionChange(e.target.value)}
              disabled={!unitId}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="">
                {unitId ? 'Seleccionar puesto requerido...' : 'Primero elige la unidad'}
              </option>
              {unitPositionOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
            {unitId && unitPositionOptions.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Esta unidad no tiene puestos requeridos configurados.
              </p>
            )}
            {atsProcessTitle && (
              <p className="mt-1 text-xs text-slate-500">
                Referencia ATS: <span className="font-medium">{atsProcessTitle}</span>
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Nombre completo *{isPrefilled('name') && <PrefillBadge />}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
                required
              />
              {nameFromAtsParts ? (
                <p className="mt-1 text-xs text-emerald-700">
                  Armado desde ATS:{' '}
                  {[
                    nameParts.nombres && `Nombre “${nameParts.nombres}”`,
                    nameParts.apellidoPaterno && `Apellido paterno “${nameParts.apellidoPaterno}”`,
                    nameParts.apellidoMaterno && `Apellido materno “${nameParts.apellidoMaterno}”`,
                  ]
                    .filter(Boolean)
                    .join(' + ')}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  Si ATS envía Nombre, Apellido paterno y Apellido materno, aquí se agrupan
                  automáticamente.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                DNI{isPrefilled('dni') && <PrefillBadge />}
              </label>
              <input
                type="text"
                value={form.dni}
                onChange={(e) => setForm({ ...form, dni: e.target.value })}
                className={`w-full rounded-lg border p-2 text-sm outline-none focus:border-blue-500 ${
                  duplicateDniMatches.length > 0 ? 'border-amber-400 bg-amber-50' : 'border-slate-300'
                }`}
              />
              {duplicateDniMatches.length > 0 && (
                <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-semibold">DNI ya registrado</p>
                  <ul className="mt-1 space-y-1">
                    {duplicateDniMatches.map((match) => (
                      <li key={match.id}>
                        {match.name} — {match.unitName} ({match.statusLabel})
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs">Al registrar se pedirá confirmación antes de crear otra ficha con este documento.</p>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Teléfono{isPrefilled('phone') && <PrefillBadge />}
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Correo electrónico{isPrefilled('email') && <PrefillBadge />}
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
                placeholder="nombre@correo.com"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">Localidad</label>
              <input
                type="text"
                value={form.localidad}
                onChange={(e) => setForm({ ...form, localidad: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Fecha de nacimiento{isPrefilled('birthDate') && <PrefillBadge />}
              </label>
              <DateInput
                value={form.birthDate}
                onChange={(birthDate) => setForm({ ...form, birthDate })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Fecha de ingreso OpsFlow *
              </label>
              <DateInput
                value={form.startDate}
                onChange={(startDate) => setForm({ ...form, startDate })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
              <p className="mt-1 text-xs text-slate-500">
                Esta es la fecha de inicio de contrato en OpsFlow. No uses la fecha referencial del ATS.
              </p>
              {form.atsHireDate ? (
                <p className="mt-1 text-xs text-amber-700">
                  Referencia ATS (no se carga al contrato): {formatDateDisplay(form.atsHireDate)}
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Salario mensual
                {isPrefilled('monthlySalary') && (
                  <PrefillBadge source={item.opsflowIntake?.monthlySalary != null ? 'OpsFlow' : 'ATS'} />
                )}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.monthlySalary ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    monthlySalary: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Turno{isPrefilled('shift') && <PrefillBadge source="OpsFlow" />}
              </label>
              <UnitShiftSelect
                value={form.shift}
                shifts={selectedUnit?.unitShifts}
                disabled={!unitId}
                emptyLabel={unitId ? 'Seleccionar...' : 'Primero elige la unidad'}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
                onChange={(shift, definition) =>
                  setForm({
                    ...form,
                    shift,
                    entryTime: definition?.startTime || form.entryTime,
                    exitTime: definition?.endTime || form.exitTime,
                  })
                }
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Hora de entrada{isPrefilled('entryTime') && <PrefillBadge source="OpsFlow" />}
              </label>
              <input
                type="time"
                value={form.entryTime ?? ''}
                onChange={(e) => setForm({ ...form, entryTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Hora de salida{isPrefilled('exitTime') && <PrefillBadge source="OpsFlow" />}
              </label>
              <input
                type="time"
                value={form.exitTime ?? ''}
                onChange={(e) => setForm({ ...form, exitTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Días de trabajo{isPrefilled('workDays') && <PrefillBadge source="OpsFlow" />}
              </label>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {(form.workDays?.length ?? 0) > 0 ? form.workDays!.join(', ') : '—'}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Jornada (4, 8 o 12 horas){isPrefilled('jornadaType') && <PrefillBadge source="OpsFlow" />}
              </label>
              <select
                value={form.jornadaType ?? ''}
                onChange={(e) => setForm({ ...form, jornadaType: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              >
                <option value="">Seleccionar...</option>
                {jornadaOptionList(form.jornadaType).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Régimen{isPrefilled('laborRegime') && <PrefillBadge source="OpsFlow" />}
              </label>
              <select
                value={form.laborRegime ?? ''}
                onChange={(e) => setForm({ ...form, laborRegime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              >
                <option value="">Seleccionar...</option>
                <option value="General">General</option>
                <option value="Pyme">Pyme</option>
                <option value="Mype">Mype</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Bono de movilidad
                {isPrefilled('mobilityBonus') && <PrefillBadge source="OpsFlow" />}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.mobilityBonus ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    mobilityBonus: e.target.value === '' ? undefined : parseFloat(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Asignación familiar
                {isPrefilled('familyAllowance') && <PrefillBadge source="OpsFlow" />}
              </label>
              <select
                value={
                  form.familyAllowance === true
                    ? 'yes'
                    : form.familyAllowance === false
                      ? 'no'
                      : ''
                }
                onChange={(e) => {
                  const raw = e.target.value;
                  setForm({
                    ...form,
                    familyAllowance:
                      raw === 'yes' ? true : raw === 'no' ? false : undefined,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              >
                <option value="">Seleccionar...</option>
                <option value="yes">Sí corresponde</option>
                <option value="no">No corresponde</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Fecha fin de contrato OpsFlow (opcional)
              </label>
              <DateInput
                value={form.endDate}
                onChange={(endDate) => setForm({ ...form, endDate })}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {selectedUnit && selectedUnit.zones.length > 0 && (
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Zona(s) en {selectedUnit.name}
              </label>
              <div className="flex flex-wrap gap-2">
                {selectedUnit.zones.map((zone) => (
                  <label
                    key={zone.id}
                    className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-1 text-sm ${
                      zones.includes(zone.name)
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mr-2"
                      checked={zones.includes(zone.name)}
                      onChange={() => toggleZone(zone.name)}
                    />
                    {zone.name}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !unitId || unitPositionOptions.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            Crear colaborador en unidad
          </button>
        </div>
      </div>
    </div>
  );
};
