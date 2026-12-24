import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Link2,
  Loader2,
  HelpCircle,
  Plus,
  Receipt,
  CalendarRange,
  ChevronDown,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { Unit, User } from '../types';
import {
  BillingBaseOption,
  BillingActor,
  BillingNoteKind,
  BillingNoteStatus,
  BillingStatus,
  ClientBillingAuditEntry,
  ClientBillingNote,
  ClientBillingRecord,
  ClientBillingRun,
  SavedBillingCalc,
  getBillingAudit,
  getBillingNote,
  getClientBilling,
  listUnitBillings,
  listBillingNotes,
  listBillingRuns,
  listClientBillings,
  assertBillingNoteOsColumn,
  persistGroupedIssue,
  prepareBillingDraft,
  refreshWorkersFromUnit,
  revertWorkersToSystemCalc,
  revertWorkerCellToSystemCalc,
  releaseGroupedBillings,
  restoreGroupedBillings,
  loadBillingDayGlance,
  BillingDayGlance,
  loadPublishedBillingFormulas,
  loadUnitOpalosisSetup,
  publishBillingFormulas,
  saveBillingNote,
  saveBillingProfile,
  deleteClientBilling,
  saveClientBilling,
  saveUnitOpalosisSetup,
  setBillingNoteStatus,
  saveBillingNoteRegistration,
  setBillingStatus,
  voidGroupedBillings,
} from '../services/clientBillingService';
import { usersService } from '../services/usersService';
import { listQuotes, QuoteRecord } from '../services/quoteProposalService';
import {
  applyQuoteCommercials,
  assignWorkerQuotePosition,
  attachDraftQuotePositions,
  clearWorkerQuotePosition,
  quoteCatalogForBilling,
  workersMissingQuotePosition,
} from '../utils/quoteProposal';
import { dniMatchKeys, downloadWorkerDiscountTemplate, readWorkerDiscountSheet } from '../utils/workerDiscountSheet';
import { attachBillingServiceOrderPdf, registerBillingServiceOrder } from '../services/billingOpalosisService';
import { BillingFormulaEditor } from './BillingFormulaEditor';
import { CostBitacora } from './CostBitacora';
import { BillingRunCompare } from './BillingRunCompare';
import { CopyableOsCode } from './CopyableOsCode';
import {
  BillingComputation,
  BillingCostLine,
  costLineHasBreakdown,
  BillingAdjustmentKey,
  BillingCellAdjustment,
  BILLING_ADJUSTMENT_LABELS,
  BillingInternalTab,
  adjustmentAmount,
  BillingRates,
  BillingQuotePosition,
  BillingWorkerInput,
  ClientBillingModel,
  ComputedWorker,
  attendanceWindowError,
  attendanceWindowKey,
  billingKindLabel,
  billingOsNumber,
  cloneModel,
  computeBilling,
  diffBillingModels,
  emptyBillingModel,
  isGroupableInvoiceModel,
  isHistoricalBilling,
  isProjectionBilling,
  usesQuoteSeats,
  formatAttendanceDate,
  formatAttendanceRange,
  formatBillingDate,
  formatBillingDateTime,
  formatPeriodLabel,
  parseBillingDate,
  round2,
  OPALOSIS_BUSINESS_LINES,
  OPALOSIS_COMPANIES,
  OPALOSIS_DOCUMENT_LABELS,
  OPALOSIS_POSITION,
  OPALOSIS_WORK_GROUPS,
  OpalosisDocumentKind,
  OpalosisIssueSettings,
  osGroupSummary,
  billingOsLineLabel,
  inclusiveDayCount,
  monthDateBounds,
  newBillingId,
  OpalosisRegistration,
  normalizePartTimeRates,
  PartTimeSocialRates,
  pen,
  presentOvertimeInNightBonus,
  scheduleMix,
  resolveAttendanceWindow,
  workerOverlapsBillingWindow,
  workerHasManualCalcChanges,
  BillingCalcCell,
} from '../utils/clientBillingCalc';
import { BillingFormulaSet, describeFormula, normalizeBillingFormulas } from '../utils/billingFormulas';
import { AdminCostLines } from './AdminCostLines';
import { PartTimeSocialFields } from './PartTimeSocialFields';

interface ClientBillingProps {
  units: Unit[];
  currentUser: User;
  canEdit: boolean;
  onOpenHelp?: () => void;
}

interface EditorState {
  id?: string;
  code?: string;
  unitId: string;
  clientName: string;
  unitName: string;
  periodMonth: string;
  status: BillingStatus;
  model: ClientBillingModel;
  baseline: ClientBillingModel;
  audit: ClientBillingAuditEntry[];
  createdByName?: string;
  updatedByName?: string;
  issuedAt?: string;
  issuedByName?: string;
  archivedAt?: string;
  archivedByName?: string;
}

type TabId = BillingInternalTab;

const OPS_KINDS: [string, string][] = [
  ['materiales', 'Materiales'],
  ['equipos', 'Equipos'],
  ['maquinaria', 'Maquinaria'],
  ['supervision', 'Supervisión'],
  ['capacitacion', 'Capacitación'],
  ['epps_uniformes', 'Epps y Uniformes'],
  ['otros', 'Otros'],
];

const ADMIN_KINDS: [string, string][] = [
  ['financiero', 'Costo financiero'],
  ['gestion_rrhh', 'Gestión de RRHH'],
  ['estructura', 'Estructura'],
];

function quoteChoiceLabel(quote: QuoteRecord): string {
  const client = quote.clientName.trim() || 'Sin cliente';
  const service = quote.serviceName.trim() || 'Sin servicio';
  return `${quote.code} · ${client} · ${service}`;
}

const ACTION_LABEL: Record<string, string> = {
  created: 'Creación',
  saved: 'Ajuste',
  issued: 'Emisión',
  archived: 'Cierre',
  reopened: 'Reapertura',
  credit_note: 'Nota de crédito',
  voided: 'Anulación',
  adjustment_note: 'Nota de ajuste',
};

export const ClientBilling: React.FC<ClientBillingProps> = ({ units, currentUser, canEdit, onOpenHelp }) => {
  const actor: BillingActor = { id: currentUser.id, name: currentUser.name || currentUser.email };
  const billingUnits = useMemo(
    () => units.filter((unit) => unit.unitClass !== 'BPO').sort((a, b) => a.clientName.localeCompare(b.clientName, 'es') || a.name.localeCompare(b.name, 'es')),
    [units]
  );
  const clients = useMemo(() => {
    const unique = new Set<string>();
    billingUnits.forEach((unit) => {
      if (unit.clientName) unique.add(unit.clientName);
    });
    const list: string[] = [];
    unique.forEach((name) => list.push(name));
    return list.sort((a, b) => a.localeCompare(b, 'es'));
  }, [billingUnits]);

  const [records, setRecords] = useState<ClientBillingRecord[]>([]);
  const [runs, setRuns] = useState<ClientBillingRun[]>([]);
  const [notes, setNotes] = useState<ClientBillingNote[]>([]);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [editorCompare, setEditorCompare] = useState(false);
  const [selectedIssuedNoteId, setSelectedIssuedNoteId] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [filterClient, setFilterClient] = useState('');
  const [filterStatus, setFilterStatus] = useState<'' | BillingStatus | 'historical'>('');
  const [listQuery, setListQuery] = useState('');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [tab, setTab] = useState<TabId>('labor');
  const [busy, setBusy] = useState<string | null>(null);
  const [workerQuery, setWorkerQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [createUnitId, setCreateUnitId] = useState('');
  const [createPeriod, setCreatePeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [createFrom, setCreateFrom] = useState(() => monthDateBounds(new Date().toISOString().slice(0, 7)).from);
  const [createTo, setCreateTo] = useState(() => monthDateBounds(new Date().toISOString().slice(0, 7)).to);
  const [createOsFrom, setCreateOsFrom] = useState('');
  const [createOsTo, setCreateOsTo] = useState('');
  const [createServiceMonth, setCreateServiceMonth] = useState('');
  const [createPes, setCreatePes] = useState('');
  const [createKind, setCreateKind] = useState<'' | 'projection' | 'real'>('');
  const [createHistorical, setCreateHistorical] = useState(false);
  const [createHistoricalOs, setCreateHistoricalOs] = useState('');
  const [createQuoteId, setCreateQuoteId] = useState('');
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [pesChoices, setPesChoices] = useState<string[]>([]);
  const [createDocumentKind, setCreateDocumentKind] = useState<OpalosisDocumentKind>('invoice');
  const [createWorkGroup, setCreateWorkGroup] = useState('');
  const [createBusinessLine, setCreateBusinessLine] = useState('');
  const [createCompany, setCreateCompany] = useState('');
  const [createDni, setCreateDni] = useState(currentUser.dni || '');
  const [copyPrevious, setCopyPrevious] = useState(true);
  const [createBaseId, setCreateBaseId] = useState('');
  const [archiveChoices, setArchiveChoices] = useState<BillingBaseOption[]>([]);
  const [appliedAttendanceKey, setAppliedAttendanceKey] = useState('');
  const [billingSection, setBillingSection] = useState<'liquidaciones' | 'formulas'>('liquidaciones');
  const [publishedFormulas, setPublishedFormulas] = useState<BillingFormulaSet | null>(null);
  const [formulaKey, setFormulaKey] = useState('inicial');
  const formulaAdmin = currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN';
  const canDiscard = currentUser.role === 'SUPER_ADMIN';
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [groupAnchorId, setGroupAnchorId] = useState('');
  const [showGroup, setShowGroup] = useState(false);

  const loadList = async () => {
    setLoadingList(true);
    try {
      const rows = await listClientBillings();
      setRecords(rows);
      setStorageError(null);
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : 'No se pudo cargar la facturación.');
    }
    try {
      setRuns(await listBillingRuns());
    } catch {
      setRuns([]);
    }
    try {
      setNotes(await listBillingNotes());
      setNotesError(null);
    } catch (error) {
      setNotes([]);
      setNotesError(error instanceof Error ? error.message : 'No se pudieron cargar las notas.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!showCreate || !createUnitId) return;
    let cancelled = false;
    void loadUnitOpalosisSetup(createUnitId)
      .then((setup) => {
        if (cancelled) return;
        setPesChoices(setup.pesChoices);
        setCreatePes(setup.pesChoices[0] || '');
        setCreateDocumentKind(setup.documentKind || 'invoice');
        setCreateWorkGroup(setup.workGroup || '');
        setCreateBusinessLine(setup.businessLine || '');
        setCreateCompany(setup.opaloCompany || '');
      })
      .catch(() => {
        if (cancelled) return;
        setPesChoices([]);
        setCreatePes('');
      });
    return () => {
      cancelled = true;
    };
  }, [showCreate, createUnitId]);

  useEffect(() => {
    if (!showCreate || !createUnitId) {
      setArchiveChoices([]);
      setCreateBaseId('');
      return;
    }
    setCreateBaseId('');
    let cancelled = false;
    void listUnitBillings(createUnitId)
      .then((rows) => {
        if (!cancelled) setArchiveChoices(rows);
      })
      .catch(() => {
        if (!cancelled) setArchiveChoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [showCreate, createUnitId]);

  useEffect(() => {
    setGroupIds((current) => current.filter((id) => records.some((record) => record.id === id && canGroupBilling(record))));
  }, [records]);

  useEffect(() => {
    const selected = groupIds
      .map((id) => records.find((record) => record.id === id))
      .filter((record): record is ClientBillingRecord => !!record && canGroupBilling(record));
    if (selected.some((record) => record.id === groupAnchorId)) return;
    setGroupAnchorId(selected[0]?.id || '');
  }, [groupIds, records, groupAnchorId]);

  const refreshLists = async () => {
    await Promise.all([
      loadList(),
      listQuotes()
        .then((rows) => setQuotes(rows.filter((row) => row.status !== 'void')))
        .catch(() => undefined),
    ]);
  };

  useEffect(() => {
    void loadList();
    void loadPublishedBillingFormulas()
      .then((formulas) => {
        setPublishedFormulas(formulas);
        setFormulaKey('publicado');
      })
      .catch(() => {
        setPublishedFormulas(null);
        setFormulaKey('publicado');
      });
  }, []);

  useEffect(() => {
    listQuotes()
      .then((rows) => setQuotes(rows.filter((row) => row.status !== 'void')))
      .catch(() => setQuotes([]));
  }, []);

  useEffect(() => {
    if (!editor || editor.status !== 'draft' || !quotes.length) return;
    if (isHistoricalBilling(editor.model) && editor.model.billingKind !== 'projection') {
      const quote = quotes.find((item) => item.id === editor.model.sourceQuoteId);
      if (!quote) return;
      const historicalOsNumber = editor.model.historicalOsNumber;
      const nextModel = applyQuoteCommercials(editor.model, quote);
      nextModel.historical = true;
      nextModel.historicalOsNumber = historicalOsNumber;
      const nextBaseline = applyQuoteCommercials(editor.baseline, quote);
      nextBaseline.historical = true;
      nextBaseline.historicalOsNumber = historicalOsNumber;
      setEditor({ ...editor, model: nextModel, baseline: nextBaseline });
      setBanner(`Esta histórica pasó a puestos de ${quote.code}. No se leen trabajadores, tareo ni novedades. Ajuste la cantidad de cada puesto y guarde.`);
      return;
    }
    const nextModel = attachDraftQuotePositions(editor.model, quotes);
    if (!nextModel) return;
    const nextBaseline = attachDraftQuotePositions(editor.baseline, quotes) || editor.baseline;
    const pending = workersMissingQuotePosition(nextModel, nextModel.sourceQuotePositions || []);
    setEditor({ ...editor, model: nextModel, baseline: nextBaseline });
    if (pending.length) {
      setBanner(
        `Este borrador usa ${nextModel.sourceQuoteCode || 'una propuesta'}. Asigne un puesto de esa propuesta a cada trabajador incluido. Faltan ${pending.length}.`
      );
    }
  }, [quotes, editor]);

  const activeFormulas = editor?.status === 'draft'
    ? (editor.model.sourceQuoteId && editor.model.formulas) || publishedFormulas || undefined
    : editor?.model.formulas;
  const computed = useMemo(() => {
    if (!editor) return { result: null as BillingComputation | null, error: null as string | null };
    try {
      const model = modelInAttendanceWindow(editor.periodMonth, editor.model);
      return { result: computeBilling({ ...model, formulas: activeFormulas }), error: null as string | null };
    } catch (error) {
      return {
        result: null as BillingComputation | null,
        error: error instanceof Error ? error.message : 'No se pudo calcular la liquidación.',
      };
    }
  }, [editor, activeFormulas]);
  const pendingChanges = useMemo(() => {
    if (!editor) return [];
    try {
      return diffBillingModels(editor.baseline, editor.model);
    } catch {
      return [];
    }
  }, [editor]);
  const locked = !canEdit || editor?.status === 'issued' || editor?.status === 'archived' || editor?.status === 'void';

  const visibleRecords = records.filter((record) => {
    if (filterClient && record.clientName !== filterClient) return false;
    if (filterStatus === 'historical' && !isHistoricalBilling(record.model)) return false;
    if (filterStatus && filterStatus !== 'historical' && record.status !== filterStatus) return false;
    if (filterStatus === 'archived' && isHistoricalBilling(record.model)) return false;
    if (record.status === 'void' && filterStatus !== 'void') return false;
    const tokens = foldSearch(listQuery).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const attendance = resolveAttendanceWindow(record.periodMonth, record.model?.attendanceFrom, record.model?.attendanceTo);
    const statusWord =
      record.status === 'draft'
        ? 'borrador'
        : record.status === 'issued'
          ? 'emitida'
          : record.status === 'archived'
            ? isHistoricalBilling(record.model)
              ? 'historica'
              : 'cerrada archivo'
            : 'papelera anulada';
    const historicalWord = isHistoricalBilling(record.model) ? 'historica' : '';
    const haystack = foldSearch(
      [
        record.code,
        record.periodMonth,
        formatPeriodLabel(record.periodMonth),
        record.title,
        record.model?.title,
        record.clientName,
        record.unitName,
        statusWord,
        usesQuoteSeats(record.model) ? 'proyeccion puestos' : 'real',
        record.model?.opalosisPesCode,
        record.model?.sourceQuoteCode,
        billingOsNumber(record.model),
        historicalWord,
        record.model?.serviceLabel,
        formatAttendanceRange(attendance.from, attendance.to),
      ]
        .filter(Boolean)
        .join(' ')
    );
    return tokens.every((token) => haystack.includes(token));
  });

  const visibleIssuedNotes = notes.filter((note) => {
    if (note.status !== 'issued') return false;
    if (filterStatus === 'historical' || filterStatus === 'draft' || filterStatus === 'archived' || filterStatus === 'void') return false;
    if (filterClient && note.clientName !== filterClient) return false;
    const tokens = foldSearch(listQuery).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const source = records.find((record) => record.id === note.sourceBillingId);
    const sourceCodes = issuedNoteSideCodes(note, 'source', records, runs);
    const baseCodes = issuedNoteSideCodes(note, 'base', records, runs);
    const haystack = foldSearch(
      [
        note.code,
        note.title,
        note.clientName,
        note.unitName,
        note.itemDescription,
        ...sourceCodes,
        ...baseCodes,
        note.noteKind === 'credit' ? 'nota de credito corrida' : 'nota de debito corrida',
        'emitida',
        note.opalosisRegistration?.numeroOrdenServicio,
        source?.periodMonth,
        source ? formatPeriodLabel(source.periodMonth) : '',
        formatBillingDateTime(note.issuedAt || note.updatedAt),
      ]
        .filter(Boolean)
        .join(' ')
    );
    return tokens.every((token) => haystack.includes(token));
  });
  const selectedIssuedNote = notes.find((note) => note.id === selectedIssuedNoteId && note.status === 'issued') || null;
  const openCompareNotes = notes.some((note) => note.status !== 'issued');

  const openRecord = async (record: ClientBillingRecord) => {
    setBusy('Abriendo liquidación');
    setBanner(null);
    try {
      const audit = await getBillingAudit(record.id);
      let model = cloneModel(record.model);
      let openedNote: string | null = null;
      if (record.status === 'draft' && isHistoricalBilling(model) && model.billingKind !== 'projection') {
        const quote = quotes.find((item) => item.id === model.sourceQuoteId);
        if (quote) {
          const historicalOsNumber = model.historicalOsNumber;
          model = applyQuoteCommercials(model, quote);
          model.historical = true;
          model.historicalOsNumber = historicalOsNumber;
          openedNote = `Esta histórica pasó a puestos de ${quote.code}. No se leen trabajadores, tareo ni novedades. Ajuste la cantidad de cada puesto y guarde.`;
        } else {
          openedNote = 'Esta histórica debe armarse con una propuesta, como una proyección. Elija la cotización para cargar los puestos.';
        }
      }
      setEditor({
        id: record.id,
        code: record.code,
        unitId: record.unitId,
        clientName: record.clientName,
        unitName: record.unitName,
        periodMonth: record.periodMonth,
        status: record.status,
        model,
        baseline: cloneModel(record.model),
        audit,
        createdByName: record.createdByName,
        updatedByName: record.updatedByName,
        issuedAt: record.issuedAt,
        issuedByName: record.issuedByName,
        archivedAt: record.archivedAt,
        archivedByName: record.archivedByName,
      });
      setAppliedAttendanceKey(attendanceWindowKey(record.periodMonth, model.attendanceFrom, model.attendanceTo));
      setEditorCompare(false);
      setTab('labor');
      if (openedNote) setBanner(openedNote);
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo abrir la liquidación.');
    } finally {
      setBusy(null);
    }
  };

  const startDraft = async () => {
    const unit = billingUnits.find((item) => item.id === createUnitId);
    if (!unit) {
      setBanner('Seleccione una unidad.');
      return;
    }
    const historical = createHistorical;
    const kind = historical ? 'projection' : createKind;
    if (kind !== 'projection' && kind !== 'real') {
      setBanner('Elija si la liquidación es una proyección o un real.');
      return;
    }
    const quote = quotes.find((item) => item.id === createQuoteId);
    if (kind === 'projection' && !quote) {
      setBanner(historical ? 'Una liquidación histórica se arma con una propuesta. Elija la cotización.' : 'Una proyección solo puede armarse con una propuesta. Elija la cotización.');
      return;
    }
    if (
      kind === 'projection' &&
      quote &&
      quote.clientName.trim().toLocaleLowerCase('es') !== unit.clientName.trim().toLocaleLowerCase('es')
    ) {
      const confirmed = window.confirm(
        `La propuesta ${quote.code} es de ${quote.clientName}, no de ${unit.clientName}. ¿Usarla igual para esta ${historical ? 'liquidación histórica' : 'proyección'}?`
      );
      if (!confirmed) return;
    }
    if (kind === 'real') {
      const windowError = attendanceWindowError(createFrom, createTo);
      if (windowError) {
        setBanner(windowError);
        return;
      }
    }
    const orderReady = !osSetupError({
      osStartDate: createOsFrom,
      osEndDate: createOsTo,
      serviceMonth: createServiceMonth,
      pesCode: createPes,
      workGroup: createWorkGroup,
      businessLine: createBusinessLine,
      opaloCompany: createCompany,
      makerDni: createDni,
    });
    setBusy(kind === 'projection' ? (historical ? 'Armando la histórica con los puestos de la propuesta' : 'Armando la proyección con la propuesta') : 'Armando la liquidación con el personal del corte');
    setBanner(null);
    try {
      const bounds = monthDateBounds(createPeriod);
      let model: ClientBillingModel;
      if (kind === 'projection' && quote) {
        const serviceLabel = quote.payload?.model?.serviceLabel?.trim() || `Servicio de ${unit.name}`;
        model = emptyBillingModel(`${serviceLabel} — ${formatPeriodLabel(createPeriod)}`, serviceLabel);
        model.attendanceFrom = bounds.from;
        model.attendanceTo = bounds.to;
        model = applyQuoteCommercials(model, quote);
      } else {
        model = await prepareBillingDraft(
          { id: unit.id, name: unit.name, clientName: unit.clientName },
          createPeriod,
          {
            copyPreviousCosts: copyPrevious && createBaseId !== 'none',
            attendanceFrom: createFrom,
            attendanceTo: createTo,
            baseBillingId: createBaseId && createBaseId !== 'none' ? createBaseId : undefined,
            skipPrevious: createBaseId === 'none',
          }
        );
        if (quote) model = applyQuoteCommercials(model, quote, { keepWorkers: true });
      }
      model.osStartDate = createOsFrom;
      model.osEndDate = createOsTo;
      model.osServiceMonth = createServiceMonth;
      model.opalosisPesCode = createPes.trim() || model.opalosisPesCode || '';
      model.opalosisIssue = {
        documentKind: createDocumentKind,
        workGroup: createWorkGroup,
        businessLine: createBusinessLine,
        opaloCompany: createCompany,
        positionLabel: OPALOSIS_POSITION,
        clientApplicant: 'first',
        makerDni: createDni.trim(),
      };
      if (historical) {
        model.historical = true;
        model.historicalOsNumber = createHistoricalOs.trim();
        model.billingKind = 'projection';
      }
      if (!createHistorical && orderReady && model.opalosisPesCode && model.opalosisIssue) {
        await saveUnitOpalosisSetup(unit.id, { pesCode: model.opalosisPesCode, issue: model.opalosisIssue }, actor);
      }
      if (createDni.trim() && createDni.trim() !== (currentUser.dni || '')) {
        try {
          await usersService.update(currentUser.id, {
            name: currentUser.name,
            email: currentUser.email,
            role: currentUser.role,
            avatar: currentUser.avatar,
            dni: createDni.trim(),
            canDeleteAttendanceIncidents: currentUser.canDeleteAttendanceIncidents,
          });
        } catch {
          // El DNI queda en la liquidación aunque la columna del usuario aún no exista.
        }
      }
      setEditor({
        unitId: unit.id,
        clientName: unit.clientName,
        unitName: unit.name,
        periodMonth: createPeriod,
        status: 'draft',
        model,
        baseline: cloneModel(model),
        audit: [],
      });
      setAppliedAttendanceKey(attendanceWindowKey(createPeriod, model.attendanceFrom, model.attendanceTo));
      setShowCreate(false);
      setTab('labor');
      const base = archiveChoices.find((item) => item.id === createBaseId);
      const baseNote =
        kind === 'real' && base && !quote
          ? ` Las tasas y las condiciones salieron de la liquidación de ${formatPeriodLabel(base.periodMonth)}${
              copyPrevious ? ', igual que los costos operativos y administrativos' : ''
            }.`
          : '';
      const seats = model.workers.reduce((sum, worker) => sum + (worker.included ? Math.max(0, Number(worker.factor) || 0) : 0), 0);
      setBanner(
        historical && quote
          ? `Histórica armada con ${quote.code}: ${model.workers.length} puestos y ${seats} vacantes. No se trajeron trabajadores, tareo ni novedades. Puede subir o bajar la cantidad de cada puesto. No se enviará a OpaloSis.`
          : kind === 'projection' && quote
            ? `Proyección armada con ${quote.code}: ${model.workers.length} puestos y ${seats} vacantes. No se trajeron trabajadores ni novedades de la unidad.`
            : quote
              ? `Borrador real armado con el personal del corte. Los parámetros y los costos salieron de ${quote.code}. El puesto de la propuesta queda elegido cuando el cargo o el turno coinciden: de ahí salen el sueldo, la asignación, la condición y el bono. Las horas extra y el bono nocturno siguen el tareo, y un día en otro turno usa las horas de ese turno.${baseNote}`
              : `Borrador real armado con el personal del corte. Cada ficha aporta sueldo, asignación familiar, condición de trabajo, bono, jornada y turno. Si un día del tareo está en otro turno, ese día suma las horas extra y el bono nocturno de ese turno. Las faltas se tomaron del ${formatAttendanceRange(model.attendanceFrom, model.attendanceTo)}.${baseNote}`
      );
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo preparar la facturación.');
    } finally {
      setBusy(null);
    }
  };

  const patchModel = (patch: Partial<ClientBillingModel>) => {
    setEditor((current) => (current ? { ...current, model: { ...current.model, ...patch } } : current));
  };

  const patchWorker = (id: string, patch: Partial<BillingWorkerInput>) => {
    setEditor((current) => {
      if (!current) return current;
      return {
        ...current,
        model: {
          ...current.model,
          workers: current.model.workers.map((worker) => (worker.id === id ? { ...worker, ...patch } : worker)),
        },
      };
    });
  };

  const patchRates = (patch: Partial<BillingRates>) => {
    setEditor((current) =>
      current ? { ...current, model: { ...current.model, rates: { ...current.model.rates, ...patch } } } : current
    );
  };

  const assignQuotePosition = (workerId: string, positionId: string) => {
    setEditor((current) => {
      if (!current) return current;
      const catalog = current.model.sourceQuotePositions?.length
        ? current.model.sourceQuotePositions
        : quoteCatalogForBilling(current.model, quotes, current.status);
      const position = catalog.find((item) => item.id === positionId);
      return {
        ...current,
        model: {
          ...current.model,
          sourceQuotePositions: current.model.sourceQuotePositions?.length ? current.model.sourceQuotePositions : catalog,
          workers: current.model.workers.map((worker) => {
            if (worker.id !== workerId) return worker;
            return position
              ? assignWorkerQuotePosition(worker, position, { keepCutHours: worker.origin === 'unit' })
              : clearWorkerQuotePosition(worker);
          }),
        },
      };
    });
  };

  const useQuote = (quoteId: string) => {
    if (!editor || locked || !quoteId) return;
    const quote = quotes.find((item) => item.id === quoteId);
    if (!quote) return;
    const projection = usesQuoteSeats(editor.model);
    const confirmed = window.confirm(
      projection
        ? `Se reemplazan los puestos, los parámetros, los costos operativos, los administrativos y la utilidad con los de ${quote.code}. Esta liquidación no usa el personal, el tareo ni las novedades de la unidad.`
        : `Se copian los parámetros, los costos operativos, los administrativos y la utilidad de ${quote.code}. Los trabajadores del corte se mantienen, y hay que asignarle a cada uno un puesto de la propuesta.`
    );
    if (!confirmed) return;
    const next = applyQuoteCommercials(editor.model, quote, { keepWorkers: !projection });
    if (isHistoricalBilling(editor.model)) {
      next.historical = true;
      next.historicalOsNumber = editor.model.historicalOsNumber;
      next.billingKind = 'projection';
    }
    setEditor({ ...editor, model: next });
    setBanner(
      projection
        ? `La liquidación tomó los puestos y los costos de ${quote.code}. Puede subir o bajar la cantidad de cada puesto. Guarde para conservarlos.`
        : `La liquidación real tomó los parámetros y los costos de ${quote.code}. Asigne el puesto de la propuesta a cada trabajador. Guarde para conservarlos.`
    );
  };

  const syncAttendance = async (current: EditorState, force = false): Promise<EditorState> => {
    const range = resolveAttendanceWindow(current.periodMonth, current.model.attendanceFrom, current.model.attendanceTo);
    const windowError = attendanceWindowError(range.from, range.to);
    if (windowError) throw new Error(windowError);
    const key = `${range.from}|${range.to}`;
    if (!force && key === appliedAttendanceKey) return current;
    const model = await refreshWorkersFromUnit(current.unitId, current.periodMonth, {
      ...current.model,
      attendanceFrom: range.from,
      attendanceTo: range.to,
    });
    setAppliedAttendanceKey(key);
    return { ...current, model };
  };

  const saveEssaludFixed = async () => {
    if (!editor?.id || !canEdit || editor.status === 'void' || editor.status === 'archived') return;
    const amount = Number(editor.model.rates.essaludFixedAmount);
    if (amount === 0 && !window.confirm('El monto fijo es S/ 0.00. EsSalud quedará en cero en esta liquidación. ¿Continuar?')) {
      return;
    }
    const already =
      editor.baseline.rates.essaludMode === 'fixed' &&
      Math.abs((editor.baseline.rates.essaludFixedAmount || 0) - amount) < 0.001 &&
      pendingChanges.length === 0;
    if (already) {
      setBanner('Esta liquidación ya está guardada con ese monto fijo de EsSalud.');
      return;
    }
    if (discountNeedsReason(editor.model.discount)) {
      setBanner('El descuento necesita una justificación. Sin ese texto no se guarda.');
      return;
    }
    setBusy('Guardando EsSalud');
    setBanner(null);
    try {
      const next = cloneModel(editor.model);
      next.rates = { ...next.rates, essaludMode: 'fixed', essaludFixedAmount: amount };
      const changes = diffBillingModels(editor.baseline, next);
      const saved = await saveClientBilling({
        id: editor.id,
        unit: { id: editor.unitId, name: editor.unitName, clientName: editor.clientName },
        periodMonth: editor.periodMonth,
        model: next,
        actor,
        changes,
      });
      const audit = await getBillingAudit(saved.id);
      setEditor({
        ...editor,
        code: saved.code || editor.code,
        status: saved.status,
        model: cloneModel(saved.model),
        baseline: cloneModel(saved.model),
        audit,
        updatedByName: saved.updatedByName,
      });
      setBanner(`EsSalud quedó en monto fijo de ${pen(amount)} por trabajador. El total sin IGV es ${pen(saved.grandTotal)}.`);
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo guardar EsSalud.');
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!editor || locked) return;
    if (discountNeedsReason(editor.model.discount)) {
      setBanner('El descuento necesita una justificación. Sin ese texto no se guarda.');
      return;
    }
    setBusy('Guardando');
    setBanner(null);
    try {
      const current = await syncAttendance(editor);
      const changes = current.id ? diffBillingModels(current.baseline, current.model) : describeCreation(current.model);
      const saved = await saveClientBilling({
        id: current.id,
        unit: { id: current.unitId, name: current.unitName, clientName: current.clientName },
        periodMonth: current.periodMonth,
        model: current.model,
        actor,
        changes,
      });
      const audit = await getBillingAudit(saved.id);
      setEditor({
        ...current,
        id: saved.id,
        code: saved.code,
        status: saved.status,
        model: cloneModel(saved.model),
        baseline: cloneModel(saved.model),
        audit,
        createdByName: saved.createdByName,
        updatedByName: saved.updatedByName,
      });
      setBanner(changes.length || !current.id ? 'Liquidación guardada. Los ajustes quedaron en la trazabilidad.' : 'No había cambios nuevos.');
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo guardar.');
    } finally {
      setBusy(null);
    }
  };

  const discardRecord = async (record: ClientBillingRecord) => {
    const orderNumber = billingOsNumber(record.model);
    const memberIds = groupMemberIds(record.model);
    const grouped = memberIds.length > 1;
    const orderNote = orderNumber ? ` La orden ${orderNumber} sigue en OpaloSis; ahí se anula a mano.` : '';
    const confirmed = window.confirm(
      grouped
        ? `¿Enviar a la papelera las ${memberIds.length} liquidaciones de esta emisión?${orderNote}`
        : `¿Enviar a la papelera la facturación de ${record.unitName} (${formatPeriodLabel(record.periodMonth)})? Las demás del mismo mes no se tocan.${orderNote}`
    );
    if (!confirmed) return;
    setBusy('Enviando a la papelera');
    setBanner(null);
    try {
      if (grouped) {
        await voidGroupedBillings(memberIds, actor, `Anuló el grupo de la orden ${orderNumber || 'sin número'}. La orden sigue en OpaloSis.`);
      } else {
        await setBillingStatus(record.id, 'void', actor, 'El superadministrador envió la facturación a la papelera.');
      }
      if (editor?.id && (editor.id === record.id || memberIds.includes(editor.id))) {
        setEditor(null);
        setEditorCompare(false);
      }
      setBanner(grouped ? 'El grupo quedó en la papelera.' : 'Quedó en la papelera. El filtro Papelera la muestra: desde ahí se restaura o se elimina del sistema.');
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo enviar a la papelera.');
    } finally {
      setBusy(null);
    }
  };

  const restoreRecord = async (record: ClientBillingRecord) => {
    const memberIds = groupMemberIds(record.model);
    const grouped = memberIds.length > 1;
    setBusy('Restaurando');
    setBanner(null);
    try {
      if (grouped) {
        await restoreGroupedBillings(memberIds, actor);
      } else {
        const status: BillingStatus = record.issuedAt ? 'issued' : record.archivedAt ? 'archived' : 'draft';
        await setBillingStatus(record.id, status, actor, 'El superadministrador restauró la facturación desde la papelera.', {
          keepIssued: status === 'issued',
          keepArchived: status === 'archived',
        });
      }
      setFilterStatus('');
      setBanner(
        grouped
          ? 'Las liquidaciones de la emisión volvieron a la lista.'
          : `La facturación de ${record.unitName} (${formatPeriodLabel(record.periodMonth)}) volvió a la lista.`
      );
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo restaurar.');
    } finally {
      setBusy(null);
    }
  };

  const deleteRecord = async (record: ClientBillingRecord) => {
    const confirmed = window.confirm(
      `¿Eliminar del sistema la facturación de ${record.unitName} (${formatPeriodLabel(record.periodMonth)})? No se puede recuperar.`
    );
    if (!confirmed) return;
    setBusy('Eliminando');
    setBanner(null);
    try {
      await deleteClientBilling(record.id);
      if (editor?.id === record.id) {
        setEditor(null);
        setEditorCompare(false);
      }
      setBanner('La facturación se eliminó del sistema.');
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo eliminar.');
    } finally {
      setBusy(null);
    }
  };

  const changeStatus = async (status: BillingStatus, source?: EditorState): Promise<boolean> => {
    const origin = source || editor;
    if (!origin) return false;
    if ((status === 'issued' || status === 'archived') && discountNeedsReason(origin.model.discount)) {
      setBanner(
        status === 'archived'
          ? 'El descuento necesita una justificación. Sin ese texto no se cierra.'
          : 'El descuento necesita una justificación. Sin ese texto no se emite.'
      );
      return false;
    }
    if (status === 'issued' || status === 'archived') {
      const pending = workersMissingQuotePosition(origin.model, quoteCatalogForBilling(origin.model, quotes, origin.status));
      if (pending.length) {
        const names = pending
          .slice(0, 3)
          .map((worker) => worker.name || 'Sin nombre')
          .join(', ');
        setBanner(
          `Asigne un puesto de la propuesta a cada trabajador incluido. Faltan ${pending.length}: ${names}${pending.length > 3 ? '…' : ''}.`
        );
        return false;
      }
    }
    if (status !== 'issued' && status !== 'archived' && !origin.id) {
      setBanner('Guarde la liquidación antes de anularla.');
      return false;
    }
    if (status === 'issued' && isHistoricalBilling(origin.model)) {
      setBanner('Esta liquidación es histórica. Queda en el histórico para corridas entre cálculos y no se procesa en OpaloSis.');
      return false;
    }
    const kind = origin.model.opalosisIssue?.documentKind;
    const summaries: Record<BillingStatus, string> = {
      issued: kind
        ? `Emitió la facturación como ${OPALOSIS_DOCUMENT_LABELS[kind]}. Los datos de la orden quedaron en la liquidación.`
        : 'Emitió la facturación. A partir de aquí solo se modifica reabriendo el borrador.',
      archived: isHistoricalBilling(origin.model)
        ? 'Guardó la liquidación histórica. No se creó una orden en OpaloSis. Queda disponible para corridas entre cálculos y como base de liquidaciones nuevas.'
        : 'Cerró la liquidación sin emitir OS. Queda para corridas entre cálculos y como base de liquidaciones nuevas.',
      draft: 'Reabrió la facturación para corregirla.',
      void: 'Anuló la facturación de este mes.',
    };
    setBusy(
      status === 'issued'
        ? 'Emitiendo'
        : status === 'archived'
          ? isHistoricalBilling(origin.model)
            ? 'Guardando en histórico'
            : 'Cerrando'
          : status === 'void'
            ? 'Anulando'
            : 'Reabriendo'
    );
    setBanner(null);
    try {
      let nextEditor = origin;
      if (status === 'issued') nextEditor = await syncAttendance(origin);
      let billingId = nextEditor.id;
      if ((status === 'issued' || status === 'archived') && (!billingId || diffBillingModels(nextEditor.baseline, nextEditor.model).length)) {
        const savedDraft = await saveClientBilling({
          id: nextEditor.id,
          unit: { id: nextEditor.unitId, name: nextEditor.unitName, clientName: nextEditor.clientName },
          periodMonth: nextEditor.periodMonth,
          model: nextEditor.model,
          actor,
          changes: nextEditor.id ? diffBillingModels(nextEditor.baseline, nextEditor.model) : describeCreation(nextEditor.model),
        });
        billingId = savedDraft.id;
        nextEditor = {
          ...nextEditor,
          id: savedDraft.id,
          code: savedDraft.code,
          model: cloneModel(savedDraft.model),
          baseline: cloneModel(savedDraft.model),
          createdByName: savedDraft.createdByName,
          updatedByName: savedDraft.updatedByName,
        };
      }
      if (!billingId) return false;
      const saved = await setBillingStatus(billingId, status, actor, summaries[status]);
      const audit = await getBillingAudit(saved.id);
      setEditor({
        ...nextEditor,
        id: saved.id,
        code: saved.code || nextEditor.code,
        status: saved.status,
        issuedAt: saved.issuedAt,
        issuedByName: saved.issuedByName,
        archivedAt: saved.archivedAt,
        archivedByName: saved.archivedByName,
        updatedByName: saved.updatedByName,
        audit,
        baseline: cloneModel(nextEditor.model),
      });
      setBanner(summaries[status]);
      await loadList();
      return true;
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo actualizar el estado.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const confirmIssue = async (input: {
    osStartDate: string;
    osEndDate: string;
    serviceMonth: string;
    pesCode: string;
    issue: OpalosisIssueSettings;
  }) => {
    if (!editor) return;
    if (isHistoricalBilling(editor.model)) {
      setBanner('Esta liquidación es histórica. Queda en el histórico para corridas entre cálculos y no se procesa en OpaloSis.');
      return;
    }
    if (discountNeedsReason(editor.model.discount)) {
      setBanner('El descuento necesita una justificación. Sin ese texto no se emite.');
      return;
    }
    const next: EditorState = {
      ...editor,
      model: {
        ...editor.model,
        osStartDate: input.osStartDate,
        osEndDate: input.osEndDate,
        osServiceMonth: input.serviceMonth,
        opalosisPesCode: input.pesCode.trim(),
        opalosisIssue: input.issue,
      },
    };
    let dniNote = '';
    try {
      await usersService.update(currentUser.id, {
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
        avatar: currentUser.avatar,
        dni: input.issue.makerDni,
        canDeleteAttendanceIncidents: currentUser.canDeleteAttendanceIncidents,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('columna de DNI')) {
        dniNote = ' El DNI quedó en esta liquidación. Para guardarlo en el usuario, ejecute migrations/MIGRATION_USERS_DNI.sql.';
      }
    }
    if (next.model.opalosisPesCode && next.model.opalosisIssue) {
      try {
        const preset = next.model.opalosisIssue.documentKind === 'credit'
          ? { ...next.model.opalosisIssue, documentKind: 'invoice' as const }
          : next.model.opalosisIssue;
        await saveUnitOpalosisSetup(
          editor.unitId,
          { pesCode: next.model.opalosisPesCode, issue: preset },
          actor
        );
      } catch {
        dniNote += ' No se pudo guardar la orden en la unidad; quedó en esta liquidación.';
      }
    }
    setBusy('Enviando la orden a OpaloSis');
    setBanner(null);
    try {
      const prepared = await syncAttendance(next);
      const savedDraft = await saveClientBilling({
        id: prepared.id,
        unit: { id: prepared.unitId, name: prepared.unitName, clientName: prepared.clientName },
        periodMonth: prepared.periodMonth,
        model: prepared.model,
        actor,
        changes: prepared.id ? diffBillingModels(prepared.baseline, prepared.model) : describeCreation(prepared.model),
      });
      setEditor({
        ...prepared,
        id: savedDraft.id,
        code: savedDraft.code,
        status: savedDraft.status,
        model: cloneModel(savedDraft.model),
        baseline: cloneModel(savedDraft.model),
        createdByName: savedDraft.createdByName,
        updatedByName: savedDraft.updatedByName,
      });
      const total = computeBilling(savedDraft.model).grandTotal;
      const signed = prepared.model.opalosisIssue?.documentKind === 'credit' ? -Math.abs(total) : Math.abs(total);
      setBusy('Armando el PDF de la liquidación');
      const documentoPdf = await liquidationPdfBase64([
        {
          clientName: prepared.clientName,
          unitName: prepared.unitName,
          periodMonth: prepared.periodMonth,
          code: savedDraft.code,
          model: savedDraft.model,
        },
      ]);
      setBusy('Enviando la orden a OpaloSis');
      const registration = await registerBillingServiceOrder({
        billingId: savedDraft.id,
        pesCode: prepared.model.opalosisPesCode || '',
        osStartDate: prepared.model.osStartDate || '',
        osEndDate: prepared.model.osEndDate || '',
        serviceMonth: prepared.model.osServiceMonth || '',
        documentoMaker: prepared.model.opalosisIssue?.makerDni || '',
        documentKind: prepared.model.opalosisIssue?.documentKind || 'invoice',
        workGroup: prepared.model.opalosisIssue?.workGroup || '',
        businessLine: prepared.model.opalosisIssue?.businessLine || '',
        opaloCompany: prepared.model.opalosisIssue?.opaloCompany || '',
        positionLabel: OPALOSIS_POSITION,
        signedTotal: signed,
        unitName: prepared.unitName,
        periodMonth: prepared.periodMonth,
        documentoPdf,
      });
      const withOrder: EditorState = {
        ...prepared,
        id: savedDraft.id,
        code: savedDraft.code,
        model: { ...cloneModel(savedDraft.model), opalosisRegistration: registration },
        baseline: cloneModel(savedDraft.model),
        createdByName: savedDraft.createdByName,
        updatedByName: savedDraft.updatedByName,
      };
      const issued = await changeStatus('issued', withOrder);
      if (issued) {
        setBanner((current) => `${current || ''} Se creó la orden ${registration.numeroOrdenServicio}.${pdfAttachSentence(registration)}${dniNote}`);
      }
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'OpaloSis no registró la orden. La liquidación sigue en borrador.');
      setBusy(null);
    }
  };

  const readIssueSetup = () => {
    if (!editor) return null;
    const issue = editor.model.opalosisIssue;
    const setup = {
      osStartDate: editor.model.osStartDate || '',
      osEndDate: editor.model.osEndDate || '',
      serviceMonth: editor.model.osServiceMonth || '',
      pesCode: editor.model.opalosisPesCode || '',
      workGroup: issue?.workGroup || '',
      businessLine: issue?.businessLine || '',
      opaloCompany: issue?.opaloCompany || '',
      makerDni: (issue?.makerDni || currentUser.dni || '').trim(),
    };
    const error = osSetupError(setup);
    if (error) {
      setBanner(error);
      return null;
    }
    return setup;
  };

  const issueOs = (kind: 'invoice' | 'credit' = 'invoice') => {
    if (!editor) return;
    if (isHistoricalBilling(editor.model)) {
      setBanner('Esta liquidación es histórica. Queda en el histórico para corridas entre cálculos y no se procesa en OpaloSis.');
      return;
    }
    if (kind === 'credit' && !editor.model.creditNoteSourceId) {
      void issueCreditNote();
      return;
    }
    const setup = readIssueSetup();
    if (!setup) return;
    void confirmIssue({
      osStartDate: setup.osStartDate,
      osEndDate: setup.osEndDate,
      serviceMonth: setup.serviceMonth,
      pesCode: setup.pesCode,
      issue: {
        documentKind: kind,
        workGroup: setup.workGroup,
        businessLine: setup.businessLine,
        opaloCompany: setup.opaloCompany,
        positionLabel: OPALOSIS_POSITION,
        clientApplicant: 'first',
        makerDni: setup.makerDni,
      },
    });
  };

  const issueGrouped = async () => {
    const selected = groupIds
      .map((id) => records.find((record) => record.id === id))
      .filter((record): record is ClientBillingRecord => !!record && canGroupBilling(record));
    if (selected.length < 2) {
      setBanner('Marque al menos dos liquidaciones en borrador del mismo cliente.');
      return;
    }
    if (editor && selected.some((record) => record.id === editor.id) && pendingChanges.length > 0) {
      setBanner('Guarde los cambios de la liquidación abierta antes de agrupar.');
      return;
    }
    const clients = new Set(selected.map((record) => record.clientName.trim().toLocaleLowerCase('es')));
    if (clients.size > 1) {
      setBanner('Las liquidaciones de una misma orden tienen que ser del mismo cliente.');
      return;
    }
    const anchor = selected.find((record) => record.id === groupAnchorId) || selected[0];
    const setup = anchorIssueSetup(anchor, currentUser.dni || '');
    const setupError = osSetupError(setup);
    if (setupError) {
      setBanner(`${anchor.unitName} es la que consolida y le falta un dato: ${setupError}`);
      return;
    }

    setBusy('Preparando la orden agrupada');
    setBanner(null);
    try {
      const fresh = await Promise.all(selected.map((record) => getClientBilling(record.id)));
      const anchorFresh = fresh.find((record) => record.id === anchor.id) || fresh[0];
      const ordered = [anchorFresh, ...fresh.filter((record) => record.id !== anchorFresh.id)];
      for (const record of ordered) {
        if (!canGroupBilling(record)) {
          throw new Error(`${record.unitName} ya no está en borrador. Actualice la lista y vuelva a marcar.`);
        }
        if (record.clientName.trim().toLocaleLowerCase('es') !== anchorFresh.clientName.trim().toLocaleLowerCase('es')) {
          throw new Error('Las liquidaciones de una misma orden tienen que ser del mismo cliente.');
        }
        if (discountNeedsReason(record.model.discount)) {
          throw new Error(`El descuento de ${record.unitName} necesita una justificación.`);
        }
        const pendingWorkers = workersMissingQuotePosition(record.model, quoteCatalogForBilling(record.model, quotes, record.status));
        if (pendingWorkers.length) {
          const names = pendingWorkers.slice(0, 3).map((worker) => worker.name || 'Sin nombre').join(', ');
          throw new Error(`En ${record.unitName} falta el puesto de la propuesta de ${pendingWorkers.length}: ${names}.`);
        }
      }
      const amounts = new Map<string, number>();
      for (const record of ordered) {
        let total = 0;
        try {
          total = round2(computeBilling(record.model).grandTotal);
        } catch (error) {
          throw new Error(error instanceof Error ? `${record.unitName}: ${error.message}` : `No se pudo calcular ${record.unitName}.`);
        }
        if (!Number.isFinite(total) || total <= 0) {
          throw new Error(`${record.unitName} no tiene un total mayor que cero. No entra como línea de la orden.`);
        }
        amounts.set(record.id, total);
      }
      const sum = round2([...amounts.values()].reduce((acc, value) => acc + value, 0));
      const anchorTitle = anchorFresh.title || anchorFresh.model.title || anchorFresh.unitName;
      const confirmed = window.confirm(
        `Se creará una orden con ${ordered.length} líneas, consolidada desde ${anchorFresh.unitName} · ${anchorTitle}. El total de la orden es ${pen(sum)}. ¿Emitir?`
      );
      if (!confirmed) return;

      const group = {
        groupId: newBillingId(),
        anchorBillingId: anchorFresh.id,
        anchorTitle,
        anchorUnitName: anchorFresh.unitName,
        members: ordered.map((record) => ({
          billingId: record.id,
          title: record.title || record.model.title || record.unitName,
          unitName: record.unitName,
          clientName: record.clientName,
          periodMonth: record.periodMonth,
          amount: amounts.get(record.id) || 0,
        })),
      };
      const lines = ordered.map((record) => ({
        label: billingOsLineLabel({
          unitName: record.unitName,
          title: record.title || record.model.title || record.unitName,
          periodMonth: record.periodMonth,
        }),
        amount: amounts.get(record.id) || 0,
      }));
      const observation = `Consolidada desde ${anchorFresh.unitName} · ${anchorTitle}. ${lines.map((line) => line.label).join('; ')}`.slice(0, 500);
      setBusy('Armando el PDF de la liquidación');
      const documentoPdf = await liquidationPdfBase64(
        ordered.map((record) => ({
          clientName: record.clientName,
          unitName: record.unitName,
          periodMonth: record.periodMonth,
          code: record.code,
          model: record.model,
        }))
      );
      setBusy('Enviando la orden a OpaloSis');
      const registration = await registerBillingServiceOrder({
        billingId: anchorFresh.id,
        pesCode: setup.pesCode,
        osStartDate: setup.osStartDate,
        osEndDate: setup.osEndDate,
        serviceMonth: setup.serviceMonth,
        documentoMaker: setup.makerDni,
        documentKind: 'invoice',
        workGroup: setup.workGroup,
        businessLine: setup.businessLine,
        opaloCompany: setup.opaloCompany,
        positionLabel: OPALOSIS_POSITION,
        signedTotal: sum,
        unitName: anchorFresh.unitName,
        periodMonth: anchorFresh.periodMonth,
        lines,
        observation,
        documentoPdf,
      });
      const failures = await persistGroupedIssue({
        actor,
        entries: ordered.map((record) => {
          const model = cloneModel(record.model);
          model.osGroup = group;
          model.opalosisRegistration = {
            ...registration,
            signedAmount: amounts.get(record.id) || registration.signedAmount,
          };
          const summary = record.id === anchorFresh.id
            ? `Emitió la orden ${registration.numeroOrdenServicio} consolidando ${ordered.length} liquidaciones. Esta es la que consolidó.`
            : `Quedó unida en la orden ${registration.numeroOrdenServicio}, consolidada desde ${anchorFresh.unitName} · ${anchorTitle}.`;
          return {
            id: record.id,
            unit: { id: record.unitId, name: record.unitName, clientName: record.clientName },
            periodMonth: record.periodMonth,
            model,
            summary,
          };
        }),
      });
      if (failures.length) {
        throw new Error(
          `OpaloSis creó la orden ${registration.numeroOrdenServicio}, pero no quedaron marcadas todas las liquidaciones. ${failures.join(' ')} No vuelva a emitir: una segunda emisión crearía otra orden.`
        );
      }
      if (editor && selected.some((record) => record.id === editor.id)) {
        setEditor(null);
        setEditorCompare(false);
      }
      setGroupIds([]);
      setShowGroup(false);
      setBanner(`Se creó la orden ${registration.numeroOrdenServicio} con ${ordered.length} líneas. Cada liquidación quedó marcada. La que consolidó es ${anchorFresh.unitName}.${pdfAttachSentence(registration)}`);
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo emitir la orden agrupada.');
    } finally {
      setBusy(null);
    }
  };

  const startGroupFromEditor = () => {
    if (!editor?.id) {
      setBanner('Guarde la liquidación antes de agruparla.');
      return;
    }
    if (isHistoricalBilling(editor.model)) {
      setBanner('Una liquidación histórica no se agrupa ni se emite en OpaloSis.');
      return;
    }
    if (pendingChanges.length > 0) {
      setBanner('Guarde los cambios antes de agruparla.');
      return;
    }
    if (editor.status !== 'draft' || !isGroupableInvoiceModel(editor.model)) {
      setBanner('Solo un borrador de factura se puede agrupar.');
      return;
    }
    const id = editor.id;
    setGroupIds((current) => (current.includes(id) ? current : [id, ...current]));
    setGroupAnchorId(id);
    setShowGroup(true);
    setEditor(null);
    setEditorCompare(false);
    setBanner('Marque las otras liquidaciones en borrador del mismo cliente. La orden usará el PES y los datos de la que consolida.');
  };

  const reopenEditor = () => {
    if (!editor?.id) return;
    const ids = groupMemberIds(editor.model);
    if (ids.length > 1) {
      const order = editor.model.opalosisRegistration?.numeroOrdenServicio;
      const confirmed = window.confirm(
        `Esta liquidación se emitió con otras ${ids.length - 1} en una sola orden${order ? ` (${order})` : ''}. Reabrir deja todo el grupo en borrador y quita la marca. La orden sigue en OpaloSis; ahí se anula a mano. ¿Reabrir el grupo?`
      );
      if (!confirmed) return;
      const billingId = editor.id;
      void (async () => {
        setBusy('Reabriendo');
        setBanner(null);
        try {
          await releaseGroupedBillings(ids, actor, `Reabrió el grupo de la orden ${order || 'sin número'}. La orden sigue en OpaloSis.`);
          const fresh = await getClientBilling(billingId);
          await loadList();
          await openRecord(fresh);
          setBanner('El grupo volvió a borrador. Cada liquidación se puede emitir sola o volver a agrupar.');
        } catch (error) {
          setBanner(error instanceof Error ? error.message : 'No se pudo reabrir el grupo.');
          setBusy(null);
        }
      })();
      return;
    }
    void changeStatus('draft');
  };

  const voidEditor = () => {
    if (!editor?.id) return;
    const ids = groupMemberIds(editor.model);
    if (ids.length > 1) {
      const order = editor.model.opalosisRegistration?.numeroOrdenServicio;
      const confirmed = window.confirm(
        `Se enviará a la papelera todo el grupo (${ids.length} liquidaciones)${order ? ` de la orden ${order}` : ''}. La orden sigue en OpaloSis; ahí se anula a mano. ¿Continuar?`
      );
      if (!confirmed) return;
      void (async () => {
        setBusy('Anulando');
        setBanner(null);
        try {
          await voidGroupedBillings(ids, actor, `Anuló el grupo de la orden ${order || 'sin número'}. La orden sigue en OpaloSis.`);
          setEditor(null);
          setEditorCompare(false);
          setBanner('El grupo quedó en la papelera.');
          await loadList();
        } catch (error) {
          setBanner(error instanceof Error ? error.message : 'No se pudo anular el grupo.');
        } finally {
          setBusy(null);
        }
      })();
      return;
    }
    if (window.confirm('¿Anular esta facturación? Quedará en la papelera. Las demás del mismo mes no se tocan.')) {
      void changeStatus('void');
    }
  };

  const issueCreditNote = async () => {
    if (!editor || editor.model.creditNoteSourceId) return;
    if (isHistoricalBilling(editor.model)) {
      setBanner('Esta liquidación es histórica. Queda en el histórico para corridas entre cálculos y no se procesa en OpaloSis.');
      return;
    }
    const setup = readIssueSetup();
    if (!setup) return;
    if (discountNeedsReason(editor.model.discount)) {
      setBanner('El descuento necesita una justificación. Sin ese texto no se emite la nota de crédito.');
      return;
    }
    const pending = workersMissingQuotePosition(editor.model, quoteCatalogForBilling(editor.model, quotes, editor.status));
    if (pending.length) {
      const names = pending.slice(0, 3).map((worker) => worker.name || 'Sin nombre').join(', ');
      setBanner(`Asigne un puesto de la propuesta a cada trabajador incluido. Faltan ${pending.length}: ${names}${pending.length > 3 ? '…' : ''}.`);
      return;
    }
    const already = editor.model.issuedCreditNotes || [];
    const confirmed = window.confirm(
      already.length
        ? `Ya se emitió ${already.length === 1 ? 'una nota de crédito' : `${already.length} notas de crédito`} desde esta liquidación. Se creará otra, independiente, con el total en negativo. Esta liquidación sigue abierta para la factura de corrección. ¿Emitir otra nota de crédito?`
        : 'Se creará una liquidación independiente como nota de crédito. En OpsFlow el subtotal, el IGV y el total quedan en negativo. OpaloSis la registra como nota de crédito; el precio y la cantidad se envían en positivo. Esta liquidación no se cierra. ¿Emitir la nota de crédito?'
    );
    if (!confirmed) return;

    const invoiceIssue: OpalosisIssueSettings = {
      documentKind: 'invoice',
      workGroup: setup.workGroup,
      businessLine: setup.businessLine,
      opaloCompany: setup.opaloCompany,
      positionLabel: OPALOSIS_POSITION,
      clientApplicant: 'first',
      makerDni: setup.makerDni,
    };
    const sourceModel: ClientBillingModel = {
      ...editor.model,
      osStartDate: setup.osStartDate,
      osEndDate: setup.osEndDate,
      osServiceMonth: setup.serviceMonth,
      opalosisPesCode: setup.pesCode.trim(),
      opalosisIssue: invoiceIssue,
    };
    let creditId = '';
    let registered = false;
    let keptSource: ClientBillingRecord | null = null;
    let orderNumber = '';
    setBusy('Creando la nota de crédito');
    setBanner(null);
    try {
      try {
        await usersService.update(currentUser.id, {
          name: currentUser.name,
          email: currentUser.email,
          role: currentUser.role,
          avatar: currentUser.avatar,
          dni: setup.makerDni,
          canDeleteAttendanceIncidents: currentUser.canDeleteAttendanceIncidents,
        });
      } catch {
        // El DNI queda en la nota de crédito aunque la columna del usuario aún no exista.
      }
      try {
        await saveUnitOpalosisSetup(editor.unitId, { pesCode: setup.pesCode.trim(), issue: invoiceIssue }, actor);
      } catch {
        // La unidad conserva el PES anterior. La nota igual puede emitirse.
      }
      const prepared = await syncAttendance({ ...editor, model: sourceModel });
      const unit = { id: prepared.unitId, name: prepared.unitName, clientName: prepared.clientName };
      const savedSource = await saveClientBilling({
        id: prepared.id,
        unit,
        periodMonth: prepared.periodMonth,
        model: prepared.model,
        actor,
        changes: prepared.id ? diffBillingModels(prepared.baseline, prepared.model) : describeCreation(prepared.model),
      });
      keptSource = savedSource;
      const creditModel = cloneModel(savedSource.model);
      const baseTitle = (creditModel.title || '').trim();
      creditModel.title = /^nota de crédito/i.test(baseTitle) ? baseTitle : `Nota de crédito · ${baseTitle || prepared.unitName}`;
      creditModel.opalosisIssue = { ...invoiceIssue, documentKind: 'credit' };
      creditModel.opalosisRegistration = undefined;
      creditModel.osGroup = undefined;
      creditModel.issuedCreditNotes = undefined;
      creditModel.creditNoteSourceId = savedSource.id;
      creditModel.comment = [creditModel.comment?.trim(), 'Nota de crédito generada desde la liquidación abierta.'].filter(Boolean).join(' ');
      const savedCredit = await saveClientBilling({
        unit,
        periodMonth: prepared.periodMonth,
        model: creditModel,
        actor,
        changes: describeCreation(creditModel),
        audit: { action: 'created', summary: 'Creó esta liquidación como nota de crédito. El subtotal, el IGV y el total quedan en negativo.' },
      });
      creditId = savedCredit.id;
      const total = Math.abs(computeBilling(savedCredit.model).grandTotal);
      const signed = -total;
      setBusy('Armando el PDF de la liquidación');
      const documentoPdf = await liquidationPdfBase64([
        {
          clientName: prepared.clientName,
          unitName: prepared.unitName,
          periodMonth: prepared.periodMonth,
          code: savedCredit.code,
          model: savedCredit.model,
        },
      ]);
      setBusy('Enviando la nota de crédito a OpaloSis');
      const registration = await registerBillingServiceOrder({
        billingId: savedCredit.id,
        pesCode: creditModel.opalosisPesCode || '',
        osStartDate: creditModel.osStartDate || '',
        osEndDate: creditModel.osEndDate || '',
        serviceMonth: creditModel.osServiceMonth || '',
        documentoMaker: creditModel.opalosisIssue?.makerDni || '',
        documentKind: 'credit',
        workGroup: creditModel.opalosisIssue?.workGroup || '',
        businessLine: creditModel.opalosisIssue?.businessLine || '',
        opaloCompany: creditModel.opalosisIssue?.opaloCompany || '',
        positionLabel: OPALOSIS_POSITION,
        signedTotal: signed,
        unitName: prepared.unitName,
        periodMonth: prepared.periodMonth,
        documentoPdf,
      });
      registered = true;
      orderNumber = registration.numeroOrdenServicio;
      const issuedModel = { ...cloneModel(savedCredit.model), opalosisRegistration: registration };
      await saveClientBilling({
        id: savedCredit.id,
        unit,
        periodMonth: prepared.periodMonth,
        model: issuedModel,
        actor,
        changes: [],
        signedGrandTotal: signed,
      });
      await setBillingStatus(
        savedCredit.id,
        'issued',
        actor,
        `Cerró la nota de crédito por ${pen(signed)}. Orden ${registration.numeroOrdenServicio}.`
      );
      const link = {
        billingId: savedCredit.id,
        numeroOrdenServicio: registration.numeroOrdenServicio,
        signedAmount: signed,
        issuedAt: new Date().toISOString(),
        issuedByName: actor.name,
      };
      const linkedModel = {
        ...cloneModel(savedSource.model),
        opalosisIssue: invoiceIssue,
        issuedCreditNotes: [...(savedSource.model.issuedCreditNotes || []), link],
      };
      const savedAgain = await saveClientBilling({
        id: savedSource.id,
        unit,
        periodMonth: prepared.periodMonth,
        model: linkedModel,
        actor,
        changes: [{ label: 'Nota de crédito', before: 'Sin emitir', after: `${registration.numeroOrdenServicio} · ${pen(signed)}` }],
        signedGrandTotal: Math.abs(computeBilling(linkedModel).grandTotal),
        audit: {
          action: 'credit_note',
          summary: `Emitió la nota de crédito ${registration.numeroOrdenServicio}. Esta liquidación sigue abierta para la factura de corrección.`,
        },
      });
      const audit = await getBillingAudit(savedAgain.id);
      setEditor({
        ...prepared,
        id: savedAgain.id,
        status: 'draft',
        model: cloneModel(savedAgain.model),
        baseline: cloneModel(savedAgain.model),
        audit,
        createdByName: savedAgain.createdByName,
        updatedByName: savedAgain.updatedByName,
      });
      setBanner(
        `La nota de crédito ya se emitió: orden ${registration.numeroOrdenServicio}, total ${pen(signed)}. Quedó como liquidación independiente. Esta sigue abierta para la factura de corrección.${pdfAttachSentence(registration)}`
      );
      await loadList();
    } catch (error) {
      if (creditId && !registered) {
        try {
          await setBillingStatus(creditId, 'void', actor, 'La nota de crédito no llegó a OpaloSis y quedó anulada.');
        } catch {
          // Si no se puede anular, el borrador queda en la lista.
        }
      }
      if (keptSource && editor) {
        const audit = await getBillingAudit(keptSource.id).catch(() => editor.audit);
        setEditor({
          ...editor,
          id: keptSource.id,
          status: keptSource.status,
          model: cloneModel(keptSource.model),
          baseline: cloneModel(keptSource.model),
          audit,
          createdByName: keptSource.createdByName,
          updatedByName: keptSource.updatedByName,
        });
      }
      setBanner(
        registered
          ? `OpaloSis creó la orden ${orderNumber}, pero no se pudo dejar el aviso en esta liquidación. Revise esa nota de crédito en el listado antes de emitir otra.`
          : error instanceof Error
            ? error.message
            : 'No se emitió la nota de crédito. Esta liquidación sigue abierta.'
      );
      await loadList();
    } finally {
      setBusy(null);
    }
  };

  const issueGroupedCreditNote = async () => {
    if (!editor?.id || !editor.model.osGroup || editor.model.osGroup.members.length < 2) return;
    if (isHistoricalBilling(editor.model)) {
      setBanner('Esta liquidación es histórica. Queda en el histórico para corridas entre cálculos y no se procesa en OpaloSis.');
      return;
    }
    if (editor.model.creditNoteSourceId || editor.model.opalosisIssue?.documentKind === 'credit') return;
    const sourceGroup = editor.model.osGroup;
    const originalOrder = editor.model.opalosisRegistration?.numeroOrdenServicio || '';
    setBusy('Preparando la nota de crédito');
    setBanner(null);
    const createdIds: string[] = [];
    let registered = false;
    let orderNumber = '';
    try {
      const fresh = await Promise.all(sourceGroup.members.map((member) => getClientBilling(member.billingId)));
      const byId = new Map(fresh.map((record) => [record.id, record]));
      const ordered = sourceGroup.members.map((member) => {
        const record = byId.get(member.billingId);
        if (!record || record.status === 'void') {
          throw new Error(`No está disponible la liquidación ${member.unitName}. La nota de crédito no se emitió.`);
        }
        return { record, amount: Math.abs(member.amount) };
      });
      if (ordered.some((item) => item.amount <= 0)) {
        throw new Error('Alguna liquidación del grupo no tiene monto. La nota de crédito no se emitió.');
      }
      const anchor = ordered.find((item) => item.record.id === sourceGroup.anchorBillingId) || ordered[0];
      const setup = anchorIssueSetup(anchor.record, currentUser.dni || '');
      const setupError = osSetupError(setup);
      if (setupError) throw new Error(`${anchor.record.unitName} consolidó la orden y le falta un dato: ${setupError}`);
      const sum = round2(ordered.reduce((total, item) => total + item.amount, 0));
      const prior = ordered.reduce((total, item) => total + (item.record.model.issuedCreditNotes?.length || 0), 0);
      const confirmed = window.confirm(
        prior
          ? `Ya hay notas de crédito de este grupo. Se creará otra, con ${ordered.length} líneas, por ${pen(-sum)}. Las liquidaciones de la factura siguen cerradas. ¿Emitir?`
          : `Se creará una nota de crédito de la orden${originalOrder ? ` ${originalOrder}` : ''}, con ${ordered.length} líneas y total ${pen(-sum)}. La consolida ${anchor.record.unitName}. Las liquidaciones de la factura siguen cerradas. ¿Emitir?`
      );
      if (!confirmed) return;

      const creditRecords: Array<{ source: ClientBillingRecord; credit: ClientBillingRecord; amount: number }> = [];
      for (const item of ordered) {
        const creditModel = cloneModel(item.record.model);
        const baseTitle = (creditModel.title || '').trim();
        creditModel.title = /^nota de crédito/i.test(baseTitle) ? baseTitle : `Nota de crédito · ${baseTitle || item.record.unitName}`;
        creditModel.opalosisIssue = {
          documentKind: 'credit',
          workGroup: setup.workGroup,
          businessLine: setup.businessLine,
          opaloCompany: setup.opaloCompany,
          positionLabel: OPALOSIS_POSITION,
          clientApplicant: 'first',
          makerDni: setup.makerDni,
        };
        creditModel.opalosisRegistration = undefined;
        creditModel.osGroup = undefined;
        creditModel.issuedCreditNotes = undefined;
        creditModel.creditNoteSourceId = item.record.id;
        creditModel.comment = [creditModel.comment?.trim(), `Nota de crédito de la orden consolidada${originalOrder ? ` ${originalOrder}` : ''}.`].filter(Boolean).join(' ');
        const saved = await saveClientBilling({
          unit: { id: item.record.unitId, name: item.record.unitName, clientName: item.record.clientName },
          periodMonth: item.record.periodMonth,
          model: creditModel,
          actor,
          changes: describeCreation(creditModel),
          signedGrandTotal: -item.amount,
          keepFormulas: true,
          audit: {
            action: 'created',
            summary: `Creó esta nota de crédito por ${pen(-item.amount)}, de la orden consolidada${originalOrder ? ` ${originalOrder}` : ''}.`,
          },
        });
        createdIds.push(saved.id);
        creditRecords.push({ source: item.record, credit: saved, amount: item.amount });
      }

      const creditAnchor = creditRecords.find((item) => item.source.id === anchor.record.id) || creditRecords[0];
      const anchorTitle = creditAnchor.credit.title || creditAnchor.source.unitName;
      const group = {
        groupId: newBillingId(),
        anchorBillingId: creditAnchor.credit.id,
        anchorTitle,
        anchorUnitName: creditAnchor.source.unitName,
        members: creditRecords.map((item) => ({
          billingId: item.credit.id,
          title: item.credit.title || item.source.unitName,
          unitName: item.source.unitName,
          clientName: item.source.clientName,
          periodMonth: item.source.periodMonth,
          amount: -item.amount,
        })),
      };
      const lines = creditRecords.map((item) => ({
        label: billingOsLineLabel({
          unitName: item.source.unitName,
          title: item.source.title || item.source.model.title || item.source.unitName,
          periodMonth: item.source.periodMonth,
        }),
        amount: item.amount,
      }));
      const observation = `Nota de crédito de la orden ${originalOrder || 'consolidada'}. Consolidada desde ${anchor.record.unitName} · ${sourceGroup.anchorTitle}. ${lines.map((line) => line.label).join('; ')}`.slice(0, 500);
      setBusy('Armando el PDF de la liquidación');
      const documentoPdf = await liquidationPdfBase64(
        creditRecords.map((item) => ({
          clientName: item.source.clientName,
          unitName: item.source.unitName,
          periodMonth: item.source.periodMonth,
          code: item.credit.code,
          model: item.credit.model,
        }))
      );
      setBusy('Enviando la nota de crédito a OpaloSis');
      const registration = await registerBillingServiceOrder({
        billingId: creditAnchor.credit.id,
        pesCode: setup.pesCode,
        osStartDate: setup.osStartDate,
        osEndDate: setup.osEndDate,
        serviceMonth: setup.serviceMonth,
        documentoMaker: setup.makerDni,
        documentKind: 'credit',
        workGroup: setup.workGroup,
        businessLine: setup.businessLine,
        opaloCompany: setup.opaloCompany,
        positionLabel: OPALOSIS_POSITION,
        signedTotal: -sum,
        unitName: anchor.record.unitName,
        periodMonth: anchor.record.periodMonth,
        lines,
        observation,
        documentoPdf,
      });
      registered = true;
      orderNumber = registration.numeroOrdenServicio;
      const issuedAt = new Date().toISOString();
      for (const item of creditRecords) {
        const model = cloneModel(item.credit.model);
        model.osGroup = group;
        model.opalosisRegistration = { ...registration, signedAmount: -item.amount };
        await saveClientBilling({
          id: item.credit.id,
          unit: { id: item.source.unitId, name: item.source.unitName, clientName: item.source.clientName },
          periodMonth: item.source.periodMonth,
          model,
          actor,
          changes: [],
          signedGrandTotal: -item.amount,
          keepFormulas: true,
        });
        await setBillingStatus(
          item.credit.id,
          'issued',
          actor,
          `Cerró la nota de crédito por ${pen(-item.amount)}. Orden ${registration.numeroOrdenServicio}, consolidada desde ${anchor.record.unitName}.`
        );
        const sourceModel = cloneModel(item.source.model);
        sourceModel.issuedCreditNotes = [
          ...(sourceModel.issuedCreditNotes || []),
          {
            billingId: item.credit.id,
            numeroOrdenServicio: registration.numeroOrdenServicio,
            signedAmount: -item.amount,
            issuedAt,
            issuedByName: actor.name,
          },
        ];
        await saveClientBilling({
          id: item.source.id,
          unit: { id: item.source.unitId, name: item.source.unitName, clientName: item.source.clientName },
          periodMonth: item.source.periodMonth,
          model: sourceModel,
          actor,
          changes: [{ label: 'Nota de crédito', before: 'Sin emitir', after: `${registration.numeroOrdenServicio} · ${pen(-item.amount)}` }],
          signedGrandTotal: item.source.grandTotal,
          audit: {
            action: 'credit_note',
            summary: `Emitió la nota de crédito ${registration.numeroOrdenServicio} de la orden consolidada. Esta liquidación sigue cerrada.`,
          },
        });
      }
      await loadList();
      const opened = creditRecords.find((item) => item.source.id === editor.id) || creditAnchor;
      await openRecord(await getClientBilling(opened.credit.id));
      setBanner(`Se creó la nota de crédito ${registration.numeroOrdenServicio} con ${creditRecords.length} líneas, total ${pen(-sum)}. La consolidó ${anchor.record.unitName}.${pdfAttachSentence(registration)}`);
    } catch (error) {
      if (!registered) {
        for (const id of createdIds) {
          try {
            await setBillingStatus(id, 'void', actor, 'La nota de crédito de la orden consolidada no llegó a OpaloSis y quedó anulada.');
          } catch {
            // El borrador queda en la lista.
          }
        }
      }
      setBanner(
        registered
          ? `OpaloSis creó la orden ${orderNumber}, pero no quedaron marcadas todas las notas. Revise el listado antes de emitir otra.`
          : error instanceof Error
            ? error.message
            : 'No se emitió la nota de crédito.'
      );
      await loadList();
    } finally {
      setBusy(null);
    }
  };

  const openBillingById = async (id: string) => {
    if (editor?.id === id) {
      setEditorCompare(false);
      setBanner('Esta liquidación ya está abierta.');
      return;
    }
    if (editor && pendingChanges.length > 0) {
      const confirmed = window.confirm('Hay cambios sin guardar. Si abre otra liquidación, esos cambios se pierden. ¿Continuar?');
      if (!confirmed) return;
    }
    setSelectedIssuedNoteId('');
    const known = records.find((item) => item.id === id);
    if (known) {
      await openRecord(known);
      return;
    }
    setBusy('Abriendo la liquidación');
    try {
      await openRecord(await getClientBilling(id));
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo abrir la liquidación.');
      setBusy(null);
    }
  };

  const archiveBilling = () => {
    if (!editor) return;
    if (discountNeedsReason(editor.model.discount)) {
      setBanner('El descuento necesita una justificación. Sin ese texto no se archiva.');
      return;
    }
    const confirmed = window.confirm(
      isHistoricalBilling(editor.model)
        ? '¿Guardar esta liquidación en el histórico? No se crea una orden en OpaloSis. Queda cerrada y se puede usar en corridas entre cálculos.'
        : '¿Cerrar esta liquidación sin emitir OS? No se crea una orden en OpaloSis. Queda para corridas entre cálculos y se puede elegir como base al armar una liquidación nueva. Si después hay que facturarla, se reabre.'
    );
    if (!confirmed) return;
    void changeStatus('archived');
  };

  const refreshOpenAudit = async () => {
    if (!editor?.id) return;
    const billingId = editor.id;
    try {
      const audit = await getBillingAudit(billingId);
      setEditor((current) => (current && current.id === billingId ? { ...current, audit } : current));
    } catch {
      // La nota ya quedó guardada. La trazabilidad se vuelve a leer al abrir la liquidación.
    }
  };

  const createAdjustmentNote = async (input: {
    source: SavedBillingCalc;
    base: SavedBillingCalc;
    noteKind: BillingNoteKind;
    itemDescription: string;
  }) => {
    setBusy('Guardando la nota');
    setBanner(null);
    try {
      const saved = await saveBillingNote({ ...input, actor });
      const kind = saved.noteKind === 'credit' ? 'nota de crédito' : 'nota de débito';
      setBanner(`La diferencia quedó como ítem de una ${kind} por ${pen(saved.amount)}.`);
      await loadList();
      await refreshOpenAudit();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo crear la nota.');
    } finally {
      setBusy(null);
    }
  };

  const updateNoteStatus = async (id: string, status: BillingNoteStatus) => {
    const current = notes.find((note) => note.id === id);
    const orderNumber = current?.opalosisRegistration?.numeroOrdenServicio;
    const summaries: Record<BillingNoteStatus, string> = {
      issued: 'Emitió la nota. El ítem queda cerrado hasta que se reabra.',
      draft: orderNumber
        ? `Reabrió la nota. La orden ${orderNumber} sigue en OpaloSis.`
        : 'Reabrió la nota.',
      void: orderNumber
        ? `Anuló la nota. El ítem dejó de estar vigente. La orden ${orderNumber} sigue en OpaloSis.`
        : 'Anuló la nota. El ítem dejó de estar vigente.',
    };
    setBusy(status === 'issued' ? 'Emitiendo la nota' : status === 'void' ? 'Anulando la nota' : 'Reabriendo la nota');
    setBanner(null);
    try {
      await setBillingNoteStatus(id, status, actor, summaries[status]);
      if (status !== 'issued') setSelectedIssuedNoteId('');
      setBanner(
        status === 'draft'
          ? `${summaries[status]} Volvió a Corrida entre cálculos.`
          : summaries[status]
      );
      await loadList();
      await refreshOpenAudit();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo actualizar la nota.');
    } finally {
      setBusy(null);
    }
  };

  const exportAdjustmentNote = async (id: string, format: 'pdf' | 'excel') => {
    setBusy(format === 'pdf' ? 'Armando el PDF de sustento' : 'Armando el Excel de sustento');
    setBanner(null);
    try {
      const { loadBillingNoteSustenance } = await import('../services/billingNoteSustenanceService');
      const sustenance = await loadBillingNoteSustenance(id);
      if (format === 'pdf') {
        const { downloadBillingNotePdf } = await import('../utils/billingNotePdf');
        await downloadBillingNotePdf(sustenance);
      } else {
        const { downloadBillingNoteExcel } = await import('../utils/billingNoteExcel');
        await downloadBillingNoteExcel(sustenance);
      }
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo armar el sustento de la nota.');
    } finally {
      setBusy(null);
    }
  };

  const attachAdjustmentNotePdf = async (id: string) => {
    setBusy('Adjuntando el PDF de sustento a la orden');
    setBanner(null);
    try {
      const note = await getBillingNote(id);
      const order = note.opalosisRegistration?.numeroOrdenServicio;
      if (!order) throw new Error('Esta nota no tiene orden en OpaloSis. Emita la nota para crear la orden y adjuntar el PDF.');
      const { loadBillingNoteSustenance } = await import('../services/billingNoteSustenanceService');
      const { billingNotePdfBase64 } = await import('../utils/billingNotePdf');
      const documentoPdf = await billingNotePdfBase64(await loadBillingNoteSustenance(note));
      await attachBillingServiceOrderPdf(order, documentoPdf);
      await saveBillingNoteRegistration(
        note.id,
        actor,
        { ...note.opalosisRegistration!, pdfAttached: true, pdfError: undefined },
        `Adjuntó el PDF de sustento a la orden ${order}.`
      );
      setBanner(`El PDF de sustento quedó adjunto en la orden ${order}.`);
      await loadList();
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo adjuntar el PDF de sustento.');
    } finally {
      setBusy(null);
    }
  };

  const issueAdjustmentNote = async (id: string) => {
    setBusy('Preparando la nota');
    setBanner(null);
    let registered: OpalosisRegistration | null = null;
    try {
      await assertBillingNoteOsColumn();
      const note = await getBillingNote(id);
      if (note.status !== 'draft') throw new Error('Solo un borrador se puede emitir.');
      if (!note.sourceBillingId) {
        throw new Error('La nota no tiene liquidación de origen. No se puede armar la orden.');
      }
      const source = await getClientBilling(note.sourceBillingId);
      const unitSetup = note.unitId ? await loadUnitOpalosisSetup(note.unitId).catch(() => null) : null;
      const bounds = monthDateBounds(source.periodMonth);
      const setup = {
        osStartDate: source.model.osStartDate || bounds.from,
        osEndDate: source.model.osEndDate || bounds.to,
        serviceMonth: source.model.osServiceMonth || source.periodMonth,
        pesCode: (source.model.opalosisPesCode || unitSetup?.pesChoices[0] || '').trim(),
        workGroup: source.model.opalosisIssue?.workGroup || unitSetup?.workGroup || '',
        businessLine: source.model.opalosisIssue?.businessLine || unitSetup?.businessLine || '',
        opaloCompany: source.model.opalosisIssue?.opaloCompany || unitSetup?.opaloCompany || '',
        makerDni: (currentUser.dni || source.model.opalosisIssue?.makerDni || '').trim(),
      };
      const setupError = osSetupError(setup);
      if (setupError) {
        throw new Error(
          `${setupError} Complete esos datos en la liquidación de ${source.unitName} (${formatPeriodLabel(source.periodMonth)}) y vuelva a emitir la nota.`
        );
      }
      const kind = note.noteKind === 'credit' ? 'nota de crédito' : 'nota de débito';
      const previousOrder = note.opalosisRegistration?.numeroOrdenServicio;
      const confirmed = window.confirm(
        previousOrder
          ? `Esta nota ya tuvo la orden ${previousOrder}. Esa orden sigue en OpaloSis. Si emite de nuevo, se creará otra orden de ${kind} por ${pen(note.amount)}, sin IGV. ¿Continuar?`
          : `Se creará en OpaloSis una orden de ${kind} por ${pen(note.amount)}, sin IGV. El PDF de sustento se adjuntará a esa orden. El precio se envía en positivo. ¿Emitir?`
      );
      if (!confirmed) return;

      setBusy('Armando el PDF de sustento');
      const { loadBillingNoteSustenance } = await import('../services/billingNoteSustenanceService');
      const { billingNotePdfBase64 } = await import('../utils/billingNotePdf');
      const documentoPdf = await billingNotePdfBase64(await loadBillingNoteSustenance(note));
      if (!documentoPdf.startsWith('JVBERi0')) {
        throw new Error('No se pudo armar el PDF de sustento. La orden no se envió.');
      }
      const signed = note.noteKind === 'credit' ? -Math.abs(note.amount) : Math.abs(note.amount);
      setBusy('Enviando la nota a OpaloSis');
      const registration = await registerBillingServiceOrder({
        billingId: note.id,
        pesCode: setup.pesCode,
        osStartDate: setup.osStartDate,
        osEndDate: setup.osEndDate,
        serviceMonth: setup.serviceMonth,
        documentoMaker: setup.makerDni,
        documentKind: note.noteKind,
        workGroup: setup.workGroup,
        businessLine: setup.businessLine,
        opaloCompany: setup.opaloCompany,
        positionLabel: OPALOSIS_POSITION,
        signedTotal: signed,
        unitName: note.unitName,
        periodMonth: source.periodMonth,
        observation: `${kind} ${note.unitName} ${source.periodMonth}. ${note.itemDescription}`.slice(0, 500),
        documentoPdf,
      });
      registered = registration;
      if (!registration.pdfAttached) {
        setBusy('Adjuntando el PDF de sustento a la orden');
        try {
          await attachBillingServiceOrderPdf(registration.numeroOrdenServicio, documentoPdf);
          registration.pdfAttached = true;
          registration.pdfError = undefined;
        } catch (attachError) {
          registration.pdfAttached = false;
          registration.pdfError = attachError instanceof Error ? attachError.message : 'OpaloSis no adjuntó el PDF de sustento.';
        }
      }
      await setBillingNoteStatus(
        note.id,
        'issued',
        actor,
        registration.pdfAttached
          ? `Emitió la ${kind} ${registration.numeroOrdenServicio} por ${pen(signed)}. El PDF de sustento quedó adjunto en la orden.`
          : `Emitió la ${kind} ${registration.numeroOrdenServicio} por ${pen(signed)}. El PDF de sustento no quedó adjunto.`,
        registration
      );
      setSelectedIssuedNoteId(note.id);
      setBanner(
        registration.pdfAttached
          ? `Se creó la orden ${registration.numeroOrdenServicio} por ${pen(signed)}. El PDF de sustento quedó adjunto en OpaloSis. La nota emitida quedó en el listado de liquidaciones.`
          : `Se creó la orden ${registration.numeroOrdenServicio} por ${pen(signed)}. El PDF de sustento no se adjuntó: ${registration.pdfError || 'OpaloSis no lo confirmó'}. Use Adjuntar PDF. La nota emitida quedó en el listado de liquidaciones.`
      );
      await loadList();
      await refreshOpenAudit();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo emitir la nota.';
      setBanner(
        registered
          ? `OpaloSis creó la orden ${registered.numeroOrdenServicio}, pero OpsFlow no pudo marcar la nota como emitida. Anote ese número antes de volver a emitir. ${message}`
          : message
      );
      await loadList();
    } finally {
      setBusy(null);
    }
  };

  const reloadPersonnel = async () => {
    if (!editor || locked) return;
    setBusy('Recalculando faltas del corte');
    try {
      const next = await syncAttendance(editor, true);
      setEditor(next);
      if (usesQuoteSeats(next.model)) {
        setBanner(`Esta liquidación usa los puestos de ${next.model.sourceQuoteCode || 'la propuesta'}. No se leen trabajadores, tareo ni novedades de la unidad.`);
        return;
      }
      const range = resolveAttendanceWindow(next.periodMonth, next.model.attendanceFrom, next.model.attendanceTo);
      setBanner(`Se tomaron la asistencia y las novedades del ${formatAttendanceRange(range.from, range.to)}. La ficha volvió a aportar sueldo, asignación familiar, condición de trabajo, bono, jornada y turno. Lo que usted ya ajustó, y los descuentos, se conservó.`);
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo actualizar el personal.');
    } finally {
      setBusy(null);
    }
  };

  const revertManualCalc = async (workerId?: string) => {
    if (!editor || locked) return;
    const quoteById = new Map<string, BillingQuotePosition>((editor.model.sourceQuotePositions || []).map((position) => [position.id, position]));
    const targets = editor.model.workers.filter((worker) => {
      if (workerId && worker.id !== workerId) return false;
      const quotePosition = worker.quotePositionId ? quoteById.get(worker.quotePositionId) : undefined;
      return workerHasManualCalcChanges(worker, quotePosition);
    });
    if (!targets.length) {
      setBanner('No hay modificaciones a mano que devolver al cálculo del sistema.');
      return;
    }
    if (!workerId) {
      const confirmed = window.confirm(
        `Se devolverán al cálculo del sistema las modificaciones a mano de ${targets.length} ${targets.length === 1 ? 'trabajador' : 'trabajadores'}. Los descuentos, el factor, las vacaciones y los adicionales se conservan.`
      );
      if (!confirmed) return;
    }
    setBusy('Devolviendo el cálculo del sistema');
    try {
      const model = await revertWorkersToSystemCalc(editor.unitId, editor.periodMonth, editor.model, workerId);
      const range = resolveAttendanceWindow(editor.periodMonth, model.attendanceFrom, model.attendanceTo);
      setAppliedAttendanceKey(`${range.from}|${range.to}`);
      setEditor({ ...editor, model });
      setBanner(
        workerId
          ? 'Esa fila volvió al cálculo del sistema. Guarde para conservarlo.'
          : 'Las modificaciones a mano volvieron al cálculo del sistema. Guarde para conservarlo.'
      );
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo devolver el cálculo del sistema.');
    } finally {
      setBusy(null);
    }
  };

  const revertManualCell = async (workerId: string, cell: BillingCalcCell) => {
    if (!editor || locked) return;
    setBusy('Devolviendo esa celda al cálculo del sistema');
    try {
      const model = await revertWorkerCellToSystemCalc(editor.unitId, editor.periodMonth, editor.model, workerId, cell);
      const range = resolveAttendanceWindow(editor.periodMonth, model.attendanceFrom, model.attendanceTo);
      setAppliedAttendanceKey(`${range.from}|${range.to}`);
      setEditor({ ...editor, model });
      setBanner('Esa celda volvió al cálculo del sistema. Las demás modificaciones a mano se conservaron. Guarde para conservarlo.');
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo devolver el cálculo del sistema.');
    } finally {
      setBusy(null);
    }
  };

  const publishFormulas = async (formulas: BillingFormulaSet) => {
    if (!formulaAdmin) return;
    setBusy('Publicando fórmulas');
    setBanner(null);
    try {
      const published = await publishBillingFormulas(formulas, actor);
      if (!published.catalog) {
        setBanner('Falta la tabla del método. Ejecute migrations/MIGRATION_CLIENT_BILLING_FORMULAS.sql en Supabase y vuelva a publicar.');
        return;
      }
      const next = normalizeBillingFormulas(formulas);
      setPublishedFormulas(next);
      setBanner('Método publicado. Todas las liquidaciones, incluidas las nuevas, usan estas fórmulas.');
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudieron publicar las fórmulas.');
    } finally {
      setBusy(null);
    }
  };

  const exportListExcel = async () => {
    if (visibleRecords.length === 0) return;
    setBusy('Exportando la relación');
    try {
      const { excelService } = await import('../services/excelService');
      const headers = [
        'Código',
        'Periodo',
        'Título',
        'Tipo',
        'Código o corte',
        'Cliente',
        'Unidad',
        'Estado',
        'Orden de servicio',
        'Emisión agrupada',
        'Laboral',
        'Operativo',
        'Administrativo',
        'Utilidad',
        'Total',
        'Último ajuste',
        'Fecha de ajuste',
      ];
      const rows = [
        ...visibleRecords.map((record) => {
        const projection = usesQuoteSeats(record.model);
        const attendance = resolveAttendanceWindow(record.periodMonth, record.model?.attendanceFrom, record.model?.attendanceTo);
        return {
          Código: record.code || '',
          Periodo: formatPeriodLabel(record.periodMonth),
          Título: record.title || record.model?.title || '',
          Tipo: `${isHistoricalBilling(record.model) ? 'Histórica' : projection ? 'Proyección' : 'Real'}`,
          'Código o corte': projection
            ? record.model.sourceQuoteCode || ''
            : formatAttendanceRange(attendance.from, attendance.to),
          Cliente: record.clientName,
          Unidad: record.unitName,
          Estado: billingStatusLabel(record.status, isHistoricalBilling(record.model)),
          'Orden de servicio': billingOsNumber(record.model),
          'Emisión agrupada': osGroupSummary(record.model.osGroup, record.id),
          Laboral: round2(record.laborTotal),
          Operativo: round2(record.operationalTotal),
          Administrativo: round2(record.adminTotal),
          Utilidad: round2(record.profitTotal),
          Total: round2(record.grandTotal),
          'Último ajuste': record.updatedByName || record.createdByName || '',
          'Fecha de ajuste': formatBillingDateTime(record.updatedAt),
        };
      }),
        ...visibleIssuedNotes.map((note) => {
          const source = records.find((record) => record.id === note.sourceBillingId);
          const signed = note.noteKind === 'credit' ? -Math.abs(note.amount) : Math.abs(note.amount);
          const subtracted = issuedNoteSubtractionLabel(note, records, runs);
          return {
            Código: note.code || '',
            Periodo: source ? formatPeriodLabel(source.periodMonth) : '',
            Título: subtracted || note.title,
            Tipo: note.noteKind === 'credit' ? 'Nota de crédito de corrida' : 'Nota de débito de corrida',
            'Código o corte': subtracted || note.itemDescription,
            Cliente: note.clientName,
            Unidad: note.unitName,
            Estado: 'Emitida',
            'Orden de servicio': note.opalosisRegistration?.numeroOrdenServicio || '',
            'Emisión agrupada': '',
            Laboral: 0,
            Operativo: 0,
            Administrativo: 0,
            Utilidad: 0,
            Total: round2(signed),
            'Último ajuste': note.issuedByName || note.updatedByName || note.createdByName || '',
            'Fecha de ajuste': formatBillingDateTime(note.issuedAt || note.updatedAt),
          };
        }),
      ];
      const money = ['Laboral', 'Operativo', 'Administrativo', 'Utilidad', 'Total'] as const;
      const total: Record<string, string | number> = {
        Código: '',
        Periodo: `Total (${rows.length})`,
        Título: '',
        Tipo: '',
        'Código o corte': '',
        Cliente: '',
        Unidad: '',
        Estado: '',
        'Orden de servicio': '',
        'Emisión agrupada': '',
        'Último ajuste': '',
        'Fecha de ajuste': '',
      };
      for (const key of money) {
        total[key] = round2(rows.reduce((sum, row) => sum + Number(row[key]), 0));
      }
      const stamp = new Date().toISOString().slice(0, 10);
      await excelService.exportToExcel([...rows, total], headers, {
        filename: `Facturacion_clientes_${stamp}.xlsx`,
        sheetName: 'Facturacion',
      });
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudo exportar la relación.');
    } finally {
      setBusy(null);
    }
  };

  const rememberConditions = async () => {
    if (!editor || !canEdit) return;
    setBusy('Guardando condiciones de la unidad');
    try {
      await saveBillingProfile(editor.unitId, editor.model, actor);
      setBanner('Las tasas, la utilidad y los gastos administrativos quedaron como condición de esta unidad para los próximos meses.');
    } catch (error) {
      setBanner(error instanceof Error ? error.message : 'No se pudieron guardar las condiciones.');
    } finally {
      setBusy(null);
    }
  };

  const createUnit = billingUnits.find((item) => item.id === createUnitId);
  const quoteClient = createUnit?.clientName.trim().toLocaleLowerCase('es') || '';
  const ownQuotes = quoteClient
    ? quotes.filter((quote) => quote.clientName.trim().toLocaleLowerCase('es') === quoteClient)
    : quotes;
  const otherQuotes = quoteClient
    ? quotes.filter((quote) => quote.clientName.trim().toLocaleLowerCase('es') !== quoteClient)
    : [];

  return (
    <div className={editor ? 'h-full min-h-0 flex flex-col bg-slate-50' : 'h-full overflow-y-auto bg-slate-50'}>
      <div className={editor ? 'flex-1 min-h-0 flex flex-col gap-2 p-2 md:p-3' : 'w-full p-4 md:p-6 space-y-4'}>
        {!editor && (
          <>
            <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-blue-700">
                  <Receipt size={22} />
                  <h1 className="text-2xl font-bold text-slate-900">Facturación de clientes</h1>
                </div>
                <p className="text-sm text-slate-600 mt-1 max-w-3xl">
                  Arma la facturación de intermediación y tercerización con el personal de la unidad, los costos operativos, los gastos administrativos y la utilidad. Cada ajuste queda registrado. También puede restar dos cálculos guardados y convertir la diferencia en un ítem de nota de crédito o de débito.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowCompare((open) => !open)}
                  className="inline-flex items-center justify-center gap-2 border border-slate-200 bg-white text-slate-800 px-4 py-2.5 rounded-lg hover:bg-slate-50 shadow-sm"
                >
                  <ArrowLeftRight size={18} /> Corrida entre cálculos
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreate(true);
                      setCreateKind('');
                      setCreateHistorical(false);
                      setCreateHistoricalOs('');
                      setCreateQuoteId('');
                      setCreateBaseId('');
                      setCopyPrevious(true);
                      setCreateUnitId(billingUnits[0]?.id || '');
                    }}
                    className="inline-flex items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 shadow-sm"
                  >
                    <Plus size={18} /> Nueva facturación
                  </button>
                )}
              </div>
            </header>

            {formulaAdmin && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBillingSection('liquidaciones')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${billingSection === 'liquidaciones' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
                >
                  Liquidaciones
                </button>
                <button
                  type="button"
                  onClick={() => setBillingSection('formulas')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${billingSection === 'formulas' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
                >
                  Fórmulas
                </button>
              </div>
            )}

            {banner && <Banner tone="info" text={banner} />}

            {formulaAdmin && billingSection === 'formulas' ? (
              <BillingFormulaEditor
                billingKey={formulaKey}
                formulas={publishedFormulas || undefined}
                locked={false}
                publishing={busy === 'Publicando fórmulas'}
                onPublish={(formulas) => void publishFormulas(formulas)}
              />
            ) : (
            <>
            <section className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <InfoCard title="1. Costo laboral" text="Sueldo del personal de la unidad, días del corte menos todas las faltas, y cargas: vacaciones, gratificación, CTS, EsSalud, Vida Ley y SCTR." />
              <InfoCard title="2. Coberturas por retenes" text="Costo de las faltas cubiertas. Se resta al titular y se factura en esta categoría, sin nombres de trabajadores." />
              <InfoCard title="3. Costo operativo" text="Materiales, equipos y maquinaria del mes. Se cargan como ítems con monto." />
              <InfoCard title="4. Gastos administrativos y utilidad" text="Costo financiero, gestión de recurso humano y el porcentaje de la unidad, sobre el precio o sobre el costo." />
            </section>

            {storageError && <Banner tone="danger" text={storageError} />}

            {(showCompare || openCompareNotes) && (
              <BillingRunCompare
                records={records}
                runs={runs}
                notes={notes}
                notesError={notesError}
                canEdit={canEdit}
                busy={!!busy}
                showForm={showCompare}
                onSave={(input) => void createAdjustmentNote(input)}
                onIssue={(id) => void issueAdjustmentNote(id)}
                onReopen={(id) => void updateNoteStatus(id, 'draft')}
                onVoid={(id) => void updateNoteStatus(id, 'void')}
                onExportPdf={(id) => void exportAdjustmentNote(id, 'pdf')}
                onExportExcel={(id) => void exportAdjustmentNote(id, 'excel')}
                onAttachPdf={(id) => void attachAdjustmentNotePdf(id)}
                onOpenBilling={(id) => void openBillingById(id)}
              />
            )}

            {showCreate && (
              <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
                <h2 className="font-semibold text-slate-800">Nueva liquidación</h2>
                <div className="grid md:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCreateKind('projection')}
                    className={`text-left rounded-xl border p-3 ${createKind === 'projection' ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                  >
                    <span className="block font-semibold text-slate-900">Proyección</span>
                    <span className="block text-xs text-slate-600 mt-1">
                      Facturación adelantada. El costo laboral sale de los puestos y la cantidad de la propuesta, sin nombres ni novedades de la unidad.
                    </span>
                  </button>
                  {!createHistorical && (
                  <button
                    type="button"
                    onClick={() => setCreateKind('real')}
                    className={`text-left rounded-xl border p-3 ${createKind === 'real' ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                  >
                    <span className="block font-semibold text-slate-900">Real</span>
                    <span className="block text-xs text-slate-600 mt-1">
                      Lo ocurrido en el corte: trabajadores de la unidad y sus novedades. Puede traer tasas y costos de una liquidación anterior o de una propuesta.
                    </span>
                  </button>
                  )}
                </div>
                {createKind && (
                <>
                <div className="grid md:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCreateHistorical(false)}
                    className={`text-left rounded-xl border p-3 ${!createHistorical ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                  >
                    <span className="block font-semibold text-slate-900">Operativa</span>
                    <span className="block text-xs text-slate-600 mt-1">
                      Se puede emitir en OpaloSis. Al emitir se crea la orden de servicio.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreateHistorical(true);
                      setCreateKind('projection');
                    }}
                    className={`text-left rounded-xl border p-3 ${createHistorical ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                  >
                    <span className="block font-semibold text-slate-900">Histórica</span>
                    <span className="block text-xs text-slate-600 mt-1">
                      Reflejo de una OS ya creada en OpaloSis. Usa los puestos de la propuesta, sin tareo ni novedades. Puede subir o bajar la cantidad. No crea otra orden.
                    </span>
                  </button>
                </div>
                <div className="grid md:grid-cols-2 gap-3">
                  <label className="text-sm text-slate-600">
                    Unidad
                    <select className={fieldClass} value={createUnitId} onChange={(event) => setCreateUnitId(event.target.value)}>
                      <option value="">Seleccione</option>
                      {clients.map((client) => (
                        <optgroup key={client} label={client}>
                          {billingUnits
                            .filter((unit) => unit.clientName === client)
                            .map((unit) => (
                              <option key={unit.id} value={unit.id}>
                                {unit.name}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-600">
                    Mes de facturación
                    <ServiceMonthField
                      value={createPeriod}
                      monthLabel="Mes de facturación"
                      yearLabel="Año de facturación"
                      onChange={(period) => {
                        setCreatePeriod(period);
                        if (!period) return;
                        const bounds = monthDateBounds(period);
                        setCreateFrom(bounds.from);
                        setCreateTo(bounds.to);
                      }}
                    />
                  </label>
                  {createKind === 'real' && !createHistorical && (
                    <>
                      <label className="text-sm text-slate-600">
                        Asistencia y novedades desde
                        <DateField value={createFrom} onChange={setCreateFrom} />
                      </label>
                      <label className="text-sm text-slate-600">
                        Asistencia y novedades hasta
                        <DateField value={createTo} onChange={setCreateTo} />
                      </label>
                    </>
                  )}
                  <label className="text-sm text-slate-600 md:col-span-2">
                    {createKind === 'projection' || createHistorical ? 'Propuesta' : 'Propuesta, si quiere copiar sus condiciones'}
                    <select
                      className={fieldClass}
                      value={createQuoteId}
                      onChange={(event) => {
                        const id = event.target.value;
                        setCreateQuoteId(id);
                        const quote = quotes.find((item) => item.id === id);
                        if (quote) setCreatePes(quote.code);
                      }}
                    >
                      <option value="">{createKind === 'projection' || createHistorical ? 'Elija la propuesta' : 'Sin propuesta. El personal sale del corte.'}</option>
                      {ownQuotes.map((quote) => (
                        <option key={quote.id} value={quote.id}>
                          {quoteChoiceLabel(quote)}
                        </option>
                      ))}
                      {otherQuotes.length > 0 && (
                        <optgroup label="Otros clientes">
                          {otherQuotes.map((quote) => (
                            <option key={quote.id} value={quote.id}>
                              {quoteChoiceLabel(quote)}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <span className="mt-1 block text-xs text-slate-500">
                      {createKind === 'projection' || createHistorical
                        ? ownQuotes.length > 0
                          ? createHistorical
                            ? 'Se copian los puestos, la cantidad, los parámetros, los costos y la utilidad. No entra el personal, el tareo ni las novedades. Después puede subir o bajar la cantidad de cada puesto.'
                            : 'Se copian los puestos, la cantidad, los parámetros, los costos y la utilidad. No entra el personal de la unidad.'
                          : 'Este cliente no tiene propuestas. Puede elegir una de otro cliente, o crear la cotización primero.'
                        : 'Si elige una propuesta, copia parámetros, costos operativos, administrativos y utilidad. Los trabajadores del corte se quedan, y a cada uno hay que asignarle un puesto de esa propuesta.'}
                    </span>
                  </label>
                  <label className="text-sm text-slate-600 md:col-span-2">
                    Código PES de OpaloSis
                    <OpalosisPesControl choices={pesChoices} value={createPes} onChange={setCreatePes} />
                    <span className="mt-1 block text-xs text-slate-500">
                      {pesChoices.length > 0
                        ? 'Queda el de la última liquidación de esta unidad. Puede elegir otro o escribir el código de OpaloSis.'
                        : 'Escriba el código de la propuesta en OpaloSis. El mes siguiente puede elegir este mismo código.'}
                    </span>
                  </label>
                  <label className="text-sm text-slate-600">
                    Mes de servicio
                    <ServiceMonthField value={createServiceMonth} onChange={setCreateServiceMonth} />
                  </label>
                  <label className="text-sm text-slate-600">
                    Inicio de la orden de servicio
                    <DateField value={createOsFrom} onChange={setCreateOsFrom} />
                  </label>
                  <label className="text-sm text-slate-600">
                    Entrega de la orden de servicio
                    <DateField value={createOsTo} onChange={setCreateOsTo} />
                  </label>
                  <label className="text-sm text-slate-600">
                    Documento
                    <select
                      className={fieldClass}
                      value={createDocumentKind}
                      onChange={(event) => setCreateDocumentKind(event.target.value as OpalosisDocumentKind)}
                    >
                      {(Object.keys(OPALOSIS_DOCUMENT_LABELS) as OpalosisDocumentKind[]).map((option) => (
                        <option key={option} value={option}>
                          {OPALOSIS_DOCUMENT_LABELS[option]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-600">
                    Grupo de trabajo
                    <select className={fieldClass} value={createWorkGroup} onChange={(event) => setCreateWorkGroup(event.target.value)}>
                      <option value="">Seleccione</option>
                      {OPALOSIS_WORK_GROUPS.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-600">
                    Línea de negocio
                    <select className={fieldClass} value={createBusinessLine} onChange={(event) => setCreateBusinessLine(event.target.value)}>
                      <option value="">Seleccione</option>
                      {OPALOSIS_BUSINESS_LINES.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-600">
                    Factura Opalo
                    <select className={fieldClass} value={createCompany} onChange={(event) => setCreateCompany(event.target.value)}>
                      <option value="">Seleccione</option>
                      {OPALOSIS_COMPANIES.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-600">
                    Cliente solicitante
                    <input className={fieldClass} value="Primero de la lista de OpaloSis" disabled />
                  </label>
                  <label className="text-sm text-slate-600">
                    Puesto OS
                    <input className={fieldClass} value={OPALOSIS_POSITION} disabled />
                  </label>
                  <label className="text-sm text-slate-600 md:col-span-2">
                    DNI de quien emite
                    <input className={fieldClass} value={createDni} maxLength={20} onChange={(event) => setCreateDni(event.target.value)} />
                  </label>
                  {createHistorical && (
                    <label className="text-sm text-slate-600 md:col-span-2">
                      Número de OS ya creada en OpaloSis
                      <input
                        className={fieldClass}
                        value={createHistoricalOs}
                        maxLength={40}
                        placeholder="Ej. OS-2025-00123"
                        onChange={(event) => setCreateHistoricalOs(event.target.value)}
                      />
                      <span className="mt-1 block text-xs text-slate-500">
                        Anote la orden que ya existe. OpsFlow no la crea de nuevo. Puede dejarlo vacío y completarlo después.
                      </span>
                    </label>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  El mes de servicio es el que recibe OpaloSis y se indica en cada liquidación. El inicio y la entrega son el tiempo de vida de la orden. El PES, el documento, el grupo, la línea y la empresa quedan para la siguiente liquidación. En una nota de crédito, OpaloSis la registra como tal. El subtotal, el IGV y el total quedan en negativo en OpsFlow; el precio y la cantidad se envían en positivo. En una liquidación histórica esos datos de la orden no son obligatorios y no se envían a OpaloSis. Moneda: soles.
                </p>
                {createKind === 'real' && !createHistorical && (
                  <>
                    <label className="text-sm text-slate-600">
                      Traer datos de
                      <select className={fieldClass} value={createBaseId} onChange={(event) => setCreateBaseId(event.target.value)}>
                        <option value="">La liquidación del mes anterior</option>
                        <option value="none">Sin liquidación anterior. Solo el personal del corte</option>
                        {archiveChoices.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.status === 'issued' ? 'Emitida' : item.status === 'archived' ? (item.historical ? 'Histórica' : 'Cerrada') : 'Borrador'} · {formatPeriodLabel(item.periodMonth)} · {pen(item.grandTotal)}
                            {item.title ? ` · ${item.title}` : ''}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block text-xs text-slate-500">
                        {createQuoteId
                          ? 'Los trabajadores salen del corte. Si además eligió una propuesta, los parámetros y los costos salen de esa propuesta.'
                          : createBaseId === 'none'
                            ? 'No se copian tasas ni costos de otra liquidación. El personal sale del corte y las condiciones, de la unidad.'
                            : createBaseId
                              ? 'Esa liquidación aporta las tasas, el servicio y las consideraciones. El personal sigue saliendo del corte.'
                              : 'Puede usar el mes anterior, otra liquidación de esta unidad, o ninguna. El personal siempre sale del corte.'}
                      </span>
                    </label>
                    {createBaseId !== 'none' && !createQuoteId && (
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" checked={copyPrevious} onChange={(event) => setCopyPrevious(event.target.checked)} />
                        Copiar costos operativos y administrativos de esa base
                      </label>
                    )}
                  </>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-slate-500">
                    {createHistorical
                      ? 'El mes identifica la histórica. El costo laboral sale de los puestos de la propuesta, sin tareo ni novedades.'
                      : createKind === 'projection'
                        ? 'El mes identifica la proyección. El costo laboral sale solo de la propuesta.'
                        : 'El mes identifica la liquidación. El rango define la asistencia, las novedades y los días a facturar.'}
                  </p>
                  {onOpenHelp && (
                    <button type="button" onClick={onOpenHelp} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900">
                      <HelpCircle size={14} /> Ayuda de la facturación
                    </button>
                  )}
                </div>
                </>
                )}
                <div className="flex gap-2">
                  <button type="button" onClick={() => void startDraft()} disabled={!!busy || !createKind} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-60">
                    Armar liquidación
                  </button>
                  <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100">
                    Cancelar
                  </button>
                </div>
              </section>
            )}

            <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-end gap-2 p-3 border-b border-slate-100">
                <input
                  className={`${fieldClass} md:min-w-[16rem] md:flex-1`}
                  value={listQuery}
                  onChange={(event) => setListQuery(event.target.value)}
                  placeholder="Buscar código, cliente, unidad, título, periodo, OS o nota"
                  aria-label="Buscar liquidaciones"
                />
                <select className={fieldClass} value={filterClient} onChange={(event) => setFilterClient(event.target.value)}>
                  <option value="">Todos los clientes</option>
                  {clients.map((client) => (
                    <option key={client} value={client}>
                      {client}
                    </option>
                  ))}
                </select>
                <select className={fieldClass} value={filterStatus} onChange={(event) => setFilterStatus(event.target.value as '' | BillingStatus | 'historical')}>
                  <option value="">Borradores, emitidas y cerradas</option>
                  <option value="draft">Solo borradores</option>
                  <option value="issued">Solo emitidas</option>
                  <option value="archived">Solo cerradas</option>
                  <option value="historical">Solo históricas</option>
                  <option value="void">Papelera</option>
                </select>
                <div className="flex flex-wrap gap-2 md:ml-auto shrink-0">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setShowGroup(true)}
                      disabled={groupIds.length < 2 || !!busy}
                      title="Emite una sola orden con una línea de costo por cada liquidación marcada"
                      className="inline-flex items-center justify-center gap-2 border border-indigo-200 bg-indigo-50 text-indigo-900 px-3 py-2 rounded-lg hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <Link2 size={16} />
                      Agrupar y emitir
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshLists()}
                    disabled={loadingList}
                    title="Trae de nuevo las facturaciones y propuestas para ver lo que crearon otros usuarios"
                    className="inline-flex items-center justify-center gap-2 border border-slate-200 bg-white text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw size={16} className={loadingList ? 'animate-spin' : ''} />
                    Actualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportListExcel()}
                    disabled={loadingList || (visibleRecords.length === 0 && visibleIssuedNotes.length === 0) || !!busy}
                    title="Descarga la relación que se ve en esta lista, con el cliente y el estado filtrados"
                    className="inline-flex items-center justify-center gap-2 border border-slate-200 bg-white text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                  >
                    {busy === 'Exportando la relación' ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
                    Exportar Excel
                  </button>
                </div>
              </div>
              <BillingListLegend />
              {showGroup && canEdit && (
                <GroupIssuePanel
                  records={records.filter((record) => groupIds.includes(record.id) && canGroupBilling(record))}
                  anchorId={groupAnchorId}
                  fallbackDni={currentUser.dni || ''}
                  busy={!!busy}
                  onAnchor={setGroupAnchorId}
                  onCancel={() => {
                    setShowGroup(false);
                    setGroupIds([]);
                  }}
                  onIssue={() => void issueGrouped()}
                />
              )}
              {loadingList && records.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-sm">Cargando facturaciones...</div>
              ) : visibleRecords.length === 0 && visibleIssuedNotes.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-sm">Todavía no hay facturaciones con este filtro.</div>
              ) : (
                <div className="overflow-x-auto">
                  {selectedIssuedNote && (
                    <IssuedNoteDetail
                      note={selectedIssuedNote}
                      source={records.find((record) => record.id === selectedIssuedNote.sourceBillingId)}
                      base={records.find((record) => record.id === selectedIssuedNote.baseBillingId)}
                      sourceRun={runs.find((run) => run.id === selectedIssuedNote.sourceRunId)}
                      baseRun={runs.find((run) => run.id === selectedIssuedNote.baseRunId)}
                      canEdit={canEdit}
                      busy={!!busy}
                      onClose={() => setSelectedIssuedNoteId('')}
                      onOpenBilling={(id) => void openBillingById(id)}
                      onExportPdf={() => void exportAdjustmentNote(selectedIssuedNote.id, 'pdf')}
                      onExportExcel={() => void exportAdjustmentNote(selectedIssuedNote.id, 'excel')}
                      onAttachPdf={() => void attachAdjustmentNotePdf(selectedIssuedNote.id)}
                      onReopen={() => {
                        const order = selectedIssuedNote.opalosisRegistration?.numeroOrdenServicio;
                        if (
                          order &&
                          !window.confirm(
                            `Reabrir deja la nota en borrador. La orden ${order} sigue en OpaloSis; ahí se anula a mano. ¿Reabrir?`
                          )
                        ) {
                          return;
                        }
                        void updateNoteStatus(selectedIssuedNote.id, 'draft');
                      }}
                      onVoid={() => {
                        const order = selectedIssuedNote.opalosisRegistration?.numeroOrdenServicio;
                        const message = order
                          ? `¿Anular esta nota? El ítem dejará de estar vigente. La orden ${order} sigue en OpaloSis; ahí se anula a mano.`
                          : '¿Anular esta nota? El ítem dejará de estar vigente.';
                        if (window.confirm(message)) void updateNoteStatus(selectedIssuedNote.id, 'void');
                      }}
                    />
                  )}
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500 text-left">
                      <tr>
                        {canEdit && <th className="px-3 py-2 font-medium w-10" />}
                        <th className="px-3 py-2 font-medium">Código</th>
                        <th className="px-3 py-2 font-medium">Periodo</th>
                        <th className="px-3 py-2 font-medium">Título</th>
                        <th className="px-3 py-2 font-medium">Cliente / unidad</th>
                        <th className="px-3 py-2 font-medium">Estado</th>
                        <th className="px-3 py-2 font-medium">OS</th>
                        <th className="px-3 py-2 font-medium text-right">Laboral</th>
                        <th className="px-3 py-2 font-medium text-right">Operativo</th>
                        <th className="px-3 py-2 font-medium text-right">Administrativo</th>
                        <th className="px-3 py-2 font-medium text-right">Utilidad</th>
                        <th className="px-3 py-2 font-medium text-right">Total</th>
                        <th className="px-3 py-2 font-medium">Último ajuste</th>
                        {canDiscard && <th className="px-3 py-2 font-medium" />}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRecords.map((record) => {
                        const attendance = resolveAttendanceWindow(record.periodMonth, record.model?.attendanceFrom, record.model?.attendanceTo);
                        const money = 'px-3 py-3 text-right tabular-nums whitespace-nowrap text-slate-700';
                        return (
                        <tr key={record.id} className="border-t border-slate-100 hover:bg-blue-50/50 cursor-pointer" onClick={() => void openRecord(record)}>
                          {canEdit && (
                            <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                              {canGroupBilling(record) ? (
                                <input
                                  type="checkbox"
                                  aria-label={`Incluir ${record.unitName} en una orden agrupada`}
                                  checked={groupIds.includes(record.id)}
                                  onChange={() => {
                                    setGroupIds((current) => (
                                      current.includes(record.id) ? current.filter((id) => id !== record.id) : [...current, record.id]
                                    ));
                                  }}
                                />
                              ) : null}
                            </td>
                          )}
                          <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                            {record.code ? (
                              <CopyableOsCode value={record.code} label="código" tone="code" />
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-800">
                            {formatPeriodLabel(record.periodMonth)}
                            <div className="text-xs font-normal text-slate-500">
                              {isHistoricalBilling(record.model)
                                ? `Histórica${record.model.sourceQuoteCode ? ` · ${record.model.sourceQuoteCode}` : ''}`
                                : isProjectionBilling(record.model)
                                  ? `Proyección${record.model.sourceQuoteCode ? ` · ${record.model.sourceQuoteCode}` : ''}`
                                  : `Real · ${formatAttendanceRange(attendance.from, attendance.to)}`}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-800 min-w-[16rem]">
                            {record.title || record.model?.title || '—'}
                            {osGroupSummary(record.model.osGroup, record.id) && (
                              <div className="mt-1 text-xs font-medium text-indigo-800">
                                {osGroupSummary(record.model.osGroup, record.id)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="text-slate-800">{record.clientName}</div>
                            <div className="text-xs text-slate-500">{record.unitName}</div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusPill status={record.status} historical={isHistoricalBilling(record.model)} />
                            {isHistoricalBilling(record.model) && record.status !== 'archived' && (
                              <div className="mt-1">
                                <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-indigo-100 text-indigo-800">Histórica</span>
                              </div>
                            )}
                            {record.model.opalosisIssue?.documentKind === 'credit' && (
                              <div className="mt-1">
                                <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-rose-100 text-rose-800">Nota de crédito</span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                            {billingOsNumber(record.model) ? (
                              <CopyableOsCode value={billingOsNumber(record.model)} />
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className={money}>{pen(record.laborTotal)}</td>
                          <td className={money}>{pen(record.operationalTotal)}</td>
                          <td className={money}>{pen(record.adminTotal)}</td>
                          <td className={money}>{pen(record.profitTotal)}</td>
                          <td className={`px-3 py-3 text-right tabular-nums whitespace-nowrap font-semibold ${record.grandTotal < 0 ? 'text-rose-800' : 'text-slate-900'}`} title="Suma sin IGV">{pen(record.grandTotal)}</td>
                          <td className="px-3 py-3 text-slate-500">
                            {record.updatedByName || record.createdByName || '—'}
                            <div className="text-xs">{formatBillingDateTime(record.updatedAt)}</div>
                          </td>
                          {canDiscard && (
                            <td className="px-3 py-3 text-right">
                              {record.status === 'void' ? (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    title="Volver a la lista"
                                    disabled={!!busy}
                                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 disabled:opacity-50"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void restoreRecord(record);
                                    }}
                                  >
                                    <RotateCcw size={15} />
                                    Restaurar
                                  </button>
                                  <button
                                    type="button"
                                    title="Eliminar del sistema"
                                    disabled={!!busy}
                                    className="inline-flex items-center gap-1 text-red-700 hover:text-red-900 disabled:opacity-50"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void deleteRecord(record);
                                    }}
                                  >
                                    <Trash2 size={15} />
                                    Eliminar
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  title="Enviar a la papelera"
                                  disabled={!!busy}
                                  className="inline-flex items-center gap-1 text-red-700 hover:text-red-900 disabled:opacity-50"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void discardRecord(record);
                                  }}
                                >
                                  <Trash2 size={15} />
                                  Papelera
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                        );
                      })}
                      {visibleIssuedNotes.map((note) => {
                        const source = records.find((record) => record.id === note.sourceBillingId);
                        const sourceCodes = issuedNoteSideCodes(note, 'source', records, runs);
                        const baseCodes = issuedNoteSideCodes(note, 'base', records, runs);
                        const signed = note.noteKind === 'credit' ? -Math.abs(note.amount) : Math.abs(note.amount);
                        const money = 'px-3 py-3 text-right tabular-nums whitespace-nowrap text-slate-700';
                        return (
                          <tr
                            key={`note-${note.id}`}
                            className="border-t border-slate-100 hover:bg-blue-50/50 cursor-pointer"
                            onClick={() => setSelectedIssuedNoteId(note.id)}
                          >
                            {canEdit && <td className="px-3 py-3" />}
                            <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                              {note.code ? (
                                <CopyableOsCode value={note.code} label="código" tone="code" />
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-3 font-medium text-slate-800">
                              {source ? formatPeriodLabel(source.periodMonth) : '—'}
                              <div className="text-xs font-normal text-slate-500">Corrida entre cálculos</div>
                            </td>
                            <td className="px-3 py-3 text-slate-800 min-w-[16rem]">
                              <div className="font-medium">{note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito'}</div>
                              {sourceCodes.length || baseCodes.length ? (
                                <div className="mt-1 flex flex-wrap items-center gap-1" onClick={(event) => event.stopPropagation()}>
                                  {sourceCodes.map((code) => (
                                    <CopyableOsCode key={`source-${code}`} value={code} label="código" tone="code" />
                                  ))}
                                  {sourceCodes.length && baseCodes.length ? <span className="text-xs text-slate-400">menos</span> : null}
                                  {baseCodes.map((code) => (
                                    <CopyableOsCode key={`base-${code}`} value={code} label="código" tone="code" />
                                  ))}
                                </div>
                              ) : (
                                <div className="text-xs font-normal text-slate-500">{note.itemDescription}</div>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <div className="text-slate-800">{note.clientName}</div>
                              <div className="text-xs text-slate-500">{note.unitName}</div>
                            </td>
                            <td className="px-3 py-3">
                              <StatusPill status="issued" />
                              <div className="mt-1">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${note.noteKind === 'credit' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                                  {note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito'}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                              {note.opalosisRegistration?.numeroOrdenServicio ? (
                                <CopyableOsCode value={note.opalosisRegistration.numeroOrdenServicio} />
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className={money}>—</td>
                            <td className={money}>—</td>
                            <td className={money}>—</td>
                            <td className={money}>—</td>
                            <td className={`px-3 py-3 text-right tabular-nums whitespace-nowrap font-semibold ${signed < 0 ? 'text-rose-800' : 'text-slate-900'}`}>{pen(signed)}</td>
                            <td className="px-3 py-3 text-slate-500">
                              {note.issuedByName || note.updatedByName || note.createdByName || '—'}
                              <div className="text-xs">{formatBillingDateTime(note.issuedAt || note.updatedAt)}</div>
                            </td>
                            {canDiscard && <td className="px-3 py-3" />}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            </>
            )}
          </>
        )}

        {editor && computed.error && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm space-y-2">
            <p className="font-medium">No se pudo calcular esta liquidación.</p>
            <p>{computed.error}</p>
            <button type="button" onClick={() => { setEditor(null); setBanner(null); }} className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-800 text-sm">
              Volver al listado
            </button>
          </div>
        )}

        {editor && computed.result && (
          <EditorView
            editor={editor}
            computed={computed.result}
            pendingChanges={pendingChanges}
            locked={locked}
            canEdit={canEdit}
            authorName={actor.name}
            busy={busy}
            banner={banner}
            tab={tab}
            setTab={setTab}
            workerQuery={workerQuery}
            setWorkerQuery={setWorkerQuery}
            appliedAttendanceKey={appliedAttendanceKey}
            onBack={() => {
              setEditor(null);
              setEditorCompare(false);
              setBanner(null);
            }}
            onPatchModel={patchModel}
            onPatchWorker={patchWorker}
            onAssignQuotePosition={assignQuotePosition}
            onPatchRates={patchRates}
            onSave={() => void save()}
            onSaveEssalud={() => void saveEssaludFixed()}
            onIssue={issueOs}
            onGroup={startGroupFromEditor}
            onCreditGroup={() => void issueGroupedCreditNote()}
            onReloadAudit={refreshOpenAudit}
            onOpenCreditNote={(id) => void openBillingById(id)}
            onArchive={archiveBilling}
            onReopen={reopenEditor}
            onVoid={voidEditor}
            onReload={() => void reloadPersonnel()}
            onRevertCalc={(workerId) => void revertManualCalc(workerId)}
            onRevertCell={(workerId, cell) => void revertManualCell(workerId, cell)}
            onRemember={() => void rememberConditions()}
            formulas={activeFormulas}
            quotes={quotes}
            onUseQuote={useQuote}
            onExport={(withFormulas) => {
              if (computed.result) void exportExcel(editor, computed.result, activeFormulas, withFormulas);
            }}
            onExportPdf={() => {
              if (computed.result) void exportPdf(editor, computed.result);
            }}
            onOpenHelp={onOpenHelp}
            onNotice={setBanner}
            onOpenCompare={() => {
              if (!editor.id) {
                setBanner('Guarde la liquidación antes de compararla con otro cálculo.');
                return;
              }
              setEditorCompare((open) => !open);
            }}
            compareSlot={
              editorCompare && editor.id ? (
                <BillingRunCompare
                  records={records}
                  runs={runs}
                  notes={notes}
                  notesError={notesError}
                  canEdit={canEdit}
                  busy={!!busy}
                  showForm
                  presetSourceId={editor.id}
                  contextUnitId={editor.unitId}
                  unsavedWarning={pendingChanges.length > 0}
                  onSave={(input) => void createAdjustmentNote(input)}
                  onIssue={(id) => void issueAdjustmentNote(id)}
                  onReopen={(id) => void updateNoteStatus(id, 'draft')}
                  onVoid={(id) => void updateNoteStatus(id, 'void')}
                  onExportPdf={(id) => void exportAdjustmentNote(id, 'pdf')}
                  onExportExcel={(id) => void exportAdjustmentNote(id, 'excel')}
                  onAttachPdf={(id) => void attachAdjustmentNotePdf(id)}
                  onOpenBilling={(id) => void openBillingById(id)}
                />
              ) : null
            }
          />
        )}

        {busy && (
          <div className="fixed bottom-4 right-4 bg-slate-900 text-white text-sm px-4 py-2 rounded-full shadow-lg flex items-center gap-2">
            <Loader2 size={16} className="animate-spin" /> {busy}
          </div>
        )}
      </div>
    </div>
  );
};

function canGroupBilling(record: ClientBillingRecord): boolean {
  return record.status === 'draft' && isGroupableInvoiceModel(record.model);
}

function groupMemberIds(model: ClientBillingModel): string[] {
  return [...new Set((model.osGroup?.members || []).map((member) => member.billingId).filter(Boolean))];
}

function anchorIssueSetup(record: ClientBillingRecord, fallbackDni: string) {
  const issue = record.model.opalosisIssue;
  return {
    osStartDate: record.model.osStartDate || '',
    osEndDate: record.model.osEndDate || '',
    serviceMonth: record.model.osServiceMonth || '',
    pesCode: (record.model.opalosisPesCode || '').trim(),
    workGroup: issue?.workGroup || '',
    businessLine: issue?.businessLine || '',
    opaloCompany: issue?.opaloCompany || '',
    makerDni: (issue?.makerDni || fallbackDni || '').trim(),
  };
}

function billingLineAmount(model: ClientBillingModel): number | null {
  try {
    const total = round2(computeBilling(model).grandTotal);
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

function GroupIssuePanel(props: {
  records: ClientBillingRecord[];
  anchorId: string;
  fallbackDni: string;
  busy: boolean;
  onAnchor: (id: string) => void;
  onCancel: () => void;
  onIssue: () => void;
}) {
  const anchor = props.records.find((record) => record.id === props.anchorId) || props.records[0];
  const setupError = anchor ? osSetupError(anchorIssueSetup(anchor, props.fallbackDni)) : null;
  const clients = new Set(props.records.map((record) => record.clientName.trim().toLocaleLowerCase('es')));
  const pesCodes = new Set(props.records.map((record) => (record.model.opalosisPesCode || '').trim()).filter(Boolean));
  const amounts = props.records.map((record) => billingLineAmount(record.model));
  const sum = amounts.every((amount) => amount !== null && amount > 0)
    ? round2(amounts.reduce((total, amount) => total + (amount || 0), 0))
    : null;
  const blocked = props.records.length < 2 || clients.size > 1 || !anchor || !!setupError || sum === null;

  return (
    <div className="border-b border-indigo-100 bg-indigo-50/60 p-3 space-y-3">
      <div>
        <p className="text-sm font-medium text-indigo-950">Agrupar liquidaciones en una orden</p>
        <p className="text-xs text-indigo-900 mt-1">
          La emisión crea una sola orden en OpaloSis, con una línea de costo por cada liquidación. En esta lista cada una sigue visible, marcada con la que se usó para consolidar. El PES, el mes de servicio, las fechas, el grupo, la línea y la empresa salen de esa liquidación.
        </p>
      </div>
      {props.records.length < 2 ? (
        <p className="text-sm text-indigo-950">Marque al menos dos borradores de factura del mismo cliente.</p>
      ) : (
        <ul className="space-y-2">
          {props.records.map((record) => {
            const amount = billingLineAmount(record.model);
            return (
              <li key={record.id} className="flex flex-wrap items-center gap-3 text-sm text-slate-800">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="billing-os-anchor"
                    checked={record.id === anchor?.id}
                    onChange={() => props.onAnchor(record.id)}
                  />
                  Usar para consolidar
                </label>
                {record.code ? <CopyableOsCode value={record.code} label="código" tone="code" /> : null}
                <span className="font-medium">{record.unitName}</span>
                <span>{record.title || record.model.title}</span>
                <span className="text-slate-500">{formatPeriodLabel(record.periodMonth)}</span>
                <span className="tabular-nums">{amount === null ? 'Sin cálculo' : pen(amount)}</span>
                {record.model.opalosisPesCode ? <span className="text-xs text-slate-500">PES {record.model.opalosisPesCode}</span> : null}
              </li>
            );
          })}
        </ul>
      )}
      {clients.size > 1 && <p className="text-sm text-red-700">Las liquidaciones marcadas no son del mismo cliente.</p>}
      {pesCodes.size > 1 && anchor && (
        <p className="text-sm text-indigo-950">
          Hay más de un PES. La orden se registra con el de {anchor.unitName} y cada línea lleva el total de su liquidación.
        </p>
      )}
      {setupError && anchor && <p className="text-sm text-red-700">{anchor.unitName} es la que consolida. {setupError} Ábrala, complete el dato y guarde.</p>}
      {sum !== null && <p className="text-sm text-slate-800">Total de la orden, sin IGV: <span className="font-semibold tabular-nums">{pen(sum)}</span></p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={props.onIssue}
          disabled={props.busy || blocked}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-60"
        >
          <Check size={16} /> Emitir orden agrupada
        </button>
        <button type="button" onClick={props.onCancel} className="px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-white">
          Cancelar
        </button>
      </div>
    </div>
  );
}

function osSetupError(input: {
  osStartDate: string;
  osEndDate: string;
  serviceMonth: string;
  pesCode: string;
  workGroup: string;
  businessLine: string;
  opaloCompany: string;
  makerDni: string;
}): string | null {
  if (!input.osStartDate || !input.osEndDate) return 'Indique el inicio y la entrega de la orden de servicio.';
  if (input.osEndDate < input.osStartDate) return 'La entrega de la orden de servicio no puede ser anterior al inicio.';
  if (!/^\d{4}-\d{2}$/.test(input.serviceMonth)) return 'Indique el mes de servicio.';
  if (!input.pesCode.trim()) return 'Indique el código PES de la unidad.';
  if (!input.workGroup || !input.businessLine || !input.opaloCompany) {
    return 'Elija el grupo de trabajo, la línea de negocio y la empresa que factura.';
  }
  const dni = input.makerDni.trim();
  if (dni.length < 8 || dni.length > 20) return 'El DNI de quien emite debe tener entre 8 y 20 caracteres.';
  return null;
}

function orderFieldGaps(model: ClientBillingModel) {
  const issue = model.opalosisIssue;
  const dni = (issue?.makerDni || '').trim();
  return {
    start: !model.osStartDate,
    end: !model.osEndDate,
    service: !/^\d{4}-\d{2}$/.test(model.osServiceMonth || ''),
    document: !issue?.documentKind,
    group: !issue?.workGroup,
    line: !issue?.businessLine,
    company: !issue?.opaloCompany,
    dni: dni.length < 8 || dni.length > 20,
  };
}

function OpalosisPesControl(props: {
  choices: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const known = props.choices.includes(props.value);
  return (
    <>
      {props.choices.length > 0 ? (
        <select
          className={fieldClass}
          value={known ? props.value : '__new__'}
          onChange={(event) => props.onChange(event.target.value === '__new__' ? '' : event.target.value)}
        >
          {props.choices.map((code) => (
            <option key={code} value={code}>{code}</option>
          ))}
          <option value="__new__">Otro código</option>
        </select>
      ) : null}
      {(props.choices.length === 0 || !known) && (
        <input
          className={fieldClass}
          value={props.value}
          placeholder="PES-20131211-01"
          onChange={(event) => props.onChange(event.target.value)}
        />
      )}
    </>
  );
}

function DraftOpalosisPes(props: {
  unitId: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [choices, setChoices] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    void loadUnitOpalosisSetup(props.unitId)
      .then((setup) => {
        if (!cancelled) setChoices(setup.pesChoices);
      })
      .catch(() => {
        if (!cancelled) setChoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [props.unitId]);
  return (
    <label className="text-xs text-slate-600" title="Elija uno ya usado en esta unidad o escriba el código de la propuesta en OpaloSis. Guarde para conservarlo.">
      Código PES de OpaloSis
      <OpalosisPesControl choices={choices} value={props.value} onChange={props.onChange} />
    </label>
  );
}

function MissingOrderFields(props: {
  editor: EditorState;
  canEdit: boolean;
  onPatchModel: (patch: Partial<ClientBillingModel>) => void;
}) {
  const { editor } = props;
  const issue = editor.model.opalosisIssue;
  const [pinned, setPinned] = useState<{ id: string; gaps: ReturnType<typeof orderFieldGaps> } | null>(null);
  const gaps = pinned && editor.id && pinned.id === editor.id ? pinned.gaps : null;

  useEffect(() => {
    if (!editor.id) return;
    setPinned({ id: editor.id, gaps: orderFieldGaps(editor.model) });
  }, [editor.id]);

  if (!gaps || editor.status !== 'draft' || !props.canEdit || isHistoricalBilling(editor.model)) return null;
  const anyMissing = gaps.start || gaps.end || gaps.service || gaps.document || gaps.group || gaps.line || gaps.company || gaps.dni;
  if (!anyMissing) return null;

  const patchIssue = (patch: Partial<OpalosisIssueSettings>) => {
    props.onPatchModel({
      opalosisIssue: {
        documentKind: patch.documentKind || issue?.documentKind || ('' as OpalosisDocumentKind),
        workGroup: issue?.workGroup || '',
        businessLine: issue?.businessLine || '',
        opaloCompany: issue?.opaloCompany || '',
        makerDni: issue?.makerDni || '',
        ...patch,
        positionLabel: OPALOSIS_POSITION,
        clientApplicant: 'first',
      },
    });
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
      <p className="text-sm text-amber-950">
        Esta liquidación ya estaba creada y le faltan datos para enviarla a OpaloSis. Complete solo lo que aparece aquí. El inicio y la entrega no son el corte de asistencia.
      </p>
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
        {gaps.service && (
          <label className="text-sm text-slate-600">
            Mes de servicio
            <ServiceMonthField value={editor.model.osServiceMonth || ''} onChange={(value) => props.onPatchModel({ osServiceMonth: value })} />
          </label>
        )}
        {(gaps.start || gaps.end) && (
          <>
            <label className="text-sm text-slate-600">
              Inicio de la orden de servicio
              <DateField value={editor.model.osStartDate || ''} onChange={(value) => props.onPatchModel({ osStartDate: value })} />
            </label>
            <label className="text-sm text-slate-600">
              Entrega de la orden de servicio
              <DateField value={editor.model.osEndDate || ''} onChange={(value) => props.onPatchModel({ osEndDate: value })} />
            </label>
          </>
        )}
        {gaps.document && (
          <label className="text-sm text-slate-600">
            Documento
            <select className={fieldClass} value={issue?.documentKind || ''} onChange={(event) => patchIssue({ documentKind: event.target.value as OpalosisDocumentKind })}>
              <option value="">Seleccione</option>
              {(Object.keys(OPALOSIS_DOCUMENT_LABELS) as OpalosisDocumentKind[]).map((option) => (
                <option key={option} value={option}>{OPALOSIS_DOCUMENT_LABELS[option]}</option>
              ))}
            </select>
          </label>
        )}
        {gaps.group && (
          <label className="text-sm text-slate-600">
            Grupo de trabajo
            <select className={fieldClass} value={issue?.workGroup || ''} onChange={(event) => patchIssue({ workGroup: event.target.value })}>
              <option value="">Seleccione</option>
              {OPALOSIS_WORK_GROUPS.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
        )}
        {gaps.line && (
          <label className="text-sm text-slate-600">
            Línea de negocio
            <select className={fieldClass} value={issue?.businessLine || ''} onChange={(event) => patchIssue({ businessLine: event.target.value })}>
              <option value="">Seleccione</option>
              {OPALOSIS_BUSINESS_LINES.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
        )}
        {gaps.company && (
          <label className="text-sm text-slate-600">
            Factura Opalo
            <select className={fieldClass} value={issue?.opaloCompany || ''} onChange={(event) => patchIssue({ opaloCompany: event.target.value })}>
              <option value="">Seleccione</option>
              {OPALOSIS_COMPANIES.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
        )}
        {gaps.dni && (
          <label className="text-sm text-slate-600">
            DNI de quien emite
            <input className={fieldClass} maxLength={20} value={issue?.makerDni || ''} onChange={(event) => patchIssue({ makerDni: event.target.value })} />
          </label>
        )}
      </div>
    </div>
  );
}

function EditorView(props: {
  editor: EditorState;
  computed: BillingComputation;
  pendingChanges: { label: string; before: string; after: string }[];
  locked: boolean;
  canEdit: boolean;
  authorName: string;
  busy: string | null;
  banner: string | null;
  tab: TabId;
  setTab: (tab: TabId) => void;
  workerQuery: string;
  setWorkerQuery: (value: string) => void;
  onBack: () => void;
  onPatchModel: (patch: Partial<ClientBillingModel>) => void;
  onPatchWorker: (id: string, patch: Partial<BillingWorkerInput>) => void;
  onAssignQuotePosition: (workerId: string, positionId: string) => void;
  onPatchRates: (patch: Partial<BillingRates>) => void;
  onSave: () => void;
  onSaveEssalud: () => void;
  onIssue: (kind: 'invoice' | 'credit') => void;
  onGroup: () => void;
  onCreditGroup: () => void;
  onReloadAudit: () => Promise<void>;
  onOpenCreditNote: (billingId: string) => void;
  onArchive: () => void;
  onReopen: () => void;
  onVoid: () => void;
  onReload: () => void;
  onRevertCalc: (workerId?: string) => void;
  onRevertCell: (workerId: string, cell: BillingCalcCell) => void;
  onRemember: () => void;
  formulas?: BillingFormulaSet;
  quotes: QuoteRecord[];
  onUseQuote: (quoteId: string) => void;
  onExport: (withFormulas?: boolean) => void;
  onExportPdf: () => void;
  onOpenHelp?: () => void;
  onNotice: (message: string) => void;
  onOpenCompare: () => void;
  compareSlot: React.ReactNode;
  appliedAttendanceKey: string;
}) {
  const { editor, computed, locked } = props;
  const projection = usesQuoteSeats(editor.model);
  const quotePositions = quoteCatalogForBilling(editor.model, props.quotes, editor.status);
  const missingQuotePositions = workersMissingQuotePosition(editor.model, quotePositions);
  const compositionTotal = computed.laborTotal + computed.coverageTotal + computed.operationalTotal + computed.adminTotal + computed.profitAmount;
  const workerMap = new Map(computed.workers.map((worker) => [worker.id, worker]));
  const windowWorkers = workersInAttendanceWindow(editor.periodMonth, editor.model);
  const filteredWorkers = windowWorkers.filter((worker) => {
    const q = props.workerQuery.trim().toLowerCase();
    if (!q) return true;
    const assigned = quotePositions.find((position) => position.id === worker.quotePositionId);
    return `${worker.name} ${worker.unitPosition || ''} ${worker.position} ${assigned?.name || ''} ${worker.dni || ''}`.toLowerCase().includes(q);
  });
  const includedCount = windowWorkers.filter((worker) => worker.included).length;
  const [excelWithFormulas, setExcelWithFormulas] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [emitAs, setEmitAs] = useState<'invoice' | 'credit'>(editor.model.opalosisIssue?.documentKind === 'credit' ? 'credit' : 'invoice');
  const storedCredit = Boolean(editor.model.creditNoteSourceId);
  const showCreditAmount = storedCredit || (!locked && emitAs === 'credit') || (locked && editor.model.opalosisIssue?.documentKind === 'credit');
  const [sheetMode, setSheetMode] = useState<'costs' | 'attendance' | 'novedades'>('costs');
  const [dataOpen, setDataOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [showHours, setShowHours] = useState(false);
  const [laborNotesOpen, setLaborNotesOpen] = useState(false);
  const [nightView, setNightView] = useState<'real' | 'rolled'>('real');
  const rollOvertime = editor.model.rates.rollOvertimeIntoNightBonus === true;
  const showRolled = rollOvertime && nightView === 'rolled' && sheetMode === 'costs';
  const [glance, setGlance] = useState<BillingDayGlance | null>(null);
  const [glanceLoading, setGlanceLoading] = useState(false);
  const discountAwaitingReason = discountNeedsReason(editor.model.discount);
  const patchDiscount = (amount?: number, reason?: string) => {
    const current = editor.model.discount;
    const nextAmount = amount === undefined ? Number(current?.amount) || 0 : amount;
    const nextReason = reason === undefined ? current?.reason || '' : reason;
    if (!(Number(nextAmount) > 0) && !nextReason.trim()) {
      props.onPatchModel({ discount: undefined });
      return;
    }
    props.onPatchModel({
      discount: {
        amount: Number.isFinite(nextAmount) ? nextAmount : 0,
        reason: nextReason,
        authorName: props.authorName || 'Usuario',
        createdAt: new Date().toISOString(),
      },
    });
  };
  const [glanceError, setGlanceError] = useState<string | null>(null);
  const attendance = resolveAttendanceWindow(editor.periodMonth, editor.model.attendanceFrom, editor.model.attendanceTo);
  const attendanceError = attendanceWindowError(attendance.from, attendance.to);
  const attendanceStale = attendanceWindowKey(editor.periodMonth, attendance.from, attendance.to) !== props.appliedAttendanceKey;
  const attendanceDays = inclusiveDayCount(attendance.from, attendance.to);
  const crossesMonth = attendance.from.slice(0, 7) !== attendance.to.slice(0, 7);

  useEffect(() => {
    if (attendanceError && sheetMode !== 'costs') setSheetMode('costs');
  }, [attendanceError, sheetMode]);

  useEffect(() => {
    setHistoryOpen(false);
    setEmitAs(editor.model.creditNoteSourceId || editor.model.opalosisIssue?.documentKind === 'credit' ? 'credit' : 'invoice');
  }, [editor.id, editor.model.creditNoteSourceId, editor.model.opalosisIssue?.documentKind, editor.model.issuedCreditNotes?.length]);

  useEffect(() => {
    if (sheetMode === 'costs') return;
    if (attendanceError) return;
    let cancelled = false;
    setGlanceLoading(true);
    setGlanceError(null);
    loadBillingDayGlance(editor.unitId, attendance.from, attendance.to)
      .then((data) => {
        if (!cancelled) setGlance(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) setGlanceError(error instanceof Error ? error.message : 'No se pudo leer la asistencia del corte.');
      })
      .finally(() => {
        if (!cancelled) setGlanceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sheetMode, editor.unitId, attendance.from, attendance.to, attendanceError]);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
      <div className="shrink-0 flex flex-col xl:flex-row xl:items-center justify-between gap-2">
        <div className="min-w-0">
          <button type="button" onClick={props.onBack} className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 mb-1">
            <ArrowLeft size={14} /> Volver al listado
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold text-slate-900 leading-tight">{editor.clientName}</h1>
            {editor.code ? <CopyableOsCode value={editor.code} label="código" tone="code" /> : null}
            <StatusPill status={editor.status} historical={isHistoricalBilling(editor.model)} />
            {editor.model.opalosisIssue?.documentKind === 'credit' && (
              <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-rose-100 text-rose-800">Nota de crédito</span>
            )}
            {isHistoricalBilling(editor.model) && editor.status !== 'archived' && (
              <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-indigo-100 text-indigo-800">Histórica</span>
            )}
            {billingOsNumber(editor.model) ? (
              <CopyableOsCode value={billingOsNumber(editor.model)} />
            ) : null}
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${projection ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800'}`}>
              {billingKindLabel(editor.model)}
            </span>
            {props.pendingChanges.length > 0 && editor.status === 'draft' && (
              <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">{props.pendingChanges.length} cambios sin guardar</span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1" title={`${editor.unitName} · ${formatPeriodLabel(editor.periodMonth)}`}>
            {editor.unitName} · {formatPeriodLabel(editor.periodMonth)}
            {projection
              ? ` · Proyección${editor.model.sourceQuoteCode ? ` ${editor.model.sourceQuoteCode}` : ''}`
              : ` · Corte ${formatAttendanceRange(attendance.from, attendance.to)}`}
            {editor.model.osServiceMonth ? ` · Servicio ${formatPeriodLabel(editor.model.osServiceMonth)}` : ''}
            {editor.model.osStartDate && editor.model.osEndDate
              ? ` · Orden ${formatAttendanceDate(editor.model.osStartDate)} – ${formatAttendanceDate(editor.model.osEndDate)}`
              : ''}
            {editor.model.opalosisPesCode ? ` · PES ${editor.model.opalosisPesCode}` : ''}
            {!projection && editor.model.sourceQuoteCode ? ` · Propuesta ${editor.model.sourceQuoteCode}` : ''}
            {editor.updatedByName ? ` · Último guardado por ${editor.updatedByName}` : ''}
            {editor.issuedByName ? ` · Emitida por ${editor.issuedByName}` : ''}
            {editor.archivedByName ? ` · ${isHistoricalBilling(editor.model) ? 'Histórica guardada' : 'Cerrada'} por ${editor.archivedByName}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 cursor-pointer"
            title="Al descargar, el Excel trae las fórmulas de cada monto. En Cálculo y Parámetros se ve cómo se obtiene cada cifra."
          >
            <input type="checkbox" checked={excelWithFormulas} onChange={(event) => setExcelWithFormulas(event.target.checked)} />
            Con fórmulas
          </label>
          <button
            type="button"
            onClick={() => props.onExport(excelWithFormulas)}
            title={
              excelWithFormulas
                ? 'Descargar Excel con las fórmulas de cada monto. Cálculo y Parámetros muestran cómo se obtiene cada cifra.'
                : 'Descargar Excel listo para imprimir en una hoja horizontal'
            }
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs hover:bg-slate-50"
          >
            <Download size={16} /> {excelWithFormulas ? 'Excel con fórmulas' : 'Excel'}
          </button>
          <button
            type="button"
            onClick={() => props.onExportPdf()}
            title="Descargar el PDF de esta liquidación. Al emitir, el mismo archivo se adjunta a la orden en OpaloSis."
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs hover:bg-slate-50"
          >
            <FileText size={16} /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              setHistoryOpen(true);
              if (editor.id) void props.onReloadAudit();
            }}
            title="Cierres, reaperturas y cada cambio guardado de esta liquidación"
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs hover:bg-slate-50"
          >
            <History size={16} /> Historial
          </button>
          {editor.id && (
            <button type="button" onClick={props.onOpenCompare} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs hover:bg-slate-50">
              <ArrowLeftRight size={16} /> Corrida
            </button>
          )}
          {(editor.status === 'issued' || editor.status === 'archived') && props.canEdit && (
            <>
              {editor.status === 'issued' &&
                (editor.model.osGroup?.members.length || 0) > 1 &&
                editor.model.opalosisIssue?.documentKind !== 'credit' &&
                !editor.model.creditNoteSourceId && (
                <button
                  type="button"
                  onClick={props.onCreditGroup}
                  disabled={!!props.busy}
                  title="Crea una nota de crédito de esta orden, con una línea por cada liquidación del grupo"
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-900 text-xs disabled:opacity-60"
                >
                  <Receipt size={16} /> Nota de crédito de la orden
                </button>
              )}
              <button type="button" onClick={props.onReopen} className="px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs">
                Reabrir para corregir
              </button>
            </>
          )}
          {editor.status === 'draft' && props.canEdit && (
            <>
              <button type="button" onClick={props.onSave} disabled={!!props.busy} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs disabled:opacity-60">
                <Save size={16} /> Guardar
              </button>
              {isGroupableInvoiceModel(editor.model) && !storedCredit && !isHistoricalBilling(editor.model) && (
                <button
                  type="button"
                  onClick={props.onGroup}
                  disabled={!!props.busy}
                  title="Vuelve al listado para marcar otras liquidaciones y emitirlas en una sola orden"
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-900 text-xs disabled:opacity-60"
                >
                  <Link2 size={16} /> Agrupar con otras
                </button>
              )}
              {!isHistoricalBilling(editor.model) && (
              <button
                type="button"
                onClick={() => props.onIssue(storedCredit ? 'credit' : emitAs)}
                disabled={!!props.busy}
                title={
                  storedCredit
                    ? 'Vuelve a emitir esta nota de crédito. El subtotal, el IGV y el total quedan en negativo.'
                    : emitAs === 'credit'
                      ? 'Crea una liquidación independiente como nota de crédito. El subtotal, el IGV y el total quedan en negativo. Esta queda abierta.'
                      : 'Emite esta liquidación como factura. El total sale en positivo.'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-white text-xs disabled:opacity-60 ${emitAs === 'credit' || storedCredit ? 'bg-rose-700' : 'bg-blue-600'}`}
              >
                <Check size={16} /> {emitAs === 'credit' || storedCredit ? 'Emitir nota de crédito' : 'Emitir factura'}
              </button>
              )}
              <button
                type="button"
                onClick={props.onArchive}
                disabled={!!props.busy}
                title={
                  isHistoricalBilling(editor.model)
                    ? 'Guarda la liquidación histórica, sin crear una orden en OpaloSis. Queda para corridas entre cálculos.'
                    : 'Cierra la liquidación sin crear una orden en OpaloSis. Queda para corridas entre cálculos y como base de liquidaciones nuevas.'
                }
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs disabled:opacity-60"
              >
                <Archive size={16} /> {isHistoricalBilling(editor.model) ? 'Guardar en histórico' : 'Cerrar sin emitir'}
              </button>
            </>
          )}
          {editor.id && editor.status !== 'void' && props.canEdit && (
            <button type="button" onClick={props.onVoid} className="px-2 py-1 rounded-lg text-xs text-red-600 hover:bg-red-50">
              Anular
            </button>
          )}
        </div>
      </div>

      <MissingOrderFields editor={editor} canEdit={props.canEdit} onPatchModel={props.onPatchModel} />
      {editor.model.osGroup && editor.model.osGroup.members.length > 1 && (
        <div className="shrink-0 bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-sm text-indigo-950 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {editor.model.opalosisRegistration?.numeroOrdenServicio ? (
              <CopyableOsCode value={editor.model.opalosisRegistration.numeroOrdenServicio} />
            ) : null}
            <p className="font-medium">
              {osGroupSummary(editor.model.osGroup, editor.id || '')}
            </p>
          </div>
          <ul className="space-y-1">
            {editor.model.osGroup.members.map((member) => (
              <li key={member.billingId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span>
                  {member.billingId === editor.model.osGroup?.anchorBillingId ? 'Consolidó · ' : ''}
                  {member.unitName} · {member.title} · {formatPeriodLabel(member.periodMonth)}
                </span>
                <span className="tabular-nums">{pen(member.amount)}</span>
                {member.billingId !== editor.id && (
                  <button type="button" className="text-indigo-800 underline" onClick={() => props.onOpenCreditNote(member.billingId)}>
                    Abrir
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {editor.status === 'issued' && (
        <Banner
          tone="info"
          text={
            editor.model.osGroup && editor.model.osGroup.members.length > 1
              ? 'Esta liquidación quedó cerrada en una emisión agrupada. Para cambiar un monto hay que reabrir el grupo: vuelven a borrador todas las liquidaciones de esa orden.'
              : `Emitir guardó el cálculo y dejó esta liquidación cerrada.${
                  editor.model.opalosisIssue
                    ? ` Se registró como ${OPALOSIS_DOCUMENT_LABELS[editor.model.opalosisIssue.documentKind]}, grupo ${editor.model.opalosisIssue.workGroup}, ${editor.model.opalosisIssue.businessLine}, factura ${editor.model.opalosisIssue.opaloCompany}.`
                    : ''
                } Para cambiar un sueldo, un costo o la utilidad hay que reabrirla.`
          }
        />
      )}
      {editor.status === 'draft' && isHistoricalBilling(editor.model) && (
        <Banner
          tone="info"
          text="Esta liquidación es histórica. Usa los puestos de la propuesta, sin tareo ni novedades. Puede subir o bajar la cantidad de cada puesto. Queda para corridas entre cálculos y no se procesa en OpaloSis."
        />
      )}
      {editor.status === 'archived' && (
        <Banner
          tone="info"
          text={
            isHistoricalBilling(editor.model)
              ? 'Esta liquidación histórica está cerrada. No se envió a OpaloSis. Se puede restar en una corrida entre cálculos o elegir como base al armar una liquidación nueva. Para corregirla, reábrala.'
              : 'Esta liquidación está cerrada. No se envió a OpaloSis. Se puede restar en una corrida entre cálculos o elegir como base al armar una liquidación nueva. Para corregirla o emitirla, reábrala.'
          }
        />
      )}
      {props.banner && <Banner tone="info" text={props.banner} />}
      {props.compareSlot}

      <div className={`shrink-0 grid grid-cols-2 sm:grid-cols-3 gap-1.5 ${projection ? 'xl:grid-cols-5' : 'xl:grid-cols-6'}`}>
        {(
          [
            ['Laboral', computed.laborTotal, false],
            ...(projection ? [] : [['Coberturas', computed.coverageTotal, false] as [string, number, boolean]]),
            ['Operativo', computed.operationalTotal, false],
            ['Administrativo', computed.adminTotal, false],
            ['Utilidad', computed.profitAmount, false],
            ['Total sin IGV', showCreditAmount ? -Math.abs(computed.grandTotal) : computed.grandTotal, true],
          ] as [string, number, boolean][]
        ).map(([label, value, strong]) => (
          <div key={label} className={`rounded-lg border px-2.5 py-1 ${strong ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200'}`}>
            <div className={`text-[10px] uppercase tracking-wide ${strong ? 'text-slate-300' : 'text-slate-500'}`}>{label}</div>
            <div className={`text-sm font-semibold tabular-nums leading-tight ${strong ? '' : 'text-slate-900'}`}>{pen(value)}</div>
          </div>
        ))}
      </div>

      <div className={`flex-1 min-h-0 overflow-y-auto xl:overflow-hidden grid gap-2 items-start xl:items-stretch ${summaryOpen ? 'xl:grid-cols-[minmax(0,1fr)_16.5rem]' : 'xl:grid-cols-1'}`}>
        <div className="min-w-0 flex flex-col gap-2 xl:min-h-0 xl:overflow-hidden">
          <div className="shrink-0 bg-white border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setDataOpen((open) => !open)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left"
            >
              <ChevronDown size={14} className={`shrink-0 text-slate-500 transition-transform ${dataOpen ? 'rotate-180' : ''}`} />
              <span className="text-xs font-medium text-slate-800 truncate">{editor.model.title || 'Sin título'}</span>
              <span className="text-xs text-slate-500 truncate hidden sm:inline">{editor.model.serviceLabel}</span>
              {editor.model.opalosisPesCode && <span className="text-[11px] text-slate-500 shrink-0">PES {editor.model.opalosisPesCode}</span>}
              <span className="ml-auto text-[11px] font-medium text-blue-700 shrink-0">{dataOpen ? 'Ocultar datos' : 'Editar datos'}</span>
            </button>
            {dataOpen && (
              <div className="px-2.5 pb-2.5 grid sm:grid-cols-2 xl:grid-cols-4 gap-2 border-t border-slate-100 pt-2">
                <label className="text-xs text-slate-600">
                  Título de la facturación
                  <input className={fieldClass} disabled={locked} value={editor.model.title || ''} onChange={(event) => props.onPatchModel({ title: event.target.value })} />
                </label>
                <label className="text-xs text-slate-600">
                  Servicio facturado
                  <input className={fieldClass} disabled={locked} value={editor.model.serviceLabel || ''} onChange={(event) => props.onPatchModel({ serviceLabel: event.target.value })} />
                </label>
                <label className="text-xs text-slate-600">
                  Comentario de esta versión
                  <input
                    className={fieldClass}
                    disabled={locked}
                    placeholder="Ej. Ajuste de días o bono nocturno."
                    value={editor.model.comment || ''}
                    onChange={(event) => props.onPatchModel({ comment: event.target.value })}
                  />
                </label>
                {!locked && (
                  <DraftOpalosisPes
                    unitId={editor.unitId}
                    value={editor.model.opalosisPesCode || ''}
                    onChange={(value) => props.onPatchModel({ opalosisPesCode: value })}
                  />
                )}
                {isHistoricalBilling(editor.model) && (
                  <label className="text-xs text-slate-600">
                    Número de OS ya creada en OpaloSis
                    <input
                      className={fieldClass}
                      disabled={locked}
                      value={editor.model.historicalOsNumber || ''}
                      maxLength={40}
                      placeholder="Ej. OS-2025-00123"
                      onChange={(event) => props.onPatchModel({ historicalOsNumber: event.target.value })}
                    />
                  </label>
                )}
                {!props.locked && props.canEdit && props.quotes.length > 0 && (
                  <label className="text-xs text-slate-600 sm:col-span-2 xl:col-span-4">
                    {projection ? 'Cambiar propuesta' : 'Traer condiciones de una propuesta'}
                    <select
                      className={fieldClass}
                      value={editor.model.sourceQuoteId || ''}
                      onChange={(event) => {
                        const quoteId = event.target.value;
                        if (quoteId && quoteId !== editor.model.sourceQuoteId) props.onUseQuote(quoteId);
                      }}
                    >
                      <option value="">{editor.model.sourceQuoteId ? 'Mantener la actual' : 'Elegir propuesta…'}</option>
                      {props.quotes.map((quote) => (
                        <option key={quote.id} value={quote.id} title={quoteChoiceLabel(quote)}>
                          {quoteChoiceLabel(quote)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
          </div>

          {projection ? (
          <div className="shrink-0 bg-violet-50 border border-violet-200 rounded-xl p-3 text-sm text-violet-950">
            <p className="font-medium">{isHistoricalBilling(editor.model) ? 'Histórica desde la propuesta' : 'Proyección desde la propuesta'}</p>
            <p className="text-xs mt-1 text-violet-800">
              El costo laboral usa los puestos y la cantidad de {editor.model.sourceQuoteCode || 'la propuesta'}. Puede subir o bajar la cantidad de cada puesto. No se leen trabajadores, tareo ni novedades de la unidad.
            </p>
          </div>
          ) : (
          <div className={`shrink-0 bg-white border rounded-lg px-2.5 py-2 space-y-1.5 ${attendanceError || attendanceStale ? 'border-amber-300' : 'border-slate-200'}`}>
            <div className="flex flex-col lg:flex-row lg:items-end gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium text-slate-800">Corte de asistencia y novedades</p>
                  {props.onOpenHelp && (
                    <button type="button" onClick={props.onOpenHelp} title="Ayuda de la facturación" aria-label="Ayuda de la facturación" className="text-slate-500 hover:text-blue-700">
                      <HelpCircle size={14} />
                    </button>
                  )}
                  <p className="text-[11px] text-slate-500 truncate" title="Pulse el botón de ayuda para ver cómo se cuentan las faltas y los días.">
                    {attendanceDays} días{crossesMonth ? ', cruzando de un mes a otro' : ''}
                  </p>
                </div>
              </div>
              <label className="text-xs text-slate-600">
                Desde
                <DateField
                  disabled={locked}
                  value={attendance.from}
                  onChange={(value) => props.onPatchModel({ attendanceFrom: value, attendanceTo: editor.model.attendanceTo || attendance.to })}
                />
              </label>
              <label className="text-xs text-slate-600">
                Hasta
                <DateField
                  disabled={locked}
                  value={attendance.to}
                  onChange={(value) => props.onPatchModel({ attendanceFrom: editor.model.attendanceFrom || attendance.from, attendanceTo: value })}
                />
              </label>
              {!locked && (
                <button type="button" onClick={props.onReload} disabled={!!props.busy} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs whitespace-nowrap disabled:opacity-60">
                  <RefreshCw size={14} /> Recalcular faltas
                </button>
              )}
            </div>
            {attendanceError && <p className="text-xs text-red-700">{attendanceError}</p>}
            {attendanceStale && !attendanceError && (
              <p className="text-xs text-amber-800">El rango cambió. Recalcule las faltas para aplicar este corte a los días de cada trabajador.</p>
            )}
          </div>
          )}

          <div className="shrink-0 flex gap-1 overflow-x-auto items-center">
            {(
              [
                ['labor', `${projection ? 'Puestos' : 'Personal'} (${includedCount})`],
                ['ops', 'Operativo'],
                ['admin', 'Administrativo'],
                ['params', 'Parámetros'],
                ['trace', 'Trazabilidad'],
              ] as [TabId, string][]
            ).map(([id, label]) => {
              const notes = (editor.model.internalNotes || []).filter((note) => note.tab === id).length;
              return (
              <button
                key={id}
                type="button"
                onClick={() => props.setTab(id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap ${props.tab === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}
              >
                {label}
                {notes > 0 && (
                  <span className={`ml-1.5 inline-flex min-w-[1.1rem] justify-center rounded-full px-1 text-[10px] ${props.tab === id ? 'bg-white/20' : 'bg-slate-100 text-slate-600'}`} title="Notas internas">
                    {notes}
                  </span>
                )}
              </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSummaryOpen((open) => !open)}
              className="ml-auto px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              {summaryOpen ? 'Ocultar resumen' : 'Ver resumen'}
            </button>
          </div>

          {props.tab === 'labor' && (
            <>
            <section className="flex flex-col bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden h-[26rem] xl:h-auto xl:flex-1 xl:min-h-0">
              <div className="shrink-0 px-2.5 py-1.5 flex flex-col md:flex-row gap-2 md:items-center justify-between border-b border-slate-100">
                <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                  <Users size={14} className="shrink-0" />
                  <span className="truncate min-w-0" title={projection
                      ? 'Cada fila es un puesto de la propuesta. La cantidad multiplica el costo.'
                      : sheetMode === 'costs' && quotePositions.length
                        ? `El puesto de ${editor.model.sourceQuoteCode || 'la propuesta'} aporta sueldo, asignación, condición y bono. Las horas siguen el tareo.${missingQuotePositions.length ? ` Falta el puesto de ${missingQuotePositions.length}.` : ''}`
                      : sheetMode === 'costs'
                      ? showRolled
                        ? 'Vista de cliente: las horas extra nocturnas están dentro del bono nocturno. El costo no cambia.'
                        : 'Sueldo, días y cargas del corte. Lo amarillo fue ajustado a mano. Cálculo oculta las horas para dejar los montos a la vista.'
                      : sheetMode === 'attendance'
                        ? 'Asistencia del corte, por día. ✓ marcación completa, ½ incompleta, F falta o sin marcas, T tardanza.'
                        : 'Novedades de tareo del corte, con la misma clave que en la unidad.'}>
                    {projection
                      ? 'Puestos de la propuesta. La cantidad multiplica el costo.'
                      : sheetMode === 'costs' && quotePositions.length
                        ? `Puesto de ${editor.model.sourceQuoteCode || 'la propuesta'} por cargo o turno.${missingQuotePositions.length ? ` Falta elegir ${missingQuotePositions.length}.` : ''}`
                      : sheetMode === 'costs'
                      ? showRolled
                        ? 'Horas extra nocturnas dentro del bono nocturno.'
                        : showHours
                          ? 'Detalle completo de horas, bonos y cargas.'
                          : 'Cálculo: sueldo, días y montos. Abra Completo para las horas.'
                      : sheetMode === 'attendance'
                        ? 'Asistencia del corte, por día.'
                        : 'Novedades de tareo del corte.'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  {!projection && (
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    {(
                      [
                        ['costs', 'Costos'],
                        ['attendance', 'Asistencia'],
                        ['novedades', 'Novedades'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        disabled={id !== 'costs' && !!attendanceError}
                        title={id !== 'costs' && attendanceError ? attendanceError : undefined}
                        onClick={() => setSheetMode(id)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                          sheetMode === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                        } disabled:opacity-40`}
                      >
                        {id === 'costs' ? label : <span className="inline-flex items-center gap-1"><CalendarRange size={12} />{label}</span>}
                      </button>
                    ))}
                  </div>
                  )}
                  {sheetMode === 'costs' && (
                    <div className="inline-flex rounded-lg border border-sky-200 bg-sky-50 p-0.5" title="Cálculo deja sueldo, días y los montos a la vista. Completo también muestra las horas y los bonos.">
                      <button
                        type="button"
                        onClick={() => setShowHours(false)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${!showHours ? 'bg-white text-sky-950 shadow-sm' : 'text-sky-800 hover:text-sky-950'}`}
                      >
                        Cálculo
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHours(true)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${showHours ? 'bg-white text-sky-950 shadow-sm' : 'text-sky-800 hover:text-sky-950'}`}
                      >
                        Completo
                      </button>
                    </div>
                  )}
                  {rollOvertime && sheetMode === 'costs' && (
                    <div className="inline-flex rounded-lg border border-amber-200 bg-amber-50 p-0.5" title="Compare el cálculo real con el detalle que verá el cliente, donde las horas extra nocturnas están dentro del bono nocturno.">
                      {(
                        [
                          ['real', 'Detalle real'],
                          ['rolled', 'Bono acumulado'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setNightView(id)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                            nightView === id ? 'bg-white text-amber-950 shadow-sm' : 'text-amber-800 hover:text-amber-950'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  <input className="w-36 max-w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800" placeholder={projection ? 'Buscar puesto' : 'Buscar trabajador'} value={props.workerQuery} onChange={(event) => props.setWorkerQuery(event.target.value)} />
                  {!locked && (
                    <>
                      {!projection && (
                      <button type="button" onClick={props.onReload} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-sm whitespace-nowrap">
                        <RefreshCw size={14} /> Actualizar
                      </button>
                      )}
                      <button
                        type="button"
                        onClick={() => props.onRevertCalc()}
                        disabled={!!props.busy || !editor.model.workers.some((worker) => workerHasManualCalcChanges(worker, worker.quotePositionId ? quotePositions.find((position) => position.id === worker.quotePositionId) : undefined))}
                        title="Devuelve días, sueldos, horas e importes editados a mano al cálculo del sistema. Conserva descuentos, factor, vacaciones y adicionales."
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-sm whitespace-nowrap disabled:opacity-40"
                      >
                        <RotateCcw size={14} /> Volver al cálculo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = newBillingId();
                          props.onPatchModel({
                            workers: [
                              ...editor.model.workers,
                              {
                                id,
                                name: '',
                                position: '',
                                included: true,
                                origin: 'manual',
                                contractualSalary: 0,
                                daysWorked: 30,
                                calendarDays: 30,
                                absenceDays: 0,
                                coveredAbsenceDays: 0,
                                familyAllowance: 0,
                                workCondition: 0,
                                bonus: 0,
                                nightShift: false,
                                he25Hours: 0,
                                he25Manual: null,
                                he35Hours: 0,
                                he35Manual: null,
                                heNight25Hours: 0,
                                heNight25Manual: null,
                                heNight35Hours: 0,
                                heNight35Manual: null,
                                nightHours: 0,
                                nightManual: null,
                                vacationDays: 0,
                                socialBaseManual: false,
                                socialBase: 0,
                                discount: 0,
                                factor: 1,
                              },
                            ],
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-sm whitespace-nowrap"
                      >
                        <Plus size={14} /> {projection ? 'Agregar puesto' : 'Agregar'}
                      </button>
                    </>
                  )}
                </div>
              </div>
              {sheetMode === 'costs' ? (
                <LaborSheet
                  workers={filteredWorkers}
                  catalog={editor.model.workers}
                  lines={workerMap}
                  rates={editor.model.rates}
                  formulas={props.formulas}
                  locked={locked}
                  showRolled={showRolled}
                  showHours={showHours}
                  projection={projection}
                  quotePositions={quotePositions}
                  authorName={props.authorName}
                  onPatchWorker={props.onPatchWorker}
                  onRevertWorker={(workerId) => props.onRevertCalc(workerId)}
                  onRevertCell={props.onRevertCell}
                  onApplyDiscounts={(patches) => {
                    const byId = new Map(patches.map((item) => [item.id, item]));
                    props.onPatchModel({
                      workers: editor.model.workers.map((worker) => {
                        const patch = byId.get(worker.id);
                        return patch ? { ...worker, discount: patch.discount, discountNote: patch.note || undefined } : worker;
                      }),
                    });
                  }}
                  onNotice={props.onNotice}
                  onAssignQuotePosition={props.onAssignQuotePosition}
                  onRemove={(id) => props.onPatchModel({ workers: editor.model.workers.filter((item) => item.id !== id) })}
                />
              ) : (
                <DayGlanceSheet
                  mode={sheetMode}
                  workers={filteredWorkers}
                  glance={glance}
                  loading={glanceLoading}
                  error={glanceError}
                />
              )}
            </section>
            {!projection && (
              <section className="shrink-0 bg-white border border-slate-200 rounded-xl px-3 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-800">Coberturas por retenes</h3>
                  <span className="text-xs font-semibold tabular-nums text-slate-900">{pen(computed.coverageTotal)}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Cada falta cubierta se resta del titular. El costo de ese día pasa a esta categoría, sin el nombre del trabajador.
                </p>
                {computed.coverage.length ? (
                  <ul className="mt-1.5 space-y-0.5">
                    {computed.coverage.map((line) => (
                      <li key={line.id} className="flex items-baseline justify-between gap-2 text-xs text-slate-700">
                        <span>
                          {line.description}
                          {line.quantity ? ` · ${line.quantity} ${line.quantity === 1 ? 'día' : 'días'}` : ''}
                        </span>
                        <span className="tabular-nums">{pen(line.amount)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-400">En este corte no hay faltas cubiertas.</p>
                )}
              </section>
            )}
            {laborNotesOpen ? (
              <div className="shrink-0 max-h-40 overflow-y-auto">
                <CostBitacora
                  tab="labor"
                  notes={editor.model.internalNotes}
                  locked={locked}
                  authorName={props.authorName}
                  onChange={(internalNotes) => props.onPatchModel({ internalNotes })}
                />
                <button type="button" onClick={() => setLaborNotesOpen(false)} className="mt-1 text-[11px] text-slate-500 hover:text-slate-800">
                  Ocultar bitácora
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLaborNotesOpen(true)}
                className="shrink-0 text-left text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1"
              >
                Bitácora interna
                {(editor.model.internalNotes || []).some((note) => note.tab === 'labor')
                  ? ` (${(editor.model.internalNotes || []).filter((note) => note.tab === 'labor').length})`
                  : ''}
              </button>
            )}
            </>
          )}

          {props.tab === 'ops' && (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2">
            <LinesEditor
              title="Costos operativos"
              hint="Materiales, equipos o maquinaria del mes. Si el ítem viene de una propuesta, el monto es cantidad × precio unitario × frecuencia. Al escribir un monto, ese detalle deja de aplicar."
              lines={editor.model.operational}
              kinds={OPS_KINDS}
              locked={locked}
              computed={computed.operational}
              onChange={(operational) => props.onPatchModel({ operational })}
            />
            <CostBitacora
              tab="ops"
              notes={editor.model.internalNotes}
              locked={locked}
              authorName={props.authorName}
              onChange={(internalNotes) => props.onPatchModel({ internalNotes })}
            />
            </div>
          )}

          {props.tab === 'admin' && (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-3">
              <section className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-600">
                <p className="font-medium text-slate-800 mb-2">Costo financiero</p>
                <p>
                  {describeFormula('financiero', props.formulas)} Resultado: <strong>{pen(computed.financialAmount)}</strong>.
                </p>
                <div className="grid sm:grid-cols-2 gap-3 mt-3">
                  <label>
                    Tasa anual (%)
                    <input className={fieldClass} type="number" step="0.1" disabled={locked} value={Number((editor.model.rates.financialAnnualRate * 100).toFixed(4))} onChange={(event) => props.onPatchRates({ financialAnnualRate: (Number(event.target.value) || 0) / 100 })} />
                  </label>
                  <label>
                    Días financiados
                    <input className={fieldClass} type="number" step="1" disabled={locked} value={editor.model.rates.financialDays} onChange={(event) => props.onPatchRates({ financialDays: Number(event.target.value) || 0 })} />
                  </label>
                </div>
              </section>
              <AdminCostLines
                title="Gastos administrativos"
                hint="Cada categoría admite las líneas que necesite. En cada línea puede armar un detalle de concepto, costo unitario y cantidad: el monto es la suma de unitario × cantidad. Si no usa detalle, escriba el monto entero. El costo financiero puede seguir la fórmula o un monto que usted escriba."
                lines={editor.model.administrative}
                kinds={ADMIN_KINDS}
                locked={locked}
                amounts={computed.administrative}
                total={computed.adminTotal}
                allowFormulaToggle
                onChange={(administrative) => props.onPatchModel({ administrative })}
              />
              <CostBitacora
                tab="admin"
                notes={editor.model.internalNotes}
                locked={locked}
                authorName={props.authorName}
                onChange={(internalNotes) => props.onPatchModel({ internalNotes })}
              />
            </div>
          )}

          {props.tab === 'params' && (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2">
            <ParametersPanel
              rates={editor.model.rates}
              partTime={scheduleMix(editor.model.workers) === 'mixed' ? normalizePartTimeRates(editor.model.partTimeRates, editor.model.rates) : null}
              formulas={props.formulas}
              considerations={editor.model.considerations}
              locked={locked}
              essaludLocked={!props.canEdit || editor.status === 'void' || editor.status === 'archived'}
              issued={editor.status === 'issued'}
              saved={Boolean(editor.id)}
              onRates={props.onPatchRates}
              onPartTime={(patch) => {
                const current = normalizePartTimeRates(editor.model.partTimeRates, editor.model.rates);
                props.onPatchModel({ partTimeRates: { ...current, ...patch } });
              }}
              onConsiderations={(considerations) => props.onPatchModel({ considerations })}
              onRemember={props.onRemember}
              onSaveEssalud={props.onSaveEssalud}
              canEdit={props.canEdit}
              busy={!!props.busy}
            />
            <CostBitacora
              tab="params"
              notes={editor.model.internalNotes}
              locked={locked}
              authorName={props.authorName}
              onChange={(internalNotes) => props.onPatchModel({ internalNotes })}
            />
            </div>
          )}

          {props.tab === 'trace' && (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-3">
              <TracePanel editor={editor} pendingChanges={props.pendingChanges} />
              <CostBitacora
                tab="trace"
                notes={editor.model.internalNotes}
                locked={locked}
                authorName={props.authorName}
                onChange={(internalNotes) => props.onPatchModel({ internalNotes })}
              />
            </div>
          )}
        </div>

        {summaryOpen && (
        <aside className="min-w-0 bg-white border border-slate-200 rounded-xl shadow-sm p-3 space-y-2 xl:min-h-0 xl:overflow-y-auto">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Resumen del mes</h2>
            <p className="text-[11px] text-slate-400 mt-0.5">El porcentaje es la parte de cada rubro en el total antes del descuento.</p>
            {editor.code ? (
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                <p className="text-[11px] font-medium text-slate-700">Código OpsFlow</p>
                <div className="mt-1">
                  <CopyableOsCode value={editor.code} label="código" tone="code" />
                </div>
              </div>
            ) : null}
            {billingOsNumber(editor.model) ? (
              <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1.5">
                <p className="text-[11px] font-medium text-indigo-800">
                  {isHistoricalBilling(editor.model) ? 'OS histórica en OpaloSis' : 'Orden OpaloSis'}
                </p>
                <div className="mt-1">
                  <CopyableOsCode value={billingOsNumber(editor.model)} />
                </div>
              </div>
            ) : null}
          </div>
          <SummaryRow label="Costo laboral" value={computed.laborTotal} share={share(computed.laborTotal, compositionTotal)} />
          {!projection && <SummaryRow label="Coberturas por retenes" value={computed.coverageTotal} share={share(computed.coverageTotal, compositionTotal)} />}
          <SummaryRow label="Costo operativo" value={computed.operationalTotal} share={share(computed.operationalTotal, compositionTotal)} />
          <SummaryRow label="Gastos administrativos" value={computed.adminTotal} share={share(computed.adminTotal, compositionTotal)} />
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <label className="text-xs text-slate-500 block">
              Utilidad
              <select className={fieldClass} disabled={locked} value={editor.model.rates.profitMode} onChange={(event) => props.onPatchRates({ profitMode: event.target.value as BillingRates['profitMode'] })}>
                <option value="margin_on_price">Margen sobre el precio de venta</option>
                <option value="markup_on_cost">Recargo sobre el costo</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-500">
                Tasa %
                <input className={fieldClass} type="number" step="0.1" disabled={locked} value={Number((editor.model.rates.profitRate * 100).toFixed(4))} onChange={(event) => props.onPatchRates({ profitRate: (Number(event.target.value) || 0) / 100 })} />
              </label>
              <label className="text-xs text-slate-500">
                Base
                <select className={fieldClass} disabled={locked} value={editor.model.rates.profitBase} onChange={(event) => props.onPatchRates({ profitBase: event.target.value as BillingRates['profitBase'] })}>
                  <option value="all">Todo el costo</option>
                  <option value="labor">Solo laboral</option>
                </select>
              </label>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug line-clamp-2" title={`${describeFormula('baseUtilidad', props.formulas)} ${describeFormula('utilidad', props.formulas)}`}>
              {describeFormula('utilidad', props.formulas)}
            </p>
            <SummaryRow label="Utilidad" value={computed.profitAmount} share={share(computed.profitAmount, compositionTotal)} />
          </div>
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <label className="text-xs text-slate-500 block">
              Descuento (S/)
              <input
                className={fieldClass}
                type="number"
                min="0"
                step="0.01"
                disabled={locked}
                value={editor.model.discount?.amount ? editor.model.discount.amount : ''}
                placeholder="0.00"
                onChange={(event) => {
                  const raw = event.target.value;
                  patchDiscount(raw === '' ? 0 : Math.max(0, Number(raw) || 0));
                }}
              />
            </label>
            <label className="text-xs text-slate-500 block">
              Justificación del descuento
              <textarea
                className={`${fieldClass} min-h-12`}
                disabled={locked}
                value={editor.model.discount?.reason || ''}
                placeholder="Por qué se descuenta este monto en esta liquidación."
                onChange={(event) => patchDiscount(undefined, event.target.value)}
              />
            </label>
            {discountAwaitingReason && (
              <p className="text-xs text-red-700">Escriba la justificación. Sin ese texto el descuento no resta ni se guarda.</p>
            )}
            {computed.discountAmount > 0 && (
              <div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">Descuento aplicado</span>
                  <span className="font-medium text-red-700">− {pen(computed.discountAmount)}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{editor.model.discount?.reason?.trim()}</p>
                {editor.model.discount?.authorName && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    {editor.model.discount.authorName}
                    {editor.model.discount.createdAt ? ` · ${formatBillingDateTime(editor.model.discount.createdAt)}` : ''}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="border-t border-slate-100 pt-3 space-y-2">
            {(editor.model.issuedCreditNotes || []).length > 0 && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 space-y-1">
                <p className="text-xs font-medium text-rose-900">
                  {editor.status === 'draft'
                    ? 'La nota de crédito ya se emitió. Esta liquidación sigue abierta para la factura de corrección.'
                    : 'Se emitió una nota de crédito de esta orden. Esta liquidación sigue cerrada.'}
                </p>
                {(editor.model.issuedCreditNotes || []).map((note) => (
                  <div key={note.billingId} className="flex flex-wrap items-center gap-1 text-xs text-rose-800">
                    <CopyableOsCode value={note.numeroOrdenServicio} />
                    <button
                      type="button"
                      onClick={() => props.onOpenCreditNote(note.billingId)}
                      className="text-left underline"
                    >
                      {pen(note.signedAmount)}
                      {note.issuedAt ? ` · ${formatBillingDateTime(note.issuedAt)}` : ''}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {!locked && !storedCredit && (
              <div>
                <p className="text-xs font-medium text-slate-700">Qué se va a emitir</p>
                <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setEmitAs('invoice')}
                    className={`px-2 py-1.5 rounded-md text-xs font-medium ${emitAs === 'invoice' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                  >
                    Factura
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmitAs('credit')}
                    className={`px-2 py-1.5 rounded-md text-xs font-medium ${emitAs === 'credit' ? 'bg-white text-rose-800 shadow-sm' : 'text-slate-500'}`}
                  >
                    Nota de crédito
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                  {emitAs === 'credit'
                    ? 'El subtotal, el IGV y el total quedan en negativo. OpaloSis la registra como nota de crédito y el precio se envía en positivo. Se crea otra liquidación y esta queda abierta.'
                    : 'El total sale en positivo. Se emite esta misma liquidación.'}
                </p>
              </div>
            )}
            {storedCredit && (
              <p className="text-[11px] text-rose-800">Esta liquidación es la nota de crédito. El total queda en negativo.</p>
            )}
            <div className="flex justify-between text-sm text-slate-500">
              <span>Total sin IGV</span>
              <span className={`text-lg font-bold ${showCreditAmount ? 'text-rose-800' : 'text-slate-900'}`}>{pen(showCreditAmount ? -Math.abs(computed.grandTotal) : computed.grandTotal)}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-500 mt-1">
              <span>IGV {Number((editor.model.rates.igvRate * 100).toFixed(2))}%</span>
              <span>{pen(showCreditAmount ? -Math.abs(computed.igvAmount) : computed.igvAmount)}</span>
            </div>
            <div className="flex justify-between text-sm mt-1">
              <span className="text-slate-600">Total con IGV</span>
              <span className={`font-semibold ${showCreditAmount ? 'text-rose-800' : 'text-slate-800'}`}>{pen(showCreditAmount ? -Math.abs(computed.totalWithIgv) : computed.totalWithIgv)}</span>
            </div>
          </div>
        </aside>
        )}
      </div>
      {historyOpen && createPortal(
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setHistoryOpen(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl my-8" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 p-4 border-b border-slate-100">
              <div>
                <h2 className="font-semibold text-slate-900">Historial de la liquidación</h2>
                <p className="text-sm text-slate-500 mt-1">Cierres, reaperturas y cada cambio guardado. Un cierre es una emisión o un archivo. Reabrir la devuelve a borrador.</p>
              </div>
              <button type="button" onClick={() => setHistoryOpen(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-700">
                Cerrar
              </button>
            </div>
            <div className="p-4 max-h-[70vh] overflow-y-auto">
              <TracePanel editor={editor} pendingChanges={props.pendingChanges} embedded />
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

const GLANCE_TONE: Record<string, string> = {
  ok: 'bg-emerald-50 text-emerald-800',
  warn: 'bg-amber-50 text-amber-800',
  bad: 'bg-red-50 text-red-700',
  muted: 'bg-slate-50 text-slate-600',
};

const GLANCE_WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function WorkerTenure(props: { worker: BillingWorkerInput }) {
  if (props.worker.origin === 'manual' && !props.worker.startDate && !props.worker.endDate) return null;
  return (
    <div className="text-[10px] leading-tight tabular-nums text-slate-500 whitespace-nowrap">
      Inicio {formatBillingDate(props.worker.startDate) || '—'}
      <span className="mx-1 text-slate-300">·</span>
      Cese {formatBillingDate(props.worker.endDate) || '—'}
    </div>
  );
}

function glanceDayParts(iso: string): { day: string; weekday: string; month: string } {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1);
  return {
    day: String(day || 0).padStart(2, '0'),
    weekday: GLANCE_WEEKDAYS[date.getDay()] || '',
    month: String(month || 0).padStart(2, '0'),
  };
}

function DayGlanceSheet(props: {
  mode: 'attendance' | 'novedades';
  workers: BillingWorkerInput[];
  glance: BillingDayGlance | null;
  loading: boolean;
  error: string | null;
}) {
  if (props.loading && !props.glance) {
    return (
      <div className="p-8 text-sm text-slate-500 flex items-center justify-center gap-2">
        <Loader2 size={16} className="animate-spin" /> Leyendo el corte…
      </div>
    );
  }
  if (props.error) {
    return <div className="p-6 text-sm text-red-700">{props.error}</div>;
  }
  if (!props.glance) {
    return <div className="p-6 text-sm text-slate-500">Elija Asistencia o Novedades para ver el corte.</div>;
  }
  if (props.workers.length === 0) {
    return <div className="p-6 text-sm text-slate-500">No hay personal para este filtro.</div>;
  }
  const cells = props.mode === 'attendance' ? props.glance.attendance : props.glance.novedades;
  const head = 'sticky top-0 z-30 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-500 text-center px-1 py-2 border-b border-slate-200';
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {props.mode === 'novedades' && props.glance.legend.length > 0 && (
        <div className="shrink-0 px-3 py-2 flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/80">
          {props.glance.legend.map((item) => (
            <span key={`${item.code}-${item.name}`} className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-full px-2 py-0.5">
              <span>{item.icon}</span>
              <span className="font-medium">{item.code}</span>
              <span className="text-slate-400">{item.name}</span>
            </span>
          ))}
        </div>
      )}
      {props.loading && (
        <div className="px-3 py-1.5 text-[11px] text-slate-500 border-b border-slate-100">Actualizando el corte…</div>
      )}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="min-w-max border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className={`${head} sticky left-0 z-40 text-left min-w-[180px] px-2`}>Trabajador</th>
              {props.glance.days.map((iso) => {
                const parts = glanceDayParts(iso);
                return (
                  <th key={iso} className={`${head} min-w-[3.2rem]`} title={formatBillingDate(iso)}>
                    <div className="font-normal normal-case text-slate-400">{parts.weekday}</div>
                    <div>{parts.day}/{parts.month}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {props.workers.map((worker) => {
              const row = worker.resourceId ? cells[worker.resourceId] : undefined;
              return (
                <tr key={worker.id} className={worker.included ? '' : 'opacity-50'}>
                  <td className="sticky left-0 z-20 bg-white px-2 py-1 border-t border-slate-100 min-w-[180px]">
                    <div className="font-medium text-slate-800 truncate max-w-[200px]">{worker.name || 'Sin nombre'}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {worker.unitPosition || worker.position || (worker.resourceId ? '' : 'Manual, sin ficha')}
                      {worker.quotePositionId && worker.position && worker.position !== (worker.unitPosition || '') ? ` · se liquida como ${worker.position}` : ''}
                    </div>
                    <WorkerTenure worker={worker} />
                  </td>
                  {props.glance.days.map((iso) => {
                    const cell = row?.[iso];
                    if (!worker.resourceId) {
                      return <td key={iso} className="border-t border-slate-100 bg-slate-50/40" />;
                    }
                    return (
                      <td key={iso} className="border-t border-slate-100 p-0.5 text-center align-middle" title={cell?.title || iso}>
                        {cell ? (
                          <span className={`inline-flex min-w-[1.7rem] justify-center rounded px-0.5 py-0.5 leading-none ${GLANCE_TONE[cell.tone] || ''}`}>
                            {cell.text}
                          </span>
                        ) : (
                          <span className="text-slate-200">·</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const colCount = 'w-[4.25rem]';
const colHour = 'w-[4.5rem]';
const colMoney = 'w-[5.75rem]';
const colCalc = 'w-[6.85rem]';
const colCost = 'w-[7.5rem]';
const numFace = 'text-[13px] leading-none tabular-nums';

function SheetHead(props: { className: string; title?: string; width: string; lines: string[] }) {
  return (
    <th className={`${props.className} !whitespace-normal`} title={props.title}>
      <span className={`block ${props.width} leading-[1.15]`}>
        {props.lines.map((line, index) => (
          <span key={index} className="block">{line}</span>
        ))}
      </span>
    </th>
  );
}

function LaborSheet(props: {
  workers: BillingWorkerInput[];
  catalog: BillingWorkerInput[];
  lines: Map<string, ComputedWorker>;
  rates: BillingRates;
  formulas?: BillingFormulaSet;
  locked: boolean;
  showRolled: boolean;
  showHours: boolean;
  projection?: boolean;
  quotePositions?: BillingQuotePosition[];
  authorName: string;
  onPatchWorker: (id: string, patch: Partial<BillingWorkerInput>) => void;
  onRevertWorker: (workerId: string) => void;
  onRevertCell: (workerId: string, cell: BillingCalcCell) => void;
  onApplyDiscounts: (patches: Array<{ id: string; discount: number; note: string }>) => void;
  onNotice: (message: string) => void;
  onAssignQuotePosition?: (workerId: string, positionId: string) => void;
  onRemove: (id: string) => void;
}) {
  const discountFileRef = useRef<HTMLInputElement>(null);
  const [discountBusy, setDiscountBusy] = useState(false);
  const [adjustmentEdit, setAdjustmentEdit] = useState<{ workerId: string; field: BillingAdjustmentKey } | null>(null);
  const openAdjustment = (event: React.MouseEvent, workerId: string, field: BillingAdjustmentKey) => {
    event.preventDefault();
    setAdjustmentEdit({ workerId, field });
  };
  const loadDiscounts = async (file: File) => {
    setDiscountBusy(true);
    try {
      const parsed = await readWorkerDiscountSheet(await file.arrayBuffer());
      const byDni = new Map<string, BillingWorkerInput[]>();
      props.catalog.forEach((worker) => {
        dniMatchKeys(worker.dni || '').forEach((key) => {
          const list = byDni.get(key) || [];
          if (!list.some((item) => item.id === worker.id)) list.push(worker);
          byDni.set(key, list);
        });
      });
      const grouped = new Map<string, { amount: number; notes: string[]; name: string; dni: string }>();
      parsed.rows.forEach((row) => {
        const keys = dniMatchKeys(row.dni);
        const key = keys[keys.length - 1];
        if (!key) return;
        const current = grouped.get(key) || { amount: 0, notes: [], name: row.name, dni: row.dni };
        current.amount += row.amount;
        if (row.concept) current.notes.push(row.concept);
        if (!current.name && row.name) current.name = row.name;
        grouped.set(key, current);
      });
      const patches: Array<{ id: string; discount: number; note: string }> = [];
      const unmatched: string[] = [];
      let sharedDni = 0;
      const seen = new Set<string>();
      grouped.forEach((item, key) => {
        const matches = dniMatchKeys(item.dni)
          .flatMap((candidate) => byDni.get(candidate) || [])
          .filter((worker, index, list) => list.findIndex((entry) => entry.id === worker.id) === index);
        if (matches.length === 0) {
          unmatched.push(item.name ? `${item.name} (${key})` : key);
          return;
        }
        if (matches.length > 1) sharedDni += 1;
        const note = item.notes.filter(Boolean).join(', ');
        matches.forEach((worker) => {
          if (seen.has(worker.id)) return;
          seen.add(worker.id);
          patches.push({ id: worker.id, discount: Math.round(item.amount * 100) / 100, note });
        });
      });
      if (patches.length > 0) props.onApplyDiscounts(patches);
      const parts = [`Descuentos cargados para ${patches.length} trabajador${patches.length === 1 ? '' : 'es'}.`];
      if (unmatched.length > 0) {
        const sample = unmatched.slice(0, 4).join(', ');
        parts.push(`${unmatched.length} DNI no están en esta liquidación${sample ? `: ${sample}` : ''}${unmatched.length > 4 ? '…' : ''}.`);
      }
      if (sharedDni > 0) parts.push('Un mismo DNI estaba en más de una ficha: el monto se aplicó a todas.');
      if (parsed.errors.length > 0) parts.push(parsed.errors.slice(0, 3).join(' '));
      props.onNotice(parts.join(' '));
    } catch (error) {
      props.onNotice(error instanceof Error ? error.message : 'No se pudo leer la planilla de descuentos.');
    } finally {
      setDiscountBusy(false);
    }
  };
  const head = 'sticky top-0 z-30 align-bottom bg-slate-100 text-[10px] font-semibold uppercase tracking-normal text-slate-500 text-right px-1 py-1.5 border-b border-slate-200';
  const headLeft = `${head} text-left`;
  const foot = 'sticky bottom-0 z-20 bg-slate-100 px-1.5 py-2 border-t-2 border-slate-300 whitespace-nowrap';
  const say = (id: string) => describeFormula(id, props.formulas);
  const assignQuote = !props.projection && Boolean(props.quotePositions?.length);
  const essaludFixed = props.rates.essaludMode === 'fixed';
  const billed = props.workers.filter((worker) => worker.included);
  const totalOf = (pick: (worker: BillingWorkerInput, line?: ComputedWorker) => number) =>
    billed.reduce((sum, worker) => {
      const value = pick(worker, props.lines.get(worker.id));
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);
  const shownLine = (amount: number | undefined, extra: number) => (amount || 0) - extra;
  const shownOvertime = (manual: number | null | undefined, amount: number | undefined, extra: number) =>
    isManualAmount(manual) ? (manual as number) : roundShown((amount || 0) - extra);
  const moneySplit = (worker: BillingWorkerInput, line?: ComputedWorker) =>
    presentOvertimeInNightBonus(
      {
        he25: shownOvertime(worker.he25Manual, line?.he25, adjustmentAmount(worker, 'he25')),
        he35: shownOvertime(worker.he35Manual, line?.he35, adjustmentAmount(worker, 'he35')),
        heNight25: shownOvertime(worker.heNight25Manual, line?.heNight25, adjustmentAmount(worker, 'heNight25')),
        heNight35: shownOvertime(worker.heNight35Manual, line?.heNight35, adjustmentAmount(worker, 'heNight35')),
        night: shownOvertime(worker.nightManual, line?.night, adjustmentAmount(worker, 'night')),
      },
      props.showRolled
    );
  const hourSplit = (worker: BillingWorkerInput) =>
    presentOvertimeInNightBonus(
      {
        he25: worker.he25Hours,
        he35: worker.he35Hours,
        heNight25: worker.heNight25Hours || 0,
        heNight35: worker.heNight35Hours || 0,
        night: worker.nightHours,
      },
      props.showRolled
    );
  const nightHead = props.showRolled ? `${head} !bg-amber-100 !text-amber-950` : head;
  const calcHead = `${head} !bg-sky-100 !text-sky-900`;
  const calcCell = 'bg-sky-50/80';
  if (props.workers.length === 0) {
    return (
      <div className="p-6 text-sm text-slate-500">
        {props.projection ? 'No hay puestos de la propuesta para este filtro.' : 'No hay personal para este filtro. Actualice desde la unidad o agregue una persona.'}
      </div>
    );
  }
  return (
    <div className="flex-1 min-h-0 overflow-auto">
      <table className="w-max border-separate border-spacing-0">
        <thead>
          <tr>
            <th className={`${headLeft} sticky left-0 z-30 w-8`} />
            <th className={`${headLeft} sticky left-8 z-30 w-[9.5rem] bg-slate-100`}>{props.projection ? 'Puesto' : 'Trabajador'}</th>
            {!props.projection && <SheetHead className={headLeft} width="w-[4.75rem]" title="Fecha de inicio en la ficha" lines={['Inicio']} />}
            {!props.projection && <SheetHead className={headLeft} width="w-[4.75rem]" title="Fecha de cese en la ficha. Vacío si sigue activo" lines={['Cese']} />}
            {!props.projection && <SheetHead className={headLeft} width="w-[8.5rem]" lines={assignQuote ? ['Puesto', 'unidad'] : ['Puesto']} />}
            {assignQuote && <SheetHead className={headLeft} width="w-[9rem]" title="Puesto de la propuesta con el que se calcula a esta persona. Puede ser distinto del cargo en la unidad." lines={['Puesto', 'propuesta']} />}
            <SheetHead className={head} width={colMoney} lines={['Sueldo']} />
            {!props.projection && <SheetHead className={head} width={colCount} title="Días del corte, antes de restar faltas" lines={['Días', 'corte']} />}
            {!props.projection && <SheetHead className={head} width={colCount} title="Faltas sin cobertura. Se restan de los días del titular y no se facturan." lines={['Faltas']} />}
            {!props.projection && <SheetHead className={head} width={colCount} title="Faltas cubiertas. Se restan del titular y el costo de ese día pasa a Coberturas por retenes." lines={['Cubiertas']} />}
            <SheetHead className={head} width={colCount} lines={['Días']} />
            <SheetHead className={head} width={colCount} title={say('sueldoVacaciones')} lines={['Días', 'vac.']} />
            <SheetHead className={head} width={colMoney} lines={['Asig.', 'fam.']} />
            {props.showHours && (
              <>
            <SheetHead className={head} width={colHour} lines={['HE día', '25 h']} />
            <SheetHead className={head} width={colMoney} title={say('he25')} lines={['HE día', '25 S/']} />
            <SheetHead className={head} width={colHour} lines={['HE día', '35 h']} />
            <SheetHead className={head} width={colMoney} title={say('he35')} lines={['HE día', '35 S/']} />
            <SheetHead className={head} width={colHour} title={props.showRolled ? 'En esta vista las horas están en Bono h' : say('heNoche25')} lines={['HE noche', '25 h']} />
            <SheetHead className={head} width={colMoney} title={props.showRolled ? 'En esta vista el importe está en Bono nocturno' : say('heNoche25')} lines={['HE noche', '25 S/']} />
            <SheetHead className={head} width={colHour} title={props.showRolled ? 'En esta vista las horas están en Bono h' : say('heNoche35')} lines={['HE noche', '35 h']} />
            <SheetHead className={head} width={colMoney} title={props.showRolled ? 'En esta vista el importe está en Bono nocturno' : say('heNoche35')} lines={['HE noche', '35 S/']} />
            <SheetHead className={nightHead} width={colHour} title={props.showRolled ? 'Horas de bono nocturno más las horas extra nocturnas' : say('bonoNocturno')} lines={['Bono', 'h']} />
            <SheetHead className={nightHead} width={colMoney} title={props.showRolled ? 'Bono nocturno más el importe de las horas extra nocturnas' : say('bonoNocturno')} lines={['Bono', 'S/']} />
              </>
            )}
            <SheetHead className={head} width={colMoney} lines={['Cond.', 'trab.']} />
            <SheetHead className={head} width={colMoney} lines={['Bonos']} />
            <th className={`${head} !whitespace-normal`} title="Monto que se resta del costo de esta persona, después del factor. La planilla lo relaciona por DNI.">
              <span className={`block ${colMoney} leading-[1.15]`}>
                <span className="block">Desc.</span>
                {!props.locked && !props.projection && (
                  <span className="mt-1 flex flex-col gap-0.5 normal-case tracking-normal font-medium">
                    <button type="button" className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] text-slate-700" onClick={() => void downloadWorkerDiscountTemplate()}>
                      Plantilla
                    </button>
                    <button
                      type="button"
                      disabled={discountBusy}
                      className="rounded bg-slate-900 px-1 py-0.5 text-[10px] text-white disabled:opacity-60"
                      onClick={() => discountFileRef.current?.click()}
                    >
                      {discountBusy ? '…' : 'Cargar'}
                    </button>
                  </span>
                )}
              </span>
              <input
                ref={discountFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void loadDiscounts(file);
                }}
              />
            </th>
            <SheetHead className={head} width={colCount} title={props.projection ? 'Vacantes de este puesto. Multiplica el costo.' : 'Multiplica el costo del mes. El descuento se resta después.'} lines={[props.projection ? 'Cant.' : 'Factor']} />
            <SheetHead className={calcHead} width={colCalc} title={essaludFixed ? 'EsSalud en monto fijo no usa esta base.' : say('baseEssalud')} lines={['Base', 'EsSalud']} />
            <SheetHead className={calcHead} width={colCalc} title={say('basico')} lines={['Rem.', 'básica']} />
            <SheetHead className={calcHead} width={colCalc} title={say('remCargas')} lines={['Rem.', 'cargas']} />
            <SheetHead className={calcHead} width={colCalc} title={say('vacaciones')} lines={['Vacaciones']} />
            <SheetHead className={calcHead} width={colCalc} title={say('gratificacion')} lines={['Gratific.']} />
            <SheetHead className={calcHead} width={colCalc} title={say('cts')} lines={['CTS']} />
            <SheetHead className={calcHead} width={colCalc} title={say('feriado')} lines={['Feriado']} />
            <SheetHead className={calcHead} width={colCalc} title={say('essalud')} lines={['EsSalud']} />
            <SheetHead className={calcHead} width={colCalc} title={say('vidaLey')} lines={['Vida', 'Ley']} />
            <SheetHead className={calcHead} width={colCalc} title={say('sctr')} lines={['SCTR']} />
            <SheetHead className={`${calcHead} sticky right-0 z-40`} title={say('costoTotal')} width={colCost} lines={['Costo']} />
          </tr>
        </thead>
        <tbody>
          {props.workers.map((worker) => {
            const line = props.lines.get(worker.id);
            const hours = hourSplit(worker);
            const money = moneySplit(worker, line);
            const salary = (value: number) =>
              props.onPatchWorker(worker.id, worker.socialBaseManual ? { contractualSalary: value } : { contractualSalary: value, socialBase: value });
            const dim = worker.included ? '' : 'opacity-50';
            return (
              <tr key={worker.id} className={`border-t border-slate-100 ${dim}`}>
                <td className="sticky left-0 z-20 bg-white px-1.5 py-1 align-middle">
                  <input type="checkbox" checked={worker.included} disabled={props.locked} onChange={(event) => props.onPatchWorker(worker.id, { included: event.target.checked })} />
                </td>
                <td className="sticky left-8 z-20 bg-white px-1.5 py-1 w-[9.5rem] align-middle">
                  <input
                    className={gridText}
                    disabled={props.locked}
                    value={worker.name || ''}
                    placeholder={props.projection ? 'Puesto' : 'Nombre'}
                    onChange={(event) => props.onPatchWorker(worker.id, props.projection ? { name: event.target.value, position: event.target.value } : { name: event.target.value })}
                  />
                  <div className="flex items-center gap-1 text-[10px] text-slate-400 truncate">
                    <span className="truncate" title={worker.shiftDetail || undefined}>{props.projection ? `Puesto de la propuesta · cantidad ${worker.factor || 0}` : worker.origin === 'manual' ? 'Manual' : worker.activeOnUnit === false ? 'Cesó; los días del corte llegan hasta su cese' : worker.missingFromUnit ? 'Ya no está en la unidad' : worker.contractualSalary <= 0 ? 'Sin sueldo en ficha' : ''}{worker.assignedShift ? ` · ${worker.assignedShift}` : ''}{worker.schedule === 'part' ? ' · Part time' : ''}{worker.shiftDetail ? ` · ${worker.shiftDetail}` : ''}</span>
                    {workerHasManualCalcChanges(worker, worker.quotePositionId ? props.quotePositions?.find((position) => position.id === worker.quotePositionId) : undefined) && !props.locked && (
                      <button
                        type="button"
                        className="text-amber-700 shrink-0"
                        onClick={() => props.onRevertWorker(worker.id)}
                        title="Volver esta fila al cálculo del sistema"
                      >
                        <RotateCcw size={11} />
                      </button>
                    )}
                    {worker.origin === 'manual' && !props.locked && (
                      <button type="button" className="text-red-500 shrink-0" onClick={() => props.onRemove(worker.id)} title="Quitar">
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </td>
                {!props.projection && <td className={`px-1 py-1 whitespace-nowrap ${numFace} text-slate-600`}>{formatBillingDate(worker.startDate) || '—'}</td>}
                {!props.projection && (
                <td className={`px-1 py-1 whitespace-nowrap ${numFace} text-slate-600`} title={worker.endDate ? 'Los días del corte se cuentan hasta esta fecha' : 'Sigue sin fecha de cese'}>
                  {formatBillingDate(worker.endDate) || '—'}
                </td>
                )}
                {!props.projection && (
                  assignQuote ? (
                    <td className="px-1 py-1 text-slate-600" title="Cargo en la ficha de la unidad">
                      <span className="block w-[8.5rem] truncate text-[13px]">{worker.unitPosition || (worker.quotePositionId ? '—' : worker.position) || '—'}</span>
                    </td>
                  ) : (
                    <td className="px-1 py-1"><input className={`${gridText} w-[8.5rem]`} disabled={props.locked} value={worker.position || ''} onChange={(event) => props.onPatchWorker(worker.id, { position: event.target.value })} /></td>
                  )
                )}
                {assignQuote && (
                  <td className="px-1 py-1">
                    <select
                      className={`${gridText} w-[9rem] ${worker.included && !props.quotePositions?.some((position) => position.id === worker.quotePositionId) ? 'border-amber-400 bg-amber-50' : ''}`}
                      disabled={props.locked}
                      value={props.quotePositions?.some((position) => position.id === worker.quotePositionId) ? worker.quotePositionId || '' : ''}
                      title={
                        worker.unitPosition && worker.quotePositionId && worker.position !== worker.unitPosition
                          ? `En la unidad figura ${worker.unitPosition}. Se liquida como ${worker.position}. El sueldo y los bonos fijos salen de este puesto; las horas del corte siguen el tareo.`
                          : worker.quotePositionId
                            ? 'Puesto de la propuesta con el que se leen el sueldo, la asignación, la condición y el bono. Las horas extra y el bono nocturno siguen el tareo.'
                            : 'Elija el puesto de la propuesta. El cargo de la unidad puede ser otro.'
                      }
                      onChange={(event) => props.onAssignQuotePosition?.(worker.id, event.target.value)}
                    >
                      <option value="">Elija el puesto</option>
                      {(props.quotePositions || []).map((position) => (
                        <option key={position.id} value={position.id}>
                          {position.site ? `${position.name} · ${position.site}` : position.name}
                        </option>
                      ))}
                    </select>
                  </td>
                )}
                <td className="px-1 py-1"><GridNum box={colMoney} amber={isAdjusted(worker, 'contractualSalary') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.contractualSalary, position.contractualSalary)))} title={cellRevertTitle(hint(worker, 'contractualSalary'), isAdjusted(worker, 'contractualSalary') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.contractualSalary, position.contractualSalary))))} disabled={props.locked} value={worker.contractualSalary} onChange={salary} onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'contractualSalary')} /></td>
                {!props.projection && <td className={`px-1 py-1 text-right ${numFace} text-slate-600`}><span className={`block ${colCount}`}>{worker.calendarDays ?? '—'}</span></td>}
                {!props.projection && (
                <>
                <td className={`px-1 py-1 text-right ${numFace} font-medium ${worker.absenceDays ? 'text-red-700' : 'text-slate-400'}`} title={worker.absenceDetail || 'Sin faltas sin cobertura en el corte'}>
                  <span className={`block ${colCount}`}>{worker.absenceDays || 0}</span>
                </td>
                <td className={`px-1 py-1 text-right ${numFace} font-medium ${worker.coveredAbsenceDays ? 'text-emerald-700' : 'text-slate-400'}`} title={worker.coveredAbsenceDays ? worker.absenceDetail || 'Esta falta se restó del titular y el costo pasó a Coberturas por retenes.' : 'Ninguna falta de este trabajador quedó cubierta'}>
                  <span className={`block ${colCount}`}>{worker.coveredAbsenceDays || 0}</span>
                </td>
                </>
                )}
                <td className="px-0.5 py-1">
                  <GridNum
                    box={colCount}
                    step="1"
                    amber={isAdjusted(worker, 'daysWorked') || Boolean(worker.daysManual)}
                    title={cellRevertTitle(daysHint(worker), Boolean(worker.daysManual) || isAdjusted(worker, 'daysWorked'))}
                    disabled={props.locked}
                    value={worker.daysWorked}
                    onChange={(daysWorked) => props.onPatchWorker(worker.id, { daysWorked, daysManual: true })}
                    onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'daysWorked')}
                  />
                </td>
                <td className="px-0.5 py-1">
                  <GridNum
                    box={colCount}
                    step="1"
                    amber={numDays(worker.vacationDays) > 0}
                    title={say('sueldoVacaciones')}
                    disabled={props.locked}
                    value={numDays(worker.vacationDays)}
                    onChange={(vacationDays) => props.onPatchWorker(worker.id, { vacationDays: Math.max(0, vacationDays) })}
                  />
                </td>
                <td className="px-1 py-1"><GridNum box={colMoney} amber={isAdjusted(worker, 'familyAllowance') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.familyAllowance, position.familyAllowance)))} title={cellRevertTitle(hint(worker, 'familyAllowance'), isAdjusted(worker, 'familyAllowance') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.familyAllowance, position.familyAllowance))))} disabled={props.locked} value={worker.familyAllowance} onChange={(familyAllowance) => props.onPatchWorker(worker.id, { familyAllowance })} onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'familyAllowance')} /></td>
                {props.showHours && (
                <>
                <OvertimeCells
                  hours={worker.he25Hours}
                  hoursManual={worker.suggested?.he25Hours != null && !same(worker.he25Hours, worker.suggested.he25Hours)}
                  manual={worker.he25Manual}
                  amount={line?.he25}
                  extra={adjustmentAmount(worker, 'he25')}
                  locked={props.locked}
                  formula={say('he25')}
                  onHours={(he25Hours) => props.onPatchWorker(worker.id, { he25Hours, he25Manual: null })}
                  onManual={(he25Manual) => props.onPatchWorker(worker.id, { he25Manual })}
                  onAdjust={(event) => openAdjustment(event, worker.id, 'he25')}
                  onRevertHours={() => props.onRevertCell(worker.id, 'he25Hours')}
                  onRevertManual={() => props.onRevertCell(worker.id, 'he25Manual')}
                />
                <OvertimeCells
                  hours={worker.he35Hours}
                  hoursManual={worker.suggested?.he35Hours != null && !same(worker.he35Hours, worker.suggested.he35Hours)}
                  manual={worker.he35Manual}
                  amount={line?.he35}
                  extra={adjustmentAmount(worker, 'he35')}
                  locked={props.locked}
                  formula={say('he35')}
                  onHours={(he35Hours) => props.onPatchWorker(worker.id, { he35Hours, he35Manual: null })}
                  onManual={(he35Manual) => props.onPatchWorker(worker.id, { he35Manual })}
                  onAdjust={(event) => openAdjustment(event, worker.id, 'he35')}
                  onRevertHours={() => props.onRevertCell(worker.id, 'he35Hours')}
                  onRevertManual={() => props.onRevertCell(worker.id, 'he35Manual')}
                />
                {props.showRolled ? (
                  <>
                    <RolledPair hours={hours.heNight25} amount={money.heNight25} muted title="Estas horas extra nocturnas están sumadas en el bono nocturno" />
                    <RolledPair hours={hours.heNight35} amount={money.heNight35} muted title="Estas horas extra nocturnas están sumadas en el bono nocturno" />
                    <RolledPair hours={hours.night} amount={money.night} highlight title="Bono nocturno más las horas extra nocturnas. El costo no cambia." />
                  </>
                ) : (
                  <>
                    <OvertimeCells
                      hours={worker.heNight25Hours || 0}
                      hoursManual={worker.suggested?.heNight25Hours != null && !same(worker.heNight25Hours || 0, worker.suggested.heNight25Hours)}
                      manual={worker.heNight25Manual}
                      amount={line?.heNight25}
                      extra={adjustmentAmount(worker, 'heNight25')}
                      locked={props.locked}
                      formula={say('heNoche25')}
                      onHours={(heNight25Hours) => props.onPatchWorker(worker.id, { heNight25Hours, heNight25Manual: null })}
                      onManual={(heNight25Manual) => props.onPatchWorker(worker.id, { heNight25Manual })}
                      onAdjust={(event) => openAdjustment(event, worker.id, 'heNight25')}
                      onRevertHours={() => props.onRevertCell(worker.id, 'heNight25Hours')}
                      onRevertManual={() => props.onRevertCell(worker.id, 'heNight25Manual')}
                    />
                    <OvertimeCells
                      hours={worker.heNight35Hours || 0}
                      hoursManual={worker.suggested?.heNight35Hours != null && !same(worker.heNight35Hours || 0, worker.suggested.heNight35Hours)}
                      manual={worker.heNight35Manual}
                      amount={line?.heNight35}
                      extra={adjustmentAmount(worker, 'heNight35')}
                      locked={props.locked}
                      formula={say('heNoche35')}
                      onHours={(heNight35Hours) => props.onPatchWorker(worker.id, { heNight35Hours, heNight35Manual: null })}
                      onManual={(heNight35Manual) => props.onPatchWorker(worker.id, { heNight35Manual })}
                      onAdjust={(event) => openAdjustment(event, worker.id, 'heNight35')}
                      onRevertHours={() => props.onRevertCell(worker.id, 'heNight35Hours')}
                      onRevertManual={() => props.onRevertCell(worker.id, 'heNight35Manual')}
                    />
                    <td className="px-0.5 py-1" title={worker.shiftDetail || 'Horas de bono nocturno. Cada día usa el turno que figura en el tareo.'}>
                      <GridNum
                        box={colHour}
                        step="0.5"
                        amber={Boolean(worker.shiftDetail) || isAdjusted(worker, 'nightHours')}
                        disabled={props.locked}
                        title={cellRevertTitle(worker.shiftDetail || 'Horas de bono nocturno. Un día en otro turno suma las horas de ese turno.', isAdjusted(worker, 'nightHours'))}
                        value={worker.nightHours}
                        onChange={(nightHours) => props.onPatchWorker(worker.id, { nightHours, nightManual: null })}
                        onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'nightHours')}
                      />
                    </td>
                    <td
                      className="px-1 py-1"
                      title={say('bonoNocturno')}
                      onContextMenu={(event) => {
                        if (worker.nightManual !== null && !props.locked) {
                          event.preventDefault();
                          props.onRevertCell(worker.id, 'nightManual');
                          return;
                        }
                        openAdjustment(event, worker.id, 'night');
                      }}
                    >
                      <GridNum box={colMoney} amber={worker.nightManual !== null} disabled={props.locked} title={cellRevertTitle(worker.nightManual !== null ? 'Monto escrito a mano' : say('bonoNocturno'), worker.nightManual !== null)} value={worker.nightManual !== null ? worker.nightManual : roundShown((line?.night || 0) - adjustmentAmount(worker, 'night'))} onChange={(nightManual) => props.onPatchWorker(worker.id, { nightManual })} onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'nightManual')} />
                    </td>
                  </>
                )}
                </>
                )}
                <td className="px-1 py-1"><GridNum box={colMoney} amber={isAdjusted(worker, 'workCondition') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.workCondition, position.workCondition)))} title={cellRevertTitle(hint(worker, 'workCondition'), isAdjusted(worker, 'workCondition') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.workCondition, position.workCondition))))} disabled={props.locked} value={worker.workCondition} onChange={(workCondition) => props.onPatchWorker(worker.id, { workCondition })} onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'workCondition')} /></td>
                <td className="px-1 py-1"><GridNum box={colMoney} amber={isAdjusted(worker, 'bonus') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.bonus, position.bonus)))} title={cellRevertTitle(worker.bonusConcept || hint(worker, 'bonus'), isAdjusted(worker, 'bonus') || Boolean(worker.quotePositionId && props.quotePositions?.some((position) => position.id === worker.quotePositionId && !same(worker.bonus, position.bonus))))} disabled={props.locked} value={worker.bonus} onChange={(bonus) => props.onPatchWorker(worker.id, { bonus })} onRevert={props.locked ? undefined : () => props.onRevertCell(worker.id, 'bonus')} /></td>
                <td className="px-1 py-1">
                  <GridNum
                    box={colMoney}
                    amber={(Number(worker.discount) || 0) > 0}
                    title={worker.discountNote || 'Descuento por gastos u otros. Se resta del costo de esta persona.'}
                    disabled={props.locked}
                    value={Number(worker.discount) || 0}
                    onChange={(discount) => props.onPatchWorker(worker.id, { discount: Math.max(0, discount), discountNote: discount > 0 ? worker.discountNote : undefined })}
                  />
                </td>
                <td className="px-0.5 py-1"><GridNum box={colCount} amber={!same(worker.factor, 1)} disabled={props.locked} value={worker.factor} onChange={(factor) => props.onPatchWorker(worker.id, { factor })} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`} title={say('baseEssalud')}>
                  {essaludFixed ? <span className={`block text-right text-slate-400 ${colCalc} ${numFace}`}>—</span> : <GridMoney width={colCalc} value={line?.essaludBase} />}
                </td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.basic} extra={adjustmentAmount(worker, 'basic')} title={say('basico')} onOpen={(event) => openAdjustment(event, worker.id, 'basic')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`} title={say('remCargas')}><GridMoney width={colCalc} value={line?.remLlss} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.vacation} extra={adjustmentAmount(worker, 'vacation')} title={say('vacaciones')} onOpen={(event) => openAdjustment(event, worker.id, 'vacation')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.gratification} extra={adjustmentAmount(worker, 'gratification')} title={say('gratificacion')} onOpen={(event) => openAdjustment(event, worker.id, 'gratification')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.cts} extra={adjustmentAmount(worker, 'cts')} title={say('cts')} onOpen={(event) => openAdjustment(event, worker.id, 'cts')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.feria} extra={adjustmentAmount(worker, 'feria')} title={say('feriado')} onOpen={(event) => openAdjustment(event, worker.id, 'feria')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.essalud} extra={adjustmentAmount(worker, 'essalud')} title={say('essalud')} onOpen={(event) => openAdjustment(event, worker.id, 'essalud')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.vidaLey} extra={adjustmentAmount(worker, 'vidaLey')} title={say('vidaLey')} onOpen={(event) => openAdjustment(event, worker.id, 'vidaLey')} /></td>
                <td className={`px-1 py-1.5 ${calcCell}`}><AdjustableMoney width={colCalc} billed={line?.sctr} extra={adjustmentAmount(worker, 'sctr')} title={say('sctr')} onOpen={(event) => openAdjustment(event, worker.id, 'sctr')} /></td>
                <td className={`px-2 py-1.5 sticky right-0 z-20 bg-sky-50 shadow-[-8px_0_10px_-8px_rgba(15,23,42,0.28)]`}><GridMoney width={colCost} value={worker.included ? line?.totalCost : 0} strong /></td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td className={`${foot} sticky left-0 z-30`} />
            <td className={`${foot} sticky left-8 z-30 text-left font-semibold text-slate-800`}>
              Total
              <div className="text-[10px] font-normal text-slate-500">
                {props.projection
                  ? `${billed.reduce((sum, worker) => sum + (Number(worker.factor) || 0), 0)} vacantes`
                  : `${billed.length} incluido${billed.length === 1 ? '' : 's'}`}
              </div>
            </td>
            {!props.projection && <td className={foot} />}
            {!props.projection && <td className={foot} />}
            {!props.projection && <td className={foot} />}
            {assignQuote && <td className={foot} />}
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker) => worker.contractualSalary)} strong /></td>
            {!props.projection && <td className={foot}><GridMoney width={colCount} value={totalOf((worker) => worker.calendarDays || 0)} strong /></td>}
            {!props.projection && <td className={foot}><GridMoney width={colCount} value={totalOf((worker) => worker.absenceDays || 0)} strong /></td>}
            {!props.projection && <td className={foot}><GridMoney width={colCount} value={totalOf((worker) => worker.coveredAbsenceDays || 0)} strong /></td>}
            <td className={foot}><GridMoney width={colCount} value={totalOf((worker) => worker.daysWorked)} strong /></td>
            <td className={foot}><GridMoney width={colCount} value={totalOf((worker) => numDays(worker.vacationDays))} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker) => worker.familyAllowance)} strong /></td>
            {props.showHours && (
              <>
            <td className={foot}><GridMoney width={colHour} value={totalOf((worker) => hourSplit(worker).he25)} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker, line) => moneySplit(worker, line).he25)} strong /></td>
            <td className={foot}><GridMoney width={colHour} value={totalOf((worker) => hourSplit(worker).he35)} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker, line) => moneySplit(worker, line).he35)} strong /></td>
            <td className={foot}><GridMoney width={colHour} value={totalOf((worker) => hourSplit(worker).heNight25)} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker, line) => moneySplit(worker, line).heNight25)} strong /></td>
            <td className={foot}><GridMoney width={colHour} value={totalOf((worker) => hourSplit(worker).heNight35)} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker, line) => moneySplit(worker, line).heNight35)} strong /></td>
            <td className={`${foot} ${props.showRolled ? '!bg-amber-100' : ''}`}><GridMoney width={colHour} value={totalOf((worker) => hourSplit(worker).night)} strong /></td>
            <td className={`${foot} ${props.showRolled ? '!bg-amber-100' : ''}`}><GridMoney width={colMoney} value={totalOf((worker, line) => moneySplit(worker, line).night)} strong /></td>
              </>
            )}
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker) => worker.workCondition)} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker) => worker.bonus)} strong /></td>
            <td className={foot}><GridMoney width={colMoney} value={totalOf((worker) => Number(worker.discount) || 0)} strong /></td>
            <td className={foot} title="El factor no se suma" />
            <td className={`${foot} !bg-sky-100`}>{essaludFixed ? <span className={`block text-right text-slate-400 ${colCalc} ${numFace}`}>—</span> : <GridMoney width={colCalc} value={totalOf((_, line) => line?.essaludBase || 0)} strong />}</td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.basic, adjustmentAmount(worker, 'basic')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((_, line) => line?.remLlss || 0)} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.vacation, adjustmentAmount(worker, 'vacation')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.gratification, adjustmentAmount(worker, 'gratification')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.cts, adjustmentAmount(worker, 'cts')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.feria, adjustmentAmount(worker, 'feria')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.essalud, adjustmentAmount(worker, 'essalud')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.vidaLey, adjustmentAmount(worker, 'vidaLey')))} strong /></td>
            <td className={`${foot} !bg-sky-100`}><GridMoney width={colCalc} value={totalOf((worker, line) => shownLine(line?.sctr, adjustmentAmount(worker, 'sctr')))} strong /></td>
            <td className={`${foot} !bg-sky-100 sticky right-0 z-40 bg-sky-100 shadow-[-8px_0_10px_-8px_rgba(15,23,42,0.28)]`}><GridMoney width={colCost} value={totalOf((_, line) => line?.totalCost || 0)} strong /></td>
          </tr>
        </tfoot>
      </table>
      {adjustmentEdit && createPortal(
        <AdjustmentDialog
          worker={props.workers.find((item) => item.id === adjustmentEdit.workerId)}
          field={adjustmentEdit.field}
          billed={props.lines.get(adjustmentEdit.workerId)?.[adjustmentEdit.field]}
          locked={props.locked}
          authorName={props.authorName}
          onClose={() => setAdjustmentEdit(null)}
          onSave={(amount, reason) => {
            const worker = props.workers.find((item) => item.id === adjustmentEdit.workerId);
            if (!worker) return;
            const next = { ...(worker.adjustments || {}) };
            if (!amount) delete next[adjustmentEdit.field];
            else {
              next[adjustmentEdit.field] = {
                amount,
                reason,
                authorName: props.authorName || 'Usuario',
                createdAt: new Date().toISOString(),
              };
            }
            props.onPatchWorker(worker.id, { adjustments: next });
            setAdjustmentEdit(null);
          }}
        />
        ,
        document.body
      )}
    </div>
  );
}

function isManualAmount(value: number | null | undefined): boolean {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function RolledPair(props: { hours: number; amount: number; muted?: boolean; highlight?: boolean; title: string }) {
  const tone = props.highlight ? 'bg-amber-50' : props.muted ? 'text-slate-300' : '';
  return (
    <>
      <td className={`px-0.5 py-1 text-right ${tone}`} title={props.title}>
        <span className={`block ${colHour} ${numFace}`}>{props.hours.toLocaleString('es-PE', { maximumFractionDigits: 2 })}</span>
      </td>
      <td className={`px-1 py-1 ${props.highlight ? 'bg-amber-50' : ''}`} title={props.title}>
        <GridMoney width={colMoney} value={props.amount} strong={props.highlight} />
      </td>
    </>
  );
}

function OvertimeCells(props: {
  hours: number;
  hoursManual?: boolean;
  manual: number | null | undefined;
  amount: number | undefined;
  extra: number;
  locked: boolean;
  formula: string;
  onHours: (hours: number) => void;
  onManual: (amount: number) => void;
  onAdjust: (event: React.MouseEvent) => void;
  onRevertHours?: () => void;
  onRevertManual?: () => void;
}) {
  const written = isManualAmount(props.manual);
  const base = written ? (props.manual as number) : roundShown((props.amount || 0) - props.extra);
  return (
    <>
      <td className="px-0.5 py-1">
        <GridNum
          box={colHour}
          step="0.5"
          amber={Boolean(props.hoursManual)}
          title={cellRevertTitle(undefined, Boolean(props.hoursManual))}
          disabled={props.locked}
          value={props.hours}
          onChange={props.onHours}
          onRevert={props.locked ? undefined : props.onRevertHours}
        />
      </td>
      <td
        className="px-1 py-1"
        onContextMenu={(event) => {
          if (written && !props.locked && props.onRevertManual) {
            event.preventDefault();
            props.onRevertManual();
            return;
          }
          props.onAdjust(event);
        }}
      >
        <GridNum
          box={colMoney}
          amber={written}
          title={cellRevertTitle(written ? 'Monto escrito a mano' : props.formula, written)}
          disabled={props.locked}
          value={base}
          onChange={props.onManual}
          onRevert={props.locked ? undefined : props.onRevertManual}
        />
      </td>
    </>
  );
}

function GridNum(props: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  amber?: boolean;
  title?: string;
  step?: string;
  box?: string;
  onRevert?: () => void;
}) {
  return (
    <input
      type="number"
      step={props.step || '0.01'}
      title={props.title}
      disabled={props.disabled}
      value={Number.isFinite(props.value) ? props.value : 0}
      onChange={(event) => props.onChange(event.target.value === '' ? 0 : Number(event.target.value))}
      onContextMenu={(event) => {
        if (!props.amber || props.disabled || !props.onRevert) return;
        event.preventDefault();
        event.stopPropagation();
        props.onRevert();
      }}
      className={`${props.box || colMoney} rounded border px-1 py-1 text-right ${numFace} disabled:bg-slate-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${props.amber ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}
    />
  );
}

function GridMoney({ value, strong, width }: { value?: number; strong?: boolean; width?: string }) {
  const amount = Number.isFinite(value) ? (value as number) : 0;
  return <span className={`block text-right whitespace-nowrap ${numFace} ${width || ''} ${strong ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{amount.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>;
}

function AdjustableMoney(props: {
  billed?: number;
  extra?: number;
  title?: string;
  width?: string;
  onOpen: (event: React.MouseEvent) => void;
}) {
  return (
    <div title={props.title} onContextMenu={props.onOpen}>
      <GridMoney width={props.width} value={(props.billed || 0) - (props.extra || 0)} />
    </div>
  );
}

function AdjustmentDialog(props: {
  worker: BillingWorkerInput | undefined;
  field: BillingAdjustmentKey;
  billed: number | undefined;
  locked: boolean;
  authorName: string;
  onClose: () => void;
  onSave: (amount: number, reason: string) => void;
}) {
  const current = props.worker?.adjustments?.[props.field];
  const applied = props.worker ? adjustmentAmount(props.worker, props.field) : 0;
  const [amount, setAmount] = useState(applied ? String(applied) : '');
  const [reason, setReason] = useState(current?.reason || '');
  const [error, setError] = useState('');
  const calculated = (props.billed || 0) - applied;
  const save = () => {
    const nextAmount = amount.trim() === '' ? 0 : Number(amount);
    if (!Number.isFinite(nextAmount)) {
      setError('Escriba un monto válido.');
      return;
    }
    if (nextAmount !== 0 && !reason.trim()) {
      setError('Escriba por qué se adiciona este monto. Sin esa explicación no se guarda.');
      return;
    }
    props.onSave(nextAmount, reason.trim());
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={props.onClose}>
      <div className="w-full max-w-md bg-white rounded-xl shadow-lg p-4 space-y-3" onClick={(event) => event.stopPropagation()}>
        <div>
          <h3 className="font-semibold text-slate-900">Adicional · {BILLING_ADJUSTMENT_LABELS[props.field]}</h3>
          <p className="text-sm text-slate-500 mt-1">{props.worker?.name || 'Trabajador'}. El adicional se suma al calculado de esta celda y al costo. No modifica las otras fórmulas.</p>
        </div>
        <p className="text-sm text-slate-700">Calculado: <strong>{pen(calculated)}</strong></p>
        <label className="block text-xs text-slate-500">
          Monto adicional (S/)
          <input
            className={fieldClass}
            type="number"
            step="0.01"
            disabled={props.locked}
            value={amount}
            autoFocus
            onChange={(event) => {
              setAmount(event.target.value);
              setError('');
            }}
          />
          <span className="block text-[11px] text-slate-400 mt-1">Use un monto negativo si el ajuste es a la baja. Cero quita el adicional.</span>
        </label>
        <label className="block text-xs text-slate-500">
          Explicación
          <textarea
            className={`${fieldClass} min-h-24`}
            disabled={props.locked}
            value={reason}
            placeholder="Por qué se adiciona este monto en este caso."
            onChange={(event) => {
              setReason(event.target.value);
              setError('');
            }}
          />
        </label>
        {current?.authorName && applied !== 0 && (
          <p className="text-[11px] text-slate-500">
            Registrado por {current.authorName}{current.createdAt ? ` · ${formatBillingDateTime(current.createdAt)}` : ''}
          </p>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={props.onClose} className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm">Cerrar</button>
          {!props.locked && (
            <button type="button" onClick={save} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm">Guardar adicional</button>
          )}
        </div>
      </div>
    </div>
  );
}

function roundShown(value: number | undefined): number {
  return Number((value || 0).toFixed(2));
}

const gridText = 'w-full rounded border border-slate-200 px-1.5 py-1 text-xs disabled:bg-slate-50';

function LinesEditor(props: {
  title: string;
  hint: string;
  lines: BillingCostLine[];
  kinds: [string, string][];
  locked: boolean;
  computed: { id: string; amount: number; formula: boolean }[];
  onChange: (lines: BillingCostLine[]) => void;
}) {
  const amounts = new Map(props.computed.map((line) => [line.id, line]));
  const update = (id: string, patch: Partial<BillingCostLine>) => {
    props.onChange(props.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  };
  return (
    <section className="shrink-0 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="p-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">{props.title}</h2>
          <p className="text-sm text-slate-500 mt-1">{props.hint}</p>
        </div>
        {!props.locked && (
          <button
            type="button"
            onClick={() =>
              props.onChange([
                ...props.lines,
                { id: newBillingId(), kind: props.kinds[0][0], description: '', amount: 0 },
              ])
            }
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-sm"
          >
            <Plus size={14} /> Ítem
          </button>
        )}
      </div>
      <div className="divide-y divide-slate-100">
        {props.lines.map((line) => {
          const shown = amounts.get(line.id)?.amount ?? line.amount;
          const formula = line.kind === 'financiero' && line.formulaLocked;
          const fromBreakdown = costLineHasBreakdown(line);
          return (
            <div key={line.id} className="p-3 grid md:grid-cols-[160px_1fr_140px_auto] gap-2 items-end">
              <label className="text-xs text-slate-500">
                Tipo
                <select className={fieldClass} disabled={props.locked} value={line.kind} onChange={(event) => update(line.id, { kind: event.target.value })}>
                  {props.kinds.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-500">
                Descripción
                <input className={fieldClass} disabled={props.locked} value={line.description} onChange={(event) => update(line.id, { description: event.target.value })} />
              </label>
              <label className="text-xs text-slate-500">
                Monto mensual
                <input
                  className={fieldClass}
                  type="number"
                  step="0.01"
                  disabled={props.locked || formula}
                  value={formula || fromBreakdown ? Number(shown.toFixed(2)) : line.amount}
                  onChange={(event) =>
                    update(line.id, {
                      amount: Number(event.target.value) || 0,
                      formulaLocked: false,
                      quantity: undefined,
                      unitPrice: undefined,
                      frequency: undefined,
                    })
                  }
                />
                {fromBreakdown && (
                  <span className="block text-[11px] text-slate-400 mt-1">
                    {Number(line.quantity) || 0} × {Number(line.unitPrice) || 0} × {Number(line.frequency) || 0}
                  </span>
                )}
              </label>
              <div className="flex items-center gap-2 pb-1">
                {line.kind === 'financiero' && !props.locked && (
                  <button type="button" className="text-xs text-blue-700" onClick={() => update(line.id, { formulaLocked: !line.formulaLocked })}>
                    {formula ? 'Escribir monto' : 'Usar fórmula'}
                  </button>
                )}
                {!props.locked && (
                  <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => props.onChange(props.lines.filter((item) => item.id !== line.id))}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {props.lines.length === 0 && <div className="p-6 text-sm text-slate-500">Sin ítems en este componente.</div>}
      </div>
    </section>
  );
}

function ParametersPanel(props: {
  rates: BillingRates;
  partTime: PartTimeSocialRates | null;
  formulas?: BillingFormulaSet;
  considerations: string;
  locked: boolean;
  essaludLocked: boolean;
  issued: boolean;
  saved: boolean;
  canEdit: boolean;
  busy: boolean;
  onRates: (patch: Partial<BillingRates>) => void;
  onPartTime: (patch: Partial<PartTimeSocialRates>) => void;
  onConsiderations: (value: string) => void;
  onRemember: () => void;
  onSaveEssalud: () => void;
}) {
  const percent = (key: keyof BillingRates, label: string, hint?: string) => (
    <label className="text-xs text-slate-500">
      {label}
      <input
        className={fieldClass}
        type="number"
        step="0.001"
        disabled={props.locked}
        value={Number(((props.rates[key] as number) * 100).toFixed(4))}
        onChange={(event) => props.onRates({ [key]: (Number(event.target.value) || 0) / 100 } as Partial<BillingRates>)}
      />
      {hint && <span className="block text-[11px] text-slate-400 mt-1">{hint}</span>}
    </label>
  );
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
      <div>
        <h2 className="font-semibold text-slate-900">Parámetros de cargas y utilidad</h2>
        <p className="text-sm text-slate-500 mt-1">
          {props.partTime
            ? 'Estas tasas aplican a los puestos full time. El part time usa el ajuste de cargas del final. EsSalud puede ser un porcentaje o un monto fijo.'
            : 'Salen del método de facturación de abril: vacaciones 1/12, gratificación 16.67% con bonificación 9%, CTS 9.72%, EsSalud 9%, Vida Ley 0.396% y SCTR 1.65% (0.78% + 0.87%). EsSalud puede quedar como ese porcentaje o como un monto fijo igual para cada trabajador, sin depender del sueldo. Cámbielos solo si el contrato de la unidad usa otras tasas.'}
        </p>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <label className="text-xs text-slate-500">
          Asignación familiar (S/)
          <input className={fieldClass} type="number" step="0.01" disabled={props.locked} value={props.rates.familyAllowanceAmount} onChange={(event) => props.onRates({ familyAllowanceAmount: Number(event.target.value) || 0 })} />
        </label>
        {percent('vacationRate', 'Vacaciones %', describeFormula('vacaciones', props.formulas))}
        {percent('gratiRate', 'Gratificación %', describeFormula('gratificacion', props.formulas))}
        <label className="text-xs text-slate-500">
          Factor de bonificación extraordinaria
          <input className={fieldClass} type="number" step="0.01" disabled={props.locked} value={props.rates.gratiBonusFactor} onChange={(event) => props.onRates({ gratiBonusFactor: Number(event.target.value) || 0 })} />
          <span className="block text-[11px] text-slate-400 mt-1">{describeFormula('gratificacion', props.formulas)}</span>
        </label>
        {percent('ctsRate', 'CTS %', describeFormula('cts', props.formulas))}
        {percent('feriaRate', 'Provisión feriados %', describeFormula('feriado', props.formulas))}
        <div className="text-xs text-slate-500">
          EsSalud
          <select
            className={fieldClass}
            disabled={props.essaludLocked}
            value={props.rates.essaludMode === 'fixed' ? 'fixed' : 'percent'}
            onChange={(event) => props.onRates({ essaludMode: event.target.value === 'fixed' ? 'fixed' : 'percent' })}
          >
            <option value="percent">Porcentaje de la base</option>
            <option value="fixed">Monto fijo, independiente del sueldo</option>
          </select>
          <span className="block text-[11px] text-slate-400 mt-1 leading-relaxed">
            {describeFormula('essalud', props.formulas)} {describeFormula('baseEssalud', props.formulas)}
          </span>
          {props.rates.essaludMode === 'fixed' ? (
            <>
              <span className="block mt-2">Monto por trabajador (S/)</span>
              <input
                className={fieldClass}
                type="number"
                step="0.01"
                min="0"
                disabled={props.essaludLocked}
                value={props.rates.essaludFixedAmount}
                onChange={(event) => props.onRates({ essaludFixedAmount: Number(event.target.value) || 0 })}
              />
            </>
          ) : (
            <>
              <span className="block mt-2">Porcentaje</span>
              <input
                className={fieldClass}
                type="number"
                step="0.001"
                disabled={props.essaludLocked}
                value={Number((props.rates.essaludRate * 100).toFixed(4))}
                onChange={(event) => props.onRates({ essaludRate: (Number(event.target.value) || 0) / 100 })}
              />
              <span className="block mt-2">Remuneración mínima vital (S/)</span>
              <input
                className={fieldClass}
                type="number"
                step="0.01"
                min="0"
                disabled={props.essaludLocked}
                value={props.rates.minimumWage}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (Number.isFinite(next) && next > 0) props.onRates({ minimumWage: next });
                }}
              />
              <span className="block text-[11px] text-slate-400 mt-1">
                Piso de EsSalud en la liquidación y en la propuesta. Sin asignación familiar, con el 9% y S/ 1,230 el aporte no baja de S/ 110.70. Si el trabajador tiene asignación, el piso suma ese monto. Vigente desde el 1 de octubre de 2026.
              </span>
            </>
          )}
          {props.saved && props.canEdit && props.rates.essaludMode === 'fixed' && (
            <button
              type="button"
              disabled={props.essaludLocked || props.busy}
              onClick={props.onSaveEssalud}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs disabled:opacity-60"
            >
              Guardar monto fijo en esta liquidación
            </button>
          )}
          <span className="block text-[11px] text-slate-400 mt-1">
            {props.saved
              ? props.issued
                ? 'La liquidación está emitida y se mantiene así. Este botón guarda solo el EsSalud de esta liquidación cuando usted lo cambia aquí.'
                : 'Guarda esta liquidación con el EsSalud elegido y recalcula el total, sin volver a leer la asistencia.'
              : 'Esta liquidación todavía no está guardada. Use Guardar para crearla con este EsSalud.'}
          </span>
        </div>
        {percent('vidaLeyRate', 'Vida Ley %', describeFormula('vidaLey', props.formulas))}
        {percent('sctrRate', 'SCTR %', describeFormula('sctr', props.formulas))}
        {percent('igvRate', 'IGV %', describeFormula('igv', props.formulas))}
      </div>
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div>
          <h3 className="font-semibold text-slate-900">Horas extra y bono nocturno</h3>
          <p className="text-sm text-slate-500 mt-1">
            Estos factores y bases se usan en la grilla. El recargo nocturno se suma solo al sueldo; la asignación familiar, cuando está incluida, entra sin ese recargo.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="text-xs text-slate-500">
            Factor hora extra 25%
            <input className={fieldClass} type="number" step="0.01" disabled={props.locked} value={props.rates.he25Factor} onChange={(event) => props.onRates({ he25Factor: Number(event.target.value) || 0 })} />
            <span className="block text-[11px] text-slate-400 mt-1">1.25 es el recargo del 25% sobre la hora.</span>
          </label>
          <label className="text-xs text-slate-500">
            Factor hora extra 35%
            <input className={fieldClass} type="number" step="0.01" disabled={props.locked} value={props.rates.he35Factor} onChange={(event) => props.onRates({ he35Factor: Number(event.target.value) || 0 })} />
            <span className="block text-[11px] text-slate-400 mt-1">1.35 es el recargo del 35% sobre la hora.</span>
          </label>
          {percent('nightPremiumRate', 'Recargo nocturno %', '35% queda como 0.35 en el bono y en la base de la hora extra nocturna.')}
          <label className="text-xs text-slate-500">
            Días del mes
            <input className={fieldClass} type="number" step="1" disabled={props.locked} value={props.rates.commercialMonthDays} onChange={(event) => props.onRates({ commercialMonthDays: Number(event.target.value) || 0 })} />
          </label>
          <label className="text-xs text-slate-500">
            Horas por día
            <input className={fieldClass} type="number" step="0.5" disabled={props.locked} value={props.rates.hoursPerDay} onChange={(event) => props.onRates({ hoursPerDay: Number(event.target.value) || 0 })} />
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" disabled={props.locked} checked={props.rates.heDayIncludeFamily} onChange={(event) => props.onRates({ heDayIncludeFamily: event.target.checked })} /> Asignación familiar en hora extra diurna
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" disabled={props.locked} checked={props.rates.heNightIncludeFamily} onChange={(event) => props.onRates({ heNightIncludeFamily: event.target.checked })} /> Asignación familiar en hora extra nocturna
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" disabled={props.locked} checked={props.rates.heNightApplyPremium} onChange={(event) => props.onRates({ heNightApplyPremium: event.target.checked })} /> Recargo nocturno sobre el sueldo en hora extra nocturna
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" disabled={props.locked} checked={props.rates.nightBonusIncludeFamily} onChange={(event) => props.onRates({ nightBonusIncludeFamily: event.target.checked })} /> Asignación familiar en el bono nocturno
          </label>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700 max-w-3xl">
          <input
            type="checkbox"
            className="mt-1"
            disabled={props.locked}
            checked={props.rates.rollOvertimeIntoNightBonus}
            onChange={(event) => props.onRates({ rollOvertimeIntoNightBonus: event.target.checked })}
          />
          <span>
            Acumular las horas extra nocturnas en el bono nocturno
            <span className="block text-xs text-slate-500 mt-0.5">
              En el Excel del cliente, HE noche 25% y HE noche 35% se suman en la columna de bono nocturno, además del bono que ya corresponda. Las horas extra diurnas siguen en su columna. El costo no cambia. En Personal use Detalle real o Bono acumulado para ver las dos lecturas.
            </span>
          </span>
        </label>
        <FormulaPreview formulas={props.formulas} />
      </div>
      <div className="flex flex-wrap gap-4 text-sm text-slate-700">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" disabled={props.locked} checked={props.rates.applySctr} onChange={(event) => props.onRates({ applySctr: event.target.checked })} /> Incluir SCTR
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" disabled={props.locked} checked={props.rates.applyVidaLey} onChange={(event) => props.onRates({ applyVidaLey: event.target.checked })} /> Incluir Vida Ley
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" disabled={props.locked} checked={props.rates.applyFeria} onChange={(event) => props.onRates({ applyFeria: event.target.checked })} /> Incluir feriados
        </label>
      </div>
      {props.partTime && (
        <PartTimeSocialFields rates={props.partTime} locked={props.locked} formulas={props.formulas} onChange={props.onPartTime} />
      )}
      <label className="text-xs text-slate-500 block">
        Consideraciones que salen en el Excel
        <textarea className={`${fieldClass} min-h-28`} disabled={props.locked} value={props.considerations} onChange={(event) => props.onConsiderations(event.target.value)} />
      </label>
      {props.canEdit && (
        <button type="button" onClick={props.onRemember} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm">
          <FileSpreadsheet size={16} /> Guardar estas condiciones para la unidad
        </button>
      )}
    </section>
  );
}

function FormulaPreview({ formulas }: { formulas?: BillingFormulaSet }) {
  const rows: [string, string][] = [
    ['Hora extra diurna 25%', describeFormula('he25', formulas)],
    ['Hora extra diurna 35%', describeFormula('he35', formulas)],
    ['Hora extra nocturna 25%', describeFormula('heNoche25', formulas)],
    ['Hora extra nocturna 35%', describeFormula('heNoche35', formulas)],
    ['Bono nocturno', describeFormula('bonoNocturno', formulas)],
  ];
  return (
    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
      {rows.map(([label, formula]) => (
        <p key={label} className="text-xs text-slate-600">
          <span className="font-medium text-slate-800">{label}:</span> {formula}
        </p>
      ))}
    </div>
  );
}

function historyMark(action: string): string | null {
  if (action === 'issued' || action === 'archived') return 'Cierre';
  if (action === 'reopened') return 'Reapertura';
  if (action === 'credit_note') return 'Nota de crédito';
  return null;
}

function TracePanel(props: {
  editor: EditorState;
  pendingChanges: { label: string; before: string; after: string }[];
  embedded?: boolean;
}) {
  return (
    <section className={`bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100 ${props.embedded ? 'border-0 shadow-none' : ''}`}>
      {!props.embedded && (
      <div className="p-4">
        <h2 className="font-semibold text-slate-900 flex items-center gap-2">
          <History size={16} /> Qué se hizo en esta facturación
        </h2>
        <p className="text-sm text-slate-500 mt-1">Al guardar se registra quién cambió cada sueldo, día, costo o tasa, con el valor anterior y el nuevo.</p>
      </div>
      )}
      {props.pendingChanges.length > 0 && (
        <div className="p-4 bg-amber-50">
          <p className="text-sm font-medium text-amber-900 mb-2">Todavía no guardados</p>
          <ChangeList changes={props.pendingChanges} />
        </div>
      )}
      {props.editor.audit.length === 0 && props.pendingChanges.length === 0 && (
        <div className="p-6 text-sm text-slate-500">Guarde la liquidación para empezar el historial.</div>
      )}
      {props.editor.audit.map((entry) => {
        const mark = historyMark(entry.action);
        return (
        <article key={entry.id} className="p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className={`text-sm font-medium ${entry.action === 'reopened' ? 'text-amber-800' : entry.action === 'issued' || entry.action === 'archived' || entry.action === 'credit_note' ? 'text-emerald-800' : 'text-slate-900'}`}>
              {mark ? <span className="mr-1">{mark} ·</span> : null}
              {ACTION_LABEL[entry.action] || entry.action} · {entry.actorName || 'Usuario'}
            </p>
            <time className="text-xs text-slate-400">{formatBillingDateTime(entry.createdAt)}</time>
          </div>
          <p className="text-sm text-slate-600 mt-1">{entry.summary}</p>
          {entry.changes.length > 0 && (
            <div className="mt-2">
              <ChangeList changes={entry.changes} />
            </div>
          )}
        </article>
        );
      })}
    </section>
  );
}

function ChangeList({ changes }: { changes: { label: string; before: string; after: string }[] }) {
  return (
    <ul className="space-y-1 text-xs text-slate-600 max-h-64 overflow-y-auto">
      {changes.slice(0, 80).map((change, index) => (
        <li key={`${change.label}-${index}`}>
          <span className="text-slate-800">{change.label}:</span> {change.before} → {change.after}
        </li>
      ))}
      {changes.length > 80 && <li>y {changes.length - 80} cambios más</li>}
    </ul>
  );
}

function InfoCard({ title, text }: { title: string; text: string }) {
  return (
    <article className="bg-white border border-slate-200 rounded-xl p-4">
      <h2 className="font-semibold text-slate-900 text-sm">{title}</h2>
      <p className="text-xs text-slate-500 mt-1 leading-relaxed">{text}</p>
    </article>
  );
}

function discountNeedsReason(discount: { amount?: number; reason?: string } | undefined): boolean {
  const amount = Number(discount?.amount);
  return Number.isFinite(amount) && amount > 0 && !String(discount?.reason || '').trim();
}

function SummaryRow({ label, value, share }: { label: string; value: number; share: number }) {
  const percent = share.toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-slate-600">{label}</span>
      <span className="ml-auto text-xs tabular-nums text-slate-500">{percent}%</span>
      <span className="font-medium text-slate-900 tabular-nums text-right">{pen(value)}</span>
    </div>
  );
}

function billingStatusLabel(status: BillingStatus, historical = false): string {
  if (status === 'archived') return historical ? 'Histórica' : 'Cerrada';
  return { draft: 'Borrador', issued: 'Emitida', void: 'Anulada' }[status];
}

function issuedNoteSideCodes(
  note: ClientBillingNote,
  side: 'source' | 'base',
  records: ClientBillingRecord[],
  runs: ClientBillingRun[],
): string[] {
  const billingId = side === 'source' ? note.sourceBillingId : note.baseBillingId;
  const runId = side === 'source' ? note.sourceRunId : note.baseRunId;
  const snapshot = side === 'source' ? note.sourceSnapshot : note.baseSnapshot;
  const billing = billingId ? records.find((record) => record.id === billingId) : undefined;
  const run = runId ? runs.find((item) => item.id === runId) : undefined;
  const liquidation = billing?.code || snapshot?.billingCode || (!runId ? snapshot?.code : undefined) || '';
  const corrida = run?.code || (runId ? snapshot?.code : undefined) || '';
  return [liquidation, corrida && corrida !== liquidation ? corrida : ''].filter(Boolean);
}

function issuedNoteSubtractionLabel(
  note: ClientBillingNote,
  records: ClientBillingRecord[],
  runs: ClientBillingRun[],
): string {
  const source = issuedNoteSideCodes(note, 'source', records, runs).join(' ');
  const base = issuedNoteSideCodes(note, 'base', records, runs).join(' ');
  if (source && base) return `${source} menos ${base}`;
  return source || base;
}

function BillingListLegend() {
  const items = [
    ['Proyección', 'Facturación adelantada con puestos de la propuesta.'],
    ['Real', 'Lo ocurrido en el corte, con trabajadores y novedades.'],
    ['Histórica', 'Reconstrucción de una OS anterior, con puestos y sin tareo.'],
    ['Borrador', 'En armado; todavía puede emitirse o cerrarse.'],
    ['Emitida', 'Ya tiene OS.'],
    ['Cerrada', 'Cálculo terminado, sin OS; se usa en corrida entre cálculos.'],
    ['Nota', 'Ajuste de corrida ya enviado a OpaloSis.'],
    ['Anulada', 'En papelera.'],
  ] as const;
  return (
    <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
      {items.map(([label, hint], index) => (
        <span key={label} title={hint} className="inline-flex items-center gap-2">
          {index === 3 ? <span className="text-slate-300">|</span> : null}
          <span className="font-medium text-slate-700">{label}</span>
        </span>
      ))}
    </div>
  );
}

function IssuedNoteDetail(props: {
  note: ClientBillingNote;
  source?: ClientBillingRecord;
  base?: ClientBillingRecord;
  sourceRun?: ClientBillingRun;
  baseRun?: ClientBillingRun;
  canEdit: boolean;
  busy: boolean;
  onClose: () => void;
  onOpenBilling: (id: string) => void;
  onExportPdf: () => void;
  onExportExcel: () => void;
  onAttachPdf: () => void;
  onReopen: () => void;
  onVoid: () => void;
}) {
  const signed = props.note.noteKind === 'credit' ? -Math.abs(props.note.amount) : Math.abs(props.note.amount);
  const order = props.note.opalosisRegistration?.numeroOrdenServicio;
  return (
    <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {props.note.noteKind === 'credit' ? 'Nota de crédito de corrida' : 'Nota de débito de corrida'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-slate-900">
              {props.note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito'}
            </h3>
            {props.note.code ? <CopyableOsCode value={props.note.code} label="código" tone="code" /> : null}
            {props.source?.code ? <CopyableOsCode value={props.source.code} label="código" tone="code" /> : null}
            {props.sourceRun?.code ? <CopyableOsCode value={props.sourceRun.code} label="código" tone="code" /> : null}
            {(props.source?.code || props.sourceRun?.code) && (props.base?.code || props.baseRun?.code) ? (
              <span className="text-xs text-slate-400">menos</span>
            ) : null}
            {props.base?.code ? <CopyableOsCode value={props.base.code} label="código" tone="code" /> : null}
            {props.baseRun?.code ? <CopyableOsCode value={props.baseRun.code} label="código" tone="code" /> : null}
          </div>
          <p className="text-sm text-slate-600">{props.note.clientName} · {props.note.unitName}</p>
        </div>
        <button type="button" onClick={props.onClose} className="text-sm text-slate-600 hover:text-slate-900">
          Cerrar
        </button>
      </div>
      <div className="grid md:grid-cols-2 gap-3 text-sm text-slate-700">
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1">
          <p className="text-xs font-medium text-slate-500">Cálculo</p>
          <div className="flex flex-wrap items-center gap-1">
            {props.source?.code ? <CopyableOsCode value={props.source.code} label="código" tone="code" /> : null}
            {props.sourceRun?.code ? <CopyableOsCode value={props.sourceRun.code} label="código" tone="code" /> : null}
          </div>
          {!props.source?.code && !props.sourceRun?.code ? <p>{props.note.sourceLabel}</p> : null}
          {props.source && (
            <p className="text-xs text-slate-500">
              {props.source.unitName} · {formatPeriodLabel(props.source.periodMonth)}
              {props.source.title ? ` · ${props.source.title}` : ''}
            </p>
          )}
          {props.note.sourceBillingId && (
            <button type="button" className="text-blue-700 text-xs font-medium" onClick={() => props.onOpenBilling(props.note.sourceBillingId!)}>
              Abrir esta liquidación
            </button>
          )}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1">
          <p className="text-xs font-medium text-slate-500">Cálculo restado</p>
          <div className="flex flex-wrap items-center gap-1">
            {props.base?.code ? <CopyableOsCode value={props.base.code} label="código" tone="code" /> : null}
            {props.baseRun?.code ? <CopyableOsCode value={props.baseRun.code} label="código" tone="code" /> : null}
          </div>
          {!props.base?.code && !props.baseRun?.code ? <p>{props.note.baseLabel}</p> : null}
          {props.base && (
            <p className="text-xs text-slate-500">
              {props.base.unitName} · {formatPeriodLabel(props.base.periodMonth)}
              {props.base.title ? ` · ${props.base.title}` : ''}
            </p>
          )}
          {props.note.baseBillingId && (
            <button type="button" className="text-blue-700 text-xs font-medium" onClick={() => props.onOpenBilling(props.note.baseBillingId!)}>
              Abrir la liquidación restada
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={`font-semibold tabular-nums ${signed < 0 ? 'text-rose-800' : 'text-slate-900'}`}>{pen(signed)}</span>
        {order ? <CopyableOsCode value={order} /> : <span className="text-xs text-slate-400">Sin OS</span>}
        <span className="text-xs text-slate-500">{formatBillingDateTime(props.note.issuedAt || props.note.updatedAt)}</span>
        {order && props.note.opalosisRegistration?.pdfAttached !== true && (
          <span className="text-xs text-amber-800">PDF de sustento pendiente</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={props.busy} onClick={props.onExportPdf} className="text-sm font-medium text-slate-700 disabled:opacity-60">
          PDF
        </button>
        <button type="button" disabled={props.busy} onClick={props.onExportExcel} className="text-sm font-medium text-slate-700 disabled:opacity-60">
          Excel
        </button>
        {props.canEdit && order && props.note.opalosisRegistration?.pdfAttached !== true && (
          <button type="button" disabled={props.busy} onClick={props.onAttachPdf} className="text-sm font-medium text-blue-700 disabled:opacity-60">
            Adjuntar PDF
          </button>
        )}
        {props.canEdit && (
          <button type="button" disabled={props.busy} onClick={props.onReopen} className="text-sm font-medium text-amber-800 disabled:opacity-60">
            Reabrir
          </button>
        )}
        {props.canEdit && (
          <button type="button" disabled={props.busy} onClick={props.onVoid} className="text-sm font-medium text-red-600 disabled:opacity-60">
            Anular
          </button>
        )}
      </div>
    </div>
  );
}

function StatusPill({ status, historical = false }: { status: BillingStatus; historical?: boolean }) {
  const styles =
    status === 'archived'
      ? historical
        ? 'bg-indigo-100 text-indigo-800'
        : 'bg-slate-200 text-slate-800'
      : {
          draft: 'bg-slate-100 text-slate-700',
          issued: 'bg-emerald-100 text-emerald-800',
          void: 'bg-red-100 text-red-700',
        }[status];
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${styles}`}>{billingStatusLabel(status, historical)}</span>;
}

function Banner({ tone, text }: { tone: 'info' | 'danger'; text: string }) {
  const cls = tone === 'danger' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-blue-50 border-blue-200 text-blue-900';
  return (
    <div className={`shrink-0 border rounded-lg px-3 py-2 text-sm flex gap-2 ${cls}`}>
      <AlertTriangle size={16} className="shrink-0 mt-0.5" />
      <span>{text}</span>
    </div>
  );
}

function Field(props: { label: string; hint?: string; adjusted: boolean; children: React.ReactNode }) {
  return (
    <label className={`text-xs block ${props.adjusted ? 'text-amber-800' : 'text-slate-500'}`}>
      {props.label}
      {props.adjusted ? ' · ajustado' : ''}
      {props.children}
      {props.hint && <span className="block text-[11px] text-slate-400 mt-1">{props.hint}</span>}
    </label>
  );
}

const fieldClass = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 disabled:bg-slate-50';

function foldSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const SERVICE_MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function serviceMonthParts(value: string): { year: string; month: string } {
  const match = /^(\d{4})-(\d{2})/.exec(value || '');
  return { year: match?.[1] || '', month: match?.[2] || '' };
}

function DateField(props: { value: string; onChange: (iso: string) => void; disabled?: boolean }) {
  const [text, setText] = useState(() => formatBillingDate(props.value));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setText(formatBillingDate(props.value));
    setInvalid(false);
  }, [props.value]);
  const commit = (raw: string) => {
    const masked = maskBillingDate(raw);
    setText(masked);
    if (!masked.trim()) {
      setInvalid(false);
      if (props.value) props.onChange('');
      return;
    }
    const iso = parseBillingDate(masked);
    setInvalid(!iso && masked.length >= 10);
    if (iso && iso !== props.value.slice(0, 10)) props.onChange(iso);
  };
  return (
    <input
      className={`${fieldClass} ${invalid ? 'border-red-400' : ''}`}
      inputMode="numeric"
      autoComplete="off"
      placeholder="dd/mm/aaaa"
      disabled={props.disabled}
      value={text}
      onChange={(event) => commit(event.target.value)}
      onBlur={() => {
        if (!text.trim()) {
          setInvalid(false);
          return;
        }
        const iso = parseBillingDate(text);
        if (!iso) {
          setInvalid(true);
          return;
        }
        setText(formatBillingDate(iso));
        setInvalid(false);
        if (iso !== props.value.slice(0, 10)) props.onChange(iso);
      }}
    />
  );
}

function maskBillingDate(raw: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function ServiceMonthField(props: { value: string; onChange: (value: string) => void; monthLabel?: string; yearLabel?: string }) {
  const { year, month } = serviceMonthParts(props.value);
  const currentYear = new Date().getFullYear();
  const years = new Set<number>();
  for (let item = currentYear - 2; item <= currentYear + 3; item += 1) years.add(item);
  if (/^\d{4}$/.test(year)) years.add(Number(year));
  const yearList = Array.from(years).sort((a, b) => a - b);
  const commit = (nextYear: string, nextMonth: string) => {
    props.onChange(nextYear && nextMonth ? `${nextYear}-${nextMonth}` : '');
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      <select
        className={fieldClass}
        aria-label={props.monthLabel || 'Mes de servicio'}
        value={month}
        onChange={(event) => commit(year || String(currentYear), event.target.value)}
      >
        <option value="">Mes</option>
        {SERVICE_MONTH_NAMES.map((name, index) => {
          const value = String(index + 1).padStart(2, '0');
          return (
            <option key={value} value={value}>
              {name}
            </option>
          );
        })}
      </select>
      <select
        className={fieldClass}
        aria-label={props.yearLabel || 'Año de servicio'}
        value={year}
        onChange={(event) => commit(event.target.value, month)}
      >
        <option value="">Año</option>
        {yearList.map((item) => (
          <option key={item} value={String(item)}>
            {item}
          </option>
        ))}
      </select>
    </div>
  );
}

function numDays(value: number | undefined): number {
  return Number.isFinite(value) ? (value as number) : 0;
}

function cellRevertTitle(base: string | undefined, manual: boolean): string | undefined {
  if (!manual) return base;
  return [base, 'Clic derecho: volver esta celda al cálculo.'].filter(Boolean).join(' ');
}

function daysHint(worker: BillingWorkerInput): string | undefined {
  if (worker.daysManual) {
    const calculated = worker.suggested?.daysWorked ?? worker.calendarDays;
    return `Editado a mano. No se reemplaza al recalcular. El cálculo del corte es ${calculated ?? '—'}.`;
  }
  if (worker.absenceDays || worker.coveredAbsenceDays) {
    const deducted = worker.absenceDays ? ` − faltas sin cobertura ${worker.absenceDays}` : '';
    const covered = worker.coveredAbsenceDays ? ` − cubiertas ${worker.coveredAbsenceDays}` : '';
    const cese = worker.activeOnUnit === false && worker.endDate ? ` hasta el cese ${formatBillingDate(worker.endDate)}` : '';
    return `Corte ${worker.calendarDays ?? '—'}${cese}${deducted}${covered}${worker.absenceDetail ? ` (${worker.absenceDetail})` : ''}`;
  }
  if (worker.activeOnUnit === false && worker.endDate && worker.calendarDays === worker.daysWorked) {
    return `Desde el corte hasta el cese ${formatBillingDate(worker.endDate)}: ${worker.daysWorked} días.`;
  }
  return hint(worker, 'daysWorked');
}

type SuggestedNumberField = 'contractualSalary' | 'daysWorked' | 'familyAllowance' | 'workCondition' | 'bonus' | 'nightHours';

function isAdjusted(worker: BillingWorkerInput, field: SuggestedNumberField): boolean {
  if (!worker.suggested) return false;
  return !same(Number(worker[field]) || 0, Number(worker.suggested[field]) || 0);
}

function hint(worker: BillingWorkerInput, field: SuggestedNumberField): string | undefined {
  if (!worker.suggested || !isAdjusted(worker, field)) return undefined;
  const value = worker.suggested[field];
  return `En la ficha: ${value ?? '—'}`;
}

function same(a: number, b: number): boolean {
  return Math.abs((a || 0) - (b || 0)) < 0.0001;
}

function share(part: number, total: number): number {
  if (!total) return 0;
  return (part / total) * 100;
}

function workersInAttendanceWindow(periodMonth: string, model: ClientBillingModel): BillingWorkerInput[] {
  const window = resolveAttendanceWindow(periodMonth, model.attendanceFrom, model.attendanceTo);
  if (attendanceWindowError(window.from, window.to)) return model.workers;
  return model.workers.filter((worker) => workerOverlapsBillingWindow(worker, window));
}

function modelInAttendanceWindow(periodMonth: string, model: ClientBillingModel): ClientBillingModel {
  const workers = workersInAttendanceWindow(periodMonth, model);
  if (workers.length === model.workers.length) return model;
  return { ...model, workers };
}

function describeCreation(model: ClientBillingModel) {
  const included = model.workers.filter((worker) => worker.included);
  const projection = usesQuoteSeats(model);
  const seats = included.reduce((sum, worker) => sum + Math.max(0, Number(worker.factor) || 0), 0);
  return [
    {
      label: 'Tipo de liquidación',
      before: '—',
      after: `${billingKindLabel(model)}${isHistoricalBilling(model) ? ' · Histórica' : ''}`,
    },
    {
      label: projection ? 'Puestos incluidos' : 'Personal incluido',
      before: '—',
      after: projection ? `${included.length} puesto(s), ${seats} vacantes` : `${included.length} trabajador(es)`,
    },
    {
      label: projection ? 'Origen del costo laboral' : 'Corte de asistencia y novedades',
      before: '—',
      after: projection ? model.sourceQuoteCode || 'Propuesta' : formatAttendanceRange(model.attendanceFrom, model.attendanceTo),
    },
  ];
}

function pdfAttachSentence(registration: { pdfAttached?: boolean; pdfError?: string }): string {
  if (registration.pdfAttached) return ' El PDF de la liquidación quedó adjunto en la orden.';
  if (registration.pdfError) return ` La orden ya está creada. El PDF no se adjuntó: ${registration.pdfError}`;
  return ' La orden ya está creada, pero el servidor no confirmó el PDF. Vuelva a desplegar la función billing-opalosis-os.';
}

async function liquidationPdfBase64(
  sections: Array<{ clientName: string; unitName: string; periodMonth: string; code?: string; model: ClientBillingModel }>
): Promise<string> {
  const { clientBillingPdfBase64 } = await import('../utils/clientBillingPdf');
  const pdf = await clientBillingPdfBase64(
    sections.map((section) => ({
      ...section,
      computed: computeBilling(section.model),
    }))
  );
  if (!pdf) throw new Error('No se pudo armar el PDF de la liquidación. La orden no se envió.');
  return pdf;
}

async function exportExcel(editor: EditorState, computed: BillingComputation, formulas?: BillingFormulaSet | null, withFormulas = false) {
  try {
    const { downloadClientBillingExcel } = await import('../utils/clientBillingExcel');
    const model = modelInAttendanceWindow(editor.periodMonth, editor.model);
    await downloadClientBillingExcel({
      clientName: editor.clientName,
      unitName: editor.unitName,
      periodMonth: editor.periodMonth,
      code: editor.code,
      model: { ...model, formulas: formulas || undefined },
      computed,
      withFormulas,
    });
  } catch (error) {
    console.error(error);
    alert('No se pudo generar el Excel de la facturación.');
  }
}

async function exportPdf(editor: EditorState, computed: BillingComputation) {
  try {
    const { downloadClientBillingPdf } = await import('../utils/clientBillingPdf');
    const model = modelInAttendanceWindow(editor.periodMonth, editor.model);
    await downloadClientBillingPdf({
      clientName: editor.clientName,
      unitName: editor.unitName,
      periodMonth: editor.periodMonth,
      code: editor.code,
      model,
      computed,
    });
  } catch (error) {
    console.error(error);
    alert('No se pudo generar el PDF de la liquidación.');
  }
}
