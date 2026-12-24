/** Cálculo de facturación de intermediación / tercerización.
 * Réplica del método del archivo de facturación (Estación Callao, abril):
 * costo laboral con cargas, operativo, administrativo y utilidad.
 * Las celdas salen de las fórmulas editables. Sin fórmulas guardadas se usa el método de fábrica.
 */

import {
  BILLING_FORMULA_DEFS,
  BillingFormulaSet,
  evaluateFormulas,
  formulasWithEssaludFloor,
  normalizeBillingFormulas,
  WORKER_FORMULA_IDS,
} from './billingFormulas';

export type { BillingFormulaSet };

export type ProfitMode = 'margin_on_price' | 'markup_on_cost';
export type ProfitBase = 'all' | 'labor';
/** Porcentaje sobre la base laboral, o un monto igual para cada trabajador. */
export type EssaludMode = 'percent' | 'fixed';
/** Jornada del puesto en una propuesta. Part time usa otras cargas cuando la propuesta mezcla las dos. */
export type WorkSchedule = 'full' | 'part';

/** Cargas y horas por día que reemplazan a las de la jornada completa, solo en puestos part time. */
export interface PartTimeSocialRates {
  hoursPerDay: number;
  vacationRate: number;
  gratiRate: number;
  gratiBonusFactor: number;
  ctsRate: number;
  feriaRate: number;
  applyFeria: boolean;
  essaludRate: number;
  essaludMode: EssaludMode;
  essaludFixedAmount: number;
  vidaLeyRate: number;
  applyVidaLey: boolean;
  sctrRate: number;
  applySctr: boolean;
}

export interface BillingRates {
  familyAllowanceAmount: number;
  vacationRate: number;
  gratiRate: number;
  gratiBonusFactor: number;
  ctsRate: number;
  feriaRate: number;
  applyFeria: boolean;
  essaludRate: number;
  /** percent: tasa sobre la base. fixed: monto en soles, igual para cada trabajador. */
  essaludMode: EssaludMode;
  /** Monto de EsSalud por trabajador cuando essaludMode es fixed. */
  essaludFixedAmount: number;
  /** Remuneración mínima vital. Con asignación familiar, el piso de EsSalud suma ese monto. */
  minimumWage: number;
  vidaLeyRate: number;
  applyVidaLey: boolean;
  sctrRate: number;
  applySctr: boolean;
  he25Factor: number;
  he35Factor: number;
  /** La hora extra diurna suma la asignación familiar al sueldo. */
  heDayIncludeFamily: boolean;
  /** La hora extra nocturna suma la asignación familiar, sin recargarla. */
  heNightIncludeFamily: boolean;
  /** La hora extra nocturna suma el recargo nocturno sobre el sueldo. */
  heNightApplyPremium: boolean;
  nightPremiumRate: number;
  /** El bono nocturno incluye la asignación familiar en la base. */
  nightBonusIncludeFamily: boolean;
  /**
   * En el detalle para el cliente, las horas extra nocturnas se muestran dentro del bono nocturno.
   * Las diurnas siguen en su columna. El cálculo del costo no cambia.
   */
  rollOvertimeIntoNightBonus: boolean;
  commercialMonthDays: number;
  hoursPerDay: number;
  financialAnnualRate: number;
  financialDays: number;
  profitMode: ProfitMode;
  profitRate: number;
  profitBase: ProfitBase;
  igvRate: number;
}

export interface BillingWorkerSuggestion {
  contractualSalary: number;
  daysWorked: number;
  familyAllowance: number;
  workCondition: number;
  bonus: number;
  /** Horas de bono nocturno que salen del turno de la ficha. */
  nightHours?: number;
  he25Hours?: number;
  he35Hours?: number;
  heNight25Hours?: number;
  heNight35Hours?: number;
  schedule?: WorkSchedule;
}

export interface BillingWorkerInput {
  id: string;
  resourceId?: string;
  name: string;
  position: string;
  dni?: string;
  included: boolean;
  origin: 'unit' | 'manual';
  missingFromUnit?: boolean;
  contractualSalary: number;
  daysWorked: number;
  familyAllowance: number;
  workCondition: number;
  bonus: number;
  bonusConcept?: string;
  nightShift?: boolean;
  he25Hours: number;
  he25Manual: number | null;
  he35Hours: number;
  he35Manual: number | null;
  heNight25Hours?: number;
  heNight25Manual?: number | null;
  heNight35Hours?: number;
  heNight35Manual?: number | null;
  nightHours: number;
  nightManual: number | null;
  socialBaseManual: boolean;
  socialBase: number;
  /** Monto que se resta del costo de esta persona, después de aplicar el factor. */
  discount?: number;
  /** Texto de la planilla o de quien cargó el descuento. */
  discountNote?: string;
  /** Turno de la ficha: Diurno, Tarde, Nocturno o Mixto. */
  assignedShift?: string;
  /** Días del tareo en otro turno, y las horas extra que salieron de esas novedades. */
  shiftDetail?: string;
  factor: number;
  /** Full time usa las tasas generales. Part time, en una propuesta mixta, usa el ajuste de cargas. */
  schedule?: WorkSchedule;
  /** Días del mes antes de descontar faltas. */
  calendarDays?: number;
  /** Faltas sin cobertura. Se restan de los días del titular y no se facturan. */
  absenceDays?: number;
  /** Faltas cubiertas. Se restan de los días del titular y el costo de ese día pasa a Coberturas por retenes. */
  coveredAbsenceDays?: number;
  absenceDetail?: string;
  /** Fecha de inicio de la ficha (YYYY-MM-DD). */
  startDate?: string;
  /** Fecha de cese de la ficha (YYYY-MM-DD). Vacío si sigue vigente. */
  endDate?: string;
  /** Sigue activo en la unidad. Quien cesó entra solo si su relación pisa el corte. */
  activeOnUnit?: boolean;
  /** Cargo en la ficha de la unidad. Puede diferir del puesto con el que se liquida. */
  unitPosition?: string;
  /** Puesto de la propuesta asignado a esta persona. */
  quotePositionId?: string;
  /** El usuario editó Días. Ese valor no se reemplaza al recalcular. */
  daysManual?: boolean;
  /** Días de vacaciones gozadas en el corte. Sostienen vacaciones, gratificación, CTS, feriados y EsSalud. */
  vacationDays?: number;
  notes?: string;
  /** Montos que se suman al calculado de una celda. Sin explicación no se aplican. */
  adjustments?: Partial<Record<BillingAdjustmentKey, BillingCellAdjustment>>;
  suggested?: BillingWorkerSuggestion;
}

/** Celda calculada de personal a la que se le puede sumar un ajuste. */
export type BillingAdjustmentKey =
  | 'basic'
  | 'he25'
  | 'he35'
  | 'heNight25'
  | 'heNight35'
  | 'night'
  | 'vacation'
  | 'gratification'
  | 'cts'
  | 'feria'
  | 'essalud'
  | 'vidaLey'
  | 'sctr';

export interface BillingCellAdjustment {
  amount: number;
  reason: string;
  authorName: string;
  createdAt: string;
}

export const BILLING_ADJUSTMENT_LABELS: Record<BillingAdjustmentKey, string> = {
  basic: 'Remuneración básica',
  he25: 'Hora extra diurna 25%',
  he35: 'Hora extra diurna 35%',
  heNight25: 'Hora extra nocturna 25%',
  heNight35: 'Hora extra nocturna 35%',
  night: 'Bono nocturno',
  vacation: 'Vacaciones',
  gratification: 'Gratificación',
  cts: 'CTS',
  feria: 'Feriado',
  essalud: 'EsSalud',
  vidaLey: 'Vida Ley',
  sctr: 'SCTR',
};

/** El adicional entra al costo solo si tiene monto y una explicación. */
export function adjustmentAmount(worker: BillingWorkerInput, key: BillingAdjustmentKey): number {
  const item = worker.adjustments?.[key];
  if (!item) return 0;
  const amount = Number(item.amount);
  const reason = String(item.reason || '').trim();
  if (!Number.isFinite(amount) || amount === 0 || !reason) return 0;
  return amount;
}

/** Fila del detalle de una línea de costo administrativo. */
export interface AdminCostDetailItem {
  id: string;
  concept: string;
  unitCost: number;
  quantity: number;
}

export interface BillingCostLine {
  id: string;
  kind: string;
  description: string;
  amount: number;
  formulaLocked?: boolean;
  note?: string;
  /** Cantidad del detalle. El total de la fila es cantidad × precio unitario × frecuencia. */
  quantity?: number;
  /** Precio de cada unidad del detalle. */
  unitPrice?: number;
  /** Veces que se aplica el precio. En la propuesta operativa entra al mes. */
  frequency?: number;
  /**
   * Detalle de la línea administrativa. Si el arreglo está presente, el monto es la suma
   * de costo unitario × cantidad. Si no está, el monto se escribe entero.
   */
  detail?: AdminCostDetailItem[];
}

/** La fila trae el detalle de cantidad, precio unitario y frecuencia. */
export function costLineHasBreakdown(line: Pick<BillingCostLine, 'quantity' | 'unitPrice' | 'frequency'>): boolean {
  return line.quantity != null || line.unitPrice != null || line.frequency != null;
}

/** Con detalle, el monto es el producto de los tres valores. Sin detalle, se usa el monto cargado. */
export function costLineAmount(line: BillingCostLine): number {
  if (!costLineHasBreakdown(line)) return round2(num(line.amount));
  return round2(num(line.quantity) * num(line.unitPrice) * num(line.frequency));
}

/** La línea administrativa usa la tabla de detalle en lugar de un monto entero. */
export function adminLineHasDetail(line: Pick<BillingCostLine, 'detail'>): boolean {
  return Array.isArray(line.detail);
}

/** Costo unitario × cantidad, redondeado a céntimos. */
export function adminDetailAmount(item: Pick<AdminCostDetailItem, 'unitCost' | 'quantity'>): number {
  return round2(num(item.unitCost) * num(item.quantity));
}

/** Suma de las filas del detalle. Cada fila se redondea antes de sumar. */
export function adminDetailTotal(items: AdminCostDetailItem[] | undefined): number {
  return round2((items || []).reduce((sum, item) => sum + adminDetailAmount(item), 0));
}

/**
 * Monto de una línea administrativa.
 * La fórmula del costo financiero tiene prioridad. Con detalle, manda la suma de la tabla.
 */
export function administrativeLineAmount(line: BillingCostLine, financialAmount = 0): number {
  if (line.kind === 'financiero' && line.formulaLocked) return round2(financialAmount);
  if (adminLineHasDetail(line)) return adminDetailTotal(line.detail);
  return round2(num(line.amount));
}

/** Copia una línea con identificadores nuevos, incluido el detalle. */
export function copyBillingCostLine(line: BillingCostLine): BillingCostLine {
  return {
    ...line,
    id: newBillingId(),
    detail: line.detail?.map((item) => ({ ...item, id: newBillingId() })),
  };
}

/** Deja una línea administrativa lista para calcular: detalle o monto entero. */
export function normalizeAdministrativeLine(raw: Partial<BillingCostLine> | null | undefined): BillingCostLine {
  const source = raw || {};
  const line: BillingCostLine = {
    id: String(source.id || newBillingId()),
    kind: String(source.kind || 'estructura'),
    description: String(source.description || ''),
    amount: round2(num(source.amount)),
  };
  if (source.formulaLocked) line.formulaLocked = true;
  if (source.note) line.note = String(source.note);
  if (line.formulaLocked || !Array.isArray(source.detail)) return line;
  line.detail = source.detail.map((item) => ({
    id: String(item?.id || newBillingId()),
    concept: String(item?.concept || ''),
    unitCost: num(item?.unitCost),
    quantity: num(item?.quantity),
  }));
  line.amount = adminDetailTotal(line.detail);
  return line;
}

/** Pestañas que pueden llevar bitácora interna. En la propuesta, utilidad tiene la suya. */
export type BillingInternalTab = 'labor' | 'ops' | 'admin' | 'params' | 'profit' | 'trace';

/** Nota interna de una pestaña. No sale en el Excel, el PDF ni en las corridas. */
export interface BillingInternalNote {
  id: string;
  tab: BillingInternalTab;
  text: string;
  authorName: string;
  createdAt: string;
}

export const BILLING_INTERNAL_TAB_LABELS: Record<BillingInternalTab, string> = {
  labor: 'Bitácora de Personal',
  ops: 'Bitácora operativa',
  admin: 'Bitácora administrativa',
  params: 'Bitácora de parámetros',
  profit: 'Bitácora de utilidad',
  trace: 'Bitácora de trazabilidad',
};

/** Documento que se indica al emitir, para el signo del total sin IGV. */
export type OpalosisDocumentKind = 'invoice' | 'credit' | 'debit';

export const OPALOSIS_WORK_GROUPS = [
  'Administración',
  'Intermediación',
  'Grupo 1',
  'Grupo 2',
  'Contabilidad',
  'BPO',
  'Payroll',
] as const;

export const OPALOSIS_BUSINESS_LINES = ['Intermediación', 'Tercerización'] as const;

export const OPALOSIS_COMPANIES = ['Opalo Perú', 'Opalo Intermediación', 'Opalo Tercerización'] as const;

export const OPALOSIS_POSITION = 'Diversos';

export const OPALOSIS_DOCUMENT_LABELS: Record<OpalosisDocumentKind, string> = {
  invoice: 'Liquidación',
  debit: 'Nota de débito',
  credit: 'Nota de crédito',
};

/** Nota de crédito emitida desde una liquidación que sigue abierta. */
export interface IssuedCreditNoteLink {
  billingId: string;
  numeroOrdenServicio: string;
  signedAmount: number;
  issuedAt: string;
  issuedByName?: string;
}

/** Respuesta guardada cuando OpaloSis acepta la orden. */
export interface OpalosisRegistration {
  opsflowCalculoId: number;
  ordenServicioId: number;
  numeroOrdenServicio: string;
  mensaje: string;
  signedAmount: number;
  sentAt: string;
  alreadyExisted: boolean;
  /** True si OpaloSis aceptó el PDF de la liquidación en la orden. */
  pdfAttached?: boolean;
  /** Motivo cuando la orden se creó y el PDF no quedó adjunto. */
  pdfError?: string;
}

/** Una liquidación incluida en una emisión agrupada. El monto es su total sin IGV. */
export interface BillingOsGroupMember {
  billingId: string;
  title: string;
  unitName: string;
  clientName: string;
  periodMonth: string;
  amount: number;
}

/**
 * Varias liquidaciones emitidas en una sola orden.
 * La que consolida aporta el PES, las fechas, el mes de servicio y la empresa.
 */
export interface BillingOsGroup {
  groupId: string;
  anchorBillingId: string;
  anchorTitle: string;
  anchorUnitName: string;
  members: BillingOsGroupMember[];
}

/** Proyección adelantada, o liquidación con lo ocurrido en el corte. */
export type BillingKind = 'projection' | 'real';

/** Datos de la orden, definidos al armar la liquidación. */
export interface OpalosisIssueSettings {
  documentKind: OpalosisDocumentKind;
  workGroup: string;
  businessLine: string;
  opaloCompany: string;
  positionLabel: string;
  /** Si no se elige uno, OpaloSis aporta el primero de la lista. */
  clientApplicant: 'first';
  makerDni: string;
}

export interface ClientBillingModel {
  version: 1;
  title: string;
  serviceLabel: string;
  comment: string;
  considerations: string;
  rates: BillingRates;
  /**
   * Cargas del part time. Se aplican solo si la liquidación o la propuesta incluye puestos full time y part time.
   * Si todos son de una sola jornada, mandan las tasas generales.
   */
  partTimeRates?: PartTimeSocialRates;
  workers: BillingWorkerInput[];
  operational: BillingCostLine[];
  administrative: BillingCostLine[];
  /** Inicio del corte del que se leen asistencia y novedades (YYYY-MM-DD). */
  attendanceFrom?: string;
  /** Fin del corte del que se leen asistencia y novedades (YYYY-MM-DD). */
  attendanceTo?: string;
  /** Inicio de vida de la orden de servicio en OpaloSis (YYYY-MM-DD). */
  osStartDate?: string;
  /** Entrega de la orden de servicio en OpaloSis (YYYY-MM-DD). */
  osEndDate?: string;
  /** Mes de servicio. OpaloSis lo recibe como fechaMesServicio en formato YYYY-MM-DD. */
  osServiceMonth?: string;
  /** Código PES de la propuesta económica de esta unidad. */
  opalosisPesCode?: string;
  /** Propuesta del Cotizador de la que salieron puestos, parámetros y costos. */
  sourceQuoteId?: string;
  sourceQuoteCode?: string;
  /** Puestos de esa propuesta, con el costo de 1 persona, para asignarlos en una liquidación real. */
  sourceQuotePositions?: BillingQuotePosition[];
  /**
   * Proyección: facturación adelantada con los puestos de la propuesta, sin personal de la unidad.
   * Real: trabajadores y novedades del corte. Si falta, una liquidación con propuesta se lee como proyección.
   */
  billingKind?: BillingKind;
  /**
   * Histórica: refleja una OS ya creada en OpaloSis.
   * Se arma igual que una liquidación normal, queda para corridas entre cálculos y no se envía a OpaloSis.
   */
  historical?: boolean;
  /** Número de la OS que ya existe en OpaloSis. Solo se usa en liquidaciones históricas. */
  historicalOsNumber?: string;
  /** Datos de la orden definidos al armar la liquidación. */
  opalosisIssue?: OpalosisIssueSettings;
  /** Respuesta de OpaloSis al registrar la orden. */
  opalosisRegistration?: OpalosisRegistration;
  /** Emisión compartida con otras liquidaciones. Cada una conserva su cálculo. */
  osGroup?: BillingOsGroup;
  /** Notas de crédito ya emitidas desde esta liquidación. La liquidación de origen sigue usable. */
  issuedCreditNotes?: IssuedCreditNoteLink[];
  /** Si esta liquidación es la nota de crédito creada desde otra. */
  creditNoteSourceId?: string;
  /** Bitácora interna por pestaña. No se copia a corridas ni al Excel. */
  internalNotes?: BillingInternalNote[];
  /** Descuento de esta liquidación. Solo resta si el monto es mayor que cero y hay justificación. */
  discount?: BillingDiscount;
  /** Fórmulas de las celdas. Si falta una, se usa la de fábrica. */
  formulas?: BillingFormulaSet;
}

/** Puesto unitario de una propuesta, listo para asignarlo a un trabajador. */
export interface BillingQuotePosition {
  id: string;
  name: string;
  site: string;
  quantity: number;
  contractualSalary: number;
  familyAllowance: number;
  workCondition: number;
  bonus: number;
  bonusConcept?: string;
  he25Hours: number;
  he25Manual: number | null;
  he35Hours: number;
  he35Manual: number | null;
  heNight25Hours: number;
  heNight25Manual: number | null;
  heNight35Hours: number;
  heNight35Manual: number | null;
  nightHours: number;
  nightManual: number | null;
  socialBaseManual: boolean;
  socialBase: number;
  schedule?: WorkSchedule;
}

/** Descuento aplicado al total de la liquidación, antes del IGV. */
export interface BillingDiscount {
  amount: number;
  reason: string;
  authorName?: string;
  createdAt?: string;
}

export interface AttendanceWindow {
  from: string;
  to: string;
}

export interface ComputedWorker {
  id: string;
  basic: number;
  he25: number;
  he35: number;
  heNight25: number;
  heNight35: number;
  night: number;
  remLlss: number;
  remTotal: number;
  /** Sueldo base de los días de vacaciones que entra en las cargas y no se vuelve a sumar como remuneración. */
  vacationSalary: number;
  vacation: number;
  gratification: number;
  cts: number;
  feria: number;
  essalud: number;
  /** Base de EsSalud en porcentaje: remuneración para cargas + vacaciones + feriados, sin bajar de la RMV más la asignación familiar del trabajador. */
  essaludBase: number;
  vidaLey: number;
  sctr: number;
  monthlyCost: number;
  totalCost: number;
}

export interface ComputedCostLine {
  id: string;
  amount: number;
  formula: boolean;
}

export interface BillingComputation {
  workers: ComputedWorker[];
  laborTotal: number;
  /** Líneas de cobertura. El texto es Coberturas por retenes, sin nombres de trabajadores. */
  coverage: BillingCostLine[];
  coverageTotal: number;
  operational: ComputedCostLine[];
  operationalTotal: number;
  administrative: ComputedCostLine[];
  adminTotal: number;
  financialAmount: number;
  profitBaseAmount: number;
  profitAmount: number;
  /** Descuento que ya restó al total. Cero si falta la justificación. */
  discountAmount: number;
  grandTotal: number;
  igvAmount: number;
  totalWithIgv: number;
}

export interface BillingChange {
  label: string;
  before: string;
  after: string;
}

export const DEFAULT_BILLING_RATES: BillingRates = {
  familyAllowanceAmount: 113,
  vacationRate: 1 / 12,
  gratiRate: 0.1667,
  gratiBonusFactor: 1.09,
  ctsRate: 0.0972,
  feriaRate: (1 / 30) * (18 / 12),
  applyFeria: true,
  essaludRate: 0.09,
  essaludMode: 'percent',
  essaludFixedAmount: 0,
  /** RMV vigente desde el 1 de octubre de 2026 (D.S. 015-2026-TR). */
  minimumWage: 1230,
  vidaLeyRate: 0.00396,
  applyVidaLey: true,
  sctrRate: 0.0165,
  applySctr: true,
  he25Factor: 1.25,
  he35Factor: 1.35,
  heDayIncludeFamily: true,
  heNightIncludeFamily: true,
  heNightApplyPremium: true,
  nightPremiumRate: 0.35,
  nightBonusIncludeFamily: false,
  rollOvertimeIntoNightBonus: false,
  commercialMonthDays: 30,
  hoursPerDay: 8,
  financialAnnualRate: 0.2,
  financialDays: 0,
  profitMode: 'margin_on_price',
  profitRate: 0.1,
  profitBase: 'all',
  igvRate: 0.18,
};

export const DEFAULT_CONSIDERATIONS =
  '* Los costos no incluyen IGV.\n* Incluye SCTR y Vida Ley.\n* La asignación familiar aplica solo a quienes tienen hijos menores de 18 años.\n* Alimentación y horas extra se facturan solo si se registran en esta liquidación.';

const MONTHS = [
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

const RATE_LABELS: Record<keyof BillingRates, string> = {
  familyAllowanceAmount: 'Monto de asignación familiar',
  vacationRate: 'Tasa de vacaciones',
  gratiRate: 'Tasa de gratificación',
  gratiBonusFactor: 'Factor de bonificación extraordinaria',
  ctsRate: 'Tasa de CTS',
  feriaRate: 'Tasa de feriados',
  applyFeria: 'Incluir feriados',
  essaludRate: 'Tasa de EsSalud',
  essaludMode: 'Forma de EsSalud',
  essaludFixedAmount: 'Monto fijo de EsSalud',
  minimumWage: 'Remuneración mínima vital',
  vidaLeyRate: 'Tasa de Vida Ley',
  applyVidaLey: 'Incluir Vida Ley',
  sctrRate: 'Tasa de SCTR',
  applySctr: 'Incluir SCTR',
  he25Factor: 'Factor hora extra 25%',
  he35Factor: 'Factor hora extra 35%',
  heDayIncludeFamily: 'Asignación familiar en hora extra diurna',
  heNightIncludeFamily: 'Asignación familiar en hora extra nocturna',
  heNightApplyPremium: 'Recargo nocturno en hora extra nocturna',
  nightPremiumRate: 'Porcentaje de bono nocturno',
  nightBonusIncludeFamily: 'Asignación familiar en bono nocturno',
  rollOvertimeIntoNightBonus: 'Acumular horas extra nocturnas en bono nocturno',
  commercialMonthDays: 'Días comerciales del mes',
  hoursPerDay: 'Horas por día',
  financialAnnualRate: 'Tasa anual del costo financiero',
  financialDays: 'Días del costo financiero',
  profitMode: 'Modo de utilidad',
  profitRate: 'Tasa de utilidad',
  profitBase: 'Base de la utilidad',
  igvRate: 'Tasa de IGV',
};

const WORKER_FIELD_LABELS: Record<string, string> = {
  included: 'incluido',
  name: 'nombre',
  position: 'puesto',
  unitPosition: 'puesto en la unidad',
  quotePositionId: 'puesto de la propuesta',
  contractualSalary: 'sueldo',
  daysWorked: 'días',
  familyAllowance: 'asignación familiar',
  workCondition: 'condición de trabajo',
  bonus: 'bonos',
  nightShift: 'jornada nocturna',
  he25Hours: 'horas extra diurnas 25%',
  he25Manual: 'monto manual HE diurna 25%',
  he35Hours: 'horas extra diurnas 35%',
  he35Manual: 'monto manual HE diurna 35%',
  heNight25Hours: 'horas extra nocturnas 25%',
  heNight25Manual: 'monto manual HE nocturna 25%',
  heNight35Hours: 'horas extra nocturnas 35%',
  heNight35Manual: 'monto manual HE nocturna 35%',
  nightHours: 'horas de bono nocturno',
  nightManual: 'monto manual de bono nocturno',
  socialBaseManual: 'base de cargas manual',
  socialBase: 'base EsSalud',
  factor: 'factor',
  discount: 'descuento',
  discountNote: 'detalle del descuento',
  assignedShift: 'turno',
  shiftDetail: 'cambio de turno',
  calendarDays: 'días del corte',
  absenceDays: 'faltas sin cobertura',
  coveredAbsenceDays: 'faltas cubiertas',
  absenceDetail: 'detalle de faltas',
  startDate: 'fecha de inicio',
  endDate: 'fecha de cese',
  daysManual: 'días editados a mano',
  vacationDays: 'días de vacaciones',
  notes: 'nota',
  schedule: 'jornada',
};

export function newBillingId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function formatPeriodLabel(periodMonth: string): string {
  const [year, month] = periodMonth.split('-');
  const index = Number(month) - 1;
  const name = MONTHS[index] || periodMonth;
  return `${name} ${year || ''}`.trim();
}

/** Un corte puede cruzar de un mes a otro; más de dos meses ya no es un periodo de facturación. */
export const MAX_ATTENDANCE_WINDOW_DAYS = 62;

export function currentPeriodMonth(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}`;
}

export function isIsoDate(value?: string | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value.slice(0, 10));
}

export function monthDateBounds(periodMonth: string): AttendanceWindow {
  const [year, month] = periodMonth.split('-').map(Number);
  if (!year || !month) return monthDateBounds(currentPeriodMonth());
  const last = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, '0')}` };
}

export function resolveAttendanceWindow(periodMonth: string, from?: string | null, to?: string | null): AttendanceWindow {
  const bounds = monthDateBounds(periodMonth);
  return {
    from: isIsoDate(from) ? from.slice(0, 10) : bounds.from,
    to: isIsoDate(to) ? to.slice(0, 10) : bounds.to,
  };
}

export function attendanceWindowKey(periodMonth: string, from?: string | null, to?: string | null): string {
  const window = resolveAttendanceWindow(periodMonth, from, to);
  return `${window.from}|${window.to}`;
}

export function inclusiveDayCount(from: string, to: string): number {
  const start = parseIsoDate(from);
  const end = parseIsoDate(to);
  if (!start || !end || end < start) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function attendanceWindowError(from: string, to: string): string | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return 'Indique la fecha de inicio y la de fin del corte.';
  if (from.slice(0, 10) > to.slice(0, 10)) return 'La fecha de inicio del corte no puede ser posterior a la de fin.';
  const days = inclusiveDayCount(from, to);
  if (days > MAX_ATTENDANCE_WINDOW_DAYS) {
    return `El corte puede cruzar de un mes a otro, con un máximo de ${MAX_ATTENDANCE_WINDOW_DAYS} días.`;
  }
  return null;
}

/** Fecha visible: dd/mm/aaaa. Vacío si no es una fecha. */
export function formatBillingDate(iso?: string | null): string {
  if (!isIsoDate(iso)) return '';
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

export function formatAttendanceDate(iso?: string | null): string {
  return formatBillingDate(iso) || '—';
}

/** Fecha y hora visibles: dd/mm/aaaa hh:mm. */
export function formatBillingDateTime(value?: string | null): string {
  if (!value) return '';
  if (isIsoDate(value) && value.length === 10) return formatBillingDate(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return formatBillingDate(value);
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()} ${hours}:${minutes}`;
}

/** dd/mm/aaaa o aaaa-mm-dd → aaaa-mm-dd. Null si el día no existe. */
export function parseBillingDate(text: string): string | null {
  const trimmed = text.trim();
  if (isIsoDate(trimmed)) return trimmed.slice(0, 10);
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function formatAttendanceRange(from?: string | null, to?: string | null): string {
  return `${formatAttendanceDate(from)} – ${formatAttendanceDate(to)}`;
}

/** Activo en la unidad: no archivado y sin estado de cese. */
export function isOpenPersonnelRecord(person: {
  archived?: boolean | null;
  personnel_status?: string | null;
}): boolean {
  const status = (person.personnel_status || '').trim().toLowerCase();
  return person.archived !== true && status !== 'cesado' && status !== 'archivado';
}

/**
 * Entra quien trabajó algún día del corte.
 * La fecha de fin de contrato de un activo es referencial y no saca a nadie.
 * Quien ya cesó o está archivado entra si su cese es posterior al inicio del corte,
 * aunque el cese caiga después del hasta: esos días del corte sí se trabajaron.
 */
export function includePersonnelInBilling(
  person: {
    archived?: boolean | null;
    personnel_status?: string | null;
    start_date?: string | null;
    end_date?: string | null;
  },
  window: AttendanceWindow
): boolean {
  const from = window.from.slice(0, 10);
  const to = window.to.slice(0, 10);
  const start = isIsoDate(person.start_date) ? person.start_date.slice(0, 10) : '';
  if (start && start > to) return false;
  if (isOpenPersonnelRecord(person)) return true;
  const end = isIsoDate(person.end_date) ? person.end_date.slice(0, 10) : '';
  if (!end) return false;
  return end >= from;
}

/** El personal vigente se queda aunque cambie el corte. Quien cesó permanece si trabajó algún día del corte. */
export function workerOverlapsBillingWindow(
  worker: { origin?: string; activeOnUnit?: boolean; startDate?: string | null; endDate?: string | null },
  window: AttendanceWindow
): boolean {
  if (worker.origin === 'manual') return true;
  if (!isIsoDate(window.from) || !isIsoDate(window.to) || window.from.slice(0, 10) > window.to.slice(0, 10)) return true;
  const from = window.from.slice(0, 10);
  const to = window.to.slice(0, 10);
  const start = isIsoDate(worker.startDate) ? worker.startDate.slice(0, 10) : '';
  if (start && start > to) return false;
  if (worker.activeOnUnit !== false) return true;
  const end = isIsoDate(worker.endDate) ? worker.endDate.slice(0, 10) : '';
  if (!end) return false;
  return end >= from;
}

/**
 * Días inclusive desde el Desde del corte hasta el cese.
 * Null si no hay cese dentro del corte (cesó el mismo Hasta o después, o no hay fecha):
 * en ese caso se usa el corte completo.
 */
export function payableDaysUntilCese(window: AttendanceWindow, endDate?: string | null): number | null {
  if (!isIsoDate(endDate) || !isIsoDate(window.from) || !isIsoDate(window.to)) return null;
  const from = window.from.slice(0, 10);
  const to = window.to.slice(0, 10);
  const end = endDate.slice(0, 10);
  if (end < from) return 0;
  if (end >= to) return null;
  return inclusiveDayCount(from, end);
}

export function commercialDaysInPeriod(
  periodMonth: string,
  startDate?: string | null,
  endDate?: string | null,
  status?: string | null
): number {
  return commercialDaysInWindow(monthDateBounds(periodMonth), startDate, endDate, status);
}

/** Días a facturar dentro del corte. Un mes calendario completo sigue en 30 días comerciales. */
export function commercialDaysInWindow(
  window: AttendanceWindow,
  startDate?: string | null,
  endDate?: string | null,
  status?: string | null
): number {
  const rangeStart = parseIsoDate(window.from);
  const rangeEnd = parseIsoDate(window.to);
  if (!rangeStart || !rangeEnd || rangeEnd < rangeStart) return 0;

  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  if (start && start > rangeEnd) return 0;
  if ((status === 'cesado' || status === 'archivado') && end && end < rangeStart) return 0;
  if (status === 'archivado' && !end && !start) return 0;

  let from = rangeStart;
  let to = rangeEnd;
  if (start && start > rangeStart && start <= rangeEnd) from = start;
  if (end && end >= rangeStart && end < rangeEnd) to = end;
  if (to < from) return 0;

  const coversWindow = from.getTime() === rangeStart.getTime() && to.getTime() === rangeEnd.getTime();
  if (coversWindow && isFullCalendarMonth(rangeStart, rangeEnd)) return 30;
  const calendarDays = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
  return Math.min(30, Math.max(0, calendarDays));
}

function parseIsoDate(iso?: string | null): Date | null {
  if (!isIsoDate(iso)) return null;
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function isFullCalendarMonth(from: Date, to: Date): boolean {
  if (from.getDate() !== 1) return false;
  if (from.getFullYear() !== to.getFullYear() || from.getMonth() !== to.getMonth()) return false;
  const last = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
  return to.getDate() === last;
}

/** Las liquidaciones antiguas no traen el modo y se leen como porcentaje. */
export function usesPercentEssalud(rates: Partial<BillingRates> | undefined): boolean {
  return normalizeBillingRates(rates).essaludMode !== 'fixed';
}

/** Completa factores ausentes en liquidaciones guardadas antes de estas opciones. */
export function normalizeBillingRates(rates: Partial<BillingRates> | undefined): BillingRates {
  const merged: BillingRates = { ...DEFAULT_BILLING_RATES, ...(rates || {}) };
  if (merged.essaludMode !== 'percent' && merged.essaludMode !== 'fixed') {
    merged.essaludMode = 'percent';
  }
  const fixed = Number(merged.essaludFixedAmount);
  merged.essaludFixedAmount = Number.isFinite(fixed) ? fixed : 0;
  const wage = Number(merged.minimumWage);
  merged.minimumWage = Number.isFinite(wage) && wage > 0 ? wage : DEFAULT_BILLING_RATES.minimumWage;
  merged.rollOvertimeIntoNightBonus = merged.rollOvertimeIntoNightBonus === true;
  return merged;
}

export function workerSchedule(worker: { schedule?: WorkSchedule | string | null }): WorkSchedule {
  return worker.schedule === 'part' ? 'part' : 'full';
}

/** Full, part, o mixed. Solo cuentan las filas incluidas. */
export function scheduleMix(workers: Array<{ schedule?: WorkSchedule | string | null; included?: boolean }> | undefined): 'full' | 'part' | 'mixed' {
  const included = (workers || []).filter((worker) => worker.included !== false);
  const hasPart = included.some((worker) => workerSchedule(worker) === 'part');
  const hasFull = included.some((worker) => workerSchedule(worker) === 'full');
  if (hasPart && hasFull) return 'mixed';
  if (hasPart) return 'part';
  return 'full';
}

/** El part time arranca con las mismas cargas que el full time y con 4 horas por día. */
export function defaultPartTimeRates(rates: Partial<BillingRates> | undefined): PartTimeSocialRates {
  const base = normalizeBillingRates(rates);
  return {
    hoursPerDay: 4,
    vacationRate: base.vacationRate,
    gratiRate: base.gratiRate,
    gratiBonusFactor: base.gratiBonusFactor,
    ctsRate: base.ctsRate,
    feriaRate: base.feriaRate,
    applyFeria: base.applyFeria,
    essaludRate: base.essaludRate,
    essaludMode: base.essaludMode,
    essaludFixedAmount: base.essaludFixedAmount,
    vidaLeyRate: base.vidaLeyRate,
    applyVidaLey: base.applyVidaLey,
    sctrRate: base.sctrRate,
    applySctr: base.applySctr,
  };
}

export function normalizePartTimeRates(
  raw: Partial<PartTimeSocialRates> | null | undefined,
  rates: Partial<BillingRates> | undefined
): PartTimeSocialRates {
  const defaults = defaultPartTimeRates(rates);
  const source = raw || {};
  const numberOr = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const hours = numberOr(source.hoursPerDay, defaults.hoursPerDay);
  return {
    hoursPerDay: hours > 0 ? hours : defaults.hoursPerDay,
    vacationRate: numberOr(source.vacationRate, defaults.vacationRate),
    gratiRate: numberOr(source.gratiRate, defaults.gratiRate),
    gratiBonusFactor: numberOr(source.gratiBonusFactor, defaults.gratiBonusFactor),
    ctsRate: numberOr(source.ctsRate, defaults.ctsRate),
    feriaRate: numberOr(source.feriaRate, defaults.feriaRate),
    applyFeria: source.applyFeria === undefined ? defaults.applyFeria : Boolean(source.applyFeria),
    essaludRate: numberOr(source.essaludRate, defaults.essaludRate),
    essaludMode: source.essaludMode === 'fixed' ? 'fixed' : source.essaludMode === 'percent' ? 'percent' : defaults.essaludMode,
    essaludFixedAmount: numberOr(source.essaludFixedAmount, defaults.essaludFixedAmount),
    vidaLeyRate: numberOr(source.vidaLeyRate, defaults.vidaLeyRate),
    applyVidaLey: source.applyVidaLey === undefined ? defaults.applyVidaLey : Boolean(source.applyVidaLey),
    sctrRate: numberOr(source.sctrRate, defaults.sctrRate),
    applySctr: source.applySctr === undefined ? defaults.applySctr : Boolean(source.applySctr),
  };
}

export function applyPartTimeRates(rates: BillingRates, part: PartTimeSocialRates): BillingRates {
  return {
    ...rates,
    hoursPerDay: part.hoursPerDay,
    vacationRate: part.vacationRate,
    gratiRate: part.gratiRate,
    gratiBonusFactor: part.gratiBonusFactor,
    ctsRate: part.ctsRate,
    feriaRate: part.feriaRate,
    applyFeria: part.applyFeria,
    essaludRate: part.essaludRate,
    essaludMode: part.essaludMode,
    essaludFixedAmount: part.essaludFixedAmount,
    vidaLeyRate: part.vidaLeyRate,
    applyVidaLey: part.applyVidaLey,
    sctrRate: part.sctrRate,
    applySctr: part.applySctr,
  };
}

/** En una combinación, el part time toma su ajuste. Con una sola jornada mandan las tasas generales. */
export function ratesForWorker(worker: BillingWorkerInput, rates: BillingRates, model: Pick<ClientBillingModel, 'workers' | 'partTimeRates'>): BillingRates {
  if (scheduleMix(model.workers) !== 'mixed' || workerSchedule(worker) !== 'part') return rates;
  return applyPartTimeRates(rates, normalizePartTimeRates(model.partTimeRates, rates));
}

/** Nombres de tasa que el Excel del part time publica con el sufijo Part. */
export const PART_TIME_RATE_IDS = [
  'horasDia',
  'tasaVacaciones',
  'tasaGratificacion',
  'factorBonificacion',
  'tasaCts',
  'tasaFeriado',
  'aplicaFeriado',
  'tasaEssalud',
  'essaludFijo',
  'montoEssalud',
  'tasaVidaLey',
  'aplicaVidaLey',
  'tasaSctr',
  'aplicaSctr',
] as const satisfies readonly BillingRateId[];

const PART_TIME_RATE_LABELS: Record<keyof PartTimeSocialRates, string> = {
  hoursPerDay: 'Part time · Horas por día',
  vacationRate: 'Part time · Tasa de vacaciones',
  gratiRate: 'Part time · Tasa de gratificación',
  gratiBonusFactor: 'Part time · Factor de bonificación extraordinaria',
  ctsRate: 'Part time · Tasa de CTS',
  feriaRate: 'Part time · Tasa de feriados',
  applyFeria: 'Part time · Incluir feriados',
  essaludRate: 'Part time · Tasa de EsSalud',
  essaludMode: 'Part time · Forma de EsSalud',
  essaludFixedAmount: 'Part time · Monto fijo de EsSalud',
  vidaLeyRate: 'Part time · Tasa de Vida Ley',
  applyVidaLey: 'Part time · Incluir Vida Ley',
  sctrRate: 'Part time · Tasa de SCTR',
  applySctr: 'Part time · Incluir SCTR',
};

export interface OvertimeNightSplit {
  he25: number;
  he35: number;
  heNight25: number;
  heNight35: number;
  night: number;
}

/** Pasa solo las horas extra nocturnas a la columna de bono nocturno. Sirve para mostrar el detalle; no altera el costo. */
export function presentOvertimeInNightBonus(split: OvertimeNightSplit, enabled: boolean): OvertimeNightSplit {
  const he25 = num(split.he25);
  const he35 = num(split.he35);
  const heNight25 = num(split.heNight25);
  const heNight35 = num(split.heNight35);
  const night = num(split.night);
  if (!enabled) return { he25, he35, heNight25, heNight35, night };
  return {
    he25,
    he35,
    heNight25: 0,
    heNight35: 0,
    night: night + heNight25 + heNight35,
  };
}

export function withWorkerDefaults(worker: BillingWorkerInput): BillingWorkerInput {
  return {
    ...worker,
    nightShift: Boolean(worker.nightShift),
    heNight25Hours: num(worker.heNight25Hours),
    heNight25Manual: manualOrNull(worker.heNight25Manual),
    heNight35Hours: num(worker.heNight35Hours),
    heNight35Manual: manualOrNull(worker.heNight35Manual),
    vacationDays: Math.max(0, num(worker.vacationDays)),
    discount: workerDiscountAmount(worker),
    discountNote: String(worker.discountNote || '').trim() || undefined,
    assignedShift: worker.assignedShift?.trim() || undefined,
    shiftDetail: String(worker.shiftDetail || '').trim() || undefined,
  };
}

/** Descuento de la persona. Un monto vacío o negativo no resta. */
export function workerDiscountAmount(worker: { discount?: number | null }): number {
  const value = Number(worker.discount);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value;
}

/** La fórmula publicada ya resta el descuento. No hay que volver a restarlo. */
export function costAlreadyIncludesDiscount(formulas?: BillingFormulaSet): boolean {
  return /\bdescuento\b/.test(normalizeBillingFormulas(formulas).costoTotal || '');
}

/** Costo de la persona después del descuento. No baja de cero. */
export function netWorkerCost(gross: number, worker: { discount?: number | null }, formulas?: BillingFormulaSet): number {
  const base = Number.isFinite(gross) ? gross : 0;
  if (costAlreadyIncludesDiscount(formulas)) return Math.max(0, base);
  return Math.max(0, base - workerDiscountAmount(worker));
}

function manualOrNull(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && Number.isFinite(value) ? value : null;
}

export function computeWorker(worker: BillingWorkerInput, inputRates: BillingRates, formulas?: BillingFormulaSet): ComputedWorker {
  const rates = normalizeBillingRates(inputRates);
  const values = workerFormulaValues(worker, rates, formulas);
  const basic = values.basico;
  const he25 = values.he25;
  const he35 = values.he35;
  const heNight25 = values.heNoche25;
  const heNight35 = values.heNoche35;
  const night = values.bonoNocturno;
  const vacationSalary = values.sueldoVacaciones;
  const remLlss = values.remCargas;
  const remTotal = values.remTotal;
  const vacationBase = values.vacaciones;
  const gratificationBase = values.gratificacion;
  const ctsBase = values.cts;
  const feriaBase = values.feriado;
  const essaludBase = values.baseEssalud;
  const essaludBaseAmount = values.essalud;
  const vidaLeyBase = values.vidaLey;
  const sctrBase = values.sctr;
  // El adicional se suma a esa celda y al costo. No vuelve a entrar en las otras fórmulas.
  return {
    id: worker.id,
    basic: basic + adjustmentAmount(worker, 'basic'),
    he25: he25 + adjustmentAmount(worker, 'he25'),
    he35: he35 + adjustmentAmount(worker, 'he35'),
    heNight25: heNight25 + adjustmentAmount(worker, 'heNight25'),
    heNight35: heNight35 + adjustmentAmount(worker, 'heNight35'),
    night: night + adjustmentAmount(worker, 'night'),
    remLlss,
    remTotal,
    vacationSalary,
    vacation: vacationBase + adjustmentAmount(worker, 'vacation'),
    gratification: gratificationBase + adjustmentAmount(worker, 'gratification'),
    cts: ctsBase + adjustmentAmount(worker, 'cts'),
    feria: feriaBase + adjustmentAmount(worker, 'feria'),
    essalud: essaludBaseAmount + adjustmentAmount(worker, 'essalud'),
    essaludBase,
    vidaLey: vidaLeyBase + adjustmentAmount(worker, 'vidaLey'),
    sctr: sctrBase + adjustmentAmount(worker, 'sctr'),
    monthlyCost: values.costoMes,
    totalCost: netWorkerCost(values.costoTotal, worker, formulas),
  };
}

function workerFormulaValues(worker: BillingWorkerInput, rates: BillingRates, formulas?: BillingFormulaSet): Record<string, number> {
  const scope = workerFormulaScope(worker, rates);
  try {
    return evaluateFormulas(formulasWithEssaludFloor(formulas), scope, WORKER_FORMULA_IDS);
  } catch {
    return evaluateFormulas(undefined, scope, WORKER_FORMULA_IDS);
  }
}

export const WORKER_INPUT_IDS = [
  'sueldo',
  'dias',
  'diasVacaciones',
  'asignacion',
  'condicionTrabajo',
  'bonos',
  'descuento',
  'factor',
  'he25Horas',
  'he25Manual',
  'he25ManualActivo',
  'he35Horas',
  'he35Manual',
  'he35ManualActivo',
  'heNoche25Horas',
  'heNoche25Manual',
  'heNoche25ManualActivo',
  'heNoche35Horas',
  'heNoche35Manual',
  'heNoche35ManualActivo',
  'bonoHoras',
  'bonoManual',
  'bonoManualActivo',
  'ajusteBasico',
  'ajusteHe25',
  'ajusteHe35',
  'ajusteHeNoche25',
  'ajusteHeNoche35',
  'ajusteBono',
  'ajusteVacaciones',
  'ajusteGratificacion',
  'ajusteCts',
  'ajusteFeriado',
  'ajusteEssalud',
  'ajusteVidaLey',
  'ajusteSctr',
] as const;

export type WorkerInputId = (typeof WORKER_INPUT_IDS)[number];

export const BILLING_RATE_IDS = [
  'diasMes',
  'horasDia',
  'factorHe25',
  'factorHe35',
  'recargoNocturno',
  'heDiaConAsignacion',
  'heNocheConAsignacion',
  'heNocheConRecargo',
  'bonoConAsignacion',
  'tasaVacaciones',
  'tasaGratificacion',
  'factorBonificacion',
  'tasaCts',
  'tasaFeriado',
  'aplicaFeriado',
  'tasaEssalud',
  'essaludFijo',
  'montoEssalud',
  'rmv',
  'tasaVidaLey',
  'aplicaVidaLey',
  'tasaSctr',
  'aplicaSctr',
  'tasaFinanciera',
  'diasFinanciados',
  'utilidadSoloLaboral',
  'margenSobrePrecio',
  'tasaUtilidad',
  'tasaIgv',
] as const;

export type BillingRateId = (typeof BILLING_RATE_IDS)[number];

/** Datos de una fila de personal. Son los mismos que usa el cálculo. */
export function workerInputValues(worker: BillingWorkerInput): Record<WorkerInputId, number> {
  const manual = (value: number | null | undefined) => (value !== null && value !== undefined && Number.isFinite(value) ? value : 0);
  const active = (value: number | null | undefined) => (value !== null && value !== undefined && Number.isFinite(value) ? 1 : 0);
  return {
    sueldo: num(worker.contractualSalary),
    dias: num(worker.daysWorked),
    diasVacaciones: Math.max(0, num(worker.vacationDays)),
    asignacion: num(worker.familyAllowance),
    condicionTrabajo: num(worker.workCondition),
    bonos: num(worker.bonus),
    descuento: workerDiscountAmount(worker),
    factor: num(worker.factor),
    he25Horas: num(worker.he25Hours),
    he25Manual: manual(worker.he25Manual),
    he25ManualActivo: active(worker.he25Manual),
    he35Horas: num(worker.he35Hours),
    he35Manual: manual(worker.he35Manual),
    he35ManualActivo: active(worker.he35Manual),
    heNoche25Horas: num(worker.heNight25Hours),
    heNoche25Manual: manual(worker.heNight25Manual),
    heNoche25ManualActivo: active(worker.heNight25Manual),
    heNoche35Horas: num(worker.heNight35Hours),
    heNoche35Manual: manual(worker.heNight35Manual),
    heNoche35ManualActivo: active(worker.heNight35Manual),
    bonoHoras: num(worker.nightHours),
    bonoManual: manual(worker.nightManual),
    bonoManualActivo: active(worker.nightManual),
    ajusteBasico: adjustmentAmount(worker, 'basic'),
    ajusteHe25: adjustmentAmount(worker, 'he25'),
    ajusteHe35: adjustmentAmount(worker, 'he35'),
    ajusteHeNoche25: adjustmentAmount(worker, 'heNight25'),
    ajusteHeNoche35: adjustmentAmount(worker, 'heNight35'),
    ajusteBono: adjustmentAmount(worker, 'night'),
    ajusteVacaciones: adjustmentAmount(worker, 'vacation'),
    ajusteGratificacion: adjustmentAmount(worker, 'gratification'),
    ajusteCts: adjustmentAmount(worker, 'cts'),
    ajusteFeriado: adjustmentAmount(worker, 'feria'),
    ajusteEssalud: adjustmentAmount(worker, 'essalud'),
    ajusteVidaLey: adjustmentAmount(worker, 'vidaLey'),
    ajusteSctr: adjustmentAmount(worker, 'sctr'),
  };
}

/** Tasas y opciones de la liquidación. 1 es sí y 0 es no. */
export function billingRateValues(rates: Partial<BillingRates> | undefined): Record<BillingRateId, number> {
  const normalized = normalizeBillingRates(rates);
  const flag = (value: boolean) => (value ? 1 : 0);
  return {
    diasMes: normalized.commercialMonthDays || 30,
    horasDia: normalized.hoursPerDay || 8,
    factorHe25: num(normalized.he25Factor),
    factorHe35: num(normalized.he35Factor),
    recargoNocturno: num(normalized.nightPremiumRate),
    heDiaConAsignacion: flag(normalized.heDayIncludeFamily),
    heNocheConAsignacion: flag(normalized.heNightIncludeFamily),
    heNocheConRecargo: flag(normalized.heNightApplyPremium),
    bonoConAsignacion: flag(normalized.nightBonusIncludeFamily),
    tasaVacaciones: num(normalized.vacationRate),
    tasaGratificacion: num(normalized.gratiRate),
    factorBonificacion: num(normalized.gratiBonusFactor),
    tasaCts: num(normalized.ctsRate),
    tasaFeriado: num(normalized.feriaRate),
    aplicaFeriado: flag(normalized.applyFeria),
    tasaEssalud: num(normalized.essaludRate),
    essaludFijo: normalized.essaludMode === 'fixed' ? 1 : 0,
    montoEssalud: num(normalized.essaludFixedAmount),
    rmv: num(normalized.minimumWage),
    tasaVidaLey: num(normalized.vidaLeyRate),
    aplicaVidaLey: flag(normalized.applyVidaLey),
    tasaSctr: num(normalized.sctrRate),
    aplicaSctr: flag(normalized.applySctr),
    tasaFinanciera: num(normalized.financialAnnualRate),
    diasFinanciados: num(normalized.financialDays),
    utilidadSoloLaboral: normalized.profitBase === 'labor' ? 1 : 0,
    margenSobrePrecio: normalized.profitMode === 'margin_on_price' ? 1 : 0,
    tasaUtilidad: num(normalized.profitRate),
    tasaIgv: num(normalized.igvRate),
  };
}

function workerFormulaScope(worker: BillingWorkerInput, rates: BillingRates): Record<string, number> {
  return { ...workerInputValues(worker), ...billingRateValues(rates) };
}

export function computeBilling(model: ClientBillingModel): BillingComputation {
  const rates = normalizeBillingRates(model.rates);
  const sourceWorkers = model.workers || [];
  const workers = sourceWorkers.map((worker) => computeWorker(worker, ratesForWorker(worker, rates, model), model.formulas));
  const included = new Set(sourceWorkers.filter((worker) => worker.included).map((worker) => worker.id));
  const laborTotal = workers.reduce((sum, worker) => (included.has(worker.id) ? sum + worker.totalCost : sum), 0);
  const coverage = usesQuoteSeats(model) ? [] : coverageLinesForBilling(model, rates);
  const coverageTotal = coverage.reduce((sum, line) => sum + line.amount, 0);
  const laborForSettlement = laborTotal + coverageTotal;

  const operational = (model.operational || []).map((line) => ({ id: line.id, amount: costLineAmount(line), formula: false }));
  const operationalTotal = operational.reduce((sum, line) => sum + line.amount, 0);

  const billingScope: Record<string, number> = {
    costoLaboral: laborForSettlement,
    costoOperativo: operationalTotal,
    costoAdministrativo: 0,
    tasaFinanciera: num(rates.financialAnnualRate),
    diasFinanciados: num(rates.financialDays),
    utilidadSoloLaboral: rates.profitBase === 'labor' ? 1 : 0,
    margenSobrePrecio: rates.profitMode === 'margin_on_price' ? 1 : 0,
    tasaUtilidad: num(rates.profitRate),
    tasaIgv: num(rates.igvRate),
  };
  const financialAmount = billingFormula(model.formulas, billingScope, 'financiero');

  const administrative = (model.administrative || []).map((line) => {
    if (line.kind === 'financiero' && line.formulaLocked) {
      return { id: line.id, amount: financialAmount, formula: true };
    }
    return { id: line.id, amount: administrativeLineAmount(line), formula: false };
  });
  const adminTotal = administrative.reduce((sum, line) => sum + line.amount, 0);
  billingScope.costoAdministrativo = adminTotal;
  const profitBaseAmount = billingFormula(model.formulas, billingScope, 'baseUtilidad');
  const profitAmount = billingFormula(model.formulas, billingScope, 'utilidad');
  const subtotal = laborForSettlement + operationalTotal + adminTotal + profitAmount;
  const discountAmount = billingDiscountAmount(model.discount);
  const grandTotal = subtotal - discountAmount;
  const igvOnSubtotal = billingFormula(model.formulas, billingScope, 'igv');
  const igvAmount =
    discountAmount === 0 ? igvOnSubtotal : subtotal === 0 ? grandTotal * num(rates.igvRate) : (igvOnSubtotal * grandTotal) / subtotal;
  return {
    workers,
    laborTotal,
    coverage,
    coverageTotal,
    operational,
    operationalTotal,
    administrative,
    adminTotal,
    financialAmount,
    profitBaseAmount,
    profitAmount,
    discountAmount,
    grandTotal,
    igvAmount,
    totalWithIgv: grandTotal + igvAmount,
  };
}

/**
 * Costo que se le restó al titular por cada falta cubierta.
 * La línea no lleva el nombre del trabajador.
 */
export function coverageLinesForBilling(model: ClientBillingModel, rates = normalizeBillingRates(model.rates)): BillingCostLine[] {
  const groups = new Map<string, { days: number; amount: number }>();
  (model.workers || []).forEach((worker) => {
    const covered = Math.max(0, num(worker.coveredAbsenceDays));
    if (covered <= 0) return;
    const counts = worker.included || num(worker.daysWorked) <= 0;
    if (!counts) return;
    if (!worker.daysManual && worker.calendarDays != null) {
      const expected = Math.max(0, num(worker.calendarDays) - num(worker.absenceDays) - covered);
      if (num(worker.daysWorked) > expected + 0.001) return;
    }
    const workerRates = ratesForWorker(worker, rates, model);
    const amount = coverageCostForWorker(worker, workerRates, model.formulas);
    if (amount <= 0 && covered <= 0) return;
    const shift = (worker.assignedShift || '').trim();
    const key = shift || '';
    const current = groups.get(key) || { days: 0, amount: 0 };
    current.days += covered;
    current.amount += amount;
    groups.set(key, current);
  });
  const shifts = Array.from(groups.keys()).filter(Boolean);
  const useShift = shifts.length > 1 || (shifts.length === 1 && groups.has(''));
  return Array.from(groups.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'es'))
    .map(([shift, group]) => ({
      id: `coverage-${shift || 'general'}`,
      kind: 'cobertura',
      description: useShift && shift ? `Coberturas por retenes · ${shift}` : 'Coberturas por retenes',
      amount: round2(group.amount),
      quantity: group.days,
    }));
}

function coverageCostForWorker(worker: BillingWorkerInput, rates: BillingRates, formulas?: BillingFormulaSet): number {
  const covered = Math.max(0, num(worker.coveredAbsenceDays));
  if (covered <= 0) return 0;
  const current = computeWorker(worker, rates, formulas);
  const restored = computeWorker(workerWithCoveredDaysRestored(worker, rates, covered), rates, formulas);
  return Math.max(0, restored.totalCost - current.totalCost);
}

/** Devuelve al cálculo los días cubiertos, y el bono nocturno si ese bono salió de los días de la ficha. */
function workerWithCoveredDaysRestored(worker: BillingWorkerInput, rates: BillingRates, covered: number): BillingWorkerInput {
  const days = Math.max(0, num(worker.daysWorked));
  const next: BillingWorkerInput = { ...worker, daysWorked: days + covered };
  if (worker.nightManual == null && worker.nightShift) {
    const perDay = num(rates.hoursPerDay) || 8;
    const expected = days * perDay;
    if (Math.abs(num(worker.nightHours) - expected) < 0.051) {
      next.nightHours = num(worker.nightHours) + covered * perDay;
    }
  }
  return next;
}

/** El descuento solo cuenta con monto positivo y una justificación escrita. */
export function billingDiscountAmount(discount: BillingDiscount | undefined): number {
  if (!discount) return 0;
  const amount = Number(discount.amount);
  const reason = String(discount.reason || '').trim();
  if (!reason || !Number.isFinite(amount) || amount <= 0) return 0;
  return amount;
}

function billingFormula(formulas: BillingFormulaSet | undefined, scope: Record<string, number>, id: string): number {
  try {
    return evaluateFormulas(formulas, scope, [id])[id] || 0;
  } catch {
    return evaluateFormulas(undefined, scope, [id])[id] || 0;
  }
}

export function profitOf(base: number, mode: ProfitMode, rate: number): number {
  const safeRate = num(rate);
  if (base <= 0 || safeRate <= 0) return 0;
  if (mode === 'margin_on_price') {
    const bounded = Math.min(safeRate, 0.95);
    return (base / (1 - bounded)) * bounded;
  }
  return base * safeRate;
}

export function defaultAdministrativeLines(): BillingCostLine[] {
  return [
    {
      id: newBillingId(),
      kind: 'financiero',
      description: 'Costo financiero',
      amount: 0,
      formulaLocked: true,
      note: '(costo laboral + costo operativo) × (tasa anual / 365) × días',
    },
    {
      id: newBillingId(),
      kind: 'gestion_rrhh',
      description: 'Gestión de recurso humano',
      amount: 0,
    },
  ];
}

export function emptyBillingModel(title: string, serviceLabel: string, rates: BillingRates = DEFAULT_BILLING_RATES): ClientBillingModel {
  return {
    version: 1,
    title,
    serviceLabel,
    comment: '',
    considerations: DEFAULT_CONSIDERATIONS,
    rates: { ...rates },
    workers: [],
    operational: [],
    administrative: defaultAdministrativeLines(),
    internalNotes: [],
  };
}

export function cloneModel(model: ClientBillingModel): ClientBillingModel {
  return JSON.parse(JSON.stringify(model)) as ClientBillingModel;
}

/** Las liquidaciones guardadas antes de esta opción no traen el tipo. Con propuesta, se tratan como proyección. */
export function billingKindOf(model: Pick<ClientBillingModel, 'billingKind' | 'sourceQuoteId'>): BillingKind {
  if (model.billingKind === 'projection' || model.billingKind === 'real') return model.billingKind;
  return model.sourceQuoteId ? 'projection' : 'real';
}

export function isProjectionBilling(model: Pick<ClientBillingModel, 'billingKind' | 'sourceQuoteId'>): boolean {
  return billingKindOf(model) === 'projection';
}

export function billingKindLabel(model: Pick<ClientBillingModel, 'billingKind' | 'sourceQuoteId'>): string {
  return isProjectionBilling(model) ? 'Proyección' : 'Real';
}

export function isHistoricalBilling(model: Pick<ClientBillingModel, 'historical'> | null | undefined): boolean {
  return model?.historical === true;
}

/**
 * El costo laboral sale de puestos y cantidades, no del tareo ni de las novedades.
 * Aplica a una proyección y a cualquier liquidación histórica.
 */
export function usesQuoteSeats(
  model: Pick<ClientBillingModel, 'billingKind' | 'sourceQuoteId' | 'historical'> | null | undefined
): boolean {
  return isProjectionBilling(model || {}) || isHistoricalBilling(model);
}

/** Número de OS visible: el de OpaloSis al emitir, o el que se anotó en una liquidación histórica. */
export function billingOsNumber(model: Pick<ClientBillingModel, 'opalosisRegistration' | 'historicalOsNumber'> | null | undefined): string {
  return (model?.opalosisRegistration?.numeroOrdenServicio || model?.historicalOsNumber || '').trim();
}

/** Un borrador de factura puede entrar a una orden con otras liquidaciones. */
export function isGroupableInvoiceModel(model: ClientBillingModel): boolean {
  if (isHistoricalBilling(model)) return false;
  if (model.creditNoteSourceId) return false;
  const kind = model.opalosisIssue?.documentKind;
  if (kind && kind !== 'invoice') return false;
  if ((model.osGroup?.members.length || 0) > 1) return false;
  return true;
}

export function billingOsLineLabel(input: { unitName: string; title: string; periodMonth: string }): string {
  const title = input.title.trim() || input.unitName;
  const period = formatPeriodLabel(input.periodMonth);
  return `${input.unitName} · ${title} · ${period}`.replace(/\s+/g, ' ').trim();
}

/** Texto de la marca: quién consolidó y, si hay número, la orden compartida. */
export function osGroupSummary(group: BillingOsGroup | undefined, selfId: string, orderNumber?: string): string {
  if (!group?.members?.length || group.members.length < 2) return '';
  const order = orderNumber ? `Orden ${orderNumber}. ` : '';
  const anchorName = [group.anchorUnitName, group.anchorTitle].filter(Boolean).join(' · ');
  if (group.anchorBillingId === selfId) {
    const others = group.members.filter((member) => member.billingId !== selfId).map((member) => member.unitName);
    return `${order}Consolidó ${group.members.length} liquidaciones${others.length ? `: ${others.join(', ')}` : ''}.`;
  }
  return `${order}Unida en la emisión consolidada desde ${anchorName}.`;
}

const SUGGESTED_FIELDS: (keyof BillingWorkerSuggestion)[] = [
  'contractualSalary',
  'daysWorked',
  'familyAllowance',
  'workCondition',
  'bonus',
];

/** Celda de personal que se puede devolver al cálculo del sistema. */
export type BillingCalcCell =
  | 'daysWorked'
  | 'contractualSalary'
  | 'familyAllowance'
  | 'workCondition'
  | 'bonus'
  | 'he25Hours'
  | 'he35Hours'
  | 'heNight25Hours'
  | 'heNight35Hours'
  | 'nightHours'
  | 'he25Manual'
  | 'he35Manual'
  | 'heNight25Manual'
  | 'heNight35Manual'
  | 'nightManual';

/** Hay un valor escrito a mano que el cálculo del sistema puede recuperar. */
export function workerHasManualCalcChanges(worker: BillingWorkerInput, quotePosition?: BillingQuotePosition): boolean {
  if (worker.daysManual) return true;
  if (
    worker.he25Manual != null ||
    worker.he35Manual != null ||
    worker.heNight25Manual != null ||
    worker.heNight35Manual != null ||
    worker.nightManual != null
  ) {
    return true;
  }
  if (quotePosition) {
    if (!sameNumber(worker.contractualSalary, quotePosition.contractualSalary)) return true;
    if (!sameNumber(worker.familyAllowance, quotePosition.familyAllowance)) return true;
    if (!sameNumber(worker.workCondition, quotePosition.workCondition)) return true;
    if (!sameNumber(worker.bonus, quotePosition.bonus)) return true;
  } else if (worker.suggested && !worker.quotePositionId) {
    if (!sameNumber(worker.contractualSalary, worker.suggested.contractualSalary)) return true;
    if (!sameNumber(worker.familyAllowance, worker.suggested.familyAllowance)) return true;
    if (!sameNumber(worker.workCondition, worker.suggested.workCondition)) return true;
    if (!sameNumber(worker.bonus, worker.suggested.bonus)) return true;
  }
  if (!worker.suggested) return false;
  if (!sameNumber(worker.daysWorked, worker.suggested.daysWorked)) return true;
  if (worker.suggested.he25Hours != null && !sameNumber(worker.he25Hours, worker.suggested.he25Hours)) return true;
  if (worker.suggested.he35Hours != null && !sameNumber(worker.he35Hours, worker.suggested.he35Hours)) return true;
  if (worker.suggested.heNight25Hours != null && !sameNumber(worker.heNight25Hours || 0, worker.suggested.heNight25Hours)) return true;
  if (worker.suggested.heNight35Hours != null && !sameNumber(worker.heNight35Hours || 0, worker.suggested.heNight35Hours)) return true;
  if (worker.suggested.nightHours != null && !sameNumber(worker.nightHours, worker.suggested.nightHours)) return true;
  return false;
}

/**
 * Quita las ediciones a mano del cálculo.
 * Los días, el sueldo de la ficha y las horas vuelven al último sugerido; el recálculo del corte los actualiza después.
 */
export function restoreWorkerToSystemCalc(worker: BillingWorkerInput, quotePosition?: BillingQuotePosition): BillingWorkerInput {
  const suggested = worker.suggested;
  const next: BillingWorkerInput = {
    ...worker,
    daysManual: false,
    he25Manual: null,
    he35Manual: null,
    heNight25Manual: null,
    heNight35Manual: null,
    nightManual: null,
  };
  if (suggested) {
    next.daysWorked = num(suggested.daysWorked);
    if (suggested.he25Hours != null) next.he25Hours = num(suggested.he25Hours);
    if (suggested.he35Hours != null) next.he35Hours = num(suggested.he35Hours);
    if (suggested.heNight25Hours != null) next.heNight25Hours = num(suggested.heNight25Hours);
    if (suggested.heNight35Hours != null) next.heNight35Hours = num(suggested.heNight35Hours);
    if (suggested.nightHours != null) {
      next.nightHours = num(suggested.nightHours);
      next.nightShift = num(suggested.nightHours) > 0;
    }
  }
  if (quotePosition) {
    const salary = num(quotePosition.contractualSalary);
    next.contractualSalary = salary;
    next.familyAllowance = num(quotePosition.familyAllowance);
    next.workCondition = num(quotePosition.workCondition);
    next.bonus = num(quotePosition.bonus);
    next.bonusConcept = quotePosition.bonusConcept;
    next.socialBaseManual = Boolean(quotePosition.socialBaseManual);
    next.socialBase = quotePosition.socialBaseManual ? num(quotePosition.socialBase) : salary;
    next.schedule = quotePosition.schedule === 'part' ? 'part' : next.schedule;
    return next;
  }
  if (suggested) {
    next.contractualSalary = num(suggested.contractualSalary);
    next.familyAllowance = num(suggested.familyAllowance);
    next.workCondition = num(suggested.workCondition);
    next.bonus = num(suggested.bonus);
    if (!next.socialBaseManual) next.socialBase = next.contractualSalary;
    if (suggested.schedule) next.schedule = suggested.schedule;
  }
  return next;
}

/** Devuelve una sola celda al cálculo. Las demás ediciones a mano de esa fila se conservan. */
export function restoreWorkerCalcCell(
  worker: BillingWorkerInput,
  cell: BillingCalcCell,
  quotePosition?: BillingQuotePosition
): BillingWorkerInput {
  const suggested = worker.suggested;
  const next: BillingWorkerInput = { ...worker };
  if (cell === 'daysWorked') {
    next.daysManual = false;
    if (suggested) next.daysWorked = num(suggested.daysWorked);
    return next;
  }
  if (cell === 'contractualSalary') {
    const salary = quotePosition ? num(quotePosition.contractualSalary) : suggested ? num(suggested.contractualSalary) : next.contractualSalary;
    next.contractualSalary = salary;
    if (!next.socialBaseManual) next.socialBase = salary;
    return next;
  }
  if (cell === 'familyAllowance') {
    next.familyAllowance = quotePosition ? num(quotePosition.familyAllowance) : suggested ? num(suggested.familyAllowance) : next.familyAllowance;
    return next;
  }
  if (cell === 'workCondition') {
    next.workCondition = quotePosition ? num(quotePosition.workCondition) : suggested ? num(suggested.workCondition) : next.workCondition;
    return next;
  }
  if (cell === 'bonus') {
    next.bonus = quotePosition ? num(quotePosition.bonus) : suggested ? num(suggested.bonus) : next.bonus;
    if (quotePosition) next.bonusConcept = quotePosition.bonusConcept;
    return next;
  }
  if (cell === 'he25Manual') next.he25Manual = null;
  else if (cell === 'he35Manual') next.he35Manual = null;
  else if (cell === 'heNight25Manual') next.heNight25Manual = null;
  else if (cell === 'heNight35Manual') next.heNight35Manual = null;
  else if (cell === 'nightManual') next.nightManual = null;
  else if (cell === 'he25Hours' && suggested?.he25Hours != null) next.he25Hours = num(suggested.he25Hours);
  else if (cell === 'he35Hours' && suggested?.he35Hours != null) next.he35Hours = num(suggested.he35Hours);
  else if (cell === 'heNight25Hours' && suggested?.heNight25Hours != null) next.heNight25Hours = num(suggested.heNight25Hours);
  else if (cell === 'heNight35Hours' && suggested?.heNight35Hours != null) next.heNight35Hours = num(suggested.heNight35Hours);
  else if (cell === 'nightHours' && suggested?.nightHours != null) {
    next.nightHours = num(suggested.nightHours);
    next.nightShift = num(suggested.nightHours) > 0;
  }
  return next;
}

export function workerAdjustmentLabels(worker: BillingWorkerInput): string[] {
  const labels: string[] = [];
  if (worker.suggested) {
    if (!worker.included) labels.push('excluido');
    for (const field of SUGGESTED_FIELDS) {
      if (!sameNumber(worker[field], worker.suggested[field])) {
        labels.push(WORKER_FIELD_LABELS[field] || field);
      }
    }
    if (num(worker.he25Hours) || worker.he25Manual) labels.push('HE diurna 25%');
    if (num(worker.he35Hours) || worker.he35Manual) labels.push('HE diurna 35%');
    if (num(worker.heNight25Hours) || worker.heNight25Manual) labels.push('HE nocturna 25%');
    if (num(worker.heNight35Hours) || worker.heNight35Manual) labels.push('HE nocturna 35%');
    if (num(worker.nightHours) || worker.nightManual) labels.push('bono nocturno');
    if (workerDiscountAmount(worker)) labels.push('descuento');
    if (!sameNumber(worker.factor, 1)) labels.push('factor');
  }
  (Object.keys(BILLING_ADJUSTMENT_LABELS) as BillingAdjustmentKey[]).forEach((field) => {
    if (adjustmentAmount(worker, field)) labels.push(`adicional ${BILLING_ADJUSTMENT_LABELS[field]}`);
  });
  return labels;
}

export function diffBillingModels(before: ClientBillingModel, after: ClientBillingModel): BillingChange[] {
  const changes: BillingChange[] = [];
  const push = (label: string, prev: unknown, next: unknown) => {
    const a = displayValue(prev);
    const b = displayValue(next);
    if (a !== b) changes.push({ label, before: a, after: b });
  };

  push('Título', before.title, after.title);
  push('Servicio', before.serviceLabel, after.serviceLabel);
  push('Comentario', before.comment, after.comment);
  push('Consideraciones', before.considerations, after.considerations);
  push('Descuento', formatDiscount(before.discount), formatDiscount(after.discount));
  push('Inicio del corte de asistencia', formatAttendanceDate(before.attendanceFrom), formatAttendanceDate(after.attendanceFrom));
  push('Fin del corte de asistencia', formatAttendanceDate(before.attendanceTo), formatAttendanceDate(after.attendanceTo));
  push('Inicio de la orden de servicio', formatAttendanceDate(before.osStartDate), formatAttendanceDate(after.osStartDate));
  push('Entrega de la orden de servicio', formatAttendanceDate(before.osEndDate), formatAttendanceDate(after.osEndDate));
  push('Mes de servicio', formatPeriodLabel(before.osServiceMonth || ''), formatPeriodLabel(after.osServiceMonth || ''));
  push('Código PES', before.opalosisPesCode, after.opalosisPesCode);
  push('Tipo de liquidación', billingKindLabel(before), billingKindLabel(after));
  push('Propuesta OpsFlow', before.sourceQuoteCode, after.sourceQuoteCode);
  push(
    'Documento para OpaloSis',
    before.opalosisIssue ? OPALOSIS_DOCUMENT_LABELS[before.opalosisIssue.documentKind] : '',
    after.opalosisIssue ? OPALOSIS_DOCUMENT_LABELS[after.opalosisIssue.documentKind] : ''
  );
  push('Grupo de trabajo', before.opalosisIssue?.workGroup, after.opalosisIssue?.workGroup);
  push('Línea de negocio', before.opalosisIssue?.businessLine, after.opalosisIssue?.businessLine);
  push('Factura Opalo', before.opalosisIssue?.opaloCompany, after.opalosisIssue?.opaloCompany);
  push('DNI de quien emite', before.opalosisIssue?.makerDni, after.opalosisIssue?.makerDni);
  push('Orden de servicio', before.opalosisRegistration?.numeroOrdenServicio, after.opalosisRegistration?.numeroOrdenServicio);
  push(
    'Emisión agrupada',
    before.osGroup ? `${before.osGroup.anchorUnitName} · ${before.osGroup.anchorTitle}` : '',
    after.osGroup ? `${after.osGroup.anchorUnitName} · ${after.osGroup.anchorTitle}` : ''
  );

  (Object.keys(RATE_LABELS) as (keyof BillingRates)[]).forEach((key) => {
    push(RATE_LABELS[key], before.rates?.[key], after.rates?.[key]);
  });
  const beforePart = before.partTimeRates;
  const afterPart = after.partTimeRates;
  (Object.keys(PART_TIME_RATE_LABELS) as (keyof PartTimeSocialRates)[]).forEach((key) => {
    push(PART_TIME_RATE_LABELS[key], beforePart?.[key], afterPart?.[key]);
  });

  const beforeFormulas = normalizeBillingFormulas(before.formulas);
  const afterFormulas = normalizeBillingFormulas(after.formulas);
  BILLING_FORMULA_DEFS.forEach((item) => {
    push(`Fórmula de ${item.label}`, beforeFormulas[item.id], afterFormulas[item.id]);
  });

  const beforeWorkers = new Map((before.workers || []).map((worker) => [worker.id, worker]));
  const afterWorkers = new Map((after.workers || []).map((worker) => [worker.id, worker]));
  (after.workers || []).forEach((worker) => {
    const prev = beforeWorkers.get(worker.id);
    if (!prev) {
      changes.push({
        label: `Personal agregado: ${worker.name || 'Sin nombre'}`,
        before: '—',
        after: worker.included ? 'Incluido' : 'Agregado y excluido',
      });
      return;
    }
    Object.keys(WORKER_FIELD_LABELS).forEach((field) => {
      const key = field as keyof BillingWorkerInput;
      push(`${worker.name || 'Trabajador'} · ${WORKER_FIELD_LABELS[field]}`, prev[key], worker[key]);
    });
    (Object.keys(BILLING_ADJUSTMENT_LABELS) as BillingAdjustmentKey[]).forEach((field) => {
      push(
        `${worker.name || 'Trabajador'} · Adicional ${BILLING_ADJUSTMENT_LABELS[field]}`,
        formatAdjustment(prev.adjustments?.[field]),
        formatAdjustment(worker.adjustments?.[field])
      );
    });
  });
  (before.workers || []).forEach((worker) => {
    if (!afterWorkers.has(worker.id)) {
      changes.push({ label: `Personal quitado: ${worker.name || 'Sin nombre'}`, before: 'En la liquidación', after: 'Eliminado' });
    }
  });

  diffLines(changes, 'Operativo', before.operational || [], after.operational || []);
  diffLines(changes, 'Administrativo', before.administrative || [], after.administrative || []);
  (Object.keys(BILLING_INTERNAL_TAB_LABELS) as BillingInternalTab[]).forEach((tab) => {
    push(BILLING_INTERNAL_TAB_LABELS[tab], internalNoteLog(before.internalNotes, tab), internalNoteLog(after.internalNotes, tab));
  });
  return changes;
}

function formatDiscount(item: BillingDiscount | undefined): string {
  const amount = billingDiscountAmount(item);
  if (!amount || !item) return '';
  const who = item.authorName ? ` · ${item.authorName}` : '';
  return `${amount}${who}: ${String(item.reason || '').trim()}`;
}

function formatAdjustment(item: BillingCellAdjustment | undefined): string {
  if (!item) return '';
  const reason = String(item.reason || '').trim();
  const amount = Number(item.amount);
  if (!reason || !Number.isFinite(amount) || amount === 0) return '';
  const who = item.authorName ? ` · ${item.authorName}` : '';
  return `${amount}${who}: ${reason}`;
}

function internalNoteLog(notes: BillingInternalNote[] | undefined, tab: BillingInternalTab): string {
  return (notes || [])
    .filter((note) => note.tab === tab)
    .map((note) => `${note.createdAt.slice(0, 16)} · ${note.authorName}: ${note.text.trim()}`)
    .join('\n');
}

/** La corrida guarda el cálculo. La bitácora se queda solo en la liquidación. */
export function modelWithoutInternalNotes(model: ClientBillingModel): ClientBillingModel {
  const copy = cloneModel(model);
  delete copy.internalNotes;
  return copy;
}

function formatAdminDetail(line: BillingCostLine): string {
  if (!Array.isArray(line.detail)) return '';
  if (line.detail.length === 0) return 'Detalle vacío';
  return line.detail
    .map((item) => {
      const name = item.concept?.trim() || 'Sin concepto';
      return `${name}: ${num(item.quantity)} × ${num(item.unitCost)}`;
    })
    .join('; ');
}

function diffLines(changes: BillingChange[], group: string, before: BillingCostLine[], after: BillingCostLine[]) {
  const prevMap = new Map(before.map((line) => [line.id, line]));
  const nextMap = new Map(after.map((line) => [line.id, line]));
  after.forEach((line) => {
    const prev = prevMap.get(line.id);
    const name = line.description || 'Ítem';
    if (!prev) {
      changes.push({ label: `${group} agregado: ${name}`, before: '—', after: displayValue(line.amount) });
      return;
    }
    if (prev.description !== line.description) {
      changes.push({ label: `${group}: descripción`, before: prev.description || '—', after: line.description || '—' });
    }
    if (!sameNumber(prev.amount, line.amount)) {
      changes.push({
        label: `${group}: ${name}`,
        before: displayValue(prev.amount),
        after: displayValue(line.amount),
      });
    }
    (
      [
        ['quantity', 'cantidad'],
        ['unitPrice', 'precio unitario'],
        ['frequency', 'frecuencia'],
      ] as const
    ).forEach(([key, label]) => {
      const before = prev[key];
      const after = line[key];
      if (before == null && after == null) return;
      if (sameNumber(before, after) && (before == null) === (after == null)) return;
      changes.push({
        label: `${group}: ${name} · ${label}`,
        before: before == null ? '—' : displayValue(before),
        after: after == null ? '—' : displayValue(after),
      });
    });
    if (Boolean(prev.formulaLocked) !== Boolean(line.formulaLocked)) {
      changes.push({
        label: `${group}: ${name} · cálculo`,
        before: prev.formulaLocked ? 'Fórmula' : 'Manual',
        after: line.formulaLocked ? 'Fórmula' : 'Manual',
      });
    }
    const beforeDetail = formatAdminDetail(prev);
    const afterDetail = formatAdminDetail(line);
    if (beforeDetail !== afterDetail) {
      changes.push({
        label: `${group}: ${name} · detalle`,
        before: beforeDetail || 'Monto entero',
        after: afterDetail || 'Monto entero',
      });
    }
  });
  before.forEach((line) => {
    if (!nextMap.has(line.id)) {
      changes.push({ label: `${group} eliminado: ${line.description || 'Ítem'}`, before: displayValue(line.amount), after: 'Eliminado' });
    }
  });
}

export interface BillingMoneySnapshot {
  laborTotal: number;
  operationalTotal: number;
  adminTotal: number;
  profitTotal: number;
  grandTotal: number;
  igvAmount: number;
  totalWithIgv: number;
}

export interface BillingDifferenceLine {
  key: 'labor' | 'operational' | 'admin' | 'profit' | 'grand' | 'igv' | 'withIgv';
  label: string;
  source: number;
  base: number;
  difference: number;
}

const DIFFERENCE_FIELDS: { key: BillingDifferenceLine['key']; label: string; field: keyof BillingMoneySnapshot }[] = [
  { key: 'labor', label: 'Costo laboral', field: 'laborTotal' },
  { key: 'operational', label: 'Costo operativo', field: 'operationalTotal' },
  { key: 'admin', label: 'Gastos administrativos', field: 'adminTotal' },
  { key: 'profit', label: 'Utilidad', field: 'profitTotal' },
  { key: 'grand', label: 'Total sin IGV', field: 'grandTotal' },
  { key: 'igv', label: 'IGV', field: 'igvAmount' },
  { key: 'withIgv', label: 'Total con IGV', field: 'totalWithIgv' },
];

/** Totales guardados de una liquidación. El IGV se informa aparte y no entra en el ítem de la nota. */
export function snapshotFromSavedTotals(input: {
  laborTotal: number;
  operationalTotal: number;
  adminTotal: number;
  profitTotal: number;
  grandTotal: number;
  igvRate: number;
}): BillingMoneySnapshot {
  const grandTotal = round2(input.grandTotal);
  const igvAmount = round2(grandTotal * num(input.igvRate));
  return {
    laborTotal: round2(input.laborTotal),
    operationalTotal: round2(input.operationalTotal),
    adminTotal: round2(input.adminTotal),
    profitTotal: round2(input.profitTotal),
    grandTotal,
    igvAmount,
    totalWithIgv: round2(grandTotal + igvAmount),
  };
}

/** Resta el cálculo base del cálculo origen: diferencia = origen − base. */
export function subtractBillingSnapshots(
  source: BillingMoneySnapshot,
  base: BillingMoneySnapshot
): { lines: BillingDifferenceLine[]; signedGrand: number; absoluteGrand: number } {
  const lines = DIFFERENCE_FIELDS.map((field) => ({
    key: field.key,
    label: field.label,
    source: round2(source[field.field]),
    base: round2(base[field.field]),
    difference: round2(source[field.field] - base[field.field]),
  }));
  const signedGrand = lines.find((line) => line.key === 'grand')?.difference ?? 0;
  return { lines, signedGrand, absoluteGrand: round2(Math.abs(signedGrand)) };
}

/** Si el cálculo nuevo es mayor, lo habitual es debitar; si es menor, acreditar. El usuario puede elegir lo contrario. */
export function suggestedNoteKind(signedGrand: number): 'credit' | 'debit' | null {
  if (signedGrand > 0.004) return 'debit';
  if (signedGrand < -0.004) return 'credit';
  return null;
}

export function defaultAdjustmentDescription(
  source: { periodMonth: string; unitName: string; code?: string; billingCode?: string },
  base: { periodMonth: string; unitName: string; code?: string; billingCode?: string }
): string {
  const left = source.billingCode || source.code || `${formatPeriodLabel(source.periodMonth)} (${source.unitName})`;
  const right = base.billingCode || base.code || `${formatPeriodLabel(base.periodMonth)} (${base.unitName})`;
  const place = source.unitName === base.unitName ? source.unitName : `${source.unitName} y ${base.unitName}`;
  return `Diferencia entre ${left} y ${right} · ${place}`;
}

export function pen(value: number): string {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sameNumber(a: unknown, b: unknown): boolean {
  return Math.abs(num(a) - num(b)) < 0.0001;
}

function displayValue(value: unknown): string {
  if (typeof value === 'number') {
    return value.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (value === null || value === undefined || value === '') return '—';
  if (value === 'margin_on_price') return 'Margen sobre el precio';
  if (value === 'markup_on_cost') return 'Margen sobre el costo';
  if (value === 'all') return 'Laboral + operativo + administrativo';
  if (value === 'labor') return 'Solo costo laboral';
  if (value === 'percent') return 'Porcentaje';
  if (value === 'fixed') return 'Monto fijo';
  if (value === 'full') return 'Full time';
  if (value === 'part') return 'Part time';
  return String(value);
}
