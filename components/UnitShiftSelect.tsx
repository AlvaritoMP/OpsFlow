import React from 'react';
import { UnitShiftDefinition } from '../types';
import { findUnitShiftByName, unitShiftSelectOptions } from '../utils/unitShifts';

interface UnitShiftSelectProps {
  value?: string;
  shifts?: UnitShiftDefinition[] | null;
  onChange: (shiftName: string, shift?: UnitShiftDefinition) => void;
  className?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
}

export const UnitShiftSelect: React.FC<UnitShiftSelectProps> = ({
  value,
  shifts,
  onChange,
  className = 'w-full border border-slate-300 rounded-lg p-2 outline-none',
  allowEmpty = true,
  emptyLabel = 'Seleccionar...',
  disabled = false,
}) => {
  const options = disabled ? [] : unitShiftSelectOptions(shifts);
  const current = (value || '').trim();
  const known = options.some((option) => option.value === current);

  return (
    <select
      className={className}
      value={current}
      disabled={disabled}
      onChange={(e) => {
        const next = e.target.value;
        onChange(next, findUnitShiftByName(shifts, next));
      }}
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {!known && current && (
        <option value={current}>{current} (no es un turno de esta unidad)</option>
      )}
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
};
