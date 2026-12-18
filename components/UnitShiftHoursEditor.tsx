import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { UnitShiftDefinition } from '../types';
import { formatShiftTimeRange } from '../utils/rosterHours';
import {
  UNIT_SHIFT_BANDS,
  emptyUnitShift,
  normalizeUnitShifts,
} from '../utils/unitShifts';

interface UnitShiftHoursEditorProps {
  value?: UnitShiftDefinition[] | null;
  editing: boolean;
  onChange?: (next: UnitShiftDefinition[]) => void;
}

export const UnitShiftHoursEditor: React.FC<UnitShiftHoursEditorProps> = ({
  value,
  editing,
  onChange,
}) => {
  const shifts = normalizeUnitShifts(value);

  const updateShift = (id: string, patch: Partial<UnitShiftDefinition>) => {
    if (!onChange) return;
    onChange(shifts.map((shift) => (shift.id === id ? { ...shift, ...patch } : shift)));
  };

  return (
    <div className="pt-4 border-t border-slate-100">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <label className="block text-sm font-medium text-slate-700">Turnos de la unidad</label>
          <p className="text-xs text-slate-500 mt-1">
            Cree los turnos de esta sede con su nombre y horario. Puede haber más de un turno de Tarde, u otro nombre, si los rangos son distintos.
          </p>
        </div>
        {editing && (
          <button
            type="button"
            onClick={() => onChange?.([...shifts, emptyUnitShift('Afternoon')])}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus size={14} /> Agregar turno
          </button>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Nombre</th>
              <th className="px-3 py-2 text-left font-semibold">Franja</th>
              <th className="px-3 py-2 text-left font-semibold">Entrada</th>
              <th className="px-3 py-2 text-left font-semibold">Salida</th>
              {editing && <th className="px-3 py-2 text-right font-semibold"> </th>}
            </tr>
          </thead>
          <tbody>
            {shifts.map((shift) => (
              <tr key={shift.id} className="border-t border-slate-100">
                <td className="px-3 py-2">
                  {editing ? (
                    <input
                      type="text"
                      className="w-full min-w-[8rem] border border-slate-300 rounded p-1.5 text-sm"
                      value={shift.name}
                      placeholder="Ej. Tarde 15:00"
                      onChange={(e) => updateShift(shift.id, { name: e.target.value })}
                    />
                  ) : (
                    <span className="font-medium text-slate-900">{shift.name}</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {editing ? (
                    <select
                      className="border border-slate-300 rounded p-1.5 text-sm"
                      value={shift.band}
                      onChange={(e) => updateShift(shift.id, { band: e.target.value as UnitShiftDefinition['band'] })}
                    >
                      {UNIT_SHIFT_BANDS.map((band) => (
                        <option key={band.value} value={band.value}>{band.label}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-slate-700">
                      {UNIT_SHIFT_BANDS.find((band) => band.value === shift.band)?.label || shift.band}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {editing ? (
                    <input
                      type="time"
                      className="border border-slate-300 rounded p-1.5 text-sm"
                      value={shift.startTime}
                      onChange={(e) => updateShift(shift.id, { startTime: e.target.value })}
                    />
                  ) : (
                    <span className="font-medium text-slate-900">{shift.startTime}</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {editing ? (
                    <input
                      type="time"
                      className="border border-slate-300 rounded p-1.5 text-sm"
                      value={shift.endTime}
                      onChange={(e) => updateShift(shift.id, { endTime: e.target.value })}
                    />
                  ) : (
                    <span className="font-medium text-slate-900">
                      {formatShiftTimeRange(shift.startTime, shift.endTime).split('–')[1] || shift.endTime}
                    </span>
                  )}
                </td>
                {editing && (
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      disabled={shifts.length <= 1}
                      onClick={() => onChange?.(shifts.filter((item) => item.id !== shift.id))}
                      className="text-red-500 hover:text-red-700 disabled:text-slate-300 p-1"
                      title={shifts.length <= 1 ? 'La unidad necesita al menos un turno' : 'Eliminar turno'}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
