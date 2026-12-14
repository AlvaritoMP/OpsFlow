import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface ScopeUnit {
  id: string;
  name?: string;
  clientName?: string;
}

export interface ClientUnitScope {
  filters: React.ReactNode;
  /** Null cuando están todos los clientes. */
  clientScope: string[] | null;
  /** Null cuando están todas las unidades del filtro de cliente. */
  unitScope: string[] | null;
  noneSelected: boolean;
  noneUnitsSelected: boolean;
  noUnits: boolean;
}

function clientNameOf(unit: ScopeUnit): string {
  return unit.clientName?.trim() || 'Sin cliente';
}

/** Mismos filtros de cliente y unidad que Rotación histórica. */
export function useClientUnitScope(units: ScopeUnit[]): ClientUnitScope {
  const [clientOpen, setClientOpen] = useState(false);
  const [unitOpen, setUnitOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [unitQuery, setUnitQuery] = useState('');
  const [selected, setSelected] = useState<string[] | null>(null);
  const [selectedUnits, setSelectedUnits] = useState<string[] | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const clients = useMemo(() => {
    const names = new Set<string>(units.map((unit) => clientNameOf(unit)));
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }, [units]);

  const availableUnits = useMemo(() => {
    const activeClients = new Set(selected == null ? clients : selected);
    return units
      .filter((unit) => activeClients.has(clientNameOf(unit)))
      .map((unit) => ({
        id: unit.id,
        name: unit.name?.trim() || 'Sin nombre',
        client: clientNameOf(unit),
      }))
      .sort((a, b) => a.client.localeCompare(b.client, 'es') || a.name.localeCompare(b.name, 'es'));
  }, [units, selected, clients]);

  useEffect(() => {
    if (selected == null) return;
    const stillThere = selected.filter((name) => clients.includes(name));
    if (stillThere.length !== selected.length) setSelected(stillThere);
  }, [clients, selected]);

  useEffect(() => {
    if (selectedUnits == null) return;
    const allowed = new Set(availableUnits.map((unit) => unit.id));
    const stillThere = selectedUnits.filter((id) => allowed.has(id));
    if (stillThere.length !== selectedUnits.length) {
      setSelectedUnits(stillThere.length > 0 && stillThere.length === availableUnits.length ? null : stillThere);
    }
  }, [availableUnits, selectedUnits]);

  useEffect(() => {
    if (!clientOpen && !unitOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) {
        setClientOpen(false);
        setUnitOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [clientOpen, unitOpen]);

  const allSelected = selected == null || (clients.length > 0 && selected.length === clients.length);
  const noneSelected = selected != null && selected.length === 0;
  const allUnitsSelected = selectedUnits == null || (availableUnits.length > 0 && selectedUnits.length === availableUnits.length);
  const noneUnitsSelected = selectedUnits != null && selectedUnits.length === 0;
  const visibleClients = clients.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const unitNeedle = unitQuery.trim().toLowerCase();
  const visibleUnits = availableUnits.filter((unit) =>
    !unitNeedle || unit.name.toLowerCase().includes(unitNeedle) || unit.client.toLowerCase().includes(unitNeedle)
  );
  const showClientGroups = new Set(availableUnits.map((unit) => unit.client)).size > 1;

  const filterLabel = allSelected
    ? 'Todos los clientes'
    : selected?.length === 1
      ? selected[0]
      : `${selected?.length || 0} clientes`;

  const selectedUnit = selectedUnits?.length === 1
    ? availableUnits.find((unit) => unit.id === selectedUnits[0])
    : undefined;
  const unitFilterLabel = allUnitsSelected
    ? 'Todas las unidades'
    : selectedUnit
      ? (showClientGroups ? `${selectedUnit.name} · ${selectedUnit.client}` : selectedUnit.name)
      : `${selectedUnits?.length || 0} unidades`;

  const toggleAll = () => {
    setSelected(allSelected ? [] : null);
  };

  const toggleClient = (name: string) => {
    const base = selected == null ? [...clients] : [...selected];
    const next = base.includes(name) ? base.filter((item) => item !== name) : [...base, name];
    setSelected(next.length === clients.length ? null : next);
  };

  const toggleAllUnits = () => {
    setSelectedUnits(allUnitsSelected ? [] : null);
  };

  const toggleUnit = (id: string) => {
    const base = selectedUnits == null ? availableUnits.map((unit) => unit.id) : [...selectedUnits];
    const next = base.includes(id) ? base.filter((item) => item !== id) : [...base, id];
    setSelectedUnits(next.length === availableUnits.length ? null : next);
  };

  const filters = (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row" ref={panelRef}>
      <div className="relative">
        <button
          type="button"
          aria-expanded={clientOpen}
          aria-haspopup="listbox"
          aria-label="Filtrar por cliente"
          onClick={() => {
            setClientOpen((value) => !value);
            setUnitOpen(false);
          }}
          className="flex w-full min-w-[220px] items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm text-slate-700 hover:border-slate-300 sm:w-64"
        >
          <span className="truncate">{filterLabel}</span>
          <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${clientOpen ? 'rotate-180' : ''}`} />
        </button>
        {clientOpen && (
          <div className="absolute right-0 z-20 mt-1 w-full min-w-[240px] rounded-lg border border-slate-200 bg-white p-2 shadow-lg sm:w-72">
            {clients.length > 6 && (
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar cliente"
                className="mb-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-blue-400"
              />
            )}
            <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={allSelected}
                ref={(element) => {
                  if (element) element.indeterminate = !allSelected && !noneSelected;
                }}
                onChange={toggleAll}
              />
              Todos los clientes
            </label>
            <div className="max-h-56 overflow-y-auto">
              {visibleClients.map((name) => {
                const checked = selected == null || selected.includes(name);
                return (
                  <label key={name} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                    <input type="checkbox" checked={checked} onChange={() => toggleClient(name)} />
                    <span className="truncate">{name}</span>
                  </label>
                );
              })}
              {visibleClients.length === 0 && (
                <p className="px-2 py-3 text-sm text-slate-400">Ningún cliente coincide.</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="relative">
        <button
          type="button"
          aria-expanded={unitOpen}
          aria-haspopup="listbox"
          aria-label="Filtrar por unidad"
          title={unitFilterLabel}
          onClick={() => {
            setUnitOpen((value) => !value);
            setClientOpen(false);
          }}
          className="flex w-full min-w-[220px] items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm text-slate-700 hover:border-slate-300 sm:w-64"
        >
          <span className="truncate">{unitFilterLabel}</span>
          <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${unitOpen ? 'rotate-180' : ''}`} />
        </button>
        {unitOpen && (
          <div className="absolute right-0 z-20 mt-1 w-full min-w-[240px] rounded-lg border border-slate-200 bg-white p-2 shadow-lg sm:w-80">
            {availableUnits.length > 6 && (
              <input
                type="search"
                value={unitQuery}
                onChange={(event) => setUnitQuery(event.target.value)}
                placeholder="Buscar unidad"
                className="mb-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-blue-400"
              />
            )}
            <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={allUnitsSelected}
                ref={(element) => {
                  if (element) element.indeterminate = !allUnitsSelected && !noneUnitsSelected;
                }}
                onChange={toggleAllUnits}
              />
              Todas las unidades
            </label>
            <div className="max-h-64 overflow-y-auto">
              {visibleUnits.map((unit, index) => {
                const checked = selectedUnits == null || selectedUnits.includes(unit.id);
                const showHeader = showClientGroups && (index === 0 || visibleUnits[index - 1].client !== unit.client);
                return (
                  <div key={unit.id}>
                    {showHeader && (
                      <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{unit.client}</p>
                    )}
                    <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                      <input type="checkbox" checked={checked} onChange={() => toggleUnit(unit.id)} />
                      <span className="truncate">{unit.name}</span>
                    </label>
                  </div>
                );
              })}
              {visibleUnits.length === 0 && (
                <p className="px-2 py-3 text-sm text-slate-400">
                  {availableUnits.length === 0 ? 'No hay unidades para este filtro.' : 'Ninguna unidad coincide.'}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return {
    filters,
    clientScope: selected == null || selected.length === clients.length ? null : selected,
    unitScope: selectedUnits == null || selectedUnits.length === availableUnits.length ? null : selectedUnits,
    noneSelected,
    noneUnitsSelected,
    noUnits: availableUnits.length === 0,
  };
}
