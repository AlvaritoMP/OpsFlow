import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Loader2, Search, X } from 'lucide-react';
import { hrOutboundIngresoService } from '../services/hrOutboundIngresoService';
import { clientsService } from '../services/clientsService';
import { COMPLEMENTARY_BANK_OPTIONS } from '../utils/complementaryBanks';
import {
  HR_EMPRESA_OPTIONS,
  employerCompanyDisplay,
  employerCompanyOption,
} from '../utils/hrIntegration';
import {
  HR_SHAREPOINT_DOCS_LIBRARY_URL,
  buildWorkerFieldInventory,
  listHrFieldBlockers,
  listHrFieldWarnings,
  mergeHrFieldsWithSnapshot,
} from '../utils/hrOpalosisMapper';
import { DateInput } from './DateInput';
import type {
  Client,
  HrOpalosisIngresoFields,
  HrOutboundIngresoQueueItem,
  OpalosisCatalogItem,
  OpalosisCatalogName,
} from '../types';

interface Props {
  item: HrOutboundIngresoQueueItem;
  onClose: () => void;
  onSaved: (item: HrOutboundIngresoQueueItem) => void;
}

function CatalogSearch({
  catalog,
  label,
  valueId,
  valueLabel,
  onSelect,
  departamentoId,
  provinciaId,
  minChars = 1,
  loadOnMount = false,
  autoMatchLabel = false,
  fallbackItems,
  requireQuery = false,
}: {
  catalog: OpalosisCatalogName;
  label: string;
  valueId?: number | null;
  valueLabel?: string;
  onSelect: (item: OpalosisCatalogItem | null) => void;
  departamentoId?: number | null;
  provinciaId?: number | null;
  minChars?: number;
  loadOnMount?: boolean;
  /** Si hay etiqueta OpsFlow y aún no hay ID, intenta emparejar con el catálogo. */
  autoMatchLabel?: boolean;
  /** Opciones locales (ficha) si el catálogo remoto no lista todo de una vez. */
  fallbackItems?: OpalosisCatalogItem[];
  /** GET sin ?buscar= responde 404 (catálogo banco). No consultar hasta que haya texto. */
  requireQuery?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<OpalosisCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const matchedRef = useRef(false);
  const requestSeq = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const allItemsRef = useRef<OpalosisCatalogItem[]>([]);
  const fullListLoaded = useRef(false);

  useEffect(() => {
    matchedRef.current = false;
  }, [valueLabel, departamentoId, provinciaId, catalog]);

  const normalize = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const filterFallback = (term: string) => {
    const base = fallbackItems ?? [];
    const n = normalize(term);
    if (!n) return base;
    return base.filter((it) => normalize(it.label).includes(n));
  };

  const mergeItems = (remote: OpalosisCatalogItem[], local: OpalosisCatalogItem[]) => {
    const seen = new Set(remote.map((it) => normalize(it.label)));
    return [...remote, ...local.filter((it) => !seen.has(normalize(it.label)))];
  };

  const rememberFullList = (next: OpalosisCatalogItem[]) => {
    fullListLoaded.current = true;
    allItemsRef.current = next;
    setItems(next);
  };

  const filterFullList = (term: string) => {
    const n = normalize(term);
    if (!n) return allItemsRef.current;
    return allItemsRef.current.filter((it) => normalize(it.label).includes(n));
  };

  const fetchCatalog = (buscar?: string) =>
    hrOutboundIngresoService.fetchCatalog({
      catalog,
      buscar: buscar || undefined,
      departamentoId: departamentoId ?? undefined,
      provinciaId: provinciaId ?? undefined,
    });

  const load = async (buscar?: string) => {
    const term = buscar?.trim() ?? '';
    if (requireQuery && term.length < minChars) {
      setItems(filterFallback(term));
      setError(null);
      setLoading(false);
      return;
    }
    if (!term && loadOnMount && fullListLoaded.current) {
      setItems(allItemsRef.current);
      setError(null);
      setLoading(false);
      return;
    }
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCatalog(term || undefined);
      if (seq !== requestSeq.current) return;
      const merged = mergeItems(result.items, filterFallback(term));
      if (!term && loadOnMount) rememberFullList(merged);
      else setItems(merged);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      if (fallbackItems?.length) {
        setItems(filterFallback(term));
        setError(null);
        return;
      }
      const raw = e instanceof Error ? e.message : 'Error al cargar catálogo';
      // Algunos catálogos responden 404 si se piden sin texto. No es un envío.
      if (/HTTP 404/.test(raw) && !term) {
        try {
          const retry = await fetchCatalog('a');
          if (seq !== requestSeq.current) return;
          if (retry.items.length > 0) {
            setItems(retry.items);
            setError(null);
            return;
          }
        } catch {
          // La búsqueda amplia tampoco está disponible.
        }
        if (seq !== requestSeq.current) return;
        setItems([]);
        setError(null);
        return;
      }
      if (/HTTP 404/.test(raw)) {
        setItems([]);
        setError(null);
        return;
      }
      setError(raw);
      setItems([]);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    fullListLoaded.current = false;
    allItemsRef.current = [];
    setItems([]);
  }, [catalog, departamentoId, provinciaId]);

  useEffect(() => {
    // Distritos suelen requerir provincia; provincias pueden buscarse solo por nombre
    if (catalog === 'distritos' && !provinciaId && !valueLabel) return;

    // GET /banco sin buscar responde 404. Con texto, se busca; sin texto, lista local.
    if (requireQuery) {
      if (autoMatchLabel && valueLabel && !valueId) {
        load(valueLabel);
      }
      return;
    }

    if (loadOnMount || (autoMatchLabel && valueLabel && !valueId)) {
      load(autoMatchLabel && valueLabel && !valueId ? valueLabel : undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, loadOnMount, departamentoId, provinciaId, autoMatchLabel, valueLabel, valueId, requireQuery]);

  useEffect(() => {
    if (!autoMatchLabel || valueId || !valueLabel || matchedRef.current || items.length === 0) {
      return;
    }
    const target = normalize(valueLabel);
    if (!target) return;
    const pool = items.filter((it) => !it.raw?.local);
    const exact = pool.find((it) => normalize(it.label) === target);
    const partial = pool.find(
      (it) =>
        normalize(it.label).includes(target) || target.includes(normalize(it.label)),
    );
    const hit = exact || partial;
    if (hit) {
      matchedRef.current = true;
      onSelect(hit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, autoMatchLabel, valueId, valueLabel]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);

    if (loadOnMount && fullListLoaded.current && !requireQuery) {
      setItems(filterFullList(query));
      setError(null);
      return;
    }

    if (requireQuery) {
      if (query.trim().length < minChars) {
        requestSeq.current += 1;
        setItems(filterFallback(query));
        setError(null);
        setLoading(false);
        return;
      }
      setItems(filterFallback(query));
      setError(null);
      timer.current = setTimeout(() => load(query.trim()), 350);
      return () => {
        if (timer.current) clearTimeout(timer.current);
      };
    }

    if (!query.trim() || query.trim().length < minChars) return;
    timer.current = setTimeout(() => load(query.trim()), 350);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, catalog, departamentoId, provinciaId, requireQuery]);

  const clearSelection = () => {
    onSelect(null);
    setQuery('');
    setError(null);
    setOpen(true);
    inputRef.current?.focus();
    if (requireQuery) {
      requestSeq.current += 1;
      setLoading(false);
      setItems(filterFallback(''));
      return;
    }
    if (loadOnMount && fullListLoaded.current) {
      setItems(allItemsRef.current);
      return;
    }
    load();
  };

  return (
    <div className="relative">
      <label className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
      {valueId ? (
        <div className="mb-1 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
          <span className="truncate text-emerald-900">
            <span className="font-mono text-xs text-emerald-700">#{valueId}</span> {valueLabel}
          </span>
          <button
            type="button"
            onClick={clearSelection}
            className="ml-2 text-xs text-emerald-700 hover:text-emerald-900"
          >
            Cambiar
          </button>
        </div>
      ) : valueLabel ? (
        <div className="mb-1 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
          <span className="truncate text-emerald-900">{valueLabel}</span>
          <button
            type="button"
            onClick={clearSelection}
            className="ml-2 text-xs text-emerald-700 hover:text-emerald-900"
          >
            Cambiar
          </button>
        </div>
      ) : null}
      <div className="relative">
        <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            if (requireQuery) {
              if (!query.trim()) setItems(filterFallback(''));
              return;
            }
            if (loadOnMount && fullListLoaded.current) {
              setItems(filterFullList(query));
              return;
            }
            if (items.length === 0) load(query.trim() || undefined);
          }}
          placeholder="Buscar o seleccionar…"
          className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-sm"
        />
        {loading && <Loader2 size={14} className="absolute right-2.5 top-2.5 animate-spin text-slate-400" />}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {open && !loading && items.length === 0 && !error && (
        <p className="mt-1 text-xs text-slate-500">
          {query.trim().length >= minChars ? 'Sin coincidencias' : 'Escriba para buscar'}
        </p>
      )}
      {open && items.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {items.map((it) => (
            <li key={`${it.raw?.local ? 'local' : 'remote'}-${it.id}-${it.label}`}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                onClick={() => {
                  onSelect(it);
                  setQuery('');
                  setOpen(false);
                }}
              >
                {!it.raw?.local && (
                  <span className="font-mono text-xs text-slate-400">#{it.id} </span>
                )}
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function employerSelectValue(form: HrOpalosisIngresoFields): string {
  if (form.employerCompanyKind === 'administrada' && form.employerClientId) {
    return `cliente:${form.employerClientId}`;
  }
  if (form.employerCompanyKind === 'grupo' && form.opaloId) return `grupo:${form.opaloId}`;
  const group = employerCompanyOption(form.opaloId);
  if (group && form.employerCompanyKind !== 'administrada') return `grupo:${group.code}`;
  if (form.employerCompanyKind === 'administrada') return 'administrada-actual';
  return '';
}

export const HrOpalosisEditQueueItemModal: React.FC<Props> = ({ item, onClose, onSaved }) => {
  const [form, setForm] = useState<HrOpalosisIngresoFields>(() =>
    mergeHrFieldsWithSnapshot(
      item.hrFields,
      item.workerSnapshot,
      item.refOperaciones,
      {
        opalosisUnidadId: item.hrFields?.lugarTrabajoId ?? null,
        empresaCodigo: item.hrFields?.empresaDestinoEditedAt
          ? (item.hrFields.opaloId ?? null)
          : (item.hrFields?.opaloId ?? item.workerSnapshot?.opsflow?.employerCompanyCode ?? null),
      },
    ),
  );
  const [administeredClients, setAdministeredClients] = useState<Client[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState(item.workerSnapshot);
  const initialBancoLabel = useRef(
    (form.labels?.banco || form.bancoPreferencia || '').trim(),
  );
  const bancoFallbackItems = useMemo(() => {
    const labels = [...COMPLEMENTARY_BANK_OPTIONS] as string[];
    const extra = initialBancoLabel.current;
    const norm = (s: string) =>
      s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    if (extra && !labels.some((label) => norm(label) === norm(extra))) {
      labels.unshift(extra);
    }
    return labels.map((label, index) => ({
      id: -(index + 1),
      label,
      raw: { local: true },
    }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    clientsService
      .getAll()
      .then((rows) => {
        if (cancelled) return;
        setAdministeredClients(rows.filter((row) => row.administeredEmployer && row.ruc?.trim()));
      })
      .catch(() => {
        if (!cancelled) setAdministeredClients([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Rehidratar complementary + Régimen/jornada desde recurso e intake OpsFlow
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { hydrateComplementaryFromSnapshot } = await import('../utils/complementaryHydrate');
        const { supabase } = await import('../services/supabase');

        let complementary = hydrateComplementaryFromSnapshot(
          {
            identity: item.workerSnapshot.ats.identity,
            fields: item.workerSnapshot.ats.fields,
            complementary: item.workerSnapshot.ats.complementary,
            meta: item.workerSnapshot.ats.meta,
          },
          item.workerSnapshot.ats.complementary ?? null,
        );

        let laborRegime = item.workerSnapshot.opsflow.laborRegime;
        let jornadaType = item.workerSnapshot.opsflow.jornadaType;
        let mobilityBonus = item.workerSnapshot.opsflow.mobilityBonus;
        let familyAllowance = item.workerSnapshot.opsflow.familyAllowance;
        let monthlySalary = item.workerSnapshot.opsflow.monthlySalary;
        let assignedShift = item.workerSnapshot.opsflow.assignedShift;
        const extraFields: Record<string, string | number | boolean | null> = {
          ...(item.workerSnapshot.ats.fields ?? {}),
        };

        // Recurso OpsFlow (columna labor_regime = «Régimen» en UI)
        if (item.resourceId) {
          const { data: resRow } = await supabase
            .from('resources')
            .select(
              'labor_regime, jornada_type, mobility_bonus, family_allowance, monthly_salary, assigned_shift, inbound_source_data',
            )
            .eq('id', item.resourceId)
            .maybeSingle();
          const row = resRow as Record<string, unknown> | null;
          if (row) {
            laborRegime =
              (row.labor_regime as string) ||
              laborRegime ||
              ((row.inbound_source_data as { workerSnapshot?: { fields?: Record<string, unknown> } })
                ?.workerSnapshot?.fields?.laborRegime as string) ||
              undefined;
            jornadaType = (row.jornada_type as string) || jornadaType;
            if (row.mobility_bonus !== null && row.mobility_bonus !== undefined) {
              mobilityBonus = Number(row.mobility_bonus);
            }
            if (row.family_allowance === true || row.family_allowance === false) {
              familyAllowance = row.family_allowance as boolean;
            }
            if (row.monthly_salary !== null && row.monthly_salary !== undefined) {
              monthlySalary = Number(row.monthly_salary);
            }
            assignedShift = (row.assigned_shift as string) || assignedShift;
          }
        }

        const handoffId = item.inboundHandoffItemId;
        if (handoffId) {
          const { inboundWorkerHandoffService } = await import(
            '../services/inboundWorkerHandoffService'
          );
          const handoff = await inboundWorkerHandoffService.getItemById(handoffId);
          if (!cancelled && handoff) {
            complementary = hydrateComplementaryFromSnapshot(
              handoff.workerSnapshot ?? item.workerSnapshot,
              handoff.complementary ?? complementary,
            );
            const intake = handoff.opsflowIntake;
            if (intake?.laborRegime?.trim()) {
              laborRegime = laborRegime || intake.laborRegime.trim();
              extraFields.laborRegime = intake.laborRegime.trim();
            }
            if (intake?.jornadaType?.trim()) {
              jornadaType = jornadaType || intake.jornadaType.trim();
              extraFields.jornadaType = intake.jornadaType.trim();
            }
            if (intake?.shift?.trim()) {
              assignedShift = assignedShift || intake.shift.trim();
            }
            if (intake?.monthlySalary != null) {
              monthlySalary = monthlySalary ?? Number(intake.monthlySalary);
            }
            if (intake?.mobilityBonus != null) {
              mobilityBonus = mobilityBonus ?? Number(intake.mobilityBonus);
            }
            if (intake?.familyAllowance === true || intake?.familyAllowance === false) {
              familyAllowance = familyAllowance ?? intake.familyAllowance;
            }
            Object.assign(extraFields, handoff.workerSnapshot?.fields ?? {});
          }
        }

        if (laborRegime) extraFields.laborRegime = laborRegime;

        if (cancelled) return;
        const nextSnapshot = {
          ...item.workerSnapshot,
          opsflow: {
            ...item.workerSnapshot.opsflow,
            laborRegime: laborRegime || item.workerSnapshot.opsflow.laborRegime,
            jornadaType: jornadaType || item.workerSnapshot.opsflow.jornadaType,
            mobilityBonus:
              mobilityBonus !== undefined
                ? mobilityBonus
                : item.workerSnapshot.opsflow.mobilityBonus,
            familyAllowance:
              familyAllowance !== undefined
                ? familyAllowance
                : item.workerSnapshot.opsflow.familyAllowance,
            monthlySalary:
              monthlySalary !== undefined
                ? monthlySalary
                : item.workerSnapshot.opsflow.monthlySalary,
            assignedShift: assignedShift || item.workerSnapshot.opsflow.assignedShift,
          },
          ats: {
            ...item.workerSnapshot.ats,
            complementary,
            fields: extraFields,
          },
        };
        setSnapshot(nextSnapshot);
        setForm((prev) =>
          mergeHrFieldsWithSnapshot(prev, nextSnapshot, item.refOperaciones, {
            opalosisUnidadId: prev.lugarTrabajoId ?? item.hrFields?.lugarTrabajoId ?? null,
            empresaCodigo: prev.opaloId ?? item.hrFields?.opaloId ?? null,
          }),
        );
      } catch {
        // snapshot encolado
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [item]);

  /** Resuelve IDs Opalosis de ubigeo en cascada a partir de etiquetas OpsFlow. */
  useEffect(() => {
    const depLabel = form.labels?.departamento?.trim();
    const provLabel = form.labels?.provincia?.trim();
    const distLabel = form.labels?.distrito?.trim();
    if (!depLabel && !provLabel && !distLabel) return;
    if (form.departamentoId && form.provinciaId && form.ubigeoId) return;

    let cancelled = false;
    const normalize = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const findBest = (items: OpalosisCatalogItem[], label: string) => {
      const target = normalize(label);
      if (!target || items.length === 0) return null;
      return (
        items.find((it) => normalize(it.label) === target) ||
        items.find(
          (it) =>
            normalize(it.label).includes(target) || target.includes(normalize(it.label)),
        ) ||
        null
      );
    };

    (async () => {
      try {
        let depId = form.departamentoId ?? null;
        let provId = form.provinciaId ?? null;
        let distId = form.ubigeoId ?? null;
        let depName = form.labels?.departamento;
        let provName = form.labels?.provincia;
        let distName = form.labels?.distrito;

        if (depLabel && !depId) {
          const { items } = await hrOutboundIngresoService.fetchCatalog({
            catalog: 'departamentos',
            buscar: depLabel,
          });
          const hit = findBest(items, depLabel);
          if (hit) {
            depId = hit.id;
            depName = hit.label;
          }
        }

        if (provLabel && !provId) {
          const { items } = await hrOutboundIngresoService.fetchCatalog({
            catalog: 'provincias',
            buscar: provLabel,
            departamentoId: depId ?? undefined,
          });
          const hit = findBest(items, provLabel);
          if (hit) {
            provId = hit.id;
            provName = hit.label;
            const rawDep = Number(
              hit.raw?.DepartamentoId ?? hit.raw?.departamentoId ?? 0,
            );
            if (!depId && rawDep) {
              depId = rawDep;
              depName = depName || depLabel || undefined;
            }
          }
        }

        if (distLabel && !distId) {
          const { items } = await hrOutboundIngresoService.fetchCatalog({
            catalog: 'distritos',
            buscar: distLabel,
            departamentoId: depId ?? undefined,
            provinciaId: provId ?? undefined,
          });
          const hit = findBest(items, distLabel);
          if (hit) {
            distId = hit.id;
            distName = hit.label;
            const rawDep = Number(
              hit.raw?.DepartamentoId ?? hit.raw?.departamentoId ?? 0,
            );
            const rawProv = Number(
              hit.raw?.ProvinciaId ?? hit.raw?.provinciaId ?? 0,
            );
            if (!depId && rawDep) depId = rawDep;
            if (!provId && rawProv) provId = rawProv;
          }
        }

        if (cancelled) return;
        setForm((prev) => {
          const same =
            prev.departamentoId === depId &&
            prev.provinciaId === provId &&
            prev.ubigeoId === distId;
          if (same) return prev;
          return {
            ...prev,
            departamentoId: depId,
            provinciaId: provId,
            ubigeoId: distId,
            labels: {
              ...prev.labels,
              departamento: depName || prev.labels?.departamento,
              provincia: provName || prev.labels?.provincia,
              distrito: distName || prev.labels?.distrito,
            },
          };
        });
      } catch {
        // Catálogo no disponible: se dejan etiquetas OpsFlow sin ID
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.labels?.departamento,
    form.labels?.provincia,
    form.labels?.distrito,
    form.departamentoId,
    form.provinciaId,
    form.ubigeoId,
  ]);

  /** Asocia FondoPensionId / BancoId Opalosis a partir del texto OpsFlow. */
  useEffect(() => {
    const pensionLabel = (form.labels?.fondoPension || form.sistemaPension || '').trim();
    const bancoLabel = (form.labels?.banco || form.bancoPreferencia || '').trim();
    if ((!pensionLabel || form.fondoPensionId) && (!bancoLabel || form.bancoId)) return;

    let cancelled = false;
    const normalize = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const findBest = (items: OpalosisCatalogItem[], label: string) => {
      const target = normalize(label);
      if (!target || items.length === 0) return null;
      return (
        items.find((it) => normalize(it.label) === target) ||
        items.find(
          (it) =>
            normalize(it.label).includes(target) || target.includes(normalize(it.label)),
        ) ||
        null
      );
    };

    (async () => {
      try {
        let fondoPensionId = form.fondoPensionId ?? null;
        let bancoId = form.bancoId ?? null;
        let sistemaPension = form.sistemaPension ?? null;
        let bancoPreferencia = form.bancoPreferencia ?? null;
        let fondoName = form.labels?.fondoPension;
        let bancoName = form.labels?.banco;

        if (pensionLabel && !fondoPensionId) {
          const { items } = await hrOutboundIngresoService.fetchCatalog({
            catalog: 'fondo-pension',
            buscar: pensionLabel,
          });
          const hit = findBest(items, pensionLabel);
          if (hit) {
            fondoPensionId = hit.id;
            sistemaPension = hit.label;
            fondoName = hit.label;
          }
        }

        if (bancoLabel && !bancoId) {
          const { items } = await hrOutboundIngresoService.fetchCatalog({
            catalog: 'banco',
            buscar: bancoLabel,
          });
          const hit = findBest(items, bancoLabel);
          if (hit) {
            bancoId = hit.id;
            bancoPreferencia = hit.label;
            bancoName = hit.label;
          }
        }

        if (cancelled) return;
        setForm((prev) => {
          if (prev.fondoPensionId === fondoPensionId && prev.bancoId === bancoId) return prev;
          return {
            ...prev,
            fondoPensionId,
            bancoId,
            sistemaPension: sistemaPension || prev.sistemaPension,
            bancoPreferencia: bancoPreferencia || prev.bancoPreferencia,
            labels: {
              ...prev.labels,
              fondoPension: fondoName || prev.labels?.fondoPension,
              banco: bancoName || prev.labels?.banco,
            },
          };
        });
      } catch {
        // catálogo no disponible
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.labels?.fondoPension,
    form.labels?.banco,
    form.sistemaPension,
    form.bancoPreferencia,
    form.fondoPensionId,
    form.bancoId,
  ]);

  const blockers = useMemo(() => listHrFieldBlockers(form), [form]);
  const warnings = useMemo(() => listHrFieldWarnings(form), [form]);
  const fieldInventory = useMemo(
    () => buildWorkerFieldInventory(snapshot, form),
    [snapshot, form],
  );

  const setField = <K extends keyof HrOpalosisIngresoFields>(key: K, value: HrOpalosisIngresoFields[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setLabel = (key: keyof NonNullable<HrOpalosisIngresoFields['labels']>, value?: string) => {
    setForm((prev) => ({
      ...prev,
      labels: { ...prev.labels, [key]: value },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const norm = (value?: string | null) => (value ?? '').trim();
    const saved = item.hrFields;
    const bankChanged =
      norm(form.bancoPreferencia) !== norm(saved?.bancoPreferencia) ||
      norm(form.labels?.banco) !== norm(saved?.labels?.banco) ||
      (form.bancoId ?? null) !== (saved?.bancoId ?? null) ||
      norm(form.numeroCuentaTrabajador) !== norm(saved?.numeroCuentaTrabajador) ||
      norm(form.cuentaCci) !== norm(saved?.cuentaCci);
    const toSave: HrOpalosisIngresoFields = {
      ...form,
      paymentDetailsEditedAt: bankChanged
        ? new Date().toISOString()
        : (form.paymentDetailsEditedAt ?? saved?.paymentDetailsEditedAt ?? null),
    };
    try {
      const updated = await hrOutboundIngresoService.updateQueueItemHrFields(item.id, toSave);
      onSaved(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-4 w-full max-w-3xl rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-800">Completar datos para Opalosis</h3>
            <p className="text-sm text-slate-500">
              {item.workerName} · <span className="font-mono text-xs">{item.refOperaciones}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-6 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
          )}

          {blockers.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <strong>Obligatorio para enviar:</strong> {blockers.join(', ')}
            </div>
          )}
          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <strong>Opcional / tipificación Opalosis:</strong> {warnings.join(' · ')}. Se puede
              enviar igual; los textos OpsFlow van en el inventario para que RRHH los asocie.
            </div>
          )}

          <section className="space-y-2">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Todos los datos del camino ATS → OpsFlow
            </h4>
            <p className="text-xs text-slate-500">
              Incluye campos conocidos y dinámicos (ej. un dato &quot;mascotas&quot; nacido en el
              ATS). Se envían a Opalosis con estas etiquetas; allí RRHH decide por cada uno si lo
              usa, lo descarta, y con qué nombre de su BD (ej. mascotas → animales). No hay
              estándar 1:1 entre sistemas.
            </p>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50">
              <table className="min-w-full text-xs">
                <thead className="sticky top-0 bg-slate-100 text-left text-slate-600">
                  <tr>
                    <th className="px-2 py-1.5">Origen</th>
                    <th className="px-2 py-1.5">Clave</th>
                    <th className="px-2 py-1.5">Etiqueta (camino)</th>
                    <th className="px-2 py-1.5">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {fieldInventory.map((f) => (
                    <tr key={`${f.source}-${f.key}`} className="border-t border-slate-200">
                      <td className="px-2 py-1 font-mono uppercase text-slate-400">{f.source}</td>
                      <td className="px-2 py-1 font-mono text-slate-500">{f.key}</td>
                      <td className="px-2 py-1 text-slate-700" title={f.note}>
                        {f.label}
                      </td>
                      <td className="max-w-[180px] truncate px-2 py-1 text-slate-800">
                        {String(f.value)}
                      </td>
                    </tr>
                  ))}
                  {fieldInventory.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-2 py-3 text-center text-slate-400">
                        Sin datos adicionales en el snapshot
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Datos personales</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <CatalogSearch
                catalog="tipo-documento"
                label="Tipo de documento"
                valueId={form.tipoDocumentoId}
                valueLabel={form.labels?.tipoDocumento}
                loadOnMount
                onSelect={(it) => {
                  setField('tipoDocumentoId', it?.id ?? 1);
                  setLabel('tipoDocumento', it?.label);
                }}
              />
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Documento *</label>
                <input
                  value={form.documento}
                  onChange={(e) => setField('documento', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Apellido paterno *</label>
                <input
                  value={form.apellidoPaterno}
                  onChange={(e) => setField('apellidoPaterno', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Apellido materno</label>
                <input
                  value={form.apellidoMaterno}
                  onChange={(e) => setField('apellidoMaterno', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Nombres *</label>
                <input
                  value={form.nombres}
                  onChange={(e) => setField('nombres', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Sexo</label>
                <select
                  value={form.sexo}
                  onChange={(e) => setField('sexo', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="M">M</option>
                  <option value="F">F</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Fecha nacimiento (dd/mm/yyyy)
                </label>
                <DateInput
                  value={form.fechaNacimiento ?? ''}
                  onChange={(iso) => setField('fechaNacimiento', iso || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <CatalogSearch
                catalog="estado-civil"
                label="Estado civil"
                valueId={form.estadoCivilId}
                valueLabel={form.labels?.estadoCivil}
                loadOnMount
                autoMatchLabel
                onSelect={(it) => {
                  setField('estadoCivilId', it?.id ?? null);
                  setLabel('estadoCivil', it?.label ?? form.labels?.estadoCivil);
                }}
              />
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Teléfono</label>
                <input
                  value={form.telefono ?? ''}
                  onChange={(e) => setField('telefono', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Correo personal</label>
                <input
                  value={form.correoPersonal ?? ''}
                  onChange={(e) => setField('correoPersonal', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Dirección</label>
                <input
                  value={form.direccion ?? ''}
                  onChange={(e) => setField('direccion', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Ubigeo / país</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <CatalogSearch
                catalog="paises"
                label="País (default Perú = 173)"
                valueId={form.paisId}
                valueLabel={form.paisId === 173 ? 'Perú' : undefined}
                onSelect={(it) => setField('paisId', it?.id ?? 173)}
              />
              <CatalogSearch
                catalog="departamentos"
                label="Departamento"
                valueId={form.departamentoId}
                valueLabel={form.labels?.departamento}
                autoMatchLabel
                onSelect={(it) => {
                  setForm((prev) => ({
                    ...prev,
                    departamentoId: it?.id ?? null,
                    // Solo limpiar IDs hijos; conservar etiquetas OpsFlow para cascada
                    provinciaId: null,
                    ubigeoId: null,
                    labels: {
                      ...prev.labels,
                      departamento: it?.label ?? prev.labels?.departamento,
                    },
                  }));
                }}
              />
              <CatalogSearch
                catalog="provincias"
                label="Provincia"
                valueId={form.provinciaId}
                valueLabel={form.labels?.provincia}
                departamentoId={form.departamentoId}
                autoMatchLabel
                onSelect={(it) => {
                  setForm((prev) => ({
                    ...prev,
                    provinciaId: it?.id ?? null,
                    ubigeoId: null,
                    labels: {
                      ...prev.labels,
                      provincia: it?.label ?? prev.labels?.provincia,
                    },
                  }));
                }}
              />
              <CatalogSearch
                catalog="distritos"
                label="Distrito (UbigeoId)"
                valueId={form.ubigeoId}
                valueLabel={form.labels?.distrito}
                departamentoId={form.departamentoId}
                provinciaId={form.provinciaId}
                autoMatchLabel
                onSelect={(it) => {
                  setForm((prev) => ({
                    ...prev,
                    ubigeoId: it?.id ?? null,
                    labels: {
                      ...prev.labels,
                      distrito: it?.label ?? prev.labels?.distrito,
                    },
                  }));
                }}
              />
            </div>
          </section>

          <section className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Datos laborales</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Fecha ingreso (dd/mm/yyyy)
                </label>
                <DateInput
                  value={form.fechaIngreso}
                  onChange={(iso) => setField('fechaIngreso', iso || form.fechaIngreso)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Empresa empleadora
                </label>
                <select
                  value={employerSelectValue(form)}
                  onChange={(event) => {
                    const value = event.target.value;
                    const editedAt = new Date().toISOString();
                    if (!value) {
                      setForm((prev) => ({
                        ...prev,
                        opaloId: null,
                        employerCompanyKind: null,
                        employerCompanyName: null,
                        employerCompanyRuc: null,
                        employerClientId: null,
                        empresaDestinoEditedAt: editedAt,
                        labels: { ...prev.labels, opalo: undefined },
                      }));
                      return;
                    }
                    if (value === 'administrada-actual') return;
                    if (value.startsWith('grupo:')) {
                      const option = employerCompanyOption(Number(value.slice('grupo:'.length)));
                      setForm((prev) => ({
                        ...prev,
                        opaloId: option?.code ?? null,
                        employerCompanyKind: option ? 'grupo' : null,
                        employerCompanyName: option?.label ?? null,
                        employerCompanyRuc: option?.ruc ?? null,
                        employerClientId: null,
                        empresaDestinoEditedAt: editedAt,
                        labels: {
                          ...prev.labels,
                          opalo: option ? employerCompanyDisplay(option.code) : undefined,
                        },
                      }));
                      return;
                    }
                    const client = administeredClients.find(
                      (row) => row.id === value.slice('cliente:'.length),
                    );
                    if (!client) return;
                    const catalogId =
                      client.opalosisCompanyId && !employerCompanyOption(client.opalosisCompanyId)
                        ? client.opalosisCompanyId
                        : null;
                    const label = `${client.name} (RUC ${client.ruc})`;
                    setForm((prev) => ({
                      ...prev,
                      opaloId: catalogId,
                      employerCompanyKind: 'administrada',
                      employerCompanyName: client.name,
                      employerCompanyRuc: client.ruc,
                      employerClientId: client.id,
                      empresaDestinoEditedAt: editedAt,
                      labels: { ...prev.labels, opalo: label },
                    }));
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Seleccione dónde registrar al candidato</option>
                  <optgroup label="Empresas del grupo">
                    {HR_EMPRESA_OPTIONS.map((option) => (
                      <option key={option.code} value={`grupo:${option.code}`}>
                        {option.label} — RUC {option.ruc}
                      </option>
                    ))}
                  </optgroup>
                  {administeredClients.length > 0 && (
                    <optgroup label="Empresas administradas">
                      {administeredClients.map((client) => (
                        <option key={client.id} value={`cliente:${client.id}`}>
                          {client.name} — RUC {client.ruc}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {form.employerCompanyKind === 'administrada' &&
                    form.employerCompanyName &&
                    !administeredClients.some((client) => client.id === form.employerClientId) && (
                      <option value={employerSelectValue(form)}>
                        {form.employerCompanyName} — RUC {form.employerCompanyRuc}
                      </option>
                    )}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Opalo SIS y Know+ usan esta razón social y su RUC. Elaia, ITC y las demás empresas cliente se marcan en Configuración → Clientes como empresa administrada.
                </p>
              </div>
              <CatalogSearch
                catalog="empleado-cargo"
                label="Cargo Opalosis (opcional)"
                valueId={form.empleadoCargoId}
                valueLabel={form.labels?.empleadoCargo}
                autoMatchLabel
                onSelect={(it) => {
                  setField('empleadoCargoId', it?.id ?? null);
                  setLabel('empleadoCargo', it?.label ?? form.labels?.empleadoCargo);
                }}
              />
              <CatalogSearch
                catalog="lugar-trabajo"
                label="Lugar de trabajo Opalosis (opcional)"
                valueId={form.lugarTrabajoId}
                valueLabel={form.labels?.lugarTrabajo}
                autoMatchLabel
                onSelect={(it) => {
                  setField('lugarTrabajoId', it?.id ?? null);
                  setLabel('lugarTrabajo', it?.label ?? form.labels?.lugarTrabajo);
                }}
              />
              <CatalogSearch
                catalog="modelo-contrato"
                label="Modelo de contrato"
                valueId={form.modeloContratoId}
                valueLabel={form.labels?.modeloContrato}
                loadOnMount
                onSelect={(it) => {
                  setField('modeloContratoId', it?.id ?? null);
                  setLabel('modeloContrato', it?.label);
                }}
              />
              <CatalogSearch
                catalog="regimen-laboral"
                label="Régimen laboral"
                valueId={form.regimenLaboralId}
                valueLabel={form.labels?.regimenLaboral}
                loadOnMount
                autoMatchLabel
                onSelect={(it) => {
                  setField('regimenLaboralId', it?.id ?? null);
                  setLabel('regimenLaboral', it?.label ?? form.labels?.regimenLaboral);
                }}
              />
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Meses contrato</label>
                <input
                  type="number"
                  value={form.mesesContrato ?? ''}
                  onChange={(e) => setField('mesesContrato', e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Jornada</label>
                <input
                  value={form.jornadaLaboral ?? ''}
                  onChange={(e) => setField('jornadaLaboral', e.target.value || null)}
                  placeholder="8 Horas"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Turno</label>
                <input
                  value={form.turno ?? ''}
                  onChange={(e) => setField('turno', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <CatalogSearch
                catalog="supervisores"
                label="Supervisor"
                valueId={form.supervisorId}
                valueLabel={form.labels?.supervisor}
                onSelect={(it) => {
                  setField('supervisorId', it?.id ?? null);
                  setLabel('supervisor', it?.label);
                }}
              />
              <CatalogSearch
                catalog="centro-costo"
                label="Centro de costo"
                valueId={form.centroCostoId}
                valueLabel={form.labels?.centroCosto}
                onSelect={(it) => {
                  setField('centroCostoId', it?.id ?? null);
                  setLabel('centroCosto', it?.label);
                }}
              />
            </div>
          </section>

          <section className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Pago</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Sueldo</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.sueldo ?? ''}
                  onChange={(e) => setField('sueldo', e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Movilidad *</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.movilidad ?? 0}
                  onChange={(e) => setField('movilidad', e.target.value === '' ? 0 : Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <CatalogSearch
                catalog="fondo-pension"
                label="Sistema pensión"
                valueId={form.fondoPensionId}
                valueLabel={form.labels?.fondoPension ?? form.sistemaPension ?? undefined}
                loadOnMount
                autoMatchLabel
                onSelect={(it) => {
                  setForm((prev) => ({
                    ...prev,
                    fondoPensionId: it?.id ?? null,
                    sistemaPension: it?.label ?? null,
                    labels: {
                      ...prev.labels,
                      fondoPension: it?.label ?? undefined,
                    },
                  }));
                }}
              />
              <CatalogSearch
                catalog="banco"
                label="Banco preferencia (banco sueldo)"
                valueId={form.bancoId}
                valueLabel={form.labels?.banco ?? form.bancoPreferencia ?? undefined}
                loadOnMount
                autoMatchLabel
                requireQuery
                fallbackItems={bancoFallbackItems}
                onSelect={(it) => {
                  const localOnly = Boolean(it?.raw?.local);
                  setForm((prev) => ({
                    ...prev,
                    bancoId: it && !localOnly ? it.id : null,
                    bancoPreferencia: it?.label ?? null,
                    labels: {
                      ...prev.labels,
                      banco: it?.label ?? undefined,
                    },
                  }));
                }}
              />
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Nº cuenta trabajador
                </label>
                <input
                  value={form.numeroCuentaTrabajador ?? ''}
                  onChange={(e) => setField('numeroCuentaTrabajador', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  CCI (si ya tiene cuenta, ingrese el CCI)
                </label>
                <input
                  value={form.cuentaCci ?? ''}
                  onChange={(e) => setField('cuentaCci', e.target.value || null)}
                  placeholder="CCI de 20 dígitos"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Adjuntos / otros</h4>
            <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
              <p className="mb-2">
                Suba los documentos del trabajador a SharePoint (carpeta con el nº de documento) y pegue aquí el vínculo de la carpeta.
              </p>
              <a
                href={HR_SHAREPOINT_DOCS_LIBRARY_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
              >
                Abrir biblioteca SharePoint RRHH <ExternalLink size={14} />
              </a>
            </div>
            <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  UrlDocumentoAdjunto (opcional)
                </label>
              <input
                value={form.urlDocumentoAdjunto ?? ''}
                onChange={(e) => setField('urlDocumentoAdjunto', e.target.value || null)}
                placeholder="https://opaloperu1.sharepoint.com/..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Talla polo</label>
                <input
                  value={form.tallaPoloCamisa ?? ''}
                  onChange={(e) => setField('tallaPoloCamisa', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Talla casaca</label>
                <input
                  value={form.tallaCasaca ?? ''}
                  onChange={(e) => setField('tallaCasaca', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Talla pantalón</label>
                <input
                  value={form.tallaPantalon ?? ''}
                  onChange={(e) => setField('tallaPantalon', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Talla zapatos</label>
                <input
                  type="number"
                  value={form.tallaZapatos ?? ''}
                  onChange={(e) => setField('tallaZapatos', e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Observación</label>
              <textarea
                value={form.observacion ?? ''}
                onChange={(e) => setField('observacion', e.target.value || null)}
                rows={2}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {warnings.length > 0 && (
              <p className="text-xs text-slate-500">Alertas: {warnings.join(' · ')}</p>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving && <Loader2 size={16} className="animate-spin" />}
            Guardar datos
          </button>
        </div>
      </div>
    </div>
  );
};
