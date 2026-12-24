import { supabase, handleSupabaseError } from './supabase';

const db = supabase as unknown as {
  from: (table: string) => any;
};
import { variableCompensationsService } from './variableCompensationsService';
import { attendanceReportService, classifyAttendanceStatus, effectiveAttendanceDate } from './attendanceReportService';
import { formatNovedadMatrixCell, resolveKeyEmoji } from './attendanceTareoService';
import { assignWorkerQuotePosition, matchQuotePosition } from '../utils/quoteProposal';
import {
  BillingChange,
  BillingCostLine,
  BillingRates,
  BillingWorkerInput,
  ClientBillingModel,
  OpalosisDocumentKind,
  OpalosisIssueSettings,
  DEFAULT_BILLING_RATES,
  AttendanceWindow,
  attendanceWindowError,
  BillingDifferenceLine,
  OpalosisRegistration,
  cloneModel,
  isHistoricalBilling,
  usesQuoteSeats,
  billingOsNumber,
  restoreWorkerToSystemCalc,
  restoreWorkerCalcCell,
  BillingCalcCell,
  modelWithoutInternalNotes,
  diffBillingModels,
  commercialDaysInWindow,
  computeBilling,
  includePersonnelInBilling,
  isIsoDate,
  isOpenPersonnelRecord,
  workerOverlapsBillingWindow,
  defaultAdjustmentDescription,
  resolveAttendanceWindow,
  copyBillingCostLine,
  defaultAdministrativeLines,
  emptyBillingModel,
  formatBillingDateTime,
  formatPeriodLabel,
  newBillingId,
  normalizeBillingRates,
  pen,
  round2,
  snapshotFromSavedTotals,
  subtractBillingSnapshots,
  withWorkerDefaults,
  billingOsNumber,
} from '../utils/clientBillingCalc';
import { BillingFormulaSet, normalizeBillingFormulas, validateBillingFormulas } from '../utils/billingFormulas';

export type BillingNoteStatus = 'draft' | 'issued' | 'void';
export type BillingStatus = BillingNoteStatus | 'archived';

export interface BillingActor {
  id?: string;
  name: string;
}

export interface ClientBillingRecord {
  id: string;
  /** Código interno OpsFlow, LIQ-YYYY-000001. */
  code?: string;
  unitId: string;
  clientName: string;
  unitName: string;
  periodMonth: string;
  title: string;
  status: BillingStatus;
  model: ClientBillingModel;
  laborTotal: number;
  operationalTotal: number;
  adminTotal: number;
  profitTotal: number;
  grandTotal: number;
  createdByName?: string;
  updatedByName?: string;
  issuedAt?: string;
  issuedByName?: string;
  archivedAt?: string;
  archivedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientBillingAuditEntry {
  id: string;
  billingId: string;
  actorName?: string;
  action: string;
  summary: string;
  changes: BillingChange[];
  createdAt: string;
}

export interface BillingUnitRef {
  id: string;
  name: string;
  clientName: string;
}

export class BillingStorageError extends Error {
  code: 'missing_table' | 'duplicate' | 'unknown';
  constructor(code: BillingStorageError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

interface PersonnelRow {
  id: string;
  name: string;
  puesto?: string | null;
  dni?: string | null;
  monthly_salary?: number | null;
  work_condition_amount?: number | null;
  family_allowance?: boolean | string | number | null;
  mobility_bonus?: number | null;
  assigned_shift?: string | null;
  jornada_type?: string | null;
  entry_time?: string | null;
  exit_time?: string | null;
  personnel_status?: string | null;
  archived?: boolean | null;
  start_date?: string | null;
  end_date?: string | null;
}

export async function listClientBillings(): Promise<ClientBillingRecord[]> {
  const [recent, archived] = await Promise.all([
    db
      .from('client_billings')
      .select('*')
      .order('period_month', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(300),
    db
      .from('client_billings')
      .select('*')
      .eq('status', 'archived')
      .order('period_month', { ascending: false })
      .limit(300),
  ]);
  if (recent.error) throw mapError(recent.error);
  if (archived.error && !isMissingTable(archived.error)) throw mapError(archived.error);
  const byId = new Map<string, ClientBillingRecord>();
  (recent.data || []).forEach((row: any) => {
    const record = mapRecord(row);
    byId.set(record.id, record);
  });
  (archived.data || []).forEach((row: any) => {
    const record = mapRecord(row);
    if (!byId.has(record.id)) byId.set(record.id, record);
  });
  return Array.from(byId.values()).sort(
    (a, b) => b.periodMonth.localeCompare(a.periodMonth) || b.updatedAt.localeCompare(a.updatedAt)
  );
}

export async function getBillingAudit(billingId: string): Promise<ClientBillingAuditEntry[]> {
  const { data, error } = await db
    .from('client_billing_audit')
    .select('*')
    .eq('billing_id', billingId)
    .order('created_at', { ascending: false });
  if (error) throw mapError(error);
  return (data || []).map((row: any) => ({
    id: row.id,
    billingId: row.billing_id,
    actorName: row.actor_name || undefined,
    action: row.action,
    summary: row.summary,
    changes: Array.isArray(row.changes) ? row.changes : [],
    createdAt: row.created_at,
  }));
}

export interface BillingBaseOption {
  id: string;
  periodMonth: string;
  title: string;
  grandTotal: number;
  status: 'draft' | 'issued' | 'archived';
  historical?: boolean;
}

export async function listUnitBillings(unitId: string): Promise<BillingBaseOption[]> {
  const { data, error } = await db
    .from('client_billings')
    .select('id, period_month, title, grand_total, status, model')
    .eq('unit_id', unitId)
    .neq('status', 'void')
    .order('period_month', { ascending: false })
    .limit(200);
  if (error) {
    if (isMissingTable(error)) return [];
    throw mapError(error);
  }
  return (data || []).map((row: any) => ({
    id: row.id,
    periodMonth: String(row.period_month).slice(0, 7),
    title: row.title || '',
    grandTotal: Number(row.grand_total) || 0,
    status: row.status === 'issued' || row.status === 'archived' ? row.status : 'draft',
    historical: row.model?.historical === true,
  }));
}

export async function prepareBillingDraft(
  unit: BillingUnitRef,
  periodMonth: string,
  options: { copyPreviousCosts: boolean; attendanceFrom?: string; attendanceTo?: string; baseBillingId?: string; skipPrevious?: boolean }
): Promise<ClientBillingModel> {
  const window = resolveAttendanceWindow(periodMonth, options.attendanceFrom, options.attendanceTo);
  const windowError = attendanceWindowError(window.from, window.to);
  if (windowError) throw new Error(windowError);

  const explicitBase = Boolean(options.baseBillingId);
  const [profile, previous, people, compensations, absences, tareoCuts] = await Promise.all([
    loadProfile(unit.id),
    explicitBase
      ? loadBillingBase(unit.id, options.baseBillingId || '')
      : options.skipPrevious
        ? Promise.resolve(null)
        : loadPrevious(unit.id, periodMonth),
    loadPersonnel(unit.id, window),
    variableCompensationsService.getByUnitAndMonth(unit.id, periodMonth).catch(() => []),
    loadAbsenceSlots(unit.id, window),
    loadTareoCuts(unit.id, window),
  ]);

  const rates = normalizeBillingRates(
    explicitBase
      ? {
          ...DEFAULT_BILLING_RATES,
          ...(profile?.rates || {}),
          ...(previous?.model.rates || {}),
        }
      : {
          ...DEFAULT_BILLING_RATES,
          ...(previous?.model.rates || {}),
          ...(profile?.rates || {}),
        }
  );
  const monthLabel = formatPeriodLabel(periodMonth);
  const serviceLabel = explicitBase
    ? previous?.model.serviceLabel || profile?.serviceLabel || `Servicio de ${unit.name}`
    : profile?.serviceLabel || previous?.model.serviceLabel || `Servicio de ${unit.name}`;
  const model = emptyBillingModel(`${serviceLabel} — ${monthLabel}`, serviceLabel, rates);
  model.attendanceFrom = window.from;
  model.attendanceTo = window.to;
  model.opalosisPesCode = (
    explicitBase
      ? previous?.model.opalosisPesCode || profile?.opalosisPesCode || ''
      : profile?.opalosisPesCode || previous?.model.opalosisPesCode || ''
  ).trim();
  model.considerations = explicitBase
    ? previous?.model.considerations || profile?.considerations || model.considerations
    : profile?.considerations || previous?.model.considerations || model.considerations;

  const bonuses = new Map<string, { amount: number; concept: string[] }>();
  compensations.forEach((item) => {
    const current = bonuses.get(item.resourceId) || { amount: 0, concept: [] };
    current.amount += Number(item.amount) || 0;
    if (item.concept) current.concept.push(item.concept);
    bonuses.set(item.resourceId, current);
  });

  model.workers = people
    .map((person) => workerFromPersonnel(person, window, rates, bonuses.get(person.id), absenceDeductionForPerson(absences.get(person.id), window, person), tareoCuts.get(person.id)))
    .filter(keepBillingWorker)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  if (options.copyPreviousCosts && previous) {
    model.operational = cloneLines(previous.model.operational || []);
    model.administrative = previous.model.administrative?.length
      ? cloneLines(previous.model.administrative)
      : defaultAdministrativeLines();
  } else if (profile?.administrative?.length) {
    model.administrative = cloneLines(profile.administrative);
  }

  model.billingKind = 'real';
  return model;
}

export async function refreshWorkersFromUnit(
  unitId: string,
  periodMonth: string,
  model: ClientBillingModel
): Promise<ClientBillingModel> {
  const window = resolveAttendanceWindow(periodMonth, model.attendanceFrom, model.attendanceTo);
  const windowError = attendanceWindowError(window.from, window.to);
  if (windowError) throw new Error(windowError);
  if (usesQuoteSeats(model)) {
    const next = cloneModel(model);
    next.attendanceFrom = window.from;
    next.attendanceTo = window.to;
    return next;
  }

  const [people, compensations, absences, tareoCuts] = await Promise.all([
    loadPersonnel(unitId, window),
    variableCompensationsService.getByUnitAndMonth(unitId, periodMonth).catch(() => []),
    loadAbsenceSlots(unitId, window),
    loadTareoCuts(unitId, window),
  ]);
  const bonuses = new Map<string, { amount: number; concept: string[] }>();
  compensations.forEach((item) => {
    const current = bonuses.get(item.resourceId) || { amount: 0, concept: [] };
    current.amount += Number(item.amount) || 0;
    if (item.concept) current.concept.push(item.concept);
    bonuses.set(item.resourceId, current);
  });

  const next = cloneModel(model);
  next.attendanceFrom = window.from;
  next.attendanceTo = window.to;
  const byResource = new Map(next.workers.filter((worker) => worker.resourceId).map((worker) => [worker.resourceId as string, worker]));
  const seen = new Set<string>();

  people.forEach((person) => {
    const fresh = workerFromPersonnel(person, window, model.rates, bonuses.get(person.id), absenceDeductionForPerson(absences.get(person.id), window, person), tareoCuts.get(person.id));
    const outsideCutoff = !keepBillingWorker(fresh);
    if (outsideCutoff && !byResource.has(person.id)) return;
    seen.add(person.id);
    const current = byResource.get(person.id);
    if (!current) {
      next.workers.push(attachOpenQuotePosition(fresh, next.sourceQuotePositions));
      return;
    }
    applyAttendanceDays(current, fresh);
    if (!current.quotePositionId) applyFichaEconomics(current, fresh);
    applyCutHours(current, fresh);
    if (!current.socialBaseManual) current.socialBase = current.contractualSalary;
    current.calendarDays = fresh.calendarDays;
    current.absenceDays = fresh.absenceDays;
    current.coveredAbsenceDays = fresh.coveredAbsenceDays;
    current.absenceDetail = fresh.absenceDetail;
    current.startDate = fresh.startDate;
    current.endDate = fresh.endDate;
    current.activeOnUnit = fresh.activeOnUnit;
    current.suggested = fresh.suggested;
    current.missingFromUnit = false;
    current.name = current.name || fresh.name;
    current.assignedShift = fresh.assignedShift || current.assignedShift;
    if (fresh.dni) current.dni = fresh.dni;
    current.unitPosition = fresh.unitPosition || fresh.position || current.unitPosition || '';
    if (!current.quotePositionId) current.position = current.position || fresh.position;
    if (!current.quotePositionId) {
      const matched = attachOpenQuotePosition(current, next.sourceQuotePositions);
      if (matched.quotePositionId) Object.assign(current, matched);
    }
  });

  next.workers = next.workers.filter((worker) => {
    if (worker.resourceId && !seen.has(worker.resourceId)) {
      if (!workerOverlapsBillingWindow(worker, window)) return false;
      worker.missingFromUnit = true;
    }
    return true;
  });
  next.workers.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return next;
}

/**
 * Devuelve las ediciones a mano al cálculo del sistema.
 * En una liquidación real vuelve a leer el corte, para no quedarse con un sugerido viejo.
 */
export async function revertWorkersToSystemCalc(
  unitId: string,
  periodMonth: string,
  model: ClientBillingModel,
  workerId?: string
): Promise<ClientBillingModel> {
  const positions = new Map((model.sourceQuotePositions || []).map((position) => [position.id, position]));
  const next = cloneModel(model);
  next.workers = next.workers.map((worker) => {
    if (workerId && worker.id !== workerId) return worker;
    const quotePosition = worker.quotePositionId ? positions.get(worker.quotePositionId) : undefined;
    return restoreWorkerToSystemCalc(worker, quotePosition);
  });
  if (usesQuoteSeats(next)) return next;
  return refreshWorkersFromUnit(unitId, periodMonth, next);
}

/** Devuelve una sola celda al cálculo. En una liquidación real vuelve a leer el corte. */
export async function revertWorkerCellToSystemCalc(
  unitId: string,
  periodMonth: string,
  model: ClientBillingModel,
  workerId: string,
  cell: BillingCalcCell
): Promise<ClientBillingModel> {
  const positions = new Map((model.sourceQuotePositions || []).map((position) => [position.id, position]));
  const next = cloneModel(model);
  next.workers = next.workers.map((worker) => {
    if (worker.id !== workerId) return worker;
    const quotePosition = worker.quotePositionId ? positions.get(worker.quotePositionId) : undefined;
    return restoreWorkerCalcCell(worker, cell, quotePosition);
  });
  if (usesQuoteSeats(next)) return next;
  return refreshWorkersFromUnit(unitId, periodMonth, next);
}

export async function saveClientBilling(input: {
  id?: string;
  unit: BillingUnitRef;
  periodMonth: string;
  model: ClientBillingModel;
  actor: BillingActor;
  changes: BillingChange[];
  action?: 'created' | 'saved';
  /** Si viene, el total guardado en la lista usa este signo. El cálculo interno sigue en positivo. */
  signedGrandTotal?: number;
  audit?: { action: string; summary: string };
  /** En una emisión agrupada el total de cada línea ya está cerrado. No se vuelven a publicar las fórmulas. */
  keepFormulas?: boolean;
}): Promise<ClientBillingRecord> {
  let formulas = input.model.formulas;
  let draft = !input.id;
  if (input.id) {
    const { data } = await db.from('client_billings').select('status').eq('id', input.id).maybeSingle();
    draft = !data || data.status === 'draft';
  }
  if (draft && !input.keepFormulas) {
    formulas = input.model.sourceQuoteId && input.model.formulas
      ? input.model.formulas
      : (await loadPublishedBillingFormulas()) || undefined;
  }
  const computed = computeBilling({ ...input.model, formulas });
  const now = new Date().toISOString();
  const row = {
    unit_id: input.unit.id,
    client_name: input.unit.clientName,
    unit_name: input.unit.name,
    period_month: toPeriodDate(input.periodMonth),
    title: input.model.title || `${input.unit.name} ${input.periodMonth}`,
    payload: { model: input.model, computed },
    labor_total: round2(computed.laborTotal),
    operational_total: round2(computed.operationalTotal),
    admin_total: round2(computed.adminTotal),
    profit_total: round2(computed.profitAmount),
    grand_total: round2(input.signedGrandTotal ?? computed.grandTotal),
    updated_by: input.actor.id || null,
    updated_by_name: input.actor.name,
    updated_at: now,
  };

  if (!input.id) {
    const { data, error } = await db
      .from('client_billings')
      .insert({
        ...row,
        status: 'draft',
        created_by: input.actor.id || null,
        created_by_name: input.actor.name,
        created_at: now,
      })
      .select('*')
      .single();
    if (error) throw mapError(error);
    const record = mapRecord(data);
    await tryRecordBillingRun(record, input.actor);
    await writeAudit(
      record.id,
      input.actor,
      input.audit?.action || 'created',
      input.audit?.summary || 'Creó la liquidación',
      input.changes
    );
    return record;
  }

  await trySnapshotExisting(input.id, input.actor);
  const { data, error } = await db
    .from('client_billings')
    .update(row)
    .eq('id', input.id)
    .select('*')
    .single();
  if (error) throw mapError(error);
  const record = mapRecord(data);
  await tryRecordBillingRun(record, input.actor);
  if (input.audit) {
    await writeAudit(record.id, input.actor, input.audit.action, input.audit.summary, input.changes);
  } else if (input.changes.length > 0) {
    const summary = input.model.comment
      ? `Guardó ${input.changes.length} ajuste(s). ${input.model.comment}`
      : `Guardó ${input.changes.length} ajuste(s)`;
    await writeAudit(record.id, input.actor, input.action || 'saved', summary, input.changes);
  }
  return record;
}

export async function getClientBilling(id: string): Promise<ClientBillingRecord> {
  const { data, error } = await db.from('client_billings').select('*').eq('id', id).maybeSingle();
  if (error) throw mapError(error);
  if (!data) throw new Error('No se encontró esa liquidación.');
  return mapRecord(data);
}

export type BillingNoteKind = 'credit' | 'debit';

/** Un cálculo que se puede restar: el vigente de una liquidación o una corrida anterior. */
export interface SavedBillingCalc {
  id: string;
  billingId: string;
  runId?: string;
  /** Código del cálculo: LIQ si es el vigente, COR si es una corrida. */
  code?: string;
  /** Código LIQ de la liquidación dueña de esta corrida. */
  billingCode?: string;
  unitId: string;
  clientName: string;
  unitName: string;
  periodMonth: string;
  title: string;
  status: BillingStatus;
  version: 'current' | 'previous';
  laborTotal: number;
  operationalTotal: number;
  adminTotal: number;
  profitTotal: number;
  grandTotal: number;
  igvRate: number;
  savedAt: string;
  savedByName?: string;
  comment?: string;
  historical?: boolean;
  osNumber?: string;
}

export interface ClientBillingRun {
  id: string;
  billingId: string;
  /** Código interno OpsFlow, COR-YYYY-000001. */
  code?: string;
  unitId: string;
  clientName: string;
  unitName: string;
  periodMonth: string;
  title: string;
  comment?: string;
  billingStatus: BillingStatus;
  laborTotal: number;
  operationalTotal: number;
  adminTotal: number;
  profitTotal: number;
  grandTotal: number;
  igvRate: number;
  createdByName?: string;
  createdAt: string;
}

export interface ClientBillingNote {
  id: string;
  /** Código interno OpsFlow, NOT-YYYY-000001. */
  code?: string;
  unitId?: string;
  clientName: string;
  unitName: string;
  noteKind: BillingNoteKind;
  status: BillingNoteStatus;
  title: string;
  sourceBillingId?: string;
  baseBillingId?: string;
  sourceRunId?: string;
  baseRunId?: string;
  sourceLabel: string;
  baseLabel: string;
  itemDescription: string;
  amount: number;
  signedDifference: number;
  breakdown: BillingDifferenceLine[];
  createdByName?: string;
  updatedByName?: string;
  issuedAt?: string;
  issuedByName?: string;
  opalosisRegistration?: OpalosisRegistration;
  sourceSnapshot?: BillingNoteCalcSnapshot;
  baseSnapshot?: BillingNoteCalcSnapshot;
  createdAt: string;
  updatedAt: string;
}

export function buildSavedCalcs(records: ClientBillingRecord[], runs: ClientBillingRun[]): SavedBillingCalc[] {
  const runsByBilling = new Map<string, ClientBillingRun[]>();
  runs.forEach((run) => {
    const list = runsByBilling.get(run.billingId) || [];
    list.push(run);
    runsByBilling.set(run.billingId, list);
  });

  const calcs: SavedBillingCalc[] = [];
  const known = new Set<string>();
  records.forEach((record) => {
    known.add(record.id);
    calcs.push(calcFromRecord(record));
    const own = (runsByBilling.get(record.id) || []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const hideLatest = own[0] ? sameSnapshot(own[0], record) : false;
    own.forEach((run, index) => {
      if (index === 0 && hideLatest) return;
      calcs.push({
        ...calcFromRun(run),
        billingCode: record.code,
        historical: isHistoricalBilling(record.model),
        osNumber: billingOsNumber(record.model) || undefined,
      });
    });
  });
  runs.forEach((run) => {
    if (!known.has(run.billingId)) calcs.push(calcFromRun(run));
  });
  return calcs.sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.unitName.localeCompare(b.unitName, 'es'));
}

export function defaultComparisonBase(calcs: SavedBillingCalc[], sourceId: string): string {
  const source = calcs.find((calc) => calc.id === sourceId);
  if (!source) return '';
  const olderSameBilling = calcs
    .filter((calc) => calc.billingId === source.billingId && calc.id !== source.id && calc.savedAt < source.savedAt)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  if (olderSameBilling[0]) return olderSameBilling[0].id;
  const earlierPeriod = calcs
    .filter(
      (calc) =>
        calc.unitId === source.unitId &&
        calc.id !== source.id &&
        calc.status !== 'void' &&
        calc.version === 'current' &&
        calc.periodMonth < source.periodMonth
    )
    .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth) || b.savedAt.localeCompare(a.savedAt));
  if (earlierPeriod[0]) return earlierPeriod[0].id;
  const anySameUnit = calcs
    .filter((calc) => calc.unitId === source.unitId && calc.id !== source.id && calc.status !== 'void')
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return anySameUnit[0]?.id || '';
}

/** Código LIQ de la liquidación. En una corrida anterior es el de la liquidación dueña. */
export function calcLiquidationCode(calc: Pick<SavedBillingCalc, 'code' | 'billingCode' | 'version'>): string {
  if (calc.version === 'previous') return calc.billingCode || '';
  return calc.billingCode || calc.code || '';
}

/** Código COR cuando el cálculo es una corrida anterior, no el vigente. */
export function calcRunCode(calc: Pick<SavedBillingCalc, 'code' | 'billingCode' | 'version'>): string {
  if (calc.version !== 'previous') return '';
  const code = calc.code || '';
  return code && code !== calc.billingCode ? code : '';
}

export function calcOptionLabel(calc: SavedBillingCalc): string {
  const when = formatBillingDateTime(calc.savedAt);
  const version = calc.version === 'current' ? 'Vigente' : 'Corrida anterior';
  const title = calc.title.trim() || calc.unitName;
  const liquidation = calcLiquidationCode(calc);
  const run = calcRunCode(calc);
  const head = [liquidation, run].filter(Boolean).join(' · ') || title;
  const os = calc.osNumber ? ` · OS ${calc.osNumber}` : '';
  const state =
    calc.status === 'void'
      ? ' · anulada'
      : calc.status === 'issued' && calc.version === 'current'
        ? ' · emitida'
        : calc.status === 'archived' && calc.version === 'current'
          ? calc.historical
            ? ''
            : ' · cerrada'
          : '';
  const historical = calc.historical ? ' · histórica' : '';
  const tail = head === title ? '' : ` · ${title}`;
  return `${head} · ${formatPeriodLabel(calc.periodMonth)} · ${version} · ${when}${os} · ${pen(calc.grandTotal)}${state}${historical}${tail}`;
}

export async function listBillingRuns(): Promise<ClientBillingRun[]> {
  const { data, error } = await db
    .from('client_billing_runs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) {
    if (isMissingTable(error)) return [];
    throw mapError(error);
  }
  return (data || []).map(mapRun);
}

export interface BillingRunSnapshot {
  run: ClientBillingRun;
  model: ClientBillingModel;
}

export async function getBillingRunSnapshot(id: string): Promise<BillingRunSnapshot> {
  const { data, error } = await db.from('client_billing_runs').select('*').eq('id', id).maybeSingle();
  if (error) throw mapError(error);
  if (!data) throw new Error('No se encontró esa corrida.');
  return { run: mapRun(data), model: modelFromPayload(data.payload) };
}

export async function listBillingRunSnapshots(billingId: string): Promise<BillingRunSnapshot[]> {
  const { data, error } = await db
    .from('client_billing_runs')
    .select('*')
    .eq('billing_id', billingId)
    .order('created_at', { ascending: false })
    .limit(80);
  if (error) {
    if (isMissingTable(error)) return [];
    throw mapError(error);
  }
  return (data || []).map((row: any) => ({ run: mapRun(row), model: modelFromPayload(row.payload) }));
}

export async function listBillingNotes(): Promise<ClientBillingNote[]> {
  const { data, error } = await db
    .from('client_billing_notes')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw mapError(error);
  return (data || []).map(mapNote);
}

export async function getBillingNote(id: string): Promise<ClientBillingNote> {
  const { data, error } = await db.from('client_billing_notes').select('*').eq('id', id).maybeSingle();
  if (error) throw mapError(error);
  if (!data) throw new Error('No se encontró esa nota.');
  return mapNote(data);
}

/** Comprueba que la nota pueda guardar la orden de OpaloSis antes de enviarla. */
export async function assertBillingNoteOsColumn(): Promise<void> {
  const { error } = await db.from('client_billing_notes').select('opalosis_registration').limit(1);
  if (error) throw mapError(error);
}

export async function saveBillingNote(input: {
  source: SavedBillingCalc;
  base: SavedBillingCalc;
  noteKind: BillingNoteKind;
  itemDescription: string;
  actor: BillingActor;
}): Promise<ClientBillingNote> {
  if (input.source.id === input.base.id) throw new Error('Elija dos cálculos distintos.');
  const diff = subtractBillingSnapshots(snapshotOfCalc(input.source), snapshotOfCalc(input.base));
  if (diff.absoluteGrand < 0.005) {
    throw new Error('Los dos cálculos dan el mismo total sin IGV. No hay diferencia para una nota.');
  }
  const description = input.itemDescription.trim() || defaultAdjustmentDescription(input.source, input.base);
  const kindLabel = input.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito';
  const now = new Date().toISOString();
  const sourceSnapshot = await snapshotSavedCalc(input.source);
  const baseSnapshot = await snapshotSavedCalc(input.base);
  const row = {
    unit_id: input.source.unitId || null,
    client_name: input.source.clientName,
    unit_name: input.source.unitName,
    note_kind: input.noteKind,
    status: 'draft',
    title: `${kindLabel} · ${calcLiquidationCode(input.source) || input.source.unitName} menos ${calcLiquidationCode(input.base) || input.base.unitName}`,
    source_billing_id: input.source.billingId,
    base_billing_id: input.base.billingId,
    source_run_id: input.source.runId || null,
    base_run_id: input.base.runId || null,
    source_label: calcOptionLabel(input.source),
    base_label: calcOptionLabel(input.base),
    item_description: description,
    amount: diff.absoluteGrand,
    signed_difference: diff.signedGrand,
    breakdown: diff.lines,
    source_snapshot: sourceSnapshot,
    base_snapshot: baseSnapshot,
    created_by: input.actor.id || null,
    created_by_name: input.actor.name,
    updated_by: input.actor.id || null,
    updated_by_name: input.actor.name,
    created_at: now,
    updated_at: now,
  };
  let inserted = await db.from('client_billing_notes').insert(row).select('*').single();
  if (inserted.error && /source_snapshot|base_snapshot/i.test(`${inserted.error.message || ''} ${inserted.error.details || ''}`)) {
    const { source_snapshot: _source, base_snapshot: _base, ...withoutSnapshots } = row;
    inserted = await db.from('client_billing_notes').insert(withoutSnapshots).select('*').single();
  }
  const { data, error } = inserted;
  if (error) throw mapError(error);
  const note = mapNote(data);
  const summary = `Creó una ${kindLabel.toLowerCase()} por ${pen(note.amount)} al restar «${input.base.unitName} ${formatPeriodLabel(input.base.periodMonth)}» de «${input.source.unitName} ${formatPeriodLabel(input.source.periodMonth)}».`;
  if (input.source.billingId) await writeAudit(input.source.billingId, input.actor, 'adjustment_note', summary, []);
  return note;
}

export async function setBillingNoteStatus(
  id: string,
  status: BillingNoteStatus,
  actor: BillingActor,
  summary: string,
  registration?: OpalosisRegistration | null
): Promise<ClientBillingNote> {
  const patch: Record<string, unknown> = {
    status,
    updated_by: actor.id || null,
    updated_by_name: actor.name,
    updated_at: new Date().toISOString(),
  };
  if (status === 'issued') {
    patch.issued_at = new Date().toISOString();
    patch.issued_by_name = actor.name;
    if (registration) patch.opalosis_registration = registration;
  }
  if (status === 'draft') {
    patch.issued_at = null;
    patch.issued_by_name = null;
  }
  const { data, error } = await db.from('client_billing_notes').update(patch).eq('id', id).select('*').single();
  if (error) throw mapError(error);
  const note = mapNote(data);
  if (note.sourceBillingId) {
    await writeAudit(note.sourceBillingId, actor, 'adjustment_note', summary, []);
  }
  return note;
}

export async function saveBillingNoteRegistration(
  id: string,
  actor: BillingActor,
  registration: OpalosisRegistration,
  summary: string
): Promise<ClientBillingNote> {
  const { data, error } = await db
    .from('client_billing_notes')
    .update({
      opalosis_registration: registration,
      updated_by: actor.id || null,
      updated_by_name: actor.name,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw mapError(error);
  const note = mapNote(data);
  if (note.sourceBillingId) {
    await writeAudit(note.sourceBillingId, actor, 'adjustment_note', summary, []);
  }
  return note;
}

export async function deleteClientBilling(id: string): Promise<void> {
  const { data, error: readError } = await db.from('client_billings').select('status').eq('id', id).maybeSingle();
  if (readError) throw mapError(readError);
  if (!data) throw new Error('Esa facturación ya no está en el sistema.');
  if (data.status !== 'void') throw new Error('Solo se elimina de forma permanente lo que está en la papelera.');
  const { error } = await db.from('client_billings').delete().eq('id', id);
  if (error) throw mapError(error);
}

export async function setBillingStatus(
  id: string,
  status: BillingStatus,
  actor: BillingActor,
  summary: string,
  options?: { keepIssued?: boolean; keepArchived?: boolean }
): Promise<ClientBillingRecord> {
  const patch: Record<string, unknown> = {
    status,
    updated_by: actor.id || null,
    updated_by_name: actor.name,
    updated_at: new Date().toISOString(),
  };
  if (status === 'issued') {
    const current = await getClientBilling(id);
    if (isHistoricalBilling(current.model)) {
      throw new Error('Esta liquidación es histórica. Queda en el histórico para corridas entre cálculos y no se procesa en OpaloSis.');
    }
  }
  if (status === 'issued' && !options?.keepIssued) {
    patch.issued_at = new Date().toISOString();
    patch.issued_by_name = actor.name;
    patch.archived_at = null;
    patch.archived_by_name = null;
  }
  if (status === 'archived' && !options?.keepArchived) {
    patch.archived_at = new Date().toISOString();
    patch.archived_by_name = actor.name;
  }
  if (status === 'draft') {
    patch.issued_at = null;
    patch.issued_by_name = null;
    patch.archived_at = null;
    patch.archived_by_name = null;
  }
  const { data, error } = await db.from('client_billings').update(patch).eq('id', id).select('*').single();
  if (error) throw mapError(error);
  const record = mapRecord(data);
  const action = status === 'issued' ? 'issued' : status === 'void' ? 'voided' : status === 'archived' ? 'archived' : 'reopened';
  await writeAudit(id, actor, action, summary, []);
  return record;
}

/** Guarda la marca de grupo y cierra cada liquidación como emitida. Devuelve las que no se pudieron marcar. */
export async function persistGroupedIssue(input: {
  entries: Array<{
    id: string;
    unit: BillingUnitRef;
    periodMonth: string;
    model: ClientBillingModel;
    summary: string;
  }>;
  actor: BillingActor;
}): Promise<string[]> {
  const failures: string[] = [];
  for (const entry of input.entries) {
    try {
      if (isHistoricalBilling(entry.model)) {
        throw new Error('Una liquidación histórica no se emite en OpaloSis.');
      }
      await saveClientBilling({
        id: entry.id,
        unit: entry.unit,
        periodMonth: entry.periodMonth,
        model: entry.model,
        actor: input.actor,
        changes: [],
        keepFormulas: true,
      });
      await setBillingStatus(entry.id, 'issued', input.actor, entry.summary);
    } catch (error) {
      failures.push(`${entry.unit.name}: ${error instanceof Error ? error.message : 'no se pudo marcar'}`);
    }
  }
  return failures;
}

/** Reabre todas las liquidaciones de una emisión y les quita la marca de grupo. */
export async function releaseGroupedBillings(memberIds: string[], actor: BillingActor, summary: string): Promise<void> {
  const failures: string[] = [];
  for (const id of memberIds) {
    try {
      const record = await getClientBilling(id);
      if (record.status === 'void') continue;
      const model = cloneModel(record.model);
      model.osGroup = undefined;
      model.opalosisRegistration = undefined;
      await saveClientBilling({
        id: record.id,
        unit: { id: record.unitId, name: record.unitName, clientName: record.clientName },
        periodMonth: record.periodMonth,
        model,
        actor,
        changes: [],
      });
      if (record.status !== 'draft') {
        await setBillingStatus(id, 'draft', actor, summary);
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : id);
    }
  }
  if (failures.length) throw new Error(`No se pudieron reabrir todas las liquidaciones del grupo. ${failures.join(' ')}`);
}

/** Envía a la papelera todas las liquidaciones de una emisión. La marca de grupo se conserva. */
export async function voidGroupedBillings(memberIds: string[], actor: BillingActor, summary: string): Promise<void> {
  const failures: string[] = [];
  for (const id of memberIds) {
    try {
      const record = await getClientBilling(id);
      if (record.status === 'void') continue;
      await setBillingStatus(id, 'void', actor, summary);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : id);
    }
  }
  if (failures.length) throw new Error(`No se pudieron anular todas las liquidaciones del grupo. ${failures.join(' ')}`);
}

/** Devuelve a la lista las liquidaciones de una emisión que sigan en la papelera. */
export async function restoreGroupedBillings(memberIds: string[], actor: BillingActor): Promise<void> {
  const failures: string[] = [];
  for (const id of memberIds) {
    try {
      const record = await getClientBilling(id);
      if (record.status !== 'void') continue;
      const status: BillingStatus = record.issuedAt ? 'issued' : record.archivedAt ? 'archived' : 'draft';
      await setBillingStatus(id, status, actor, 'Restauró la facturación agrupada desde la papelera.', {
        keepIssued: status === 'issued',
        keepArchived: status === 'archived',
      });
    } catch (error) {
      failures.push(error instanceof Error ? error.message : id);
    }
  }
  if (failures.length) throw new Error(`No se pudieron restaurar todas las liquidaciones del grupo. ${failures.join(' ')}`);
}

export async function saveBillingProfile(unitId: string, model: ClientBillingModel, actor: BillingActor): Promise<void> {
  const existing = await loadProfile(unitId);
  const payload = {
    rates: model.rates,
    serviceLabel: model.serviceLabel,
    considerations: model.considerations,
    administrative: model.administrative,
    opalosisPesCode: (model.opalosisPesCode || existing?.opalosisPesCode || '').trim(),
    opalosisPreset: model.opalosisIssue
      ? {
          documentKind: model.opalosisIssue.documentKind,
          workGroup: model.opalosisIssue.workGroup,
          businessLine: model.opalosisIssue.businessLine,
          opaloCompany: model.opalosisIssue.opaloCompany,
        }
      : existing?.opalosisPreset,
  };
  const { error } = await db.from('client_billing_profiles').upsert({
    unit_id: unitId,
    payload,
    updated_by_name: actor.name,
    updated_at: new Date().toISOString(),
  });
  if (error) throw mapError(error);
}

export async function publishBillingFormulas(formulas: BillingFormulaSet, actor: BillingActor): Promise<{ catalog: boolean }> {
  await assertBillingAdmin(actor);
  const normalized = normalizeBillingFormulas(formulas);
  const issues = validateBillingFormulas(normalized);
  if (issues.length) throw new Error(issues[0].message);
  const { error } = await db.from('client_billing_formula_catalog').upsert({
    id: 'active',
    payload: { formulas: normalized },
    updated_by_name: actor.name,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    if (isMissingTable(error)) return { catalog: false };
    throw mapError(error);
  }
  return { catalog: true };
}

export async function loadPublishedBillingFormulas(): Promise<BillingFormulaSet | null> {
  const { data, error } = await db
    .from('client_billing_formula_catalog')
    .select('payload')
    .eq('id', 'active')
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw mapError(error);
  }
  const formulas = data?.payload?.formulas;
  return formulas && typeof formulas === 'object' ? normalizeBillingFormulas(formulas) : null;
}

async function assertBillingAdmin(actor: BillingActor): Promise<void> {
  if (!actor.id) throw new Error('Solo un administrador puede publicar las fórmulas.');
  const { data, error } = await db.from('users').select('role').eq('id', actor.id).maybeSingle();
  if (error) throw new Error('No se pudo confirmar el rol del administrador.');
  if (data?.role !== 'ADMIN' && data?.role !== 'SUPER_ADMIN') {
    throw new Error('Solo un administrador puede publicar las fórmulas.');
  }
}

export interface UnitOpalosisSetup {
  pesChoices: string[];
  documentKind: OpalosisDocumentKind;
  workGroup: string;
  businessLine: string;
  opaloCompany: string;
}

function asDocumentKind(value: unknown): OpalosisDocumentKind | '' {
  return value === 'invoice' || value === 'credit' || value === 'debit' ? value : '';
}

/** PES y opciones de la última liquidación, para repetirlas el mes siguiente. */
export async function loadUnitOpalosisSetup(unitId: string): Promise<UnitOpalosisSetup> {
  const setup: UnitOpalosisSetup = {
    pesChoices: [],
    documentKind: 'invoice',
    workGroup: '',
    businessLine: '',
    opaloCompany: '',
  };
  const push = (value?: string | null) => {
    const code = String(value || '').trim();
    if (code && !setup.pesChoices.some((item) => item.toLowerCase() === code.toLowerCase())) setup.pesChoices.push(code);
  };
  let kindSet = false;
  const apply = (issue?: Partial<OpalosisIssueSettings> | null) => {
    if (!issue) return;
    if (!setup.workGroup && issue.workGroup) setup.workGroup = issue.workGroup;
    if (!setup.businessLine && issue.businessLine) setup.businessLine = issue.businessLine;
    if (!setup.opaloCompany && issue.opaloCompany) setup.opaloCompany = issue.opaloCompany;
    const kind = asDocumentKind(issue.documentKind);
    if (kind && kind !== 'credit' && !kindSet) {
      setup.documentKind = kind;
      kindSet = true;
    }
  };

  const { data, error } = await db
    .from('client_billings')
    .select('payload')
    .eq('unit_id', unitId)
    .neq('status', 'void')
    .order('period_month', { ascending: false })
    .limit(36);
  if (!error) {
    for (const row of data || []) {
      const model = row.payload?.model || row.payload || {};
      push(model.opalosisPesCode);
      apply(model.opalosisIssue);
    }
  }

  const profile = await loadProfile(unitId);
  push(profile?.opalosisPesCode);
  apply(profile?.opalosisPreset);
  return setup;
}

export async function saveUnitOpalosisSetup(
  unitId: string,
  setup: { pesCode: string; issue: OpalosisIssueSettings },
  actor: BillingActor
): Promise<void> {
  const existing = (await loadProfile(unitId)) || {};
  const { error } = await db.from('client_billing_profiles').upsert({
    unit_id: unitId,
    payload: {
      ...existing,
      opalosisPesCode: setup.pesCode.trim(),
      opalosisPreset: {
        documentKind: setup.issue.documentKind,
        workGroup: setup.issue.workGroup,
        businessLine: setup.issue.businessLine,
        opaloCompany: setup.issue.opaloCompany,
      },
    },
    updated_by_name: actor.name,
    updated_at: new Date().toISOString(),
  });
  if (error) throw mapError(error);
}

async function loadProfile(unitId: string): Promise<{
  rates?: Partial<BillingRates>;
  serviceLabel?: string;
  considerations?: string;
  administrative?: BillingCostLine[];
  formulas?: BillingFormulaSet;
  opalosisPesCode?: string;
  opalosisPreset?: Partial<OpalosisIssueSettings>;
} | null> {
  const { data, error } = await db
    .from('client_billing_profiles')
    .select('payload')
    .eq('unit_id', unitId)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw mapError(error);
  }
  return data?.payload || null;
}

async function loadBillingBase(unitId: string, billingId: string): Promise<ClientBillingRecord> {
  const { data, error } = await db.from('client_billings').select('*').eq('id', billingId).maybeSingle();
  if (error) throw mapError(error);
  if (!data) throw new Error('No se encontró la liquidación elegida.');
  const record = mapRecord(data);
  if (record.unitId !== unitId) throw new Error('Esa liquidación es de otra unidad.');
  if (record.status === 'void') throw new Error('No se puede tomar como base una liquidación anulada.');
  return record;
}

async function loadPrevious(unitId: string, periodMonth: string): Promise<ClientBillingRecord | null> {
  const { data, error } = await db
    .from('client_billings')
    .select('*')
    .eq('unit_id', unitId)
    .neq('status', 'void')
    .lt('period_month', toPeriodDate(periodMonth))
    .order('period_month', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw mapError(error);
  }
  return data ? mapRecord(data) : null;
}

async function loadPersonnel(unitId: string, window: AttendanceWindow): Promise<PersonnelRow[]> {
  const { data, error } = await db
    .from('resources')
    .select('id,name,puesto,dni,monthly_salary,work_condition_amount,family_allowance,mobility_bonus,assigned_shift,jornada_type,entry_time,exit_time,personnel_status,archived,start_date,end_date,type')
    .eq('unit_id', unitId)
    .eq('type', 'Personal');
  if (error) throw mapError(error);
  const rows = ((data || []) as PersonnelRow[]).filter((row) => includePersonnelInBilling(row, window));
  try {
    const { salaryIncrementsService } = await import('./salaryIncrementsService');
    const aligned = await salaryIncrementsService.alignPersonnelSalaries(
      rows.map((row) => ({
        ...row,
        type: 'Personal' as const,
        monthlySalary: row.monthly_salary == null ? undefined : Number(row.monthly_salary),
      }))
    );
    return aligned.map((row) => ({
      ...row,
      monthly_salary: row.monthlySalary ?? null,
    }));
  } catch (alignError) {
    console.warn('No se pudo alinear el sueldo de la facturación con los incrementos:', alignError);
    return rows;
  }
}

function keepBillingWorker(worker: BillingWorkerInput): boolean {
  return Boolean(worker.activeOnUnit) || (worker.calendarDays || 0) > 0 || worker.daysWorked > 0;
}

interface AbsenceDeduction {
  /** Faltas sin cobertura. Se restan de los días del titular y no se facturan. */
  days: number;
  /** Faltas cubiertas. Se restan del titular y el costo pasa a Coberturas por retenes. */
  coveredDays: number;
  detail: string;
}

type MattermostCoverage = 'CON_COBERTURA' | 'SIN_COBERTURA' | 'NO_APLICA';

type AbsenceSlot = {
  kind: 'falta' | 'covered';
  days: number;
  sources: string[];
  /** Cobertura informada en Mattermost para esa persona y ese día. */
  mattermostCoverage?: MattermostCoverage;
  retenCovered?: number;
};

type AbsenceSlotsByWorker = Map<string, Map<string, AbsenceSlot>>;

/** Faltas del corte por trabajador y día. El mismo día no se descuenta dos veces. */
async function loadAbsenceSlots(unitId: string, window: AttendanceWindow): Promise<AbsenceSlotsByWorker> {
  const { from, to } = window;
  const byWorker: AbsenceSlotsByWorker = new Map();

  const slotFor = (resourceId: string, day: string) => {
    let days = byWorker.get(resourceId);
    if (!days) {
      days = new Map();
      byWorker.set(resourceId, days);
    }
    return days;
  };

  const markFalta = (resourceId: string, day: string, source: string, amount = 1, mattermostCoverage?: MattermostCoverage) => {
    if (!resourceId || !day) return;
    const days = slotFor(resourceId, day);
    const current = days.get(day);
    if (current?.kind === 'covered') return;
    const nextDays = Math.max(current?.days || 0, amount || 1);
    const sources = current?.sources ? Array.from(new Set([...current.sources, source])) : [source];
    days.set(day, {
      kind: 'falta',
      days: nextDays,
      sources,
      mattermostCoverage: mattermostCoverage || current?.mattermostCoverage,
      retenCovered: current?.retenCovered,
    });
  };

  const markCovered = (resourceId: string, day: string) => {
    if (!resourceId || !day) return;
    const days = slotFor(resourceId, day);
    if (days.get(day)?.kind === 'falta') return;
    days.set(day, { kind: 'covered', days: 0, sources: [] });
  };

  try {
    const { data: keys } = await db.from('attendance_tareo_keys').select('id, code, payroll_field, value_amount, value_kind');
    const keyById = new Map<string, { code: string; payrollField: string; amount: number }>();
    (keys || []).forEach((key: any) => {
      keyById.set(key.id, { code: String(key.code || ''), payrollField: key.payroll_field, amount: Number(key.value_amount) || 1 });
    });
    const { data: novedades } = await db
      .from('attendance_tareo_novedades')
      .select('resource_id, day, day_key_id')
      .eq('unit_id', unitId)
      .gte('day', from)
      .lte('day', to);
    (novedades || []).forEach((row: any) => {
      const key = row.day_key_id ? keyById.get(row.day_key_id) : undefined;
      const day = String(row.day || '').slice(0, 10);
      if (!key) return;
      if (key.code === 'F_RET' || key.payrollField === 'faltas') markFalta(row.resource_id, day, 'Tareo', key.amount);
      else if (key.payrollField === 'licencia_sin_goce') markFalta(row.resource_id, day, 'Licencia sin goce', key.amount);
      else markCovered(row.resource_id, day);
    });
  } catch {
    /* sin tareo no se bloquea la facturación */
  }

  try {
    const { data: incidents } = await db
      .from('payroll_attendance_incidents')
      .select('employee_id, incident_date, incident_type, status, has_coverage')
      .eq('unit_id', unitId)
      .gte('incident_date', from)
      .lte('incident_date', to);
    (incidents || []).forEach((row: any) => {
      if (!countsAsDiscountedAbsence(row.incident_type, row.status)) return;
      markFalta(
        row.employee_id,
        String(row.incident_date || '').slice(0, 10),
        'Mattermost',
        1,
        mattermostCoverageOf(row.has_coverage) || 'SIN_COBERTURA'
      );
    });
  } catch {
    /* sin incidencias no se bloquea la facturación */
  }

  try {
    const marks = await attendanceReportService.listSettledMarks(unitId, from, to);
    const present = new Set<string>();
    const faltas: { resourceId: string; day: string }[] = [];
    marks.forEach((row) => {
      const resourceId = row.matched_resource_id;
      if (!resourceId || !row.import_id) return;
      const mark = effectiveAttendanceDate(row, row.import_report_date);
      if (!mark || mark < from || mark > to) return;
      const kind = reportDayKind(row.attendance_status);
      const token = `${resourceId}|${mark}`;
      if (kind === 'present') present.add(token);
      else if (kind === 'falta') faltas.push({ resourceId, day: mark });
    });
    faltas.forEach((hit) => {
      if (present.has(`${hit.resourceId}|${hit.day}`)) return;
      markFalta(hit.resourceId, hit.day, 'Asistencia', 1);
    });
  } catch {
    /* sin reporte de asistencia no se bloquea la facturación */
  }

  applyAbsenceCoverage(byWorker, await loadRetenCoverageCounts(unitId, window));
  return byWorker;
}

function mattermostCoverageOf(value: unknown): MattermostCoverage | undefined {
  if (value === 'CON_COBERTURA' || value === 'SIN_COBERTURA' || value === 'NO_APLICA') return value;
  return undefined;
}

/** Solo cuentan las faltas de los días en que esa persona debía estar en el corte. */
function absenceDeductionForPerson(
  slots: Map<string, AbsenceSlot> | undefined,
  window: AttendanceWindow,
  person: PersonnelRow
): AbsenceDeduction | undefined {
  if (!slots?.size) return undefined;
  const startDate = isIsoDate(person.start_date) ? person.start_date.slice(0, 10) : '';
  const endDate = isIsoDate(person.end_date) ? person.end_date.slice(0, 10) : '';
  const activeOnUnit = isOpenPersonnelRecord(person);
  const from = startDate && startDate > window.from ? startDate : window.from;
  const to = !activeOnUnit && endDate && endDate < window.to ? endDate : window.to;
  if (to < from) return undefined;

  let uncovered = 0;
  let covered = 0;
  const sourceCount = new Map<string, number>();
  slots.forEach((slot, day) => {
    if (day < from || day > to) return;
    if (slot.kind !== 'falta') return;
    const coveredPart = Math.min(slot.days, slot.retenCovered || 0);
    const openPart = Math.max(0, slot.days - coveredPart);
    uncovered += openPart;
    covered += coveredPart;
    if (openPart > 0) {
      slot.sources.forEach((source) => sourceCount.set(source, (sourceCount.get(source) || 0) + 1));
    }
  });
  if (uncovered <= 0 && covered <= 0) return undefined;
  return {
    days: uncovered,
    coveredDays: covered,
    detail: absenceCoverageDetail(sourceCount, covered),
  };
}

/** Retenes del corte, por día. Una asignación cancelada no cubre. */
async function loadRetenCoverageCounts(unitId: string, window: AttendanceWindow): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  try {
    const { data, error } = await db
      .from('reten_assignments')
      .select('assignment_date, status')
      .eq('unit_id', unitId)
      .gte('assignment_date', window.from)
      .lte('assignment_date', window.to);
    if (error) throw error;
    (data || []).forEach((row: { assignment_date?: string; status?: string }) => {
      if (String(row.status || '') === 'cancelada') return;
      const day = String(row.assignment_date || '').slice(0, 10);
      if (!day) return;
      counts.set(day, (counts.get(day) || 0) + 1);
    });
  } catch {
    /* sin retenes la falta queda sin cobertura */
  }
  return counts;
}

/**
 * Toda falta se descuenta al titular.
 * Si Mattermost informó esa persona y ese día, esa marca decide la cobertura.
 * Si no hay Mattermost, un retén de esa unidad y ese día puede cubrir una falta.
 */
function applyAbsenceCoverage(byWorker: Map<string, Map<string, AbsenceSlot>>, retenesByDay: Map<string, number>): void {
  const fallbackByDay = new Map<string, { resourceId: string; slot: AbsenceSlot }[]>();
  byWorker.forEach((days, resourceId) => {
    days.forEach((slot, day) => {
      if (slot.kind !== 'falta' || slot.days <= 0) return;
      if (slot.mattermostCoverage) {
        slot.retenCovered = slot.mattermostCoverage === 'CON_COBERTURA' ? slot.days : 0;
        return;
      }
      const list = fallbackByDay.get(day) || [];
      list.push({ resourceId, slot });
      fallbackByDay.set(day, list);
    });
  });
  fallbackByDay.forEach((hits, day) => {
    let retenes = retenesByDay.get(day) || 0;
    hits.sort((a, b) => a.resourceId.localeCompare(b.resourceId));
    hits.forEach((hit) => {
      if (retenes <= 0) {
        hit.slot.retenCovered = 0;
        return;
      }
      hit.slot.retenCovered = hit.slot.days;
      retenes -= 1;
    });
  });
}

function absenceCoverageDetail(sources: Map<string, number>, coveredDays: number): string {
  const parts: string[] = [];
  if (sources.size) {
    parts.push(
      Array.from(sources.entries())
        .map(([source, count]) => `${count} ${source}`)
        .join(', ')
    );
  }
  if (coveredDays > 0) {
    const count = formatAbsenceCount(coveredDays);
    const noun = coveredDays === 1 ? 'falta cubierta' : 'faltas cubiertas';
    parts.push(`${count} ${noun}: se restan del titular y el costo pasa a Coberturas por retenes`);
  }
  return parts.join('. ');
}

function formatAbsenceCount(value: number): string {
  return value.toLocaleString('es-PE', { maximumFractionDigits: 2 });
}

type ShiftKind = 'tm' | 'tt' | 'tn';

interface ShiftBucket {
  days: number;
  bonusDays: number;
  bonusHours: number;
}

interface TareoWorkerCut {
  tm: ShiftBucket;
  tt: ShiftBucket;
  tn: ShiftBucket;
  he25: number;
  he35: number;
  heNight25: number;
  heNight35: number;
  extraNightHours: number;
}

function emptyShiftBucket(): ShiftBucket {
  return { days: 0, bonusDays: 0, bonusHours: 0 };
}

function emptyTareoCut(): TareoWorkerCut {
  return {
    tm: emptyShiftBucket(),
    tt: emptyShiftBucket(),
    tn: emptyShiftBucket(),
    he25: 0,
    he35: 0,
    heNight25: 0,
    heNight35: 0,
    extraNightHours: 0,
  };
}

/** Novedades del corte: el turno del día y las horas extra o de bono que trae esa celda. */
async function loadTareoCuts(unitId: string, window: AttendanceWindow): Promise<Map<string, TareoWorkerCut>> {
  const cuts = new Map<string, TareoWorkerCut>();
  try {
    const { data: keys } = await db.from('attendance_tareo_keys').select('id, payroll_field, value_amount');
    const keyById = new Map<string, { payrollField: string; amount: number }>();
    (keys || []).forEach((key: any) => {
      keyById.set(key.id, { payrollField: String(key.payroll_field || ''), amount: Number(key.value_amount) || 1 });
    });
    const withLines = await db
      .from('attendance_tareo_novedades')
      .select('resource_id, day_key_id, hours_key_id, hours_value, hour_lines')
      .eq('unit_id', unitId)
      .gte('day', window.from)
      .lte('day', window.to);
    let novedades = withLines.data;
    if (withLines.error && /hour_lines/i.test(withLines.error.message || '')) {
      const plain = await db
        .from('attendance_tareo_novedades')
        .select('resource_id, day_key_id, hours_key_id, hours_value')
        .eq('unit_id', unitId)
        .gte('day', window.from)
        .lte('day', window.to);
      novedades = plain.data;
    }
    (novedades || []).forEach((row: any) => {
      const resourceId = String(row.resource_id || '');
      if (!resourceId) return;
      const cut = cuts.get(resourceId) || emptyTareoCut();
      const dayKey = row.day_key_id ? keyById.get(row.day_key_id) : undefined;
      const hours = Number(row.hours_value) || 0;
      const parts: { keyId: string; hours: number }[] = Array.isArray(row.hour_lines) && row.hour_lines.length
        ? row.hour_lines.map((item: any) => ({ keyId: String(item?.keyId || item?.key_id || ''), hours: Number(item?.hours) || 0 }))
        : row.hours_key_id
          ? [{ keyId: String(row.hours_key_id), hours }]
          : [];
      const shift = shiftKindFromPayroll(dayKey?.payrollField);
      if (shift) {
        const bucket = cut[shift];
        const dayAmount = Math.max(0, dayKey?.amount || 1);
        bucket.days += dayAmount;
        let bonusHours = 0;
        for (const part of parts) {
          const key = part.keyId ? keyById.get(part.keyId) : undefined;
          if (key?.payrollField === 'bono_nocturno' && part.hours > 0) bonusHours += part.hours;
        }
        if (bonusHours > 0) {
          bucket.bonusDays += dayAmount;
          bucket.bonusHours += bonusHours;
        }
      } else {
        for (const part of parts) {
          const key = part.keyId ? keyById.get(part.keyId) : undefined;
          if (key?.payrollField === 'bono_nocturno' && part.hours > 0) cut.extraNightHours += part.hours;
        }
      }
      for (const part of parts) {
        const key = part.keyId ? keyById.get(part.keyId) : undefined;
        if (key?.payrollField === 'he_d_25') cut.he25 += part.hours;
        else if (key?.payrollField === 'he_d_35') cut.he35 += part.hours;
        else if (key?.payrollField === 'he_n_25') cut.heNight25 += part.hours;
        else if (key?.payrollField === 'he_n_35') cut.heNight35 += part.hours;
      }
      cuts.set(resourceId, cut);
    });
  } catch {
    /* sin tareo el corte usa el turno de la ficha */
  }
  return cuts;
}

function shiftKindFromPayroll(field: string | undefined): ShiftKind | null {
  if (field === 'turnos_tm') return 'tm';
  if (field === 'turnos_tt') return 'tt';
  if (field === 'turnos_tn') return 'tn';
  return null;
}

export interface BillingGlanceCell {
  text: string;
  title: string;
  tone: 'ok' | 'warn' | 'bad' | 'muted';
}

export interface BillingGlanceLegendItem {
  icon: string;
  code: string;
  name: string;
}

export interface BillingDayGlance {
  days: string[];
  attendance: Record<string, Record<string, BillingGlanceCell>>;
  novedades: Record<string, Record<string, BillingGlanceCell>>;
  legend: BillingGlanceLegendItem[];
}

function eachIsoDay(from: string, to: string): string[] {
  const [ys, ms, ds] = from.slice(0, 10).split('-').map(Number);
  const [ye, me, de] = to.slice(0, 10).split('-').map(Number);
  const cursor = new Date(ys, (ms || 1) - 1, ds || 1);
  const end = new Date(ye, (me || 1) - 1, de || 1);
  const days: string[] = [];
  while (cursor <= end && days.length <= 62) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    days.push(`${y}-${m}-${d}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function putCell(
  bucket: Record<string, Record<string, BillingGlanceCell>>,
  resourceId: string,
  day: string,
  cell: BillingGlanceCell
) {
  if (!resourceId || !day) return;
  if (!bucket[resourceId]) bucket[resourceId] = {};
  bucket[resourceId][day] = cell;
}

function attendanceRank(status: string | null): number {
  const kind = classifyAttendanceStatus(status);
  if (kind === 'complete') return 4;
  if (kind === 'partial') return 3;
  if (kind === 'none') return 2;
  if (kind === 'other') return 1;
  return 0;
}

function attendanceCell(status: string | null, extra?: string): BillingGlanceCell {
  const kind = classifyAttendanceStatus(status);
  const base = (status || '').trim();
  const title = [base, extra].filter(Boolean).join(' · ') || 'Asistencia';
  if (kind === 'complete') return { text: '✓', title, tone: 'ok' };
  if (kind === 'partial') return { text: '½', title, tone: 'warn' };
  if (kind === 'none') return { text: 'F', title: title || 'Sin marcas', tone: 'bad' };
  return { text: (base || '·').slice(0, 4), title, tone: 'muted' };
}

function incidentLabel(incidentType: string, status: string): { text: string; title: string; tone: BillingGlanceCell['tone'] } | null {
  if (incidentType === 'TARDANZA') return { text: 'T', title: 'Tardanza (Mattermost)', tone: 'warn' };
  if (status === 'MEDICAL_REST') return { text: 'DM', title: 'Descanso médico (Mattermost)', tone: 'muted' };
  if (status === 'LEAVE_OR_PERMIT') return { text: 'P', title: 'Permiso (Mattermost)', tone: 'muted' };
  if (countsAsDiscountedAbsence(incidentType, status)) return { text: 'F', title: 'Falta (Mattermost)', tone: 'bad' };
  if (!incidentType && !status) return null;
  return { text: 'N', title: [incidentType, status].filter(Boolean).join(' · '), tone: 'muted' };
}

/** Asistencia importada y novedades de tareo del corte, por trabajador y día. Solo lectura. */
export async function loadBillingDayGlance(unitId: string, from: string, to: string): Promise<BillingDayGlance> {
  const days = eachIsoDay(from, to);
  const attendance: Record<string, Record<string, BillingGlanceCell>> = {};
  const novedades: Record<string, Record<string, BillingGlanceCell>> = {};
  const attendanceRankByDay = new Map<string, number>();
  const legend = new Map<string, BillingGlanceLegendItem>();

  try {
    const { data: keys } = await db.from('attendance_tareo_keys').select('id, code, name, icon, payroll_field');
    const keyById = new Map<string, { code: string; name: string; icon: string; payrollField: string }>();
    (keys || []).forEach((key: any) => {
      keyById.set(key.id, {
        code: key.code || '',
        name: key.name || '',
        icon: key.icon || '',
        payrollField: key.payroll_field || 'none',
      });
    });
    const { data: rows } = await db
      .from('attendance_tareo_novedades')
      .select('resource_id, day, day_key_id, hours_key_id, hours_value, hour_lines, comment')
      .eq('unit_id', unitId)
      .gte('day', from)
      .lte('day', to);
    (rows || []).forEach((row: any) => {
      const day = String(row.day || '').slice(0, 10);
      const resourceId = row.resource_id as string;
      const dayKey = row.day_key_id ? keyById.get(row.day_key_id) : undefined;
      const hoursKey = row.hours_key_id ? keyById.get(row.hours_key_id) : undefined;
      const parts: { icon: string; hours: number; name: string }[] = [];
      const rawLines = Array.isArray(row.hour_lines) ? row.hour_lines : [];
      if (rawLines.length > 0) {
        rawLines.forEach((item: any) => {
          const key = keyById.get(String(item?.keyId || item?.key_id || ''));
          if (!key) return;
          parts.push({ icon: key.icon, hours: Number(item?.hours) || 0, name: key.name });
        });
      } else if (hoursKey) {
        parts.push({
          icon: hoursKey.icon,
          hours: row.hours_value != null ? Number(row.hours_value) : 0,
          name: hoursKey.name,
        });
      }
      if (!dayKey && parts.length === 0) return;
      const text = formatNovedadMatrixCell(
        dayKey ? { icon: dayKey.icon } : null,
        null,
        null,
        parts.map((part) => ({ icon: part.icon, hours: part.hours }))
      );
      if (!text || text === '—') return;
      const title = [
        dayKey ? `${resolveKeyEmoji(dayKey.icon)} ${dayKey.name}` : '',
        ...parts.map((part) => `${resolveKeyEmoji(part.icon)} ${part.name} ${part.hours}h`),
        row.comment || '',
      ]
        .filter(Boolean)
        .join(' · ');
      const falta = dayKey?.code === 'F_RET' || dayKey?.payrollField === 'faltas' || dayKey?.payrollField === 'licencia_sin_goce';
      putCell(novedades, resourceId, day, { text, title, tone: falta ? 'bad' : 'ok' });
      [dayKey, hoursKey].forEach((key) => {
        if (!key) return;
        const id = `${key.code}|${key.name}`;
        if (!legend.has(id)) legend.set(id, { icon: resolveKeyEmoji(key.icon), code: key.code, name: key.name });
      });
    });
  } catch {
    /* sin tareo el corte igual puede mostrar asistencia */
  }

  const incidentNote = new Map<string, string>();
  try {
    const { data: incidents } = await db
      .from('payroll_attendance_incidents')
      .select('employee_id, incident_date, incident_type, status')
      .eq('unit_id', unitId)
      .gte('incident_date', from)
      .lte('incident_date', to);
    (incidents || []).forEach((row: any) => {
      const day = String(row.incident_date || '').slice(0, 10);
      const resourceId = row.employee_id as string;
      const label = incidentLabel(row.incident_type || '', row.status || '');
      if (!label || !resourceId || !day) return;
      const token = `${resourceId}|${day}`;
      incidentNote.set(token, label.title);
      if (!attendance[resourceId]?.[day]) {
        putCell(attendance, resourceId, day, { text: label.text, title: label.title, tone: label.tone });
        attendanceRankByDay.set(token, 5);
      }
    });
  } catch {
    /* sin incidencias no se bloquea la vista */
  }

  try {
    const marks = await attendanceReportService.listSettledMarks(unitId, from, to);
    marks.forEach((row) => {
      const resourceId = row.matched_resource_id;
      if (!resourceId || !row.import_id) return;
      const day = effectiveAttendanceDate(row, row.import_report_date);
      if (!day || day < from || day > to) return;
      const rank = attendanceRank(row.attendance_status);
      const token = `${resourceId}|${day}`;
      if (rank <= (attendanceRankByDay.get(token) || 0)) return;
      const extra = incidentNote.get(token);
      putCell(attendance, resourceId, day, attendanceCell(row.attendance_status, extra));
      attendanceRankByDay.set(token, Math.max(rank, 2));
    });
  } catch {
    /* sin reporte de asistencia no se bloquea la vista */
  }

  return { days, attendance, novedades, legend: Array.from(legend.values()) };
}

function countsAsDiscountedAbsence(incidentType: string, status: string): boolean {
  if (incidentType === 'TARDANZA') return false;
  if (status === 'MEDICAL_REST' || status === 'LEAVE_OR_PERMIT') return false;
  if (incidentType === 'PERMISO_LICENCIA') return false;
  return true;
}

function reportDayKind(status: string | null): 'present' | 'falta' | 'ignore' {
  const text = (status || '').toLowerCase();
  if (text.includes('completa') || text.includes('incompleta')) return 'present';
  if (text.includes('sin marcas') || /ausenc|inasist|falta/.test(text)) return 'falta';
  return 'ignore';
}

/** Los días de una liquidación real siguen el corte y restan todas las faltas del titular. */
function applyAttendanceDays(current: BillingWorkerInput, fresh: BillingWorkerInput): void {
  if (current.daysManual) return;
  current.daysWorked = fresh.daysWorked;
  current.included = fresh.included;
}

/** Actualiza sueldo, cargas, bono, jornada y turno cuando nadie los cambió a mano. */
function applyFichaEconomics(current: BillingWorkerInput, fresh: BillingWorkerInput): void {
  const previous = current.suggested;
  const take = (value: number, suggested: number | undefined, next: number) => {
    if (suggested == null) return value ? value : next;
    return same(value, suggested) ? next : value;
  };
  current.contractualSalary = take(current.contractualSalary, previous?.contractualSalary, fresh.contractualSalary);
  current.familyAllowance = take(current.familyAllowance, previous?.familyAllowance, fresh.familyAllowance);
  current.workCondition = take(current.workCondition, previous?.workCondition, fresh.workCondition);
  if (previous ? same(current.bonus, previous.bonus) : !current.bonus) {
    current.bonus = fresh.bonus;
    current.bonusConcept = fresh.bonusConcept;
  }
  if (!previous?.schedule || current.schedule === previous.schedule || !current.schedule) {
    current.schedule = fresh.schedule;
  }
}

/** Horas extra y bono nocturno del corte. Se actualizan aunque el puesto de la propuesta ya esté elegido. */
function attachOpenQuotePosition(worker: BillingWorkerInput, positions: ClientBillingModel['sourceQuotePositions']): BillingWorkerInput {
  if (worker.quotePositionId || !positions?.length) return worker;
  const position = matchQuotePosition(worker, positions);
  if (!position) return worker;
  return assignWorkerQuotePosition(worker, position, { keepCutHours: true });
}

function applyCutHours(current: BillingWorkerInput, fresh: BillingWorkerInput): void {
  const previous = current.suggested;
  const take = (value: number, suggested: number | undefined, next: number) => {
    if (suggested == null) return value ? value : next;
    return same(value, suggested) ? next : value;
  };
  const hours: Array<['he25Hours' | 'he35Hours' | 'heNight25Hours' | 'heNight35Hours', 'he25Manual' | 'he35Manual' | 'heNight25Manual' | 'heNight35Manual']> = [
    ['he25Hours', 'he25Manual'],
    ['he35Hours', 'he35Manual'],
    ['heNight25Hours', 'heNight25Manual'],
    ['heNight35Hours', 'heNight35Manual'],
  ];
  hours.forEach(([field, manual]) => {
    if (current[manual] != null) return;
    current[field] = take(Number(current[field]) || 0, previous?.[field], Number(fresh[field]) || 0);
  });
  const suggestedNight = previous?.nightHours;
  const nightUntouched = current.nightManual == null && (suggestedNight == null ? !current.nightHours : same(current.nightHours, suggestedNight));
  if (!nightUntouched) return;
  current.nightHours = fresh.nightHours;
  current.nightShift = fresh.nightShift;
  current.shiftDetail = fresh.shiftDetail;
}

function workerFromPersonnel(
  person: PersonnelRow,
  window: AttendanceWindow,
  rates: BillingRates,
  bonus?: { amount: number; concept: string[] },
  absence?: AbsenceDeduction,
  tareo?: TareoWorkerCut
): BillingWorkerInput {
  const salary = Number(person.monthly_salary) || 0;
  const startDate = isIsoDate(person.start_date) ? person.start_date.slice(0, 10) : undefined;
  const endDate = isIsoDate(person.end_date) ? person.end_date.slice(0, 10) : undefined;
  const activeOnUnit = isOpenPersonnelRecord(person);
  const dayEnd = activeOnUnit ? undefined : endDate;
  let calendarDays = commercialDaysInWindow(window, startDate, dayEnd, person.personnel_status);
  if (!activeOnUnit && !endDate) calendarDays = 0;
  const absenceDays = Math.min(calendarDays, absence?.days || 0);
  const coveredAbsenceDays = Math.min(Math.max(0, calendarDays - absenceDays), absence?.coveredDays || 0);
  const days = Math.max(0, calendarDays - absenceDays - coveredAbsenceDays);
  const family = hasFamilyAllowance(person.family_allowance) ? rates.familyAllowanceAmount : 0;
  const workCondition = Number(person.work_condition_amount) || 0;
  const standingBonus = Math.max(0, Number(person.mobility_bonus) || 0);
  const variableBonus = bonus?.amount || 0;
  const bonusAmount = standingBonus + variableBonus;
  const bonusNotes = [
    standingBonus ? 'Bono de la ficha' : '',
    ...(bonus?.concept || []),
  ].filter(Boolean);
  const schedule = scheduleFromJornada(person.jornada_type);
  const night = nightHoursForCut(person, days, rates, tareo);
  return {
    id: newBillingId(),
    resourceId: person.id,
    name: person.name || 'Sin nombre',
    position: person.puesto || '',
    unitPosition: person.puesto || '',
    dni: person.dni || undefined,
    included: days > 0,
    startDate,
    endDate,
    activeOnUnit,
    origin: 'unit',
    contractualSalary: salary,
    daysWorked: days,
    familyAllowance: family,
    workCondition,
    bonus: bonusAmount,
    bonusConcept: bonusNotes.join(', ') || undefined,
    assignedShift: person.assigned_shift?.trim() || undefined,
    nightShift: night.nightShift,
    shiftDetail: night.detail,
    he25Hours: night.he25,
    he25Manual: null,
    he35Hours: night.he35,
    he35Manual: null,
    heNight25Hours: night.heNight25,
    heNight25Manual: null,
    heNight35Hours: night.heNight35,
    heNight35Manual: null,
    nightHours: night.nightHours,
    nightManual: null,
    socialBaseManual: false,
    socialBase: salary,
    discount: 0,
    factor: 1,
    schedule,
    vacationDays: 0,
    calendarDays,
    absenceDays,
    coveredAbsenceDays,
    absenceDetail: absence?.detail || undefined,
    suggested: {
      contractualSalary: salary,
      daysWorked: days,
      familyAllowance: family,
      workCondition,
      bonus: bonusAmount,
      nightHours: night.nightHours,
      he25Hours: night.he25,
      he35Hours: night.he35,
      heNight25Hours: night.heNight25,
      heNight35Hours: night.heNight35,
      schedule,
    },
  };
}

function hasFamilyAllowance(value: PersonnelRow['family_allowance']): boolean {
  if (value === true || value === 1) return true;
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase();
    return text === 'true' || text === 't' || text === '1' || text === 'si' || text === 'sí' || text === 'yes';
  }
  return false;
}

function scheduleFromJornada(jornada: string | null | undefined): 'full' | 'part' {
  const text = (jornada || '').toLowerCase();
  if (text.includes('part')) return 'part';
  const hours = jornadaHours(jornada);
  return hours > 0 && hours < 8 ? 'part' : 'full';
}

function jornadaHours(jornada: string | null | undefined): number {
  const match = (jornada || '').match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return 0;
  const hours = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) return 0;
  return hours;
}

function hoursPerWorkedDay(person: PersonnelRow, rates: BillingRates): number {
  const fromJornada = jornadaHours(person.jornada_type);
  if (fromJornada > 0) return fromJornada;
  if (scheduleFromJornada(person.jornada_type) === 'part') return 4;
  return rates.hoursPerDay > 0 ? rates.hoursPerDay : 8;
}

function isNightAssignedShift(shift: string | null | undefined): boolean {
  const text = (shift || '').toLowerCase();
  return text.includes('noct') || text.includes('noche') || text === 'night';
}

function shiftKindFromAssigned(shift: string | null | undefined): ShiftKind {
  const text = (shift || '').toLowerCase();
  if (text.includes('noct') || text.includes('noche') || text === 'night') return 'tn';
  if (text.includes('tarde') || text.includes('aft')) return 'tt';
  return 'tm';
}

function nightHoursPerShiftDay(rates: BillingRates): number {
  return rates.hoursPerDay > 0 ? rates.hoursPerDay : 8;
}

/** Sin tareo, solo el turno nocturno de la ficha llena las horas. La entrada y la salida no las calculan. */
function nightHoursFromFicha(
  person: PersonnelRow,
  days: number,
  rates: BillingRates
): { nightShift: boolean; nightHours: number } {
  const nightShift = isNightAssignedShift(person.assigned_shift);
  const perDay = nightShift ? hoursPerWorkedDay(person, rates) : 0;
  const nightHours = Math.round(Math.max(0, days) * perDay * 100) / 100;
  return { nightShift, nightHours };
}

function nightHoursForCut(
  person: PersonnelRow,
  daysWorked: number,
  rates: BillingRates,
  tareo: TareoWorkerCut | undefined
): { nightShift: boolean; nightHours: number; detail?: string; he25: number; he35: number; heNight25: number; heNight35: number } {
  const home = shiftKindFromAssigned(person.assigned_shift);
  if (!tareo) {
    const fallback = nightHoursFromFicha(person, daysWorked, rates);
    return {
      nightShift: fallback.nightShift,
      nightHours: fallback.nightHours,
      he25: 0,
      he35: 0,
      heNight25: 0,
      heNight35: 0,
    };
  }
  const nightPerDay = nightHoursPerShiftDay(rates);
  let night = tareo.extraNightHours;
  const foreign: string[] = [];
  (['tm', 'tt', 'tn'] as const).forEach((kind) => {
    const bucket = tareo[kind];
    const inferred = Math.max(0, bucket.days - bucket.bonusDays);
    night += inferred * (kind === 'tn' ? nightPerDay : 0) + bucket.bonusHours;
    if (kind !== home && bucket.days > 0) {
      const label = kind === 'tn' ? 'noche' : kind === 'tt' ? 'tarde' : 'día';
      const daysLabel = bucket.days === 1 ? '1 día' : `${roundHours(bucket.days)} días`;
      foreign.push(`${daysLabel} en turno ${label}`);
    }
  });
  const nightHours = roundHours(Math.max(0, night));
  const extras: string[] = [];
  if (tareo.he25) extras.push(`${roundHours(tareo.he25)} h extra diurna 25%`);
  if (tareo.he35) extras.push(`${roundHours(tareo.he35)} h extra diurna 35%`);
  if (tareo.heNight25) extras.push(`${roundHours(tareo.heNight25)} h extra nocturna 25%`);
  if (tareo.heNight35) extras.push(`${roundHours(tareo.heNight35)} h extra nocturna 35%`);
  const detail = [...foreign, ...extras].join('. ') || undefined;
  return {
    nightShift: home === 'tn' || nightHours > 0,
    nightHours,
    detail: detail ? `Tareo: ${detail}` : undefined,
    he25: roundHours(tareo.he25),
    he35: roundHours(tareo.he35),
    heNight25: roundHours(tareo.heNight25),
    heNight35: roundHours(tareo.heNight35),
  };
}

function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

function cloneLines(lines: BillingCostLine[]): BillingCostLine[] {
  return lines.map((line) => copyBillingCostLine(line));
}

async function writeAudit(
  billingId: string,
  actor: BillingActor,
  action: string,
  summary: string,
  changes: BillingChange[]
): Promise<void> {
  const { error } = await db.from('client_billing_audit').insert({
    billing_id: billingId,
    actor_id: actor.id || null,
    actor_name: actor.name,
    action,
    summary,
    changes,
  });
  if (error) throw mapError(error);
}

function snapshotOfCalc(calc: SavedBillingCalc) {
  return snapshotFromSavedTotals({
    laborTotal: calc.laborTotal,
    operationalTotal: calc.operationalTotal,
    adminTotal: calc.adminTotal,
    profitTotal: calc.profitTotal,
    grandTotal: calc.grandTotal,
    igvRate: calc.igvRate,
  });
}

function sameSnapshot(run: ClientBillingRun, record: ClientBillingRecord): boolean {
  return (
    Math.abs(run.laborTotal - record.laborTotal) < 0.01 &&
    Math.abs(run.operationalTotal - record.operationalTotal) < 0.01 &&
    Math.abs(run.adminTotal - record.adminTotal) < 0.01 &&
    Math.abs(run.profitTotal - record.profitTotal) < 0.01 &&
    Math.abs(run.grandTotal - record.grandTotal) < 0.01
  );
}

function calcFromRecord(record: ClientBillingRecord): SavedBillingCalc {
  return {
    id: `billing:${record.id}`,
    billingId: record.id,
    code: record.code,
    billingCode: record.code,
    unitId: record.unitId,
    clientName: record.clientName,
    unitName: record.unitName,
    periodMonth: record.periodMonth,
    title: record.title,
    status: record.status,
    version: 'current',
    laborTotal: record.laborTotal,
    operationalTotal: record.operationalTotal,
    adminTotal: record.adminTotal,
    profitTotal: record.profitTotal,
    grandTotal: record.grandTotal,
    igvRate: record.model?.rates?.igvRate ?? DEFAULT_BILLING_RATES.igvRate,
    savedAt: record.updatedAt || record.createdAt,
    savedByName: record.updatedByName || record.createdByName,
    comment: record.model?.comment || undefined,
    historical: isHistoricalBilling(record.model),
    osNumber: billingOsNumber(record.model) || undefined,
  };
}

function calcFromRun(run: ClientBillingRun): SavedBillingCalc {
  return {
    id: `run:${run.id}`,
    billingId: run.billingId,
    runId: run.id,
    code: run.code,
    unitId: run.unitId,
    clientName: run.clientName,
    unitName: run.unitName,
    periodMonth: run.periodMonth,
    title: run.title,
    status: run.billingStatus,
    version: 'previous',
    laborTotal: run.laborTotal,
    operationalTotal: run.operationalTotal,
    adminTotal: run.adminTotal,
    profitTotal: run.profitTotal,
    grandTotal: run.grandTotal,
    igvRate: run.igvRate,
    savedAt: run.createdAt,
    savedByName: run.createdByName,
    comment: run.comment,
  };
}

async function trySnapshotExisting(id: string, actor: BillingActor): Promise<void> {
  const { data: existingRuns, error: countError } = await db
    .from('client_billing_runs')
    .select('id')
    .eq('billing_id', id)
    .limit(1);
  if (countError) {
    if (isMissingTable(countError)) return;
    throw mapError(countError);
  }
  if (existingRuns && existingRuns.length > 0) return;
  const { data, error } = await db.from('client_billings').select('*').eq('id', id).maybeSingle();
  if (error) throw mapError(error);
  if (!data) return;
  const previous = mapRecord(data);
  await insertBillingRun(previous, { name: previous.updatedByName || previous.createdByName || actor.name }, previous.updatedAt);
}

async function tryRecordBillingRun(record: ClientBillingRecord, actor: BillingActor): Promise<void> {
  const { data, error } = await db
    .from('client_billing_runs')
    .select('labor_total, operational_total, admin_total, profit_total, grand_total')
    .eq('billing_id', record.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return;
    throw mapError(error);
  }
  if (
    data &&
    Math.abs((Number(data.labor_total) || 0) - record.laborTotal) < 0.01 &&
    Math.abs((Number(data.operational_total) || 0) - record.operationalTotal) < 0.01 &&
    Math.abs((Number(data.admin_total) || 0) - record.adminTotal) < 0.01 &&
    Math.abs((Number(data.profit_total) || 0) - record.profitTotal) < 0.01 &&
    Math.abs((Number(data.grand_total) || 0) - record.grandTotal) < 0.01
  ) {
    return;
  }
  await insertBillingRun(record, actor);
}

async function insertBillingRun(record: ClientBillingRecord, actor: BillingActor, createdAt?: string): Promise<void> {
  const { error } = await db.from('client_billing_runs').insert({
    billing_id: record.id,
    unit_id: record.unitId,
    client_name: record.clientName,
    unit_name: record.unitName,
    period_month: toPeriodDate(record.periodMonth),
    title: record.title,
    comment: record.model?.comment || null,
    billing_status: record.status,
    payload: { model: modelWithoutInternalNotes(record.model) },
    labor_total: round2(record.laborTotal),
    operational_total: round2(record.operationalTotal),
    admin_total: round2(record.adminTotal),
    profit_total: round2(record.profitTotal),
    grand_total: round2(record.grandTotal),
    igv_rate: record.model?.rates?.igvRate ?? DEFAULT_BILLING_RATES.igvRate,
    created_by: actor.id || null,
    created_by_name: actor.name,
    created_at: createdAt || new Date().toISOString(),
  });
  if (error && !isMissingTable(error)) throw mapError(error);
}

export interface BillingNoteCalcSnapshot {
  billingId?: string;
  runId?: string;
  code?: string;
  billingCode?: string;
  unitId?: string;
  clientName: string;
  unitName: string;
  periodMonth: string;
  title: string;
  status?: BillingStatus;
  version?: 'current' | 'previous';
  savedAt?: string;
  savedByName?: string;
  osNumber: string;
  osAmount?: number;
  model: ClientBillingModel;
}

async function snapshotSavedCalc(calc: SavedBillingCalc): Promise<BillingNoteCalcSnapshot> {
  const loaded = await loadSavedCalcModel(calc);
  return {
    billingId: calc.billingId,
    runId: calc.runId,
    code: calc.code,
    billingCode: calc.billingCode,
    unitId: calc.unitId,
    clientName: calc.clientName,
    unitName: calc.unitName,
    periodMonth: calc.periodMonth,
    title: calc.title,
    status: calc.status,
    version: calc.version,
    savedAt: calc.savedAt,
    savedByName: calc.savedByName,
    osNumber: loaded.osNumber,
    osAmount: loaded.osAmount,
    model: loaded.model,
  };
}

export async function loadSavedCalcModel(calc: SavedBillingCalc): Promise<{ model: ClientBillingModel; osNumber: string; osAmount?: number }> {
  if (calc.runId) {
    const snapshot = await getBillingRunSnapshot(calc.runId);
    return withOsFallback(snapshot.model, calc.billingId);
  }
  const record = await getClientBilling(calc.billingId);
  return {
    model: cloneModel(record.model),
    osNumber: billingOsNumber(record.model),
    osAmount: record.model.opalosisRegistration?.signedAmount,
  };
}

async function withOsFallback(
  model: ClientBillingModel,
  billingId: string
): Promise<{ model: ClientBillingModel; osNumber: string; osAmount?: number }> {
  const copy = cloneModel(model);
  let osNumber = billingOsNumber(copy);
  let osAmount = copy.opalosisRegistration?.signedAmount;
  if (!osNumber && billingId) {
    try {
      const current = await getClientBilling(billingId);
      osNumber = billingOsNumber(current.model);
      osAmount = current.model.opalosisRegistration?.signedAmount ?? osAmount;
      if (!copy.historicalOsNumber && current.model.historicalOsNumber) copy.historicalOsNumber = current.model.historicalOsNumber;
      if (!copy.opalosisRegistration && current.model.opalosisRegistration) copy.opalosisRegistration = current.model.opalosisRegistration;
    } catch {
      // La corrida igual se puede sustentar aunque la liquidación ya no esté.
    }
  }
  return { model: copy, osNumber, osAmount };
}

function modelFromPayload(payload: any): ClientBillingModel {
  const model = (payload?.model || payload) as ClientBillingModel;
  model.rates = normalizeBillingRates(model.rates);
  model.workers = (model.workers || []).map(withWorkerDefaults);
  return model;
}

function mapRun(row: any): ClientBillingRun {
  const status: BillingStatus =
    row.billing_status === 'issued' || row.billing_status === 'void' || row.billing_status === 'archived'
      ? row.billing_status
      : 'draft';
  return {
    id: row.id,
    billingId: row.billing_id,
    code: String(row.code || '').trim() || undefined,
    unitId: row.unit_id,
    clientName: row.client_name,
    unitName: row.unit_name,
    periodMonth: String(row.period_month).slice(0, 7),
    title: row.title,
    comment: row.comment || undefined,
    billingStatus: status,
    laborTotal: Number(row.labor_total) || 0,
    operationalTotal: Number(row.operational_total) || 0,
    adminTotal: Number(row.admin_total) || 0,
    profitTotal: Number(row.profit_total) || 0,
    grandTotal: Number(row.grand_total) || 0,
    igvRate: Number(row.igv_rate) || DEFAULT_BILLING_RATES.igvRate,
    createdByName: row.created_by_name || undefined,
    createdAt: row.created_at,
  };
}

function mapNote(row: any): ClientBillingNote {
  const kind: BillingNoteKind = row.note_kind === 'debit' ? 'debit' : 'credit';
  const status: BillingNoteStatus = row.status === 'issued' || row.status === 'void' ? row.status : 'draft';
  return {
    id: row.id,
    code: String(row.code || '').trim() || undefined,
    unitId: row.unit_id || undefined,
    clientName: row.client_name,
    unitName: row.unit_name,
    noteKind: kind,
    status,
    title: row.title,
    sourceBillingId: row.source_billing_id || undefined,
    baseBillingId: row.base_billing_id || undefined,
    sourceRunId: row.source_run_id || undefined,
    baseRunId: row.base_run_id || undefined,
    sourceLabel: row.source_label,
    baseLabel: row.base_label,
    itemDescription: row.item_description,
    amount: Number(row.amount) || 0,
    signedDifference: Number(row.signed_difference) || 0,
    breakdown: Array.isArray(row.breakdown) ? row.breakdown : [],
    createdByName: row.created_by_name || undefined,
    updatedByName: row.updated_by_name || undefined,
    issuedAt: row.issued_at || undefined,
    issuedByName: row.issued_by_name || undefined,
    opalosisRegistration: mapOpalosisRegistration(row.opalosis_registration),
    sourceSnapshot: mapNoteSnapshot(row.source_snapshot),
    baseSnapshot: mapNoteSnapshot(row.base_snapshot),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNoteSnapshot(value: unknown): BillingNoteCalcSnapshot | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  if (!row.model || typeof row.model !== 'object') return undefined;
  const model = modelFromPayload({ model: row.model });
  return {
    billingId: row.billingId ? String(row.billingId) : undefined,
    runId: row.runId ? String(row.runId) : undefined,
    code: row.code ? String(row.code) : undefined,
    billingCode: row.billingCode ? String(row.billingCode) : undefined,
    unitId: row.unitId ? String(row.unitId) : undefined,
    clientName: String(row.clientName || ''),
    unitName: String(row.unitName || ''),
    periodMonth: String(row.periodMonth || '').slice(0, 7),
    title: String(row.title || ''),
    status: row.status === 'issued' || row.status === 'void' || row.status === 'archived' ? row.status : 'draft',
    version: row.version === 'previous' ? 'previous' : 'current',
    savedAt: row.savedAt ? String(row.savedAt) : undefined,
    savedByName: row.savedByName ? String(row.savedByName) : undefined,
    osNumber: String(row.osNumber || billingOsNumber(model) || ''),
    osAmount: Number.isFinite(Number(row.osAmount)) ? Number(row.osAmount) : model.opalosisRegistration?.signedAmount,
    model,
  };
}

function mapOpalosisRegistration(value: unknown): OpalosisRegistration | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  const numeroOrdenServicio = String(row.numeroOrdenServicio || '').trim();
  const ordenServicioId = Number(row.ordenServicioId);
  if (!numeroOrdenServicio || !Number.isFinite(ordenServicioId) || ordenServicioId <= 0) return undefined;
  return {
    opsflowCalculoId: Number(row.opsflowCalculoId) || 0,
    ordenServicioId,
    numeroOrdenServicio,
    mensaje: String(row.mensaje || ''),
    signedAmount: Number(row.signedAmount) || 0,
    sentAt: String(row.sentAt || ''),
    alreadyExisted: row.alreadyExisted === true,
    pdfAttached: row.pdfAttached === true,
    pdfError: row.pdfError ? String(row.pdfError) : undefined,
  };
}

function mapRecord(row: any): ClientBillingRecord {
  const model = (row.payload?.model || row.payload) as ClientBillingModel;
  model.rates = normalizeBillingRates(model.rates);
  model.workers = (model.workers || []).map(withWorkerDefaults);
  const status: BillingStatus =
    row.status === 'issued' || row.status === 'void' || row.status === 'archived' ? row.status : 'draft';
  return {
    id: row.id,
    code: String(row.code || '').trim() || undefined,
    unitId: row.unit_id,
    clientName: row.client_name,
    unitName: row.unit_name,
    periodMonth: String(row.period_month).slice(0, 7),
    title: row.title,
    status,
    model,
    laborTotal: Number(row.labor_total) || 0,
    operationalTotal: Number(row.operational_total) || 0,
    adminTotal: Number(row.admin_total) || 0,
    profitTotal: Number(row.profit_total) || 0,
    grandTotal: Number(row.grand_total) || 0,
    createdByName: row.created_by_name || undefined,
    updatedByName: row.updated_by_name || undefined,
    issuedAt: row.issued_at || undefined,
    issuedByName: row.issued_by_name || undefined,
    archivedAt: row.archived_at || undefined,
    archivedByName: row.archived_by_name || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPeriodDate(periodMonth: string): string {
  return `${periodMonth.slice(0, 7)}-01`;
}

function same(a: number, b: number): boolean {
  return Math.abs((a || 0) - (b || 0)) < 0.0001;
}

function isMissingTable(error: any): boolean {
  const message = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  return error?.code === '42P01' || /client_billing|schema cache|does not exist/i.test(message);
}

function mapError(error: any): Error {
  const early = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  if (/opalosis_registration/i.test(early) && (error?.code === '42703' || error?.code === 'PGRST204' || /does not exist|schema cache/i.test(early))) {
    return new BillingStorageError(
      'unknown',
      'Falta guardar la orden de las notas. Ejecute migrations/MIGRATION_CLIENT_BILLING_NOTE_OS.sql en Supabase.'
    );
  }
  if (isMissingTable(error)) {
    const message = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
    if (/client_billing_formula_catalog/i.test(message)) {
      return new BillingStorageError(
        'missing_table',
        'Falta la tabla de fórmulas. Ejecute migrations/MIGRATION_CLIENT_BILLING_FORMULAS.sql en Supabase.'
      );
    }
    if (/client_billing_notes|client_billing_runs/i.test(message)) {
      return new BillingStorageError(
        'missing_table',
        'Falta la tabla de corridas y notas. Ejecute migrations/MIGRATION_CLIENT_BILLING_RUNS.sql en Supabase.'
      );
    }
    return new BillingStorageError(
      'missing_table',
      'Falta crear las tablas de facturación. Ejecute migrations/MIGRATION_CLIENT_BILLING.sql en Supabase.'
    );
  }
  const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  if (
    (error?.code === '23514' && /client_billings_status_check/i.test(text)) ||
    ((error?.code === '42703' || error?.code === 'PGRST204') && /archived_at|archived_by_name/i.test(text))
  ) {
    return new BillingStorageError(
      'unknown',
      'Falta el archivo de liquidaciones. Ejecute migrations/MIGRATION_CLIENT_BILLING_ARCHIVE.sql en Supabase.'
    );
  }
  if (error?.code === '23505') {
    return new BillingStorageError(
      'duplicate',
      'No se pudo crear otra facturación de ese mes. Ejecute migrations/MIGRATION_CLIENT_BILLING_MULTIPLE.sql en Supabase.'
    );
  }
  handleSupabaseError(error);
  return new BillingStorageError('unknown', error?.message || 'No se pudo guardar la facturación.');
}
