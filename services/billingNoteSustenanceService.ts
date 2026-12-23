import {
  BillingNoteCalcSnapshot,
  ClientBillingNote,
  getBillingNote,
  getBillingRunSnapshot,
  getClientBilling,
  listBillingRunSnapshots,
  loadSavedCalcModel,
} from './clientBillingService';
import {
  BillingComputation,
  BillingCostLine,
  ClientBillingModel,
  billingOsNumber,
  computeBilling,
  round2,
} from '../utils/clientBillingCalc';

export interface BillingNoteSide {
  role: 'source' | 'base';
  label: string;
  code?: string;
  billingCode?: string;
  clientName: string;
  unitName: string;
  periodMonth: string;
  title: string;
  osNumber: string;
  osAmount?: number;
  model: ClientBillingModel;
  computed: BillingComputation;
}

export interface BillingNoteWorkerDiff {
  key: string;
  name: string;
  position: string;
  sourceDays: number;
  baseDays: number;
  sourceCost: number;
  baseCost: number;
  difference: number;
}

export interface BillingNoteCostDiff {
  group: string;
  label: string;
  source: number;
  base: number;
  difference: number;
}

export interface BillingNoteSustenance {
  note: ClientBillingNote;
  source: BillingNoteSide;
  base: BillingNoteSide;
  workers: BillingNoteWorkerDiff[];
  costs: BillingNoteCostDiff[];
}

export async function loadBillingNoteSustenance(noteOrId: ClientBillingNote | string): Promise<BillingNoteSustenance> {
  const note = typeof noteOrId === 'string' ? await getBillingNote(noteOrId) : noteOrId;
  const source = await resolveSide(note, 'source');
  const base = await resolveSide(note, 'base');
  return {
    note,
    source,
    base,
    workers: diffWorkers(source, base),
    costs: diffCosts(source, base),
  };
}

async function resolveSide(note: ClientBillingNote, role: 'source' | 'base'): Promise<BillingNoteSide> {
  const snapshot = role === 'source' ? note.sourceSnapshot : note.baseSnapshot;
  const runId = role === 'source' ? note.sourceRunId : note.baseRunId;
  const billingId = role === 'source' ? note.sourceBillingId : note.baseBillingId;
  const label = role === 'source' ? note.sourceLabel : note.baseLabel;
  const expected = expectedTotal(note, role);

  let loaded: BillingNoteCalcSnapshot | null = snapshot?.model ? snapshot : null;
  if (!loaded && runId) {
    const run = await getBillingRunSnapshot(runId);
    loaded = sideFromRun(run.run, run.model, label);
  }
  if (!loaded && billingId) {
    loaded = await findBillingCalc(billingId, expected, note.createdAt, label);
  }
  if (!loaded) {
    throw new Error(
      role === 'source'
        ? 'No se encontró el cálculo de origen de esta nota. No se puede armar el sustento.'
        : 'No se encontró el cálculo restado de esta nota. No se puede armar el sustento.'
    );
  }

  const withOs = await fillOs(loaded, billingId);
  const withCodes = await fillCodes(withOs, billingId, runId);
  const computed = computeBilling(withCodes.model);
  return {
    role,
    label,
    code: withCodes.code,
    billingCode: withCodes.billingCode,
    clientName: withCodes.clientName || note.clientName,
    unitName: withCodes.unitName || note.unitName,
    periodMonth: withCodes.periodMonth,
    title: withCodes.title,
    osNumber: withCodes.osNumber,
    osAmount: withCodes.osAmount,
    model: withCodes.model,
    computed,
  };
}

async function findBillingCalc(
  billingId: string,
  expected: number | null,
  createdAt: string,
  label: string
): Promise<BillingNoteCalcSnapshot> {
  const record = await getClientBilling(billingId);
  const currentTotal = round2(computeBilling(record.model).grandTotal);
  if (expected == null || Math.abs(currentTotal - expected) < 0.02) {
    const loaded = await loadSavedCalcModel({
      id: record.id,
      billingId: record.id,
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
      igvRate: record.model.rates.igvRate,
      savedAt: record.updatedAt,
      savedByName: record.updatedByName,
    });
    return {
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
      savedAt: record.updatedAt,
      savedByName: record.updatedByName,
      osNumber: loaded.osNumber,
      osAmount: loaded.osAmount,
      model: loaded.model,
    };
  }

  const runs = await listBillingRunSnapshots(billingId);
  const matching = runs
    .filter((item) => expected == null || Math.abs(round2(item.run.grandTotal) - expected) < 0.02)
    .sort((a, b) => Math.abs(Date.parse(a.run.createdAt) - Date.parse(createdAt)) - Math.abs(Date.parse(b.run.createdAt) - Date.parse(createdAt)));
  const chosen = matching[0] || runs[0];
  if (!chosen) {
    throw new Error(`No quedó guardado el cálculo «${label}».`);
  }
  return sideFromRun(chosen.run, chosen.model, label);
}

function sideFromRun(
  run: { id: string; billingId: string; code?: string; unitId: string; clientName: string; unitName: string; periodMonth: string; title: string; billingStatus: BillingNoteCalcSnapshot['status']; createdAt: string; createdByName?: string },
  model: ClientBillingModel,
  _label: string
): BillingNoteCalcSnapshot {
  return {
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
    savedAt: run.createdAt,
    savedByName: run.createdByName,
    osNumber: billingOsNumber(model),
    osAmount: model.opalosisRegistration?.signedAmount,
    model,
  };
}

async function fillCodes(
  side: BillingNoteCalcSnapshot,
  billingId?: string,
  runId?: string
): Promise<BillingNoteCalcSnapshot> {
  let code = side.code;
  let billingCode = side.billingCode;
  try {
    if (runId && !code) {
      const run = await getBillingRunSnapshot(runId);
      code = run.run.code || code;
    }
    if (billingId && (!billingCode || (!runId && !code))) {
      const current = await getClientBilling(billingId);
      billingCode = current.code || billingCode;
      if (!runId) code = current.code || code;
    }
  } catch {
    // El sustento sigue aunque ya no se pueda leer el código vigente.
  }
  return { ...side, code, billingCode };
}

async function fillOs(side: BillingNoteCalcSnapshot, billingId?: string): Promise<BillingNoteCalcSnapshot> {
  if (side.osNumber || !billingId) return side;
  try {
    const current = await getClientBilling(billingId);
    const osNumber = billingOsNumber(current.model);
    if (!osNumber) return side;
    const model = { ...side.model };
    if (!model.opalosisRegistration && current.model.opalosisRegistration) model.opalosisRegistration = current.model.opalosisRegistration;
    if (!model.historicalOsNumber && current.model.historicalOsNumber) model.historicalOsNumber = current.model.historicalOsNumber;
    return {
      ...side,
      model,
      osNumber,
      osAmount: current.model.opalosisRegistration?.signedAmount ?? side.osAmount,
    };
  } catch {
    return side;
  }
}

function expectedTotal(note: ClientBillingNote, role: 'source' | 'base'): number | null {
  const grand = note.breakdown.find((line) => line.key === 'grand');
  if (!grand) return null;
  return role === 'source' ? grand.source : grand.base;
}

function workerKey(worker: { resourceId?: string; dni?: string; id: string; name: string }): string {
  return (worker.resourceId || worker.dni || worker.id || worker.name).trim().toLocaleLowerCase('es');
}

function diffWorkers(source: BillingNoteSide, base: BillingNoteSide): BillingNoteWorkerDiff[] {
  const sourceMap = workerCosts(source);
  const baseMap = workerCosts(base);
  const keys = new Set([...sourceMap.keys(), ...baseMap.keys()]);
  return [...keys]
    .map((key) => {
      const left = sourceMap.get(key);
      const right = baseMap.get(key);
      const sourceCost = left?.cost || 0;
      const baseCost = right?.cost || 0;
      return {
        key,
        name: left?.name || right?.name || 'Sin nombre',
        position: left?.position || right?.position || '',
        sourceDays: left?.days || 0,
        baseDays: right?.days || 0,
        sourceCost,
        baseCost,
        difference: round2(sourceCost - baseCost),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

function workerCosts(side: BillingNoteSide): Map<string, { name: string; position: string; days: number; cost: number }> {
  const computedById = new Map(side.computed.workers.map((worker) => [worker.id, worker]));
  const map = new Map<string, { name: string; position: string; days: number; cost: number }>();
  side.model.workers.forEach((worker) => {
    if (!worker.included) return;
    const computed = computedById.get(worker.id);
    map.set(workerKey(worker), {
      name: worker.name,
      position: worker.position,
      days: worker.daysWorked,
      cost: round2(computed?.totalCost || 0),
    });
  });
  return map;
}

function diffCosts(source: BillingNoteSide, base: BillingNoteSide): BillingNoteCostDiff[] {
  return [
    ...costGroup('Coberturas por retenes', source.computed.coverage, base.computed.coverage, source.computed.coverage, base.computed.coverage),
    ...costGroup('Costo operativo', source.model.operational, base.model.operational, source.computed.operational, base.computed.operational),
    ...costGroup('Costo administrativo', source.model.administrative, base.model.administrative, source.computed.administrative, base.computed.administrative),
  ];
}

function costGroup(
  group: string,
  sourceLines: BillingCostLine[],
  baseLines: BillingCostLine[],
  sourceComputed: { id: string; amount: number }[],
  baseComputed: { id: string; amount: number }[]
): BillingNoteCostDiff[] {
  const sourceAmounts = new Map(sourceComputed.map((line) => [line.id, line.amount]));
  const baseAmounts = new Map(baseComputed.map((line) => [line.id, line.amount]));
  const labels = new Map<string, string>();
  const keys = new Set<string>();
  const remember = (line: BillingCostLine) => {
    const key = `${line.kind}|${(line.description || '').trim().toLocaleLowerCase('es')}`;
    keys.add(key);
    if (!labels.has(key)) labels.set(key, line.description || line.kind);
    return key;
  };
  const sourceTotals = new Map<string, number>();
  const baseTotals = new Map<string, number>();
  sourceLines.forEach((line) => {
    const key = remember(line);
    sourceTotals.set(key, round2((sourceTotals.get(key) || 0) + (sourceAmounts.get(line.id) ?? line.amount ?? 0)));
  });
  baseLines.forEach((line) => {
    const key = remember(line);
    baseTotals.set(key, round2((baseTotals.get(key) || 0) + (baseAmounts.get(line.id) ?? line.amount ?? 0)));
  });
  return [...keys].map((key) => {
    const sourceAmount = sourceTotals.get(key) || 0;
    const baseAmount = baseTotals.get(key) || 0;
    return {
      group,
      label: labels.get(key) || key,
      source: sourceAmount,
      base: baseAmount,
      difference: round2(sourceAmount - baseAmount),
    };
  });
}
