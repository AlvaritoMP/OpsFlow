
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { Unit, ResourceType, StaffStatus, Resource, UnitStatus, Training, OperationalLog, UserRole, AssignedAsset, UnitContact, ManagementStaff, ManagementRole, MaintenanceRecord, Zone, ClientRequest, RequestComment, ShiftType, DailyShift, NightSupervisionShift, NightSupervisionCall, NightSupervisionCameraReview, UnitDocument, Position, RequiredPosition, SalaryIncrement, ContractHistory, VariableCompensation, User } from '../types';
import { ArrowLeft, UserCheck, Box, ClipboardList, MapPin, Calendar, CalendarClock, ShieldCheck, HardHat, Sparkles, BrainCircuit, Truck, Edit2, X, ChevronDown, ChevronUp, Award, Camera, Clock, PlusSquare, CheckSquare, Square, Plus, Trash2, Image as ImageIcon, Save, Users, PackagePlus, FileText, UserPlus, AlertCircle, Shirt, Smartphone, Laptop, Briefcase, Phone, Mail, BadgeCheck, Wrench, PenTool, History, RefreshCw, Link as LinkIcon, LayoutGrid, Maximize2, Move, GripHorizontal, Package, Share2, Maximize, Layers, MessageSquarePlus, CheckCircle, Clock3, Paperclip, Send, MessageCircle, ChevronLeft, ChevronRight, Table, Copy, Archive, Moon, Eye, XCircle, Upload, FileSpreadsheet, DollarSign, TrendingUp, Download, Search, Palmtree, Loader2, BookOpen, ArrowLeftRight } from 'lucide-react';
import { syncResourceWithInventory } from '../services/inventoryService';
import { unitsService } from '../services/unitsService';
import { checkPermission, canDeleteAttendanceIncidents } from '../services/permissionService';
import { UnitWarehouseOrders } from './inventory/UnitWarehouseOrders';
import { nightSupervisionService } from '../services/nightSupervisionService';
import { requestsService, requestCommentIsFromViewer } from '../services/requestsService';
import { PublicIncidentDesk } from './PublicIncidentDesk';
import { RequestAttachmentThumb } from './RequestAttachmentThumb';
import { formatRequestMoment, requestCaseKindLabel } from '../utils/requestCases';
import { variableCompensationsService } from '../services/variableCompensationsService';
import { SafeImage } from './SafeImage';
import { AttendanceReportsTab } from './AttendanceReportsTab';
import { Vacations } from './Vacations';
import { BpoContactsTab } from './BpoContactsTab';
import { BpoBanksTab } from './BpoBanksTab';
import { UnitBookTab } from './UnitBookTab';
import { UnitWorkPlanTab } from './UnitWorkPlanTab';
import { TransferWorkerModal } from './TransferWorkerModal';
import { TransferWorkerResult } from '../services/workerTransferService';
import { BpoPersonnelProfilePanel } from './BpoPersonnelProfilePanel';
import { WorkerComplementaryPanel } from './WorkerComplementaryPanel';
import { PersonnelEconomicSummary } from './PersonnelEconomicSummary';
import { salariesMatch } from '../services/salaryIncrementsService';
import { HrOpalosisCeseStatus } from './HrOpalosisCeseStatus';
import { WORK_DAY_OPTIONS, REGIME_OPTIONS, jornadaOptionList } from './OpsflowIntakeForm';
import { getLaborRelationshipDisplayDates } from '../utils/laborRelationshipDates';
import { patchUnitView, readUnitView } from '../utils/unitViewMemory';
import {
  UnitDetailTab,
  resolveUnitClass,
  isTabVisibleForUnitClass,
  getTabLabelForUnitClass,
  getManagementSectionLabels,
  isNightSupervisionVisibleForUnitClass,
  UNIT_CLASS_LABELS,
} from '../utils/unitClassConfig';
import { isUnitOperational } from '../utils/unitStatus';
import { nextZoneLayout, withVisibleLayouts, zoneBelongsToLayer } from '../utils/blueprintLayout';
import { formatDateDisplay } from '../utils/dateFormat';
import { HR_EMPRESA_OPTIONS, employerCompanyLabel, employerCompanyOption } from '../utils/hrIntegration';
import { documentNumbersMatch, normalizeDocumentNumber } from '../utils/documentNumber';
import { formatPersonnelDocumentAlert, PersonnelDocumentMatch } from '../services/resourcesService';
import { DateInput } from './DateInput';
import {
  buildTerminationReason,
  initialTerminationDetail,
  isTerminationReasonComplete,
  splitTerminationReason,
  terminationReasonError,
} from '../utils/terminationReason';
import { TerminationReasonFields } from './TerminationReasonFields';
import { RehireWorkerModal } from './RehireWorkerModal';
import { pauseUnitsBackgroundRefresh, resumeUnitsBackgroundRefresh } from '../hooks/unitsRefreshLock';
import { RosterHourCoverageGrid } from './RosterHourCoverageGrid';
import { UnitShiftHoursEditor } from './UnitShiftHoursEditor';
import { UnitShiftSelect } from './UnitShiftSelect';
import {
  addHoursToTime,
  buildShiftForType,
  buildVacationShift,
  defaultWindowForShift,
  durationHours,
  formatShiftTimeRange,
  isRosterWorkShift,
  isVacationWithCoverage,
  normalizeShiftTime,
  overlayVacationDatesOnResources,
  resolveShiftWindow,
} from '../utils/rosterHours';
import {
  findUnitShiftByName,
  matchAssignedShiftToUnit,
  normalizeUnitShifts,
  unitShiftsError,
} from '../utils/unitShifts';
import {
  countRosterShiftsForDate,
  getRosterShiftGroup,
  isProgrammedWorkShift,
  rosterShiftGroupsMatch,
  rosterShiftShortLabel,
  toLocalDateStr,
  workerCountLabel,
  type RosterShiftGroupKey,
} from '../utils/rosterGroups';

function mergeShifts(existing: DailyShift[] | undefined, incoming: DailyShift[]): DailyShift[] {
  const byDate = new Map((existing || []).map((shift) => [shift.date, shift]));
  incoming.forEach((shift) => byDate.set(shift.date, shift));
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function rosterShiftRange(startMonday: Date, weekCount: number): { from: string; to: string } {
  const start = new Date(startMonday);
  start.setDate(start.getDate() - 7);
  const end = new Date(startMonday);
  end.setDate(end.getDate() + weekCount * 7 + 6);
  const monthStart = new Date();
  monthStart.setDate(1);
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
  const from = [toLocalDateStr(start), toLocalDateStr(monthStart)].sort()[0];
  const to = [toLocalDateStr(end), toLocalDateStr(monthEnd)].sort().pop() as string;
  return { from, to };
}

interface UnitDetailProps {
  unit: Unit;
  userRole: UserRole;
  availableStaff: ManagementStaff[]; // GLOBAL REGISTRY PASSED DOWN
  currentUser?: User;
  availableClients?: { id: string; name: string }[]; // Lista de clientes disponibles
  onBack: () => void;
  onUpdate?: (updatedUnit: Unit) => void | Promise<void>;
  /** Solo estado React: usar para requests/comentarios sin disparar persistencia de toda la unidad (evita re-guardar cientos de recursos). */
  replaceUnitInState?: (updatedUnit: Unit) => void;
  onPersonnelMoved?: (result: TransferWorkerResult) => void;
  googleMapsApiKey?: string;
}

const STATUS_COLORS: Record<string, string> = {
  'Activo': 'bg-green-100 text-green-700',
  'De Licencia': 'bg-yellow-100 text-yellow-700',
  'Reemplazo Temporal': 'bg-orange-100 text-orange-700',
  'Operativo': 'bg-green-100 text-green-700',
  'En Reparación': 'bg-red-100 text-red-700',
  'Stock OK': 'bg-blue-100 text-blue-700',
  'Stock Bajo': 'bg-red-100 text-red-700',
  'Agotado': 'bg-gray-100 text-gray-700',
  'Baja': 'bg-gray-100 text-gray-700',
};

const REQUEST_STATUS_STYLES = {
    'PENDING': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'IN_PROGRESS': 'bg-blue-100 text-blue-800 border-blue-200',
    'RESOLVED': 'bg-green-100 text-green-800 border-green-200'
};

const PRIORITY_STYLES = {
    'LOW': 'bg-slate-100 text-slate-600',
    'MEDIUM': 'bg-orange-100 text-orange-600',
    'HIGH': 'bg-red-100 text-red-600 font-bold'
};

/** Mismo gris por defecto que el plano cuando una zona no tiene layout */
const DEFAULT_ZONE_PLAN_COLOR = '#94a3b8';

function normalizeZoneNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Color `layout.color` de la zona en el plano (hex), o gris por defecto */
function getZoneHexColorForAssignedName(unitZones: Zone[] | undefined, assignedName: string): string {
  const t = assignedName.trim();
  if (!t || !unitZones?.length) return DEFAULT_ZONE_PLAN_COLOR;
  let z = unitZones.find((x) => x.name === t);
  if (!z) z = unitZones.find((x) => normalizeZoneNameKey(x.name) === normalizeZoneNameKey(t));
  const c = z?.layout?.color?.trim();
  if (c && /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(c)) return c;
  return DEFAULT_ZONE_PLAN_COLOR;
}

function foregroundForHexBackground(hex: string): string {
  const raw = hex.replace('#', '');
  const expanded =
    raw.length === 3
      ? raw.split('').map((ch) => ch + ch).join('')
      : raw.length >= 6
        ? raw.slice(0, 6)
        : '949494';
  const r = parseInt(expanded.slice(0, 2), 16) / 255;
  const g = parseInt(expanded.slice(2, 4), 16) / 255;
  const b = parseInt(expanded.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? '#0f172a' : '#f8fafc';
}

interface ZoneNameBadgesProps {
  unitZones: Zone[] | undefined;
  zoneNames: string[];
  className?: string;
  size?: 'sm' | 'xs';
}

const ZoneNameBadges: React.FC<ZoneNameBadgesProps> = ({ unitZones, zoneNames, className = '', size = 'sm' }) => {
  if (!zoneNames.length) return null;
  const pad = size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs';
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 max-w-full ${className}`}>
      {zoneNames.map((zn, i) => {
        const bg = getZoneHexColorForAssignedName(unitZones, zn);
        const fg = foregroundForHexBackground(bg);
        return (
          <span
            key={`${zn}-${i}`}
            className={`rounded-full font-medium max-w-[160px] truncate border border-black/10 shadow-sm ${pad}`}
            style={{ backgroundColor: bg, color: fg }}
            title={zn}
          >
            {zn}
          </span>
        );
      })}
    </span>
  );
};

/** Hilo de discusión de requerimientos: scroll interno fiable (min-h-0 + flex) y orden cronológico */
const canDeleteRequestComments = (role: UserRole) =>
  role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'OPERATIONS' || role === 'OPERATIONS_SUPERVISOR';

const RequestDiscussionThread: React.FC<{
  comments: RequestComment[] | undefined;
  userRole: UserRole;
  variant: 'inline' | 'modal';
  onDeleteComment?: (commentId: string) => void;
}> = ({ comments, userRole, variant, onDeleteComment }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sorted = useMemo(
    () =>
      [...(comments || [])].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      ),
    [comments]
  );

  const scrollSig = useMemo(
    () => sorted.map((c) => `${c.id}:${String(c.date)}:${(c.text || '').length}`).join('|'),
    [sorted]
  );

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [scrollSig, variant]);

  if (variant === 'inline') {
    return (
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 p-3 overflow-y-auto overscroll-y-contain custom-scrollbar space-y-3 max-h-[min(22rem,55vh)] sm:max-h-[min(24rem,50vh)]"
      >
        {sorted.length === 0 ? (
          <div className="min-h-[100px] flex flex-col items-center justify-center text-slate-300">
            <MessageSquarePlus size={24} className="mb-1 opacity-50" />
            <span className="text-xs">Sin comentarios</span>
          </div>
        ) : (
          sorted.map((comment, idx) => (
            <div
              key={`${comment.id}-${idx}`}
              className={`flex flex-col ${requestCommentIsFromViewer(comment.role, userRole) ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`relative px-3 py-2 rounded-lg text-xs max-w-[90%] ${
                  requestCommentIsFromViewer(comment.role, userRole)
                    ? 'bg-blue-100 text-blue-900 rounded-br-none'
                    : 'bg-white border border-slate-200 text-slate-700 rounded-bl-none shadow-sm'
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{comment.text}</p>
              </div>
              <span className="text-[9px] text-slate-400 mt-1 px-1 flex items-center gap-1 flex-wrap">
                {comment.author}
                {comment.source === 'MATTERMOST' ? ' · Mattermost' : ''}
                {onDeleteComment && canDeleteRequestComments(userRole) && comment.id && (
                  <button
                    type="button"
                    className="ml-1 inline-flex items-center gap-0.5 shrink-0 rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-red-600 hover:bg-red-50"
                    title="Borrar comentario"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteComment(comment.id);
                    }}
                  >
                    <Trash2 size={12} />
                    Borrar
                  </button>
                )}
              </span>
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 max-h-[min(18rem,45vh)] min-h-0 overflow-y-auto overscroll-y-contain custom-scrollbar"
    >
      {sorted.length === 0 && (
        <p className="text-xs text-slate-400 italic text-center">No hay comentarios aún.</p>
      )}
      {sorted.map((comment, idx) => (
        <div
          key={`${comment.id}-${idx}`}
          className={`flex flex-col ${requestCommentIsFromViewer(comment.role, userRole) ? 'items-end' : 'items-start'}`}
        >
          <div
            className={`max-w-[85%] rounded-lg p-3 text-sm ${
              requestCommentIsFromViewer(comment.role, userRole)
                ? 'bg-blue-100 text-blue-900 rounded-br-none'
                : 'bg-white border border-slate-200 text-slate-700 rounded-bl-none'
            }`}
          >
            <p className="whitespace-pre-wrap break-words">{comment.text}</p>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 px-1 flex items-center gap-1 flex-wrap">
            {comment.author} • {formatDateDisplay(comment.date.slice(0, 10))}
            {comment.source === 'MATTERMOST' ? ' · Mattermost' : ''}
            {onDeleteComment && canDeleteRequestComments(userRole) && comment.id && (
              <button
                type="button"
                className="ml-1 inline-flex items-center gap-0.5 shrink-0 rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-red-600 hover:bg-red-50"
                title="Borrar comentario"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteComment(comment.id);
                }}
              >
                <Trash2 size={12} />
                Borrar
              </button>
            )}
          </span>
        </div>
      ))}
    </div>
  );
};

// Helper to start weeks on Monday
const getMonday = (d: Date) => {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
  return new Date(date.setDate(diff));
};

const rosterShiftGroupRowClass: Record<RosterShiftGroupKey, string> = {
  supervision: 'bg-violet-50 text-violet-800',
  day: 'bg-blue-50 text-blue-800',
  afternoon: 'bg-amber-50 text-amber-900',
  night: 'bg-indigo-50 text-indigo-800',
  other: 'bg-slate-100 text-slate-700',
  none: 'bg-slate-50 text-slate-500',
};

type RosterWeekCount = 1 | 2 | 4;

type PersonnelSortKey = 'name' | 'dni' | 'birthDate' | 'status' | 'dates' | 'shift' | 'jornada' | 'compliance' | 'salary' | 'zones' | 'localidad' | 'phone';

function isIssuedTrainingCode(value?: string): boolean {
  return !!value && /^(CERT|ACTA)-\d{4}-\d+$/.test(value);
}

/** Personal que sigue ocupando un puesto. El cese deja archived en false para el archivo de la unidad. */
function isActiveOperationalPersonnel(resource: { type?: string; archived?: boolean; personnelStatus?: string | null }): boolean {
  if (resource.type !== ResourceType.PERSONNEL || resource.archived === true) return false;
  const status = (resource.personnelStatus || '').trim().toLowerCase();
  return status !== 'cesado' && status !== 'archivado';
}
type SortDirection = 'asc' | 'desc';

export const UnitDetail: React.FC<UnitDetailProps> = ({ unit, userRole, availableStaff, currentUser, availableClients = [], onBack, onUpdate, replaceUnitInState, onPersonnelMoved, googleMapsApiKey }) => {
  const unitClass = resolveUnitClass(unit.unitClass);
  const managementSectionLabels = getManagementSectionLabels(unit.unitClass);
  // Cargar activos estándar al montar el componente
  React.useEffect(() => {
    const loadStandardAssets = async () => {
      try {
        const { standardAssetsService } = await import('../services/standardAssetsService');
        const assets = await standardAssetsService.getAll();
        setStandardAssets(assets.map(a => ({ 
          id: a.id, 
          name: a.name, 
          type: a.type,
          defaultSerialNumberPrefix: a.defaultSerialNumberPrefix 
        })));
      } catch (error) {
        console.error('Error al cargar activos estándar:', error);
      }
    };
    loadStandardAssets();
  }, []);

  // Cargar puestos predefinidos
  React.useEffect(() => {
    const loadPositions = async () => {
      try {
        const { positionsService } = await import('../services/positionsService');
        const data = await positionsService.getAll(true); // Incluir inactivos para referencia
        console.log('✅ Puestos cargados:', data.length);
        setPositions(data);
        if (data.length === 0) {
          console.warn('⚠️ No se encontraron puestos predefinidos. Verifica que existan en la base de datos.');
        }
      } catch (error: any) {
        console.error('❌ Error al cargar puestos:', error);
        console.error('❌ Detalles del error:', {
          message: error.message,
          code: error.code,
          details: error.details
        });
        // Mostrar notificación si hay error
        setNotification({ 
          type: 'error', 
          message: `Error al cargar puestos predefinidos: ${error.message || 'Error desconocido'}. Verifica tu conexión y permisos.` 
        });
        setTimeout(() => setNotification(null), 8000);
      }
    };
    loadPositions();
  }, []);

  // NOTA: endDate es solo referencial y NO debe cambiar automáticamente el estado
  // El cese/archivo solo ocurre cuando se ejecuta explícitamente la acción de "Cesar"
  // Este useEffect fue eliminado porque marcaba automáticamente como "cesado" a trabajadores con endDate
  // Los trabajadores con endDate pero sin haber sido cesados explícitamente deben mantenerse como "activo"
  
  // Ref para evitar que se ejecute múltiples veces la corrección de trabajadores cesados
  const hasFixedCesadoWorkersRef = useRef<Set<string>>(new Set());
  
  // Ref para rastrear si hay un proceso de cese en curso
  const isTerminatingRef = useRef<boolean>(false);

  // DESHABILITADO: Este proceso automático estaba causando conflictos con el cese manual de trabajadores
  // Los trabajadores cesados manualmente por los usuarios estaban siendo revertidos automáticamente
  // Si necesitas corregir trabajadores incorrectamente cesados, usa el script SQL manualmente
  // 
  // React.useEffect(() => {
  //   // Evitar ejecutar múltiples veces para la misma unidad
  //   if (hasFixedCesadoWorkersRef.current.has(unit.id)) {
  //     return;
  //   }
  //
  //   const fixIncorrectlyCesadoWorkers = async () => {
  //     if (!onUpdate || isTerminatingRef.current) return; // No ejecutar si hay un cese en curso
  //     
  //     // Buscar trabajadores con endDate que están marcados como "cesado" pero NO están archivados
  //     // Estos fueron marcados incorrectamente y deben volver a "activo"
  //     const workersToFix = unit.resources.filter(r => 
  //       r.type === ResourceType.PERSONNEL && 
  //       r.endDate && 
  //       r.personnelStatus === 'cesado' && 
  //       !r.archived // Solo corregir si NO están archivados explícitamente
  //     );
  //
  //     if (workersToFix.length === 0) {
  //       // Marcar como procesado aunque no haya nada que corregir
  //       hasFixedCesadoWorkersRef.current.add(unit.id);
  //       return;
  //     }
  //
  //     try {
  //       // Marcar como procesado ANTES de hacer las actualizaciones para evitar loops
  //       hasFixedCesadoWorkersRef.current.add(unit.id);
  //
  //       const { resourcesService } = await import('../services/resourcesService');
  //       const updatePromises = workersToFix.map(worker => 
  //         resourcesService.update(worker.id, {
  //           personnelStatus: 'activo' as const, // Volver a activo
  //           // Mantener endDate (es solo referencial)
  //           // NO cambiar archived (debe permanecer false)
  //         })
  //       );
  //
  //       await Promise.all(updatePromises);
  //       
  //       // Recargar la unidad para reflejar los cambios
  //       const { unitsService } = await import('../services/unitsService');
  //       const updatedUnit = await unitsService.getById(unit.id);
  //       if (updatedUnit) {
  //         onUpdate(updatedUnit);
  //       }
  //       
  //       console.log(`✅ Corregidos ${workersToFix.length} trabajadores que estaban incorrectamente marcados como "cesado"`);
  //       setNotification({ 
  //         type: 'success', 
  //         message: `✅ Corregidos ${workersToFix.length} trabajador${workersToFix.length > 1 ? 'es' : ''} que estaban incorrectamente marcados como "cesado"` 
  //       });
  //       setTimeout(() => setNotification(null), 5000);
  //     } catch (error) {
  //       // Si hay error, remover de la lista para permitir reintento
  //       hasFixedCesadoWorkersRef.current.delete(unit.id);
  //       console.error('Error al corregir trabajadores incorrectamente marcados como cesado:', error);
  //       setNotification({ 
  //         type: 'error', 
  //         message: 'Error al corregir trabajadores. Por favor, ejecute el script SQL manualmente.' 
  //       });
  //       setTimeout(() => setNotification(null), 5000);
  //     }
  //   };
  //
  //   // Ejecutar solo una vez al cargar la unidad
  //   fixIncorrectlyCesadoWorkers();
  // }, [unit.id]); // Remover onUpdate de las dependencias para evitar loops

  const rememberedUnitView = currentUser?.id ? readUnitView(currentUser.id) : null;
  const rememberedForThisUnit = rememberedUnitView?.lastUnitId === unit.id ? rememberedUnitView : null;

  // Mantener el tab activo incluso cuando la unidad se actualiza
  const [activeTab, setActiveTab] = useState<UnitDetailTab>(() => {
    const saved = rememberedForThisUnit?.tab;
    if (saved && isTabVisibleForUnitClass(saved, unit.unitClass)) return saved;
    return 'overview';
  });
  const activeTabRef = useRef<UnitDetailTab>(activeTab);
  const previousUnitIdRef = useRef<string>(unit.id);

  // Estados para modal de supervisión nocturna
  const [showNightSupervisionModal, setShowNightSupervisionModal] = useState(false);
  const [nightSupervisionShifts, setNightSupervisionShifts] = useState<NightSupervisionShift[]>([]);
  const [selectedShift, setSelectedShift] = useState<NightSupervisionShift | null>(null);
  const [shiftCalls, setShiftCalls] = useState<NightSupervisionCall[]>([]);
  const [shiftCameraReviews, setShiftCameraReviews] = useState<NightSupervisionCameraReview[]>([]);
  const [loadingNightSupervision, setLoadingNightSupervision] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [imageModalUrl, setImageModalUrl] = useState<string | null>(null);
  
  // Sincronizar el ref con el estado
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  
  // Restaurar el tab activo si la unidad cambia pero es la misma unidad (solo actualización de datos)
  useEffect(() => {
    // Si es la misma unidad (mismo ID), mantener el tab activo
    if (previousUnitIdRef.current === unit.id) {
      // Si el tab cambió inesperadamente, restaurarlo
      if (activeTab !== activeTabRef.current && activeTabRef.current !== 'overview') {
        setActiveTab(activeTabRef.current);
      }
    } else {
      const saved = currentUser?.id ? readUnitView(currentUser.id) : null;
      const nextTab =
        saved?.lastUnitId === unit.id && saved.tab && isTabVisibleForUnitClass(saved.tab, unit.unitClass)
          ? saved.tab
          : 'overview';
      setActiveTab(nextTab);
      activeTabRef.current = nextTab;
      previousUnitIdRef.current = unit.id;
    }
  }, [unit.id, activeTab, currentUser?.id, unit.unitClass]);

  // Si el tab activo no aplica a la clase de unidad (ej. Logística en BPO), volver a General
  useEffect(() => {
    if (!isTabVisibleForUnitClass(activeTab, unit.unitClass)) {
      setActiveTab('overview');
      activeTabRef.current = 'overview';
    }
  }, [unit.unitClass, unit.id, activeTab]);
  
  // Edit Unit General Info State
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState(unit);
  
  // Sincronizar editForm cuando unit cambia (importante para preservar recursos)
  // El useEffect más abajo (línea ~500) ya maneja esta sincronización
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneShifts, setNewZoneShifts] = useState<ShiftType[]>(['Day']);

  // Personnel State
  const [personnelViewMode, setPersonnelViewMode] = useState<'list' | 'roster'>(
    rememberedForThisUnit?.personnelView === 'roster' ? 'roster' : 'list'
  );

  useEffect(() => {
    if (!currentUser?.id) return;
    const saved = readUnitView(currentUser.id);
    if (saved?.lastUnitId === unit.id) {
      setPersonnelViewMode(saved.personnelView === 'roster' ? 'roster' : 'list');
    } else {
      setPersonnelViewMode('list');
    }
  }, [unit.id, currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) return;
    patchUnitView(currentUser.id, { tab: activeTab, personnelView: personnelViewMode });
  }, [activeTab, personnelViewMode, currentUser?.id]);
  const [expandedPersonnel, setExpandedPersonnel] = useState<string | null>(null);
  const [selectedPersonnelIds, setSelectedPersonnelIds] = useState<string[]>([]);
  const [showArchivedPersonnel, setShowArchivedPersonnel] = useState(false); // Mostrar personal archivado
  const [showCesadoPersonnel, setShowCesadoPersonnel] = useState(false); // Mostrar personal cesado (no archivado)
  const [personnelSearchQuery, setPersonnelSearchQuery] = useState<string>(''); // Barra de búsqueda para personal
  const [employerFilter, setEmployerFilter] = useState<'all' | 'unassigned' | number>('all');
  const [bulkEmployerCode, setBulkEmployerCode] = useState('');
  const [assigningEmployer, setAssigningEmployer] = useState(false);
  const [personnelSort, setPersonnelSort] = useState<{ key: PersonnelSortKey; direction: SortDirection } | null>(null);
  
  // Limpiar búsqueda cuando cambie el modo de vista o el estado de archivados/cesados
  React.useEffect(() => {
    setPersonnelSearchQuery('');
    setEmployerFilter('all');
  }, [personnelViewMode, showArchivedPersonnel, showCesadoPersonnel, unit.id]);
  
  // Salary increments states
  const [showSalaryIncrementModal, setShowSalaryIncrementModal] = useState(false);
  const [selectedWorkerForIncrement, setSelectedWorkerForIncrement] = useState<Resource | null>(null);
  const [editingSalaryIncrement, setEditingSalaryIncrement] = useState<SalaryIncrement | null>(null);
  
  // Cese y renovación de contrato states
  const [showTerminateModal, setShowTerminateModal] = useState(false);
  const [selectedWorkerForTermination, setSelectedWorkerForTermination] = useState<Resource | null>(null);
  const [terminationDate, setTerminationDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [terminationReasonPreset, setTerminationReasonPreset] = useState('');
  const [terminationDetail, setTerminationDetail] = useState('');
  const [isTerminating, setIsTerminating] = useState(false);
  const [cesadoRehireWorker, setCesadoRehireWorker] = useState<Resource | null>(null);
  const [rehireUnits, setRehireUnits] = useState<Unit[]>([]);
  const [rehiringWorker, setRehiringWorker] = useState(false);
  const [cesadoRehireSuccessor, setCesadoRehireSuccessor] = useState<import('../services/workerRehireService').WorkerRehireBadge | null>(null);
  const [workerToTransfer, setWorkerToTransfer] = useState<Resource | null>(null);
  
  const [showRenewContractModal, setShowRenewContractModal] = useState(false);
  const [selectedWorkerForRenewal, setSelectedWorkerForRenewal] = useState<Resource | null>(null);
  const [editingContract, setEditingContract] = useState<ContractHistory | null>(null);
  const [renewContractForm, setRenewContractForm] = useState<{ startDate: string; endDate: string; notes: string; monthlySalary?: number; workConditionAmount?: number }>({ startDate: '', endDate: '', notes: '', monthlySalary: undefined, workConditionAmount: undefined });
  const [isRenewingContract, setIsRenewingContract] = useState(false);
  const [contractHistory, setContractHistory] = useState<Record<string, ContractHistory[]>>({});
  const contractHistoryRef = useRef<Record<string, ContractHistory[]>>({});
  useEffect(() => {
    contractHistoryRef.current = contractHistory;
  }, [contractHistory]);
  const [salaryIncrements, setSalaryIncrements] = useState<Record<string, SalaryIncrement[]>>({});
  const [newIncrementForm, setNewIncrementForm] = useState<{
    previousSalary: number;
    newSalary: number;
    incrementDate: string;
    effectiveDate: string;
    notes?: string;
  }>({
    previousSalary: 0,
    newSalary: 0,
    incrementDate: new Date().toISOString().split('T')[0],
    effectiveDate: new Date().toISOString().split('T')[0],
    notes: ''
  });
  const [isSavingIncrement, setIsSavingIncrement] = useState(false);

  // Variable compensation states
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [compensationMonth, setCompensationMonth] = useState(currentMonth);
  const [variableCompensations, setVariableCompensations] = useState<VariableCompensation[]>([]);
  const [isLoadingCompensations, setIsLoadingCompensations] = useState(false);
  const [isSavingCompensation, setIsSavingCompensation] = useState(false);
  const [compensationForm, setCompensationForm] = useState({
    resourceId: '',
    amount: '',
    concept: 'Comisión',
    paymentDate: new Date().toISOString().split('T')[0],
    notes: ''
  });
  
  // Loading and notification states
  const [isSavingWorker, setIsSavingWorker] = useState(false);
  const [isUpdatingResource, setIsUpdatingResource] = useState(false);
  const [isDeletingResource, setIsDeletingResource] = useState(false);
  const [isArchivingPersonnel, setIsArchivingPersonnel] = useState<string | null>(null);
  const [isSavingRequest, setIsSavingRequest] = useState(false);
  const [isCleaningDuplicates, setIsCleaningDuplicates] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  
  // Roster State - Estado local optimizado para actualizaciones rápidas
  const [rosterStartDate, setRosterStartDate] = useState(getMonday(new Date()));
  const [rosterWeekCount, setRosterWeekCount] = useState<RosterWeekCount>(1);
  const [localResources, setLocalResources] = useState<Resource[]>(unit.resources);
  const [rosterHasUnsavedChanges, setRosterHasUnsavedChanges] = useState(false);
  const [isSavingRoster, setIsSavingRoster] = useState(false);
  const [isExportingRoster, setIsExportingRoster] = useState(false);
  const [rosterGroupByShift, setRosterGroupByShift] = useState(false);
  const [isSavingUnit, setIsSavingUnit] = useState(false);
  const [dirtyRosterShifts, setDirtyRosterShifts] = useState<Set<string>>(new Set());
  const [rosterSelectedDate, setRosterSelectedDate] = useState(() => toLocalDateStr(new Date()));
  const [rosterTimeEditor, setRosterTimeEditor] = useState<{
    resourceId: string;
    workerName: string;
    date: string;
    type: ShiftType;
    startTime: string;
    endTime: string;
  } | null>(null);
  const [rosterShiftPicker, setRosterShiftPicker] = useState<{
    resourceId: string;
    workerName: string;
    date: string;
    currentType: ShiftType;
    currentHasCoverage?: boolean;
  } | null>(null);
  const rosterExportRef = useRef<HTMLDivElement>(null);
  const localResourcesRef = useRef(localResources);
  const dirtyRosterShiftsRef = useRef(dirtyRosterShifts);
  const rosterHasUnsavedChangesRef = useRef(rosterHasUnsavedChanges);
  const isSavingRosterRef = useRef(isSavingRoster);
  const unitRef = useRef(unit);
  const vacationDatesByResourceRef = useRef<Map<string, string[]> | null>(null);
  localResourcesRef.current = localResources;
  dirtyRosterShiftsRef.current = dirtyRosterShifts;
  rosterHasUnsavedChangesRef.current = rosterHasUnsavedChanges;
  isSavingRosterRef.current = isSavingRoster;
  unitRef.current = unit;

  const rosterDates = useMemo(() => {
    const dates: Date[] = [];
    const monday = new Date(rosterStartDate);
    const totalDays = rosterWeekCount * 7;
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      dates.push(d);
    }
    return dates;
  }, [rosterStartDate, rosterWeekCount]);

  const rosterWeeks = useMemo(() => {
    const weeks: Date[][] = [];
    for (let w = 0; w < rosterWeekCount; w++) {
      weeks.push(rosterDates.slice(w * 7, w * 7 + 7));
    }
    return weeks;
  }, [rosterDates, rosterWeekCount]);

  useEffect(() => {
    if (rosterDates.length === 0) return;
    const inRange = rosterDates.some((date) => toLocalDateStr(date) === rosterSelectedDate);
    if (!inRange) setRosterSelectedDate(toLocalDateStr(rosterDates[0]));
  }, [rosterDates, rosterSelectedDate]);
  
  // Sincronizar localResources cuando unit.resources cambia desde el padre,
  // pero nunca pisar una planificación que el usuario aún no guardó.
  useEffect(() => {
    if (
      isSavingRosterRef.current ||
      rosterHasUnsavedChangesRef.current ||
      dirtyRosterShiftsRef.current.size > 0
    ) {
      return;
    }
    setLocalResources(overlayVacationDatesOnResources(unit.resources, vacationDatesByResourceRef.current, unit.unitShifts));
  }, [unit.resources, unit.unitShifts]);

  // El resumen lee monthly_salary. Si la ficha se quedó con un monto anterior al incremento, lo corrige.
  const personnelSalaryKey = useMemo(
    () => unit.resources
      .filter((resource) => resource.type === ResourceType.PERSONNEL)
      .map((resource) => `${resource.id}:${resource.monthlySalary ?? ''}`)
      .join('|'),
    [unit.resources]
  );

  useEffect(() => {
    let cancelled = false;
    const personnel = unit.resources.filter((resource) => resource.type === ResourceType.PERSONNEL);
    if (personnel.length === 0) return;

    const syncSalaries = async () => {
      try {
        const { salaryIncrementsService } = await import('../services/salaryIncrementsService');
        const aligned = await salaryIncrementsService.alignPersonnelSalaries(personnel);
        if (cancelled) return;
        const nextSalary = new Map<string, number | undefined>();
        aligned.forEach((resource) => {
          const current = personnel.find((item) => item.id === resource.id);
          if (!current) return;
          const before = current.monthlySalary;
          const after = resource.monthlySalary;
          if (before == null && after == null) return;
          if (before != null && after != null && salariesMatch(before, after)) return;
          if (before === after) return;
          nextSalary.set(resource.id, after);
        });
        if (nextSalary.size === 0 || !replaceUnitInState) return;
        const currentUnit = unitRef.current;
        replaceUnitInState({
          ...currentUnit,
          resources: currentUnit.resources.map((resource) => {
            if (!nextSalary.has(resource.id)) return resource;
            const corrected = nextSalary.get(resource.id);
            const before = personnel.find((item) => item.id === resource.id)?.monthlySalary;
            // Si el sueldo cambió mientras se leían los incrementos, no pisarlo.
            if (before !== resource.monthlySalary && !(before == null && resource.monthlySalary == null)) return resource;
            return { ...resource, monthlySalary: corrected };
          }),
        });
      } catch (error) {
        console.warn('No se pudo actualizar el sueldo del resumen:', error);
      }
    };

    void syncSalaries();
    return () => {
      cancelled = true;
    };
  }, [unit.id, personnelSalaryKey]);

  useEffect(() => {
    if (!rosterHasUnsavedChanges && !isSavingRoster) return;
    pauseUnitsBackgroundRefresh();
    return () => resumeUnitsBackgroundRefresh();
  }, [rosterHasUnsavedChanges, isSavingRoster]);

  useEffect(() => {
    if (!rosterHasUnsavedChanges) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [rosterHasUnsavedChanges]);

  // Al entrar a la unidad (o al abrir el roster), recargar turnos desde BD.
  // Evita mostrar un roster en memoria desactualizado al salir y volver.
  useEffect(() => {
    let cancelled = false;

    const loadShiftsFromDb = async () => {
      if (activeTab !== 'personnel' && activeTab !== 'overview') {
        return;
      }

      const currentUnit = unitRef.current;
      const personnel = (localResourcesRef.current.length > 0 ? localResourcesRef.current : currentUnit.resources)
        .filter((r) => r.type === ResourceType.PERSONNEL);
      const ids = personnel.map((r) => r.id);
      if (ids.length === 0) return;

      const workers = personnel.map((r) => ({ id: r.id, name: r.name, dni: r.dni, assignedShift: r.assignedShift }));
      let vacationDates = vacationDatesByResourceRef.current;
      const isDirty =
        isSavingRosterRef.current ||
        rosterHasUnsavedChangesRef.current ||
        dirtyRosterShiftsRef.current.size > 0;
      const shiftRange = rosterShiftRange(rosterStartDate, rosterWeekCount);

      try {
        const { vacationService } = await import('../services/vacationService');
        const loadedDates = await vacationService.getIssuedVacationDatesForResources(workers, currentUnit.id, shiftRange);
        if (loadedDates) {
          vacationDates = loadedDates;
          vacationDatesByResourceRef.current = loadedDates;
          if (!cancelled) {
            setLocalResources((prev) => overlayVacationDatesOnResources(prev, vacationDates, currentUnit.unitShifts));
          }
        }
        if (loadedDates && !isDirty && (personnelViewMode === 'roster' || activeTab === 'personnel')) {
          try {
            await vacationService.persistIssuedVacationDates(loadedDates);
          } catch (syncError) {
            console.warn('No se pudieron reaplicar las papeletas al roster:', syncError);
          }
        }
      } catch (vacationError) {
        console.warn('No se pudieron leer las papeletas para el roster:', vacationError);
      }

      if (cancelled) return;

      if (isDirty) {
        setLocalResources((prev) => overlayVacationDatesOnResources(prev, vacationDates, currentUnit.unitShifts));
        return;
      }

      try {
        const { resourcesService } = await import('../services/resourcesService');
        const shiftsById = await resourcesService.getDailyShiftsByResourceIds(ids, shiftRange);
        if (cancelled) return;
        if (
          isSavingRosterRef.current ||
          rosterHasUnsavedChangesRef.current ||
          dirtyRosterShiftsRef.current.size > 0
        ) {
          setLocalResources((prev) => overlayVacationDatesOnResources(prev, vacationDates, currentUnit.unitShifts));
          return;
        }

        const base = localResourcesRef.current.length > 0 ? localResourcesRef.current : currentUnit.resources;
        const next = overlayVacationDatesOnResources(
          base.map((r) => {
            if (r.type !== ResourceType.PERSONNEL) return r;
            return { ...r, workSchedule: mergeShifts(r.workSchedule, shiftsById.get(r.id) || []) };
          }),
          vacationDates,
          currentUnit.unitShifts
        ) as Resource[];

        if (vacationDates) {
          const phantomWrites = next.flatMap((resource) => {
            if (resource.type !== ResourceType.PERSONNEL) return [];
            const authorized = new Set(vacationDates.get(resource.id) || []);
            const corrections = (shiftsById.get(resource.id) || [])
              .filter((shift) => shift.type === 'Vacation' && !authorized.has(shift.date))
              .map((shift) => resource.workSchedule?.find((item) => item.date === shift.date))
              .filter((shift): shift is DailyShift => !!shift && shift.type !== 'Vacation');
            if (corrections.length === 0) return [];
            return [{ resourceId: resource.id, shifts: corrections }];
          });
          if (phantomWrites.length > 0) {
            try {
              await resourcesService.upsertDailyShiftsBatch(phantomWrites);
            } catch (phantomError) {
              console.warn('No se pudieron limpiar vacaciones sin papeleta en el roster:', phantomError);
            }
          }
        }

        setLocalResources(next);
        replaceUnitInState?.({ ...currentUnit, resources: next });
      } catch (error) {
        console.warn('No se pudieron recargar los turnos del roster:', error);
        setLocalResources((prev) => overlayVacationDatesOnResources(prev, vacationDates, currentUnit.unitShifts));
      }
    };

    void loadShiftsFromDb();
    return () => {
      cancelled = true;
    };
  }, [unit.id, personnelViewMode, activeTab, rosterStartDate, rosterWeekCount]);

  // Mass Training State
  const [showMassTrainingModal, setShowMassTrainingModal] = useState(false);
  const [massTrainingForm, setMassTrainingForm] = useState({ topic: '', date: '', status: 'Programado' });
  
  // Mass Asset Assignment State
  const [showAssetAssignmentModal, setShowAssetAssignmentModal] = useState(false);
  const [assetAssignmentForm, setAssetAssignmentForm] = useState({ 
    name: '', 
    type: 'EPP' as 'EPP' | 'Uniforme' | 'Tecnologia' | 'Herramienta' | 'Otro', 
    dateAssigned: '', 
    serialNumber: '',
    phoneNumber: '',
    standardAssetId: '' as string | undefined
  });
  const [generateConstancy, setGenerateConstancy] = useState(true); // Por defecto generar constancia
  const [generatingGeneralConstancyWorkerId, setGeneratingGeneralConstancyWorkerId] = useState<string | null>(null);
  const [standardAssets, setStandardAssets] = useState<Array<{ id: string; name: string; type: string; defaultSerialNumberPrefix?: string }>>([]);
  const [useStandardAsset, setUseStandardAsset] = useState(true); // Por defecto usar catálogo
  const [showEditAssignedAssetModal, setShowEditAssignedAssetModal] = useState(false);
  const [selectedWorkerForAssetEdit, setSelectedWorkerForAssetEdit] = useState<Resource | null>(null);
  const [editAssignedAssetForm, setEditAssignedAssetForm] = useState<{
    id: string;
    name: string;
    type: 'EPP' | 'Uniforme' | 'Tecnologia' | 'Herramienta' | 'Otro';
    dateAssigned: string;
    serialNumber: string;
    phoneNumber: string;
    notes: string;
  }>({
    id: '',
    name: '',
    type: 'EPP',
    dateAssigned: '',
    serialNumber: '',
    phoneNumber: '',
    notes: ''
  });

  const isCorporatePhoneAsset = (name: string) => {
    const normalized = (name || '').toLowerCase();
    return normalized.includes('celular corporativo') || normalized.includes('telefono corporativo');
  };

  const handleOpenEditAssignedAsset = (worker: Resource, asset: AssignedAsset) => {
    setSelectedWorkerForAssetEdit(worker);
    setEditAssignedAssetForm({
      id: asset.id,
      name: asset.name || '',
      type: (asset.type || 'EPP') as 'EPP' | 'Uniforme' | 'Tecnologia' | 'Herramienta' | 'Otro',
      dateAssigned: (asset.dateAssigned || (asset as any).date_assigned || '').split('T')[0],
      serialNumber: asset.serialNumber || (asset as any).serial_number || '',
      phoneNumber: asset.phoneNumber || (asset as any).phone_number || '',
      notes: asset.notes || ''
    });
    setShowEditAssignedAssetModal(true);
  };
  
  // Positions State
  const [positions, setPositions] = useState<Position[]>([]);
  const [showRequiredPositionsModal, setShowRequiredPositionsModal] = useState(false);
  const [editingRequiredPosition, setEditingRequiredPosition] = useState<RequiredPosition | null>(null);
  const [editingRequiredPositionIndex, setEditingRequiredPositionIndex] = useState<number | null>(null);
  const [requiredPositionForm, setRequiredPositionForm] = useState({ positionId: '', quantity: 1, shift: '' as string | undefined });
  const [savingRequiredPosition, setSavingRequiredPosition] = useState(false);
  const savingRequiredPositionRef = useRef(false);
  const [requiredPositionError, setRequiredPositionError] = useState<string | null>(null);

  const openRequiredPositionModal = (reqPos?: RequiredPosition, index?: number) => {
    setRequiredPositionError(null);
    if (reqPos && index !== undefined) {
      setEditingRequiredPosition(reqPos);
      setEditingRequiredPositionIndex(index);
      setRequiredPositionForm({
        positionId: reqPos.positionId,
        quantity: reqPos.quantity,
        shift: reqPos.shift,
      });
    } else {
      setEditingRequiredPosition(null);
      setEditingRequiredPositionIndex(null);
      setRequiredPositionForm({ positionId: '', quantity: 1, shift: undefined });
    }
    setShowRequiredPositionsModal(true);
  };

  const closeRequiredPositionModal = () => {
    if (savingRequiredPosition) return;
    setShowRequiredPositionsModal(false);
    setEditingRequiredPosition(null);
    setEditingRequiredPositionIndex(null);
    setRequiredPositionForm({ positionId: '', quantity: 1, shift: undefined });
    setRequiredPositionError(null);
  };

  const persistRequiredPositions = async (updated: RequiredPosition[], successMessage: string) => {
    if (savingRequiredPositionRef.current) return;
    savingRequiredPositionRef.current = true;
    setSavingRequiredPosition(true);
    setRequiredPositionError(null);
    pauseUnitsBackgroundRefresh();
    try {
      await unitsService.updateRequiredPositions(unit.id, updated);
      replaceUnitInState?.({ ...unit, requiredPositions: updated });
      setNotification({ type: 'success', message: successMessage });
      setTimeout(() => setNotification(null), 3000);
      setShowRequiredPositionsModal(false);
      setEditingRequiredPosition(null);
      setEditingRequiredPositionIndex(null);
      setRequiredPositionForm({ positionId: '', quantity: 1, shift: undefined });
    } catch (error: any) {
      const message = error?.message || 'No se pudo guardar el puesto requerido. Intente nuevamente.';
      setRequiredPositionError(message);
      setNotification({ type: 'error', message });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      resumeUnitsBackgroundRefresh();
      savingRequiredPositionRef.current = false;
      setSavingRequiredPosition(false);
    }
  };

  const handleSaveRequiredPosition = async () => {
    const quantity = Math.floor(Number(requiredPositionForm.quantity));
    if (!requiredPositionForm.positionId || !Number.isFinite(quantity) || quantity < 1) {
      setRequiredPositionError('Complete el puesto y una cantidad requerida de al menos 1.');
      return;
    }

    const currentRequired = unit.requiredPositions || [];
    const editingIndex = editingRequiredPositionIndex;
    const previous = editingIndex !== null ? currentRequired[editingIndex] : undefined;
    const catalogPosition = positions.find(p => p.id === requiredPositionForm.positionId);
    const positionName = catalogPosition?.name
      || (previous && previous.positionId === requiredPositionForm.positionId ? previous.positionName : undefined);

    if (!positionName) {
      setRequiredPositionError('No se encontró el puesto seleccionado. Recargue la página e intente de nuevo.');
      return;
    }

    const shift = requiredPositionForm.shift || undefined;
    const nextItem: RequiredPosition = {
      positionId: requiredPositionForm.positionId,
      positionName,
      quantity,
      shift,
    };

    const duplicate = currentRequired.some((row, index) => {
      if (editingIndex !== null && index === editingIndex) return false;
      return row.positionId === nextItem.positionId && (row.shift || undefined) === (nextItem.shift || undefined);
    });
    if (duplicate) {
      const shiftText = shift
        ? ` en turno ${shift === 'Day' ? 'Mañana' : shift === 'Afternoon' ? 'Tarde' : 'Noche'}`
        : '';
      setRequiredPositionError(`Este puesto${shiftText} ya está en la lista de requeridos.`);
      return;
    }

    const updated = editingIndex !== null && editingIndex >= 0 && editingIndex < currentRequired.length
      ? currentRequired.map((row, index) => (index === editingIndex ? nextItem : row))
      : [...currentRequired, nextItem];

    await persistRequiredPositions(
      updated,
      editingIndex !== null ? 'Puesto requerido actualizado' : 'Puesto requerido agregado'
    );
  };

  const [showAddWorkerModal, setShowAddWorkerModal] = useState(false);
  const [newWorkerForm, setNewWorkerForm] = useState<{ name: string; zones: string[]; shift: string; image?: string; dni?: string; puesto?: string; localidad?: string; phone?: string; email?: string; birthDate?: string; startDate?: string; endDate?: string; isShared?: boolean; monthlySalary?: number; workConditionAmount?: number; workDays?: string[]; entryTime?: string; exitTime?: string; jornadaType?: string; laborRegime?: string; mobilityBonus?: number; familyAllowance?: boolean; employerCompanyCode?: number }>({ name: '', zones: [], shift: '', image: undefined, dni: '', puesto: '', localidad: '', phone: '', email: '', birthDate: '', startDate: '', endDate: '', isShared: false, monthlySalary: undefined, workConditionAmount: undefined, workDays: [], entryTime: '', exitTime: '', jornadaType: '', laborRegime: '', mobilityBonus: undefined, familyAllowance: undefined, employerCompanyCode: undefined });
  const [duplicateDniMatches, setDuplicateDniMatches] = useState<PersonnelDocumentMatch[]>([]);

  useEffect(() => {
    if (!showAddWorkerModal) {
      setDuplicateDniMatches([]);
      return;
    }
    const dni = normalizeDocumentNumber(newWorkerForm.dni);
    if (dni.length < 5) {
      setDuplicateDniMatches([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const { resourcesService } = await import('../services/resourcesService');
        const matches = await resourcesService.findPersonnelByDocument(dni);
        if (!cancelled) setDuplicateDniMatches(matches);
      } catch (error) {
        console.warn('No se pudo verificar DNI duplicado:', error);
        if (!cancelled) setDuplicateDniMatches([]);
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showAddWorkerModal, newWorkerForm.dni]);
  
  // Bulk Import State
  const [showBulkImportModal, setShowBulkImportModal] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ totalRows: number; successful: number; failed: number; errors: Array<{ row: number; error: string; data: any }>; warnings: Array<{ row: number; warning: string; data: any }> } | null>(null);
  
  // Image Upload State - Rastrea imágenes que se están subiendo
  const [uploadingImages, setUploadingImages] = useState<Set<string>>(new Set()); // Set de blob URLs que se están subiendo

  // Resource Editing State (Logistics & Personnel)
  const [editingResource, setEditingResource] = useState<Resource | null>(null);
  const [isSyncing, setIsSyncing] = useState<string | null>(null); // ID of resource currently syncing
  const getWorkerInitial = (name?: string) => (name?.trim().charAt(0) || '?').toUpperCase();
  const handleWorkerImageSelection = (
    file: File | undefined,
    currentImage: string | undefined,
    onImageSelected: (imageUrl: string) => void
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setNotification({ type: 'error', message: 'Seleccione un archivo de imagen válido' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    if (currentImage?.startsWith('blob:')) {
      URL.revokeObjectURL(currentImage);
    }

    onImageSelected(URL.createObjectURL(file));
  };

  const uploadWorkerImageIfNeeded = async (imageUrl: string | undefined, workerId?: string): Promise<string | undefined> => {
    if (!imageUrl || !imageUrl.startsWith('blob:')) return imageUrl;

    const response = await fetch(imageUrl);
    const blob = await response.blob();
    const extension = blob.type.split('/')[1] || 'jpg';
    const file = new File([blob], `worker-${workerId || Date.now()}.${extension}`, { type: blob.type || 'image/jpeg' });
    const { storageService } = await import('../services/storageService');
    const uploadedUrl = await storageService.uploadFile('unit-images', file, `workers/${workerId || 'new'}-${Date.now()}.${extension}`);
    URL.revokeObjectURL(imageUrl);
    return uploadedUrl;
  };
  
  // Maintenance History State (Equipment)
  const [expandedEquipment, setExpandedEquipment] = useState<string | null>(null);
  const [maintenanceResource, setMaintenanceResource] = useState<Resource | null>(null);
  const [newMaintenanceForm, setNewMaintenanceForm] = useState({ date: '', type: 'Preventivo', description: '', technician: '' });
  const [newMaintenanceResponsibles, setNewMaintenanceResponsibles] = useState<string[]>([]);
  const [newMaintenanceImages, setNewMaintenanceImages] = useState<string[]>([]);
  const [newMaintenanceImageUrl, setNewMaintenanceImageUrl] = useState('');
  
  // Add Logistics Resource State
  const [showAddResourceModal, setShowAddResourceModal] = useState(false);
  const [isAddingLogisticsResource, setIsAddingLogisticsResource] = useState(false);
  const [newResourceType, setNewResourceType] = useState<ResourceType>(ResourceType.EQUIPMENT);
  const [newResourceForm, setNewResourceForm] = useState<Partial<Resource>>({ name: '', quantity: 1, status: 'Operativo', assignedZones: [] });
  const [equipmentResponsibleWorkerId, setEquipmentResponsibleWorkerId] = useState<string>('');
  const [generateEquipmentConstancy, setGenerateEquipmentConstancy] = useState(false);

  // Log/Event State
  const [showEventModal, setShowEventModal] = useState(false);
  const [showDocumentsModal, setShowDocumentsModal] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [newDocumentName, setNewDocumentName] = useState('');
  const [newDocumentDescription, setNewDocumentDescription] = useState('');
  const [selectedDocumentFile, setSelectedDocumentFile] = useState<File | null>(null);
  const [newEventForm, setNewEventForm] = useState({ type: 'Coordinacion', date: '', description: '' });
  const [newEventImages, setNewEventImages] = useState<string[]>([]);
  const [newEventImageUrl, setNewEventImageUrl] = useState('');
  const [newEventResponsibles, setNewEventResponsibles] = useState<string[]>([]);
  
  const [editingLog, setEditingLog] = useState<OperationalLog | null>(null);
  const [newLogImageUrl, setNewLogImageUrl] = useState('');

  // Client Requests State
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [newRequestForm, setNewRequestForm] = useState<{ title: string, category: string, description: string, priority: string, relatedResourceId: string }>({
      title: '',
      category: 'GENERAL',
      description: '',
      priority: 'MEDIUM',
      relatedResourceId: ''
  });
  // Client Request Attachments (New Feature)
  const [newRequestImages, setNewRequestImages] = useState<string[]>([]);
  const [newRequestImageUrl, setNewRequestImageUrl] = useState('');

  const [editingRequest, setEditingRequest] = useState<ClientRequest | null>(null); // For tracking/discussion
  const [resolveAttachments, setResolveAttachments] = useState<string[]>([]);
  const [resolveImageUrl, setResolveImageUrl] = useState('');
  const [resolveStatus, setResolveStatus] = useState<'PENDING' | 'IN_PROGRESS' | 'RESOLVED'>('PENDING');
  const [resolveResponse, setResolveResponse] = useState<string>('');
  const [resolveTitle, setResolveTitle] = useState<string>('');
  
  // Inline Comments State (Map requestId -> draft text)
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});


  // Blueprint State
  const [isEditingBlueprint, setIsEditingBlueprint] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null); // NEW: Manage layers
  const [gridRows, setGridRows] = useState(12); // Dynamic rows
  const planRowsRef = useRef(12);

  // Drag & Resize State for Zones
  const gridRef = useRef<HTMLDivElement>(null);
  const [interactionState, setInteractionState] = useState<{
      type: 'idle' | 'drag' | 'resize';
      zoneId: string | null;
      startGridX: number;
      startGridY: number;
      startLayout: { x: number, y: number, w: number, h: number };
  }>({ type: 'idle', zoneId: null, startGridX: 0, startGridY: 0, startLayout: {x:1,y:1,w:1,h:1} });
  
  // Ref para mantener el estado de interacción actualizado en los closures
  const interactionStateRef = useRef(interactionState);
  useEffect(() => {
    interactionStateRef.current = interactionState;
  }, [interactionState]);


  // --- PERMISSIONS CHECKS ---
  const canEditGeneral = checkPermission(userRole, 'UNIT_OVERVIEW', 'edit');
  const canManageMultiEmployer = userRole === 'ADMIN' || userRole === 'SUPER_ADMIN';
  const canViewPersonnel = checkPermission(userRole, 'PERSONNEL', 'view');
  const canEditPersonnel = checkPermission(userRole, 'PERSONNEL', 'edit');
  const canViewUnitBook = checkPermission(userRole, 'UNIT_BOOK', 'view');
  const canEditUnitBook = userRole !== 'CLIENT' && canViewUnitBook && checkPermission(userRole, 'UNIT_BOOK', 'edit');
  const canViewWorkPlan = userRole !== 'CLIENT' && checkPermission(userRole, 'WORK_PLAN', 'view');
  const canEditWorkPlan = canViewWorkPlan && checkPermission(userRole, 'WORK_PLAN', 'edit');
  const canEditLogistics = checkPermission(userRole, 'LOGISTICS', 'edit');
  const canEditLogs = checkPermission(userRole, 'LOGS', 'edit');
  const canEditBlueprint = checkPermission(userRole, 'BLUEPRINT', 'edit') || userRole === 'OPERATIONS' || userRole === 'OPERATIONS_SUPERVISOR';
  const canManageZones = canEditGeneral || canEditBlueprint;
  const canViewRequests = checkPermission(userRole, 'CLIENT_REQUESTS', 'view');
  const canCreateRequests = checkPermission(userRole, 'CLIENT_REQUESTS', 'edit'); // Client can edit (create)
  const canDeleteRequests = canCreateRequests;
  const canManagePublicIncidents =
    userRole === 'SUPER_ADMIN' || userRole === 'ADMIN' || userRole === 'OPERATIONS' || userRole === 'OPERATIONS_SUPERVISOR';

  useEffect(() => {
    if ((activeTab === 'unitbook' && !canViewUnitBook) || (activeTab === 'workplan' && !canViewWorkPlan)) {
      setActiveTab('overview');
      activeTabRef.current = 'overview';
    }
  }, [activeTab, canViewUnitBook, canViewWorkPlan]);

  /** Solo lista de requerimientos: evita `onUpdate` → persistir toda la unidad y re-guardar todos los recursos. */
  const applyUnitRequestsInUI = (requests: ClientRequest[]): void | Promise<void> => {
    const next = { ...unit, requests };
    if (replaceUnitInState) {
      replaceUnitInState(next);
      return;
    }
    if (onUpdate) return onUpdate(next);
  };

  // Helper para cerrar todos los modales excepto el especificado (útil en móvil)
  const closeAllModalsExcept = (keepOpen?: string) => {
    // Solo en móvil (ancho < 768px)
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      if (keepOpen !== 'nightSupervision') setShowNightSupervisionModal(false);
      if (keepOpen !== 'image') setShowImageModal(false);
      if (keepOpen !== 'request') setShowRequestModal(false);
      if (keepOpen !== 'event') setShowEventModal(false);
      if (keepOpen !== 'addWorker') setShowAddWorkerModal(false);
      if (keepOpen !== 'bulkImport') setShowBulkImportModal(false);
      if (keepOpen !== 'addResource') setShowAddResourceModal(false);
      if (keepOpen !== 'massTraining') setShowMassTrainingModal(false);
      if (keepOpen !== 'assetAssignment') setShowAssetAssignmentModal(false);
      if (keepOpen !== 'editingResource') setEditingResource(null);
      if (keepOpen !== 'maintenance') setMaintenanceResource(null);
      if (keepOpen !== 'editingLog') setEditingLog(null);
      if (keepOpen !== 'editingRequest') setEditingRequest(null);
    }
  };

  // Función para formatear fecha desde string YYYY-MM-DD
  const formatDateFromString = (dateStr: string) => formatDateDisplay(dateStr);

  const getBirthdayStatus = (birthDateStr: string) => {
    const [birthYear, birthMonth, birthDay] = birthDateStr.split('-').map(Number);
    if (!birthYear || !birthMonth || !birthDay) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let nextBirthday = new Date(today.getFullYear(), birthMonth - 1, birthDay);
    if (nextBirthday.getTime() < today.getTime()) {
      nextBirthday = new Date(today.getFullYear() + 1, birthMonth - 1, birthDay);
    }

    const daysUntil = Math.round((nextBirthday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return { daysUntil };
  };

  const parseLocalDateTime = (dateStr?: string) => {
    if (!dateStr) return null;
    const [year, month, day] = dateStr.split('-').map(Number);
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day).getTime();
  };

  // Cargar turnos de supervisión nocturna para esta unidad
  const loadNightSupervisionShifts = async () => {
    setLoadingNightSupervision(true);
    try {
      const shifts = await nightSupervisionService.getAllShifts({
        unitId: unit.id,
        dateFrom: toLocalDateStr(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
        dateTo: toLocalDateStr(new Date()),
      });
      setNightSupervisionShifts(shifts.sort((a, b) => {
        const dateA = new Date(a.date);
        const dateB = new Date(b.date);
        return dateB.getTime() - dateA.getTime();
      }));
    } catch (error) {
      console.error('Error cargando turnos de supervisión nocturna:', error);
    } finally {
      setLoadingNightSupervision(false);
    }
  };

  // Cargar detalles de un turno específico
  const loadShiftDetails = async (shift: NightSupervisionShift) => {
    setLoadingNightSupervision(true);
    try {
      const calls = await nightSupervisionService.getCallsByShiftId(shift.id);
      const reviews = await nightSupervisionService.getCameraReviewsByShiftId(shift.id);
      setShiftCalls(calls);
      setShiftCameraReviews(reviews);
      setSelectedShift(shift);
    } catch (error) {
      console.error('Error cargando detalles del turno:', error);
    } finally {
      setLoadingNightSupervision(false);
    }
  };

  // Abrir modal de supervisión nocturna
  const openNightSupervisionModal = async () => {
    closeAllModalsExcept('nightSupervision');
    setShowNightSupervisionModal(true);
    await loadNightSupervisionShifts();
  };

  // Sincronizar editForm con la unidad del padre cuando no se está editando
  useEffect(() => {
    if (!isEditing) {
      setEditForm(unit);
    }
  }, [unit, isEditing]);

  // Initial Layer Set
  useEffect(() => {
    if (!activeLayerId && unit.blueprintLayers && unit.blueprintLayers.length > 0) {
        setActiveLayerId(unit.blueprintLayers[0].id);
    }
  }, [unit, activeLayerId]);

  // Infinite Canvas Logic - Initial Calculation
  useEffect(() => {
    let maxRow = 12;
    unit.zones.forEach(z => {
        if (z.layout && (z.layout.y + z.layout.h) > maxRow) {
            maxRow = z.layout.y + z.layout.h + 2;
        }
    });
    setGridRows(maxRow);
  }, [unit.zones]);

  // Handle Bottom Edge Resize (Infinite Canvas)
  const handleMapResizeStart = (e: React.MouseEvent) => {
    if (!isEditingBlueprint) return;
    e.preventDefault();
    
    const startY = e.clientY;
    const startRows = gridRows;
    
    const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaY = moveEvent.clientY - startY;
        const addedRows = Math.floor(deltaY / 60); // approx 60px per row
        setGridRows(Math.max(12, startRows + addedRows));
    };
    
    const handleMouseUp = () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // --- General Unit Update ---
  const handleSaveUnit = async () => {
    if (!onUpdate || isSavingUnit) return;

    const deactivating =
      editForm.status === UnitStatus.DEACTIVATED && unit.status !== UnitStatus.DEACTIVATED;
    if (deactivating) {
      const confirmed = confirm(
        `¿Desactivar la unidad "${unit.name}"?\n\nDejará de participar en todos los procesos y conteos del sistema (personal, equipos, headcount, vacaciones, reportes, etc.).\n\nPodrás reactivarla cambiando el estado nuevamente.`
      );
      if (!confirmed) return;
    }
    
    // Verificar si hay imágenes subiéndose
    if (uploadingImages.size > 0) {
      setNotification({ 
        type: 'error', 
        message: `Espera a que terminen de subirse ${uploadingImages.size} imagen(es) antes de guardar.` 
      });
      setTimeout(() => setNotification(null), 5000);
      return;
    }
    
    console.log('💾 Iniciando guardado de unidad:', unit.id);
    console.log('📸 Imágenes en editForm:', editForm.images);

    // Detectar si hay imágenes locales (blob URLs) que requieren sesión activa para subir
    const blobImages = editForm.images.filter(img => img.startsWith('blob:'));
    const hasBlobImages = blobImages.length > 0;

    // Si hay imágenes blob, intentar subirlas antes de guardar
    let finalImages = [...editForm.images];
    
    if (hasBlobImages) {
      console.log(`📤 Intentando subir ${blobImages.length} imagen(es) blob antes de guardar...`);
      
      try {
        const { storageService } = await import('../services/storageService');
        const uploadedUrls: string[] = [];
        const failedBlobs: string[] = [];
          
        for (const blobUrl of blobImages) {
          try {
            const response = await fetch(blobUrl);
            const blob = await response.blob();
            const ext = blob.type.split('/')[1] || 'jpg';
            const file = new File([blob], `image-${Date.now()}.${ext}`, { type: blob.type || 'image/jpeg' });
            const timestamp = Date.now();
            const fileName = `unit-${unit.id}-${timestamp}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
            const path = `units/${unit.id}/${fileName}`;

            console.log('☁️ Persistiendo imagen de unidad:', path);
            const result = await storageService.persistImage(file, {
              bucket: 'unit-images',
              path,
            });
            console.log(`✅ Imagen persistida (${result.storage}):`, result.url.slice(0, 80));
            uploadedUrls.push(result.url);

            if (result.storage === 'data-url') {
              setNotification({
                type: 'info',
                message: 'Imagen guardada en la base de datos (sin sesión de Storage). Para usar Storage, cierra sesión y vuelve a entrar.',
              });
              setTimeout(() => setNotification(null), 8000);
            }
          } catch (uploadError: any) {
            console.error('❌ Error al subir imagen blob:', uploadError);
            failedBlobs.push(blobUrl);
          }
        }
          
        if (failedBlobs.length > 0) {
          const userWantsToSaveWithoutFailedImages = window.confirm(
            `No se pudieron guardar ${failedBlobs.length} de ${blobImages.length} imagen(es).\n\n` +
            `¿Deseas guardar la unidad sin estas imágenes?\n\n` +
            `Las imágenes que no se subieron se mantendrán en el formulario.`
          );
            
          if (!userWantsToSaveWithoutFailedImages) {
            return;
          }
            
          finalImages = editForm.images.map(img => {
            if (failedBlobs.includes(img)) {
              return null;
            }
            const blobIndex = blobImages.indexOf(img);
            if (blobIndex >= 0 && uploadedUrls[blobIndex]) {
              return uploadedUrls[blobIndex];
            }
            return img;
          }).filter(img => img !== null) as string[];
            
          setNotification({ 
            type: 'info', 
            message: `Unidad guardada. ${failedBlobs.length} imagen(es) no se pudieron subir y se mantuvieron en el formulario.` 
          });
          setTimeout(() => setNotification(null), 8000);
        } else {
          finalImages = editForm.images.map(img => {
            const blobIndex = blobImages.indexOf(img);
            if (blobIndex >= 0) {
              return uploadedUrls[blobIndex];
            }
            return img;
          });
            
          setEditForm(prev => ({
            ...prev,
            images: finalImages
          }));
            
          console.log('✅ Todas las imágenes se persistieron correctamente. URLs:', finalImages.map(u => u.slice(0, 60)));
        }
      } catch (authCheckError) {
        console.error('❌ Error al persistir imágenes:', authCheckError);
        setNotification({ 
          type: 'error', 
          message: 'Error al guardar las imágenes. Por favor, intenta de nuevo.' 
        });
        setTimeout(() => setNotification(null), 8000);
        return;
      }
    } else {
      console.log('ℹ️ No hay nuevas imágenes locales (blob). Se puede guardar aunque no haya sesión de Auth.');
    }
    
    // Filtrar cualquier blob URL que pueda quedar (por seguridad)
    const cleanedImages = finalImages.filter(img => {
      if (img.startsWith('blob:')) {
        console.warn('⚠️ Se encontró un blob URL en las imágenes después de intentar subirlas. Omitiendo:', img);
        return false;
      }
      return true;
    });
    
    console.log('✅ Imágenes finales (sin blob URLs):', cleanedImages);
    
    // Geocodificar la dirección si cambió O si no hay coordenadas
    let latitude = editForm.latitude;
    let longitude = editForm.longitude;
    
    const addressChanged = editForm.address !== unit.address;
    const hasNoCoordinates = !editForm.latitude || !editForm.longitude;
    const hasAddress = editForm.address && editForm.address.trim().length > 0;
    
    // Geocodificar si: la dirección cambió O si no hay coordenadas pero hay dirección
    if ((addressChanged || hasNoCoordinates) && hasAddress) {
      console.log(`🗺️ Geocodificando dirección: "${editForm.address}" (cambió: ${addressChanged}, sin coordenadas: ${hasNoCoordinates})`);
      try {
        const { geocodingService } = await import('../services/geocodingService');
        console.log('🗺️ Llamando a geocodingService.geocodeAddress...');
        const geocodeResult = await geocodingService.geocodeAddress(editForm.address, googleMapsApiKey);
        console.log('🗺️ Resultado de geocodificación:', geocodeResult);
        if (geocodeResult) {
          latitude = geocodeResult.latitude;
          longitude = geocodeResult.longitude;
          console.log(`✅ Coordenadas obtenidas para "${editForm.address}":`, { 
            latitude: geocodeResult.latitude, 
            longitude: geocodeResult.longitude 
          });
        } else {
          console.warn(`⚠️ No se pudieron obtener coordenadas para "${editForm.address}"`);
          // Si no se encuentran coordenadas y no había coordenadas previas, limpiarlas
          if (!unit.latitude || !unit.longitude) {
            latitude = undefined;
            longitude = undefined;
          }
        }
      } catch (geocodeError) {
        console.error('❌ Error al geocodificar dirección:', geocodeError);
        // Continuar sin actualizar coordenadas si falla la geocodificación
      }
    } else {
      console.log(`ℹ️ No se geocodifica: dirección cambió=${addressChanged}, sin coordenadas=${hasNoCoordinates}, tiene dirección=${hasAddress}`);
    }
    
    const normalizedShiftHours = normalizeUnitShifts(editForm.unitShifts);
    const shiftHoursError = unitShiftsError(normalizedShiftHours);
    if (shiftHoursError) {
      setNotification({ type: 'error', message: shiftHoursError });
      setTimeout(() => setNotification(null), 5000);
      return;
    }

    // IMPORTANTE: Preservar recursos, logs, requests, zones, etc. que no se están editando
    // Solo actualizar los campos que están en editForm, pero mantener el resto de la unidad original
    const cleanedForm = { 
      ...unit, // Mantener todos los datos originales de la unidad
      ...editForm, // Sobrescribir solo con los campos editados
      images: cleanedImages, // Usar las imágenes limpiadas
      latitude, // Coordenadas geocodificadas
      longitude,
      // Asegurar que resources, logs, requests, zones, etc. se mantengan
      resources: editForm.resources !== undefined ? editForm.resources : unit.resources,
      logs: editForm.logs !== undefined ? editForm.logs : unit.logs,
      requests: editForm.requests !== undefined ? editForm.requests : unit.requests,
      zones: editForm.zones !== undefined ? editForm.zones : unit.zones,
      documents: editForm.documents !== undefined ? editForm.documents : unit.documents,
      assignedStaff: editForm.assignedStaff !== undefined ? editForm.assignedStaff : unit.assignedStaff,
      unitShifts: normalizedShiftHours,
    };
    
    setIsSavingUnit(true);

    // Actualización optimista: reflejar cambios de inmediato en la UI de lectura
    replaceUnitInState?.(cleanedForm);

    // Persistir solo campos de información general (evita re-guardar cientos de recursos)
    const { resources: _r, logs: _l, requests: _req, ...generalInfoPayload } = cleanedForm;

    try {
      console.log('🔄 Llamando a onUpdate con:', { 
        id: generalInfoPayload.id, 
        name: generalInfoPayload.name,
        address: generalInfoPayload.address,
        imagesCount: generalInfoPayload.images.length,
        latitude: generalInfoPayload.latitude,
        longitude: generalInfoPayload.longitude,
        hasCoordinates: !!(generalInfoPayload.latitude && generalInfoPayload.longitude)
      });
      await onUpdate(generalInfoPayload as Unit);
      setIsEditing(false);
      
      setNotification({ type: 'success', message: 'Unidad actualizada correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error: any) {
      replaceUnitInState?.(unit);
      console.error('❌ Error al guardar unidad:', error);
      console.error('❌ Detalles del error:', {
        message: error.message,
        stack: error.stack,
        name: error.name
      });
      
      let errorMessage = `Error al guardar: ${error.message || 'Error desconocido'}`;
      
      // Detectar errores de red y proporcionar mensajes más útiles
      if (error?.name === 'NetworkError' || 
          error?.message?.includes('conexión') || 
          error?.message?.includes('Failed to fetch') ||
          error?.message?.includes('ERR_FAILED')) {
        errorMessage = 'Error de conexión con el servidor.\n\n' +
                      'Por favor, verifica tu conexión a internet e intenta de nuevo.\n\n' +
                      'Si el problema persiste, puede ser que el servidor esté temporalmente no disponible.\n\n' +
                      'Los cambios que hiciste se mantendrán en el formulario. Puedes intentar guardar de nuevo cuando se restablezca la conexión.';
      } else if (error?.name === 'TimeoutError' || error?.message?.includes('timeout')) {
        errorMessage = 'La solicitud tardó demasiado tiempo.\n\n' +
                      'Por favor, intenta de nuevo. Si el problema persiste, verifica tu conexión a internet.\n\n' +
                      'Los cambios que hiciste se mantendrán en el formulario.';
      } else if (error.message?.includes('multi_employer')) {
        errorMessage = 'No se pudo activar la unidad con varias razones sociales. Aplique en la base de datos el script database/migrations/add_multi_employer_unit.sql y vuelva a guardar.';
      } else if (error.message?.includes('shift_hours')) {
        errorMessage = 'No se pudieron guardar los horarios de turnos. Aplique en la base de datos el script database/migrations/add_unit_shift_hours.sql y vuelva a guardar.';
      } else if (error.message?.includes('permission') || error.message?.includes('RLS') || error.message?.includes('row-level security')) {
        errorMessage = `Error de permisos al guardar. Verifica que tengas permisos para editar unidades y que las políticas RLS estén configuradas correctamente.\n\nError: ${error.message}`;
      }
      
      setNotification({ 
        type: 'error', 
        message: errorMessage
      });
      setTimeout(() => setNotification(null), 12000); // Más tiempo para leer mensajes de error de red
    } finally {
      setIsSavingUnit(false);
    }
  };

  const handleAddZone = async () => {
    if (!canManageZones) {
      setNotification({ type: 'error', message: 'No tienes permisos para gestionar zonas.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    const zoneName = newZoneName.trim();
    if (!zoneName) {
      setNotification({ type: 'error', message: 'Ingresa un nombre para la zona.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    
    // Validar que al menos un turno esté seleccionado
    if (newZoneShifts.length === 0) {
      setNotification({
        type: 'error',
        message: 'Debes seleccionar al menos un turno para la zona'
      });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    try {
      // Importar zonesService dinámicamente
      const { zonesService } = await import('../services/zonesService');
      
      // Crear la zona en la base de datos inmediatamente
      const existingZones = editForm.zones?.length ? editForm.zones : unit.zones;
      const newZone = await zonesService.create({
      name: zoneName,
        shifts: newZoneShifts, // Ya es un array de ShiftType
      layout: nextZoneLayout(existingZones, activeLayerId, unit.blueprintLayers || []),
      area: 0
      }, unit.id);
    
      // Actualizar el estado local con la zona creada (que tiene el ID real de la BD)
    setEditForm(prev => ({
      ...prev,
      zones: [...(prev.zones || []), newZone]
    }));

      replaceUnitInState?.({
        ...unit,
        zones: [...unit.zones.filter(z => z.id !== newZone.id), newZone]
      });

      setNewZoneName('');
      setNewZoneShifts(['Day']);
      
      setNotification({
        type: 'success',
        message: 'Zona agregada correctamente'
      });
      setTimeout(() => setNotification(null), 3000);
    } catch (error: any) {
      console.error('Error al crear zona:', error);
      setNotification({
        type: 'error',
        message: `Error al crear zona: ${error.message || 'Error desconocido'}`
      });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const handleDeleteZone = async (zoneId: string) => {
    if (!canManageZones) {
      setNotification({ type: 'error', message: 'No tienes permisos para gestionar zonas.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    try {
      // Importar zonesService dinámicamente
      const { zonesService } = await import('../services/zonesService');
      
      // Eliminar la zona de la base de datos
      await zonesService.delete(zoneId);
      
      // Actualizar el estado local
      setEditForm(prev => ({
      ...prev,
      zones: (prev.zones || []).filter(z => z.id !== zoneId)
    }));

      replaceUnitInState?.({
        ...unit,
        zones: unit.zones.filter(z => z.id !== zoneId)
      });
      
      setNotification({
        type: 'success',
        message: 'Zona eliminada correctamente'
      });
      setTimeout(() => setNotification(null), 3000);
    } catch (error: any) {
      console.error('Error al eliminar zona:', error);
      setNotification({
        type: 'error',
        message: `Error al eliminar zona: ${error.message || 'Error desconocido'}`
      });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  // --- Blueprint Layer Management ---
  const handleAddLayer = () => {
      if(!onUpdate) return;
      const newLayer = { id: `bl-${Date.now()}`, name: `Nivel ${ (unit.blueprintLayers?.length || 0) + 1}` };
      const updatedLayers = [...(unit.blueprintLayers || []), newLayer];
      onUpdate({ ...unit, blueprintLayers: updatedLayers });
      setActiveLayerId(newLayer.id);
  };

  const handleDeleteLayer = (layerId: string) => {
      if(!onUpdate) return;
      if (confirm('¿Eliminar este nivel y todas sus zonas?')) {
          const updatedLayers = (unit.blueprintLayers || []).filter(l => l.id !== layerId);
          // Also remove zones in this layer
          const updatedZones = unit.zones.filter(z => z.layout?.layerId !== layerId);
          onUpdate({ ...unit, blueprintLayers: updatedLayers, zones: updatedZones });
          if (updatedLayers.length > 0) setActiveLayerId(updatedLayers[0].id);
          else setActiveLayerId(null);
          
          setNotification({ type: 'success', message: 'Nivel eliminado y cambios guardados' });
          setTimeout(() => setNotification(null), 3000);
      }
  };

  const handleRenameLayer = (layerId: string, newName: string) => {
      if (!onUpdate) return;
      const updatedLayers = (unit.blueprintLayers || []).map(l => l.id === layerId ? { ...l, name: newName } : l);
      onUpdate({ ...unit, blueprintLayers: updatedLayers });
  };


  // --- Edit Unit Images ---

  const handleRemoveImageFromEdit = (index: number) => {
    setEditForm({ ...editForm, images: editForm.images.filter((_, i) => i !== index) });
  };

  const handleFileUploadForEdit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const fileInput = e.target;
      
      console.log('📤 Iniciando subida de imagen:', file.name, file.size, 'bytes');
      
      // Preview inmediato con blob URL
      const tempUrl = URL.createObjectURL(file);
      setEditForm(prev => ({
        ...prev,
        images: [...prev.images, tempUrl]
      }));
      console.log('🖼️ Imagen agregada al formulario (blob URL):', tempUrl);

      setUploadingImages(prev => new Set(prev).add(tempUrl));

      try {
        const { storageService } = await import('../services/storageService');
        const timestamp = Date.now();
        const fileName = `unit-${unit.id}-${timestamp}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
        const path = `units/${unit.id}/${fileName}`;

        // Storage si hay Auth; si no, data URL (permite guardar portadas sin sesión de Storage)
        const result = await storageService.persistImage(file, {
          bucket: 'unit-images',
          path,
        });
        console.log(`✅ Imagen persistida (${result.storage}):`, result.url.slice(0, 80));

        setEditForm(prev => ({
          ...prev,
          images: prev.images.map(img => img === tempUrl ? result.url : img)
        }));

        URL.revokeObjectURL(tempUrl);

        setNotification({
          type: 'success',
          message: result.storage === 'supabase'
            ? 'Imagen subida correctamente'
            : 'Imagen lista para guardar (almacenada en la base de datos)',
        });
        setTimeout(() => setNotification(null), 4000);
      } catch (error: any) {
        console.error('❌ Error al subir imagen:', error);
        // Mantener blob para reintentar al guardar
        setNotification({
          type: 'error',
          message: `No se pudo preparar la imagen: ${error.message || 'Error desconocido'}\n\nSe reintentará al guardar la unidad.`,
        });
        setTimeout(() => setNotification(null), 10000);
      } finally {
        setUploadingImages(prev => {
          const next = new Set(prev);
          next.delete(tempUrl);
          return next;
        });
        if (fileInput) fileInput.value = '';
      }
    }
  };

  // --- Staff Selection Helper ---
  const handleSelectStaff = (roleKey: 'coordinator' | 'residentSupervisor' | 'rovingSupervisor', staffId: string) => {
     if (!staffId) {
        setEditForm({ ...editForm, [roleKey]: undefined });
        return;
     }
     const staffMember = availableStaff.find(s => s.id === staffId);
     if (staffMember) {
         setEditForm({
             ...editForm,
             [roleKey]: {
                 id: staffMember.id,
                 name: staffMember.name,
                 photo: staffMember.photo,
                 email: staffMember.email,
                 phone: staffMember.phone
             }
         });
     }
  };

  // --- CLIENT REQUESTS HANDLERS ---
  const handleAddImageToRequest = () => {
    if (!newRequestImageUrl) return;
    setNewRequestImages([...newRequestImages, newRequestImageUrl]);
    setNewRequestImageUrl('');
  };

  const handleFileUploadForRequest = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const imageUrl = URL.createObjectURL(file);
      setNewRequestImages([...newRequestImages, imageUrl]);
    }
  };

  const handleCreateRequest = async () => {
      if (!onUpdate && !replaceUnitInState) return;
      
      // Validar campos requeridos
      if (!newRequestForm.title?.trim()) {
        setNotification({ type: 'error', message: 'Por favor, complete el título del requerimiento' });
        setTimeout(() => setNotification(null), 3000);
        return;
      }
      if (!newRequestForm.description.trim()) {
        setNotification({ type: 'error', message: 'Por favor, complete la descripción del requerimiento' });
        setTimeout(() => setNotification(null), 3000);
        return;
      }
      
      setIsSavingRequest(true);
      setNotification({ type: 'info', message: 'Subiendo evidencias y guardando requerimiento...' });
      
      try {
        // Obtener el nombre real del usuario
        const { authService } = await import('../services/authService');
        const currentUserData = await authService.getCurrentUser();
        const authorName = currentUserData?.name || currentUserData?.email || (userRole === 'CLIENT' ? 'Cliente' : 'Admin/Ops');
        
        console.log('📝 Creando requerimiento - Usuario actual:', {
          name: currentUserData?.name,
          email: currentUserData?.email,
          role: userRole,
          authorName
        });
        
        // Subir imágenes blob a storage ANTES de guardar el requerimiento
        const { storageService } = await import('../services/storageService');
        let processedAttachments: string[] = [];
        
        if (newRequestImages.length > 0) {
          setNotification({ type: 'info', message: `Subiendo ${newRequestImages.length} evidencia(s)...` });
          
          const imageUploadPromises = newRequestImages.map(async (imgUrl) => {
            if (imgUrl.startsWith('blob:')) {
              try {
                // Convertir blob URL a File
                const response = await fetch(imgUrl);
                const blob = await response.blob();
                const file = new File([blob], `request-evidence-${Date.now()}-${Math.random().toString(36).substring(7)}.jpg`, { type: blob.type || 'image/jpeg' });
                
                // Subir a storage
                const uploadedUrl = await storageService.uploadImage(file, 'unit-images');
                return uploadedUrl;
              } catch (error) {
                console.error('Error al subir evidencia:', error);
                // Si falla la subida, intentar mantener la URL original (puede ser una URL permanente)
                return imgUrl;
              }
            }
            // Ya es una URL permanente
            return imgUrl;
          });
          
          processedAttachments = await Promise.all(imageUploadPromises);
        }
        
        // Crear el request en la base de datos con las URLs procesadas
        const savedRequest = await requestsService.create({
          date: new Date().toISOString().split('T')[0],
          title: newRequestForm.title.trim(),
          category: newRequestForm.category as any,
          priority: newRequestForm.priority as any,
          status: 'PENDING',
          description: newRequestForm.description,
          author: authorName,
          relatedResourceId: newRequestForm.relatedResourceId || undefined,
          attachments: processedAttachments,
          comments: []
        }, unit.id);

        // Recargar todos los requests desde la BD para asegurar consistencia
        const allRequests = await requestsService.getByUnitId(unit.id);
        
        // Actualizar la unidad con los requests recargados
        applyUnitRequestsInUI(allRequests);
        
        // Limpiar el formulario y cerrar el modal
        setShowRequestModal(false);
        setNewRequestForm({ title: '', category: 'GENERAL', description: '', priority: 'MEDIUM', relatedResourceId: '' });
        setNewRequestImages([]);
        
        setNotification({ type: 'success', message: 'Requerimiento guardado correctamente' });
        setTimeout(() => setNotification(null), 3000);
      } catch (error) {
        console.error('Error al guardar requerimiento:', error);
        setNotification({ type: 'error', message: 'Error al guardar el requerimiento. Por favor, intente nuevamente.' });
        setTimeout(() => setNotification(null), 5000);
      } finally {
        setIsSavingRequest(false);
      }
  };

  const handleUpdateRequestStatus = async (status: 'PENDING' | 'IN_PROGRESS' | 'RESOLVED', response?: string, attachments?: string[], title?: string) => {
      if ((!onUpdate && !replaceUnitInState) || !editingRequest) return;
      
      setIsSavingRequest(true);
      setNotification({ type: 'info', message: 'Subiendo evidencias y guardando cambios...' });
      
      try {
        // Obtener el nombre real del usuario para la respuesta si se proporciona
        let responseAuthor = editingRequest.author;
        if (response && !editingRequest.response) {
          // Si es una nueva respuesta, obtener el nombre del usuario actual
          const { authService } = await import('../services/authService');
          const currentUserData = await authService.getCurrentUser();
          responseAuthor = currentUserData?.name || currentUserData?.email || (userRole === 'CLIENT' ? 'Cliente' : 'Admin/Ops');
        }
        
        // Subir imágenes blob a storage ANTES de guardar (si hay attachments nuevos)
        let processedAttachments: string[] = [];
        
        // Si se pasan attachments, procesarlos (pueden ser nuevos o existentes)
        if (attachments && attachments.length > 0) {
          const { storageService } = await import('../services/storageService');
          
          setNotification({ type: 'info', message: `Subiendo ${attachments.length} evidencia(s) de respuesta...` });
          
          const imageUploadPromises = attachments.map(async (imgUrl, index) => {
            if (imgUrl.startsWith('blob:')) {
              try {
                console.log(`📤 Subiendo evidencia de respuesta ${index + 1}/${attachments.length}...`);
                // Convertir blob URL a File
                const response = await fetch(imgUrl);
                if (!response.ok) {
                  throw new Error(`Error al obtener blob: ${response.statusText}`);
                }
                const blob = await response.blob();
                const file = new File([blob], `response-evidence-${Date.now()}-${Math.random().toString(36).substring(7)}.jpg`, { type: blob.type || 'image/jpeg' });
                
                // Subir a storage
                const uploadedUrl = await storageService.uploadImage(file, 'unit-images');
                console.log(`✅ Evidencia ${index + 1} subida correctamente:`, uploadedUrl);
                return uploadedUrl;
              } catch (error) {
                console.error(`❌ Error al subir evidencia de respuesta ${index + 1}:`, error);
                // Si falla la subida, mostrar error pero continuar
                setNotification({ type: 'error', message: `Error al subir evidencia ${index + 1}. Se omitirá.` });
                setTimeout(() => setNotification(null), 3000);
                return null; // Retornar null para filtrarlo después
              }
            }
            // Ya es una URL permanente (puede ser una URL existente de Supabase)
            console.log(`✓ Evidencia ${index + 1} ya es URL permanente:`, imgUrl);
            return imgUrl;
          });
          
          const uploadedUrls = await Promise.all(imageUploadPromises);
          // Filtrar nulls (errores de subida)
          processedAttachments = uploadedUrls.filter((url): url is string => url !== null);
          
          console.log(`📦 Evidencias procesadas: ${processedAttachments.length}/${attachments.length}`);
        } else {
          // Si no se pasan attachments nuevos, mantener los existentes
          processedAttachments = editingRequest.responseAttachments || [];
        }
        
        // Actualizar el request en la base de datos
        await requestsService.update(editingRequest.id, {
          status,
          title: title !== undefined ? (title.trim() || undefined) : editingRequest.title,
          response: response || editingRequest.response,
          responseAttachments: processedAttachments,
          resolvedDate: status === 'RESOLVED' ? new Date().toISOString().split('T')[0] : editingRequest.resolvedDate
        });

        // Recargar todos los requests desde la BD para asegurar consistencia
        const allRequests = await requestsService.getByUnitId(unit.id);
        
        // Actualizar la unidad con los requests recargados
        applyUnitRequestsInUI(allRequests);
        
        // Actualizar el request en edición con los datos recargados
        const updatedRequest = allRequests.find(r => r.id === editingRequest.id);
        if (updatedRequest) {
          setEditingRequest(updatedRequest);
          // Actualizar también los attachments en el estado local para que se muestren inmediatamente
          setResolveAttachments(updatedRequest.responseAttachments || []);
        } else {
          setEditingRequest(null);
        }
        // NO limpiar resolveAttachments aquí, mantenerlos para que se vean en el modal
        // setResolveAttachments([]);
        setResolveResponse('');
        setResolveTitle('');
        
        const statusMessages = {
          'PENDING': 'Requerimiento marcado como pendiente',
          'IN_PROGRESS': 'Requerimiento en progreso',
          'RESOLVED': 'Requerimiento resuelto correctamente'
        };
        setNotification({ type: 'success', message: statusMessages[status] });
        setTimeout(() => setNotification(null), 3000);
      } catch (error) {
        console.error('Error al actualizar requerimiento:', error);
        setNotification({ type: 'error', message: 'Error al actualizar el requerimiento. Por favor, intente nuevamente.' });
        setTimeout(() => setNotification(null), 5000);
      } finally {
        setIsSavingRequest(false);
      }
  };

  // Eliminar requerimiento (quien puede crearlos, para corregir cargas por error)
  const handleDeleteRequest = async (requestId: string) => {
    if (!onUpdate && !replaceUnitInState) return;
    
    if (!canDeleteRequests) {
      setNotification({ type: 'error', message: 'No tienes permisos para eliminar requerimientos.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    
    const requestToDelete = unit.requests?.find(r => r.id === requestId);
    if (!requestToDelete) return;
    
    const requestTitle = requestToDelete.title || 'Sin título';
    if (!confirm(`¿Está seguro de eliminar este requerimiento?\n\nTítulo: ${requestTitle}\nCategoría: ${requestToDelete.category}\nEstado: ${requestToDelete.status}\n\nEsta acción no se puede deshacer.`)) {
      return;
    }
    
    setIsSavingRequest(true);
    setNotification({ type: 'info', message: 'Eliminando requerimiento...' });
    
    try {
      await requestsService.delete(requestId);
      
      // Actualizar estado local
      const updatedRequests = (unit.requests || []).filter(r => r.id !== requestId);
      const result = applyUnitRequestsInUI(updatedRequests);
      if (result instanceof Promise) {
        await result;
      }
      
      // Si el requerimiento eliminado estaba en edición, cerrar el modal
      if (editingRequest?.id === requestId) {
        setEditingRequest(null);
      }
      
      setNotification({ type: 'success', message: 'Requerimiento eliminado correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al eliminar requerimiento:', error);
      const detail =
        error instanceof Error
          ? error.message
          : typeof error === 'object' && error !== null && 'message' in error
            ? String((error as { message: unknown }).message)
            : '';
      setNotification({
        type: 'error',
        message: detail
          ? `Error al eliminar el requerimiento: ${detail}`
          : 'Error al eliminar el requerimiento. Por favor, intente nuevamente.',
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingRequest(false);
    }
  };
  
  const handleAddResolveImage = () => {
    if (!resolveImageUrl) return;
    setResolveAttachments([...resolveAttachments, resolveImageUrl]);
    setResolveImageUrl('');
  };

  const handleFileUploadForResolve = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const imageUrl = URL.createObjectURL(file);
      setResolveAttachments([...resolveAttachments, imageUrl]);
    }
  };

  const handleRemoveResolveImage = (index: number) => {
      setResolveAttachments(resolveAttachments.filter((_, i) => i !== index));
  };

  const handleDeleteRequestComment = async (commentId: string) => {
    if (!canDeleteRequestComments(userRole)) return;
    if (!window.confirm('¿Borrar este comentario? El cliente dejará de verlo en OpsFlow.')) return;
    try {
      await requestsService.deleteComment(commentId);
      const allRequests = await requestsService.getByUnitId(unit.id);
      applyUnitRequestsInUI(allRequests);
      setEditingRequest((prev) => {
        if (!prev) return prev;
        return allRequests.find((req) => req.id === prev.id) ?? prev;
      });
    } catch (error) {
      setNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'No se pudo borrar el comentario.',
      });
      setTimeout(() => setNotification(null), 4000);
    }
  };

  // INLINE COMMENTS HANDLER
  const handleInlineCommentSubmit = async (reqId: string) => {
      const text = commentDrafts[reqId];
      if ((!onUpdate && !replaceUnitInState) || !text?.trim()) return;

      const draftText = text.trim();

      try {
        const { authService } = await import('../services/authService');
        const currentUserData = await authService.getCurrentUser();
        const authorName = currentUserData?.name || currentUserData?.email || (userRole === 'CLIENT' ? 'Cliente' : 'Admin/Ops');

        const newComment = {
          id: `c-${Date.now()}`,
          author: authorName,
          role: userRole,
          date: new Date().toISOString(),
          text: draftText
        };

        const updatedRequests = (unit.requests || []).map(req => {
          if (req.id === reqId) {
            return { ...req, comments: [...(req.comments || []), newComment] };
          }
          return req;
        });

        applyUnitRequestsInUI(updatedRequests);
        setCommentDrafts(prev => ({ ...prev, [reqId]: '' }));

        await requestsService.addComment(reqId, newComment);

        try {
          const allRequests = await requestsService.getByUnitId(unit.id);
          applyUnitRequestsInUI(allRequests);
        } catch (refreshErr) {
          console.warn('Refresco de requerimientos tras comentario (fallback por requerimiento):', refreshErr);
          try {
            const one = await requestsService.getById(reqId);
            if (one) {
              applyUnitRequestsInUI(
                (unit.requests || []).map((r) => (r.id === reqId ? one : r))
              );
            } else {
              setNotification({
                type: 'success',
                message: 'Comentario enviado. Si no aparece de inmediato, actualice la vista en unos segundos.',
              });
              setTimeout(() => setNotification(null), 4000);
            }
          } catch {
            setNotification({
              type: 'success',
              message: 'Comentario enviado. Si no aparece, recargue la página.',
            });
            setTimeout(() => setNotification(null), 4000);
          }
        }
      } catch (error) {
        console.error('Error al agregar comentario:', error);
        setCommentDrafts(prev => ({ ...prev, [reqId]: draftText }));
        setNotification({ type: 'error', message: 'Error al agregar el comentario. Por favor, intente nuevamente.' });
        setTimeout(() => setNotification(null), 3000);

        try {
          const allRequests = await requestsService.getByUnitId(unit.id);
          applyUnitRequestsInUI(allRequests);
        } catch {
          /* ignore */
        }
      }
  };

  // Refs para que la recarga de comentarios desde Realtime/polling no capture un `unit` obsoleto
  const unitForRequestsSyncRef = useRef(unit);
  const onUpdateForRequestsSyncRef = useRef(onUpdate);
  const replaceUnitInStateForSyncRef = useRef(replaceUnitInState);
  unitForRequestsSyncRef.current = unit;
  onUpdateForRequestsSyncRef.current = onUpdate;
  replaceUnitInStateForSyncRef.current = replaceUnitInState;

  // Actualiza lista de requerimientos desde el servidor (comentarios / discusión en vivo entre usuarios)
  useEffect(() => {
    const shouldSync =
      (!!replaceUnitInState || typeof onUpdate === 'function') &&
      canViewRequests &&
      (activeTab === 'requests' || editingRequest !== null);

    if (!shouldSync) return;

    const ids = [
      ...new Set(
        [...(unit.requests || []).map((r) => r.id), editingRequest?.id].filter((id): id is string =>
          Boolean(id)
        )
      ),
    ];
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const refreshFromServer = async () => {
      const u = unitForRequestsSyncRef.current;
      const ru = replaceUnitInStateForSyncRef.current;
      const ou = onUpdateForRequestsSyncRef.current;
      if (!ru && !ou) return;
      try {
        const allRequests = await requestsService.getByUnitId(u.id);
        const next = { ...u, requests: allRequests };
        if (ru) {
          ru(next);
        } else if (ou) {
          await Promise.resolve(ou(next));
        }
        setEditingRequest((prev) => {
          if (!prev) return prev;
          const nextReq = allRequests.find((r) => r.id === prev.id);
          return nextReq ?? prev;
        });
      } catch (e) {
        console.error('[request_comments] No se pudo sincronizar discusión:', e);
      }
    };

    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void refreshFromServer();
      }, 400);
    };

    void (async () => {
      const publicIds = (unitForRequestsSyncRef.current.requests || [])
        .filter((req) => req.source === 'PUBLIC_FORM')
        .map((req) => req.id);
      if (publicIds.length) await requestsService.syncMattermostThreads(publicIds);
      await refreshFromServer();
    })();
    const unsubRealtime = requestsService.subscribeToRequestComments(ids, scheduleRefresh);
    const poll = window.setInterval(() => {
      void refreshFromServer();
    }, 60_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') scheduleRefresh();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      unsubRealtime();
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisibility);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [
    activeTab,
    editingRequest?.id,
    unit.id,
    canViewRequests,
    onUpdate,
    replaceUnitInState,
    (unit.requests || [])
      .map((r) => r.id)
      .filter(Boolean)
      .sort()
      .join(','),
  ]);


  // --- BLUEPRINT INTERACTION LOGIC ---

  // 2. Handle Zone Drag & Drop
  const handleGridMouseDown = (e: React.MouseEvent, zone: Zone, type: 'drag' | 'resize') => {
      if (!isEditingBlueprint || !gridRef.current) return;
      e.stopPropagation(); // Prevent triggering parent clicks
      e.preventDefault();  // Prevent text selection

      const gridRect = gridRef.current.getBoundingClientRect();
      const cellWidth = gridRect.width / 12; // 12 column grid
      const cellHeight = gridRect.height / planRowsRef.current; // DYNAMIC row grid

      // Calculate initial mouse grid position
      const startGridX = Math.floor((e.clientX - gridRect.left) / cellWidth);
      const startGridY = Math.floor((e.clientY - gridRect.top) / cellHeight);

      const startLayout = { ...(zone.layout || {x:1,y:1,w:2,h:2,color:'#ccc', layerId: activeLayerId || undefined}) };
      
      const newInteractionState = {
          type,
          zoneId: zone.id,
          startGridX,
          startGridY,
          startLayout
      };
      
      setInteractionState(newInteractionState);
      interactionStateRef.current = newInteractionState;
      setSelectedZoneId(zone.id);
      
      // Agregar event listeners globales para capturar el movimiento del mouse incluso fuera del elemento
      const handleGlobalMouseMove = (e: MouseEvent) => {
        const currentState = interactionStateRef.current;
        if (currentState.type === 'idle' || !gridRef.current || !currentState.zoneId) return;

      const gridRect = gridRef.current.getBoundingClientRect();
      const cellWidth = gridRect.width / 12;
        const cellHeight = gridRect.height / planRowsRef.current;
      
      const currentGridX = Math.floor((e.clientX - gridRect.left) / cellWidth);
      const currentGridY = Math.floor((e.clientY - gridRect.top) / cellHeight);

        const deltaX = currentGridX - currentState.startGridX;
        const deltaY = currentGridY - currentState.startGridY;

        // Usar editForm.zones incluso cuando queda vacío, para no revivir zonas eliminadas.
        setEditForm(prev => {
          const zonesToUse = prev.zones ?? unit.zones;
          const zonesCopy = [...zonesToUse];
          const zoneIndex = zonesCopy.findIndex(z => z.id === currentState.zoneId);
          if (zoneIndex === -1) return prev;

      const zone = { ...zonesCopy[zoneIndex] };
          const baseLayout = currentState.startLayout;

          if (currentState.type === 'drag') {
          // Update X/Y
          let newX = baseLayout.x + deltaX;
          let newY = baseLayout.y + deltaY;
          
          // Boundaries (12 columns, gridRows rows)
          newX = Math.max(1, Math.min(newX, 13 - baseLayout.w));
              newY = Math.max(1, Math.min(newY, (planRowsRef.current + 1) - baseLayout.h));

          zone.layout = { ...baseLayout, x: newX, y: newY };

          } else if (currentState.type === 'resize') {
          // Update W/H
          let newW = baseLayout.w + deltaX;
          let newH = baseLayout.h + deltaY;

          // Min Size & Boundaries
          newW = Math.max(1, Math.min(newW, 13 - baseLayout.x));
          newH = Math.max(1, Math.min(newH, (planRowsRef.current + 1) - baseLayout.y));

          zone.layout = { ...baseLayout, w: newW, h: newH };
      }

      zonesCopy[zoneIndex] = zone;
          return {
            ...prev,
            zones: zonesCopy
          };
        });
      };

      const handleGlobalMouseUp = async () => {
        const currentState = interactionStateRef.current;
        
        // Remover listeners globales
        document.removeEventListener('mousemove', handleGlobalMouseMove);
        document.removeEventListener('mouseup', handleGlobalMouseUp);
        
        // Guardar cambios en BD
        if (currentState.type !== 'idle' && currentState.zoneId) {
          setEditForm(prev => {
            const zonesToUse = prev.zones ?? unit.zones;
            const updatedZone = zonesToUse.find(z => z.id === currentState.zoneId);
            if (updatedZone && updatedZone.layout) {
              // Guardar de forma asíncrona sin bloquear
              (async () => {
                try {
                  const { zonesService } = await import('../services/zonesService');
                  await zonesService.update(currentState.zoneId!, updatedZone);
                } catch (error) {
                  console.error('Error al guardar posición de zona:', error);
                }
              })();
            }
            return prev;
          });
        }
        
        // Resetear estado
        const resetState = { type: 'idle' as const, zoneId: null, startGridX: 0, startGridY: 0, startLayout: {x:0,y:0,w:0,h:0} };
        setInteractionState(resetState);
        interactionStateRef.current = resetState;
      };

      // Agregar listeners globales
      document.addEventListener('mousemove', handleGlobalMouseMove);
      document.addEventListener('mouseup', handleGlobalMouseUp);
  };

  // Esta función ya no se usa directamente, pero la mantenemos por compatibilidad
  const handleGridMouseMove = (e: React.MouseEvent) => {
      // El movimiento del mouse ahora se maneja con eventos globales en handleGridMouseDown
      // Esta función se mantiene para evitar errores, pero no hace nada
  };

  // Esta función ya no se usa directamente, pero la mantenemos por compatibilidad
  const handleGridMouseUp = () => {
      // El mouse up ahora se maneja con eventos globales en handleGridMouseDown
      // Esta función se mantiene para evitar errores, pero no hace nada
  };

  const updateSelectedZoneDetails = async (key: string, value: any) => {
      if (!selectedZoneId) return;
      if (!canManageZones) {
        setNotification({ type: 'error', message: 'No tienes permisos para gestionar zonas.' });
        setTimeout(() => setNotification(null), 3000);
        return;
      }

      try {
        const zonesToUse = editForm.zones ?? unit.zones;
        const zonesCopy = zonesToUse.map(z => z.id === selectedZoneId ? { ...z, [key]: value } : z);
        
      if (key === 'color') {
           // Color is nested in layout
             const target = zonesToUse.find(z => z.id === selectedZoneId);
           if (target) {
                 const targetIndex = zonesCopy.findIndex(z => z.id === selectedZoneId);
                 if (targetIndex !== -1) {
                     zonesCopy[targetIndex] = { ...target, layout: { ...target.layout!, color: value } };
                 }
             }
        }
        
        // Actualizar editForm
        setEditForm({
          ...editForm,
          zones: zonesCopy
        });
        
        // Si es un cambio que requiere persistencia inmediata (nombre, área), guardar en BD
        if (key === 'name' || key === 'area') {
          const updatedZone = zonesCopy.find(z => z.id === selectedZoneId);
          if (updatedZone) {
            try {
              const { zonesService } = await import('../services/zonesService');
              await zonesService.update(selectedZoneId, updatedZone);
              setNotification({ type: 'success', message: 'Cambios en plano guardados' });
              setTimeout(() => setNotification(null), 2000);
            } catch (error) {
              console.error('Error al guardar zona:', error);
              setNotification({ type: 'error', message: 'Error al guardar cambios en el plano' });
              setTimeout(() => setNotification(null), 3000);
            }
          }
        }
      } catch (error) {
        console.error('Error al actualizar zona:', error);
        setNotification({ type: 'error', message: 'Error al guardar cambios en el plano' });
        setTimeout(() => setNotification(null), 3000);
      }
  };


  // --- Personnel Actions ---
  const togglePersonnelSelection = (id: string) => {
    if (selectedPersonnelIds.includes(id)) {
      setSelectedPersonnelIds(selectedPersonnelIds.filter(pid => pid !== id));
    } else {
      setSelectedPersonnelIds([...selectedPersonnelIds, id]);
    }
  };

  const selectAllPersonnel = () => {
    // Usar filteredPersonnel si hay búsqueda activa, sino usar personnel
    const personnelToUse = personnelSearchQuery.trim() ? filteredPersonnel : personnel;
    if (selectedPersonnelIds.length === personnelToUse.length && personnelToUse.length > 0) {
      setSelectedPersonnelIds([]);
    } else {
      setSelectedPersonnelIds(personnelToUse.map(p => p.id));
    }
  };

  const handleMassAssignTraining = async () => {
    if (!onUpdate) return;
    
    setIsSavingWorker(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');
      
    const newTraining: Training = {
      id: `t-${Date.now()}`,
      topic: massTrainingForm.topic,
      date: massTrainingForm.date,
      status: massTrainingForm.status as any,
    };
      
      // Guardar capacitaciones en la base de datos para cada trabajador seleccionado
      const updatePromises = unit.resources
        .filter(res => res.type === ResourceType.PERSONNEL && selectedPersonnelIds.includes(res.id))
        .map(async (res, index) => {
          const trainingId = `t-${Date.now()}-${res.id}-${index}`;
          const updatedTrainings = [...(res.trainings || []), { ...newTraining, id: trainingId }];
          await resourcesService.update(res.id, { trainings: updatedTrainings });
          return { ...res, trainings: updatedTrainings };
        });
      
      await Promise.all(updatePromises);
      
      // Actualizar estado local después de guardar en BD (usar los mismos IDs que se guardaron)
      const updatedResources = await Promise.all(
        unit.resources.map(async (res) => {
      if (res.type === ResourceType.PERSONNEL && selectedPersonnelIds.includes(res.id)) {
            // Recargar el recurso desde BD para obtener los IDs correctos
            const updatedResource = await resourcesService.getById(res.id);
            return updatedResource || res;
      }
      return res;
        })
      );
      
    onUpdate({ ...unit, resources: updatedResources });
    setShowMassTrainingModal(false);
    setSelectedPersonnelIds([]);
    setMassTrainingForm({ topic: '', date: '', status: 'Programado' });
      setNotification({ type: 'success', message: 'Capacitaciones agregadas correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al guardar capacitaciones:', error);
      setNotification({ type: 'error', message: 'Error al guardar capacitaciones. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingWorker(false);
    }
  };

  const handleMassAssignAsset = async () => {
    if (!onUpdate) return;
    
    // Obtener trabajadores seleccionados
    const selectedWorkers = unit.resources.filter(
      r => r.type === ResourceType.PERSONNEL && selectedPersonnelIds.includes(r.id)
    );

    if (selectedWorkers.length === 0) {
      setNotification({ type: 'error', message: 'No hay trabajadores seleccionados' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    // Si se solicita generar constancia, generarla para cada trabajador ANTES de asignar
    if (generateConstancy) {
      try {
        console.log(`🔄 Iniciando generación de constancias para ${selectedWorkers.length} trabajador(es)`);
        const { constancyService } = await import('../services/constancyService');
        const { authService } = await import('../services/authService');
        
        const currentUser = await authService.getCurrentUser();
        console.log(`👤 Usuario actual:`, currentUser?.name || currentUser?.email || 'Sistema');
        
        // Generar constancias para cada trabajador y guardar códigos
        const constancyCodes: Record<string, string> = {};
        
        for (const worker of selectedWorkers) {
          console.log(`🔍 Procesando trabajador: ${worker.name} (ID: ${worker.id}, DNI: ${worker.dni || 'NO TIENE'})`);
          
          if (!worker.dni) {
            console.warn(`⚠️ Trabajador ${worker.name} no tiene DNI, saltando generación de constancia`);
            setNotification({ 
              type: 'error', 
              message: `El trabajador ${worker.name} no tiene DNI registrado. Se requiere DNI para generar constancia.` 
            });
            setTimeout(() => setNotification(null), 5000);
            continue;
          }

          try {
            const assetForConstancy: AssignedAsset = {
              id: `a-${Date.now()}-${worker.id}`,
        name: assetAssignmentForm.name,
        type: assetAssignmentForm.type as any,
              dateAssigned: assetAssignmentForm.dateAssigned || new Date().toISOString().split('T')[0],
        serialNumber: assetAssignmentForm.serialNumber,
        phoneNumber: assetAssignmentForm.phoneNumber || undefined
    };
    
            // Generar constancia (solo guardar en BD, no descargar PDF)
            console.log(`🔄 Generando constancia para trabajador ${worker.name} (DNI: ${worker.dni})`);
            const constancy = await constancyService.generateAssetConstancy(
              worker.id,
              worker.name,
              worker.dni,
              unit.id,
              unit.name,
              [assetForConstancy],
              currentUser?.name || currentUser?.email || 'Sistema'
            );

            console.log(`✅ Constancia generada: ${constancy.code} para trabajador ${worker.name}`);
            constancyCodes[worker.id] = constancy.code;
          } catch (error) {
            console.error(`❌ Error al generar constancia para ${worker.name}:`, error);
            setNotification({ 
              type: 'error', 
              message: `Error al generar constancia para ${worker.name}: ${error instanceof Error ? error.message : 'Error desconocido'}` 
            });
            setTimeout(() => setNotification(null), 5000);
            // Continuar con el siguiente trabajador
            continue;
          }
        }
        
        console.log(`📋 Códigos de constancia generados:`, constancyCodes);
        console.log(`📊 Total de códigos generados: ${Object.keys(constancyCodes).length} de ${selectedWorkers.length} trabajadores`);

        // Asignar activos con códigos de constancia
    const updatedResources = unit.resources.map(res => {
        if (res.type === ResourceType.PERSONNEL && selectedPersonnelIds.includes(res.id)) {
            const constancyCode = constancyCodes[res.id];
            if (!constancyCode) {
              console.warn(`⚠️ No se generó código de constancia para trabajador ${res.id}`);
            }
            
            const assetWithConstancy: AssignedAsset = {
              id: `a-${Date.now()}-${res.id}`,
              name: assetAssignmentForm.name,
              type: assetAssignmentForm.type as any,
              dateAssigned: assetAssignmentForm.dateAssigned || new Date().toISOString().split('T')[0],
              serialNumber: assetAssignmentForm.serialNumber,
              phoneNumber: assetAssignmentForm.phoneNumber || undefined,
              constancyCode: constancyCode || undefined,
              constancyGeneratedAt: constancyCode ? new Date().toISOString() : undefined,
              standardAssetId: assetAssignmentForm.standardAssetId || undefined
            };
            
            console.log(`💾 Guardando activo con constancia:`, {
              name: assetWithConstancy.name,
              worker: res.name,
              constancyCode: assetWithConstancy.constancyCode
            });
            
            return {
                ...res,
              assignedAssets: [...(res.assignedAssets || []), assetWithConstancy]
            };
        }
        return res;
    });

        // Guardar IDs antes de limpiarlos
        const workerIdsToUpdate = [...selectedPersonnelIds];
        
        // Cerrar modal ANTES de actualizar para evitar que se recargue y cierre
    setShowAssetAssignmentModal(false);
    setSelectedPersonnelIds([]);
    setAssetAssignmentForm({ name: '', type: 'EPP', dateAssigned: '', serialNumber: '', phoneNumber: '' });
        setGenerateConstancy(true);
        
        // Guardar activos explícitamente en la BD para cada trabajador
        const { resourcesService } = await import('../services/resourcesService');
        for (const res of updatedResources) {
          if (res.type === ResourceType.PERSONNEL && workerIdsToUpdate.includes(res.id)) {
            // Guardar activos explícitamente
            await resourcesService.update(res.id, { assignedAssets: res.assignedAssets });
          }
        }
        
        // Recargar recursos desde BD para sincronizar
        const syncedResources = await Promise.all(
          updatedResources.map(async (res) => {
            if (res.type === ResourceType.PERSONNEL && workerIdsToUpdate.includes(res.id)) {
              const synced = await resourcesService.getById(res.id);
              return synced || res;
            }
            return res;
          })
        );
        
        // Actualizar unidad con recursos sincronizados
        onUpdate({ ...unit, resources: syncedResources });
        
        setNotification({ 
          type: 'success', 
          message: `Activos asignados y constancias registradas para ${selectedWorkers.length} trabajador(es). Puedes descargar los PDFs desde cada registro.` 
        });
        setTimeout(() => setNotification(null), 5000);
      } catch (error) {
        console.error('Error al generar constancias:', error);
        setNotification({ 
          type: 'error', 
          message: 'Error al generar constancias. Los activos se asignaron pero las constancias no se generaron.' 
        });
        setTimeout(() => setNotification(null), 5000);
      }
    } else {
      // Si no se genera constancia, solo asignar activos
      const updatedResources = unit.resources.map(res => {
        if (res.type === ResourceType.PERSONNEL && selectedPersonnelIds.includes(res.id)) {
            const newAsset: AssignedAsset = {
              id: `a-${Date.now()}-${res.id}`,
              name: assetAssignmentForm.name,
              type: assetAssignmentForm.type as any,
              dateAssigned: assetAssignmentForm.dateAssigned || new Date().toISOString().split('T')[0],
              serialNumber: assetAssignmentForm.serialNumber,
              phoneNumber: assetAssignmentForm.phoneNumber || undefined,
              standardAssetId: assetAssignmentForm.standardAssetId || undefined
            };
          
          return {
            ...res,
            assignedAssets: [...(res.assignedAssets || []), newAsset]
          };
        }
        return res;
      });

      // Guardar IDs antes de limpiarlos
      const workerIdsToUpdate = [...selectedPersonnelIds];
      
      // Cerrar modal ANTES de actualizar
      setShowAssetAssignmentModal(false);
      setSelectedPersonnelIds([]);
      setAssetAssignmentForm({ name: '', type: 'EPP', dateAssigned: '', serialNumber: '', phoneNumber: '', standardAssetId: undefined });
      setGenerateConstancy(true);
      setUseStandardAsset(true);
      
      // Guardar activos explícitamente en la BD para cada trabajador
      const { resourcesService } = await import('../services/resourcesService');
      for (const res of updatedResources) {
        if (res.type === ResourceType.PERSONNEL && workerIdsToUpdate.includes(res.id)) {
          // Guardar activos explícitamente
          await resourcesService.update(res.id, { assignedAssets: res.assignedAssets });
        }
      }
      
      // Recargar recursos desde BD para sincronizar
      const syncedResources = await Promise.all(
        updatedResources.map(async (res) => {
          if (res.type === ResourceType.PERSONNEL && workerIdsToUpdate.includes(res.id)) {
            const synced = await resourcesService.getById(res.id);
            return synced || res;
          }
          return res;
        })
      );
      
      // Actualizar unidad con recursos sincronizados
      onUpdate({ ...unit, resources: syncedResources });
      
      setNotification({ 
        type: 'success', 
        message: `Activos asignados a ${selectedWorkers.length} trabajador(es)` 
      });
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleAddWorker = async () => {
    if (!onUpdate || !newWorkerForm.name) {
      setNotification({ type: 'error', message: 'Por favor, complete el nombre del trabajador' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    if (unit.multiEmployer && canManageMultiEmployer && !newWorkerForm.employerCompanyCode) {
      setNotification({ type: 'error', message: 'Seleccione la razón social del trabajador.' });
      setTimeout(() => setNotification(null), 4000);
      return;
    }
    if (newWorkerForm.shift && !findUnitShiftByName(unit.unitShifts, newWorkerForm.shift)) {
      setNotification({ type: 'error', message: 'Seleccione un turno de esta unidad.' });
      setTimeout(() => setNotification(null), 4000);
      return;
    }
    setIsSavingWorker(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');
      const dni = normalizeDocumentNumber(newWorkerForm.dni);
      if (dni) {
        const matches = await resourcesService.findPersonnelByDocument(dni);
        setDuplicateDniMatches(matches);
        if (matches.length > 0) {
          const proceed = confirm(
            `${formatPersonnelDocumentAlert(dni, matches)}\n\nSi continúas, se creará otra ficha con el mismo documento.\n\n¿Crear de todas formas?`
          );
          if (!proceed) return;
        }
      }
      const finalWorkerImage = await uploadWorkerImageIfNeeded(newWorkerForm.image);
      const newWorker = await resourcesService.create({
      name: newWorkerForm.name,
      type: ResourceType.PERSONNEL,
      quantity: 1,
      status: StaffStatus.ACTIVE,
        image: finalWorkerImage,
        assignedZones: newWorkerForm.zones,
      assignedShift: newWorkerForm.shift,
      compliancePercentage: 100,
        dni: dni || undefined,
        puesto: newWorkerForm.puesto || undefined,
        localidad: newWorkerForm.localidad?.trim() || undefined,
        phone: newWorkerForm.phone?.trim() || undefined,
        email: newWorkerForm.email?.trim() || undefined,
        birthDate: newWorkerForm.birthDate || undefined,
        isShared: newWorkerForm.isShared || false,
        startDate: newWorkerForm.startDate || undefined,
        endDate: newWorkerForm.endDate || undefined, // Solo para monitoreo, NO archiva automáticamente
        personnelStatus: 'activo', // Siempre activo al crear, el cese se hace manualmente
        archived: false, // No se archiva automáticamente
        monthlySalary: newWorkerForm.monthlySalary ? Number(newWorkerForm.monthlySalary) : undefined,
        workConditionAmount: newWorkerForm.workConditionAmount ? Number(newWorkerForm.workConditionAmount) : undefined,
        workDays: newWorkerForm.workDays?.length ? newWorkerForm.workDays : undefined,
        entryTime: newWorkerForm.entryTime?.trim() || undefined,
        exitTime: newWorkerForm.exitTime?.trim() || undefined,
        jornadaType: newWorkerForm.jornadaType?.trim() || undefined,
        laborRegime: newWorkerForm.laborRegime?.trim() || undefined,
        mobilityBonus:
          newWorkerForm.mobilityBonus !== undefined && Number.isFinite(newWorkerForm.mobilityBonus)
            ? Number(newWorkerForm.mobilityBonus)
            : undefined,
        familyAllowance:
          newWorkerForm.familyAllowance === true || newWorkerForm.familyAllowance === false
            ? newWorkerForm.familyAllowance
            : undefined,
        employerCompanyCode: newWorkerForm.employerCompanyCode,
      trainings: [],
      assignedAssets: []
      }, unit.id);
      
      // Actualizar solo los recursos localmente para mantener el tab activo
      const updatedResources = [...unit.resources, newWorker];
      const currentTab = activeTabRef.current; // Guardar el tab actual
      onUpdate({ ...unit, resources: updatedResources });
      
      // Asegurar que el tab se mantenga
      setTimeout(() => {
        if (activeTab !== currentTab) {
          setActiveTab(currentTab);
        }
      }, 100);
      
      // Cerrar modal y limpiar formulario
    setShowAddWorkerModal(false);
      setNewWorkerForm({ name: '', zones: [], shift: '', image: undefined, dni: '', puesto: '', localidad: '', phone: '', email: '', birthDate: '', startDate: '', endDate: '', isShared: false, monthlySalary: undefined, workConditionAmount: undefined, workDays: [], entryTime: '', exitTime: '', jornadaType: '', laborRegime: '', mobilityBonus: undefined, familyAllowance: undefined, employerCompanyCode: undefined });

      let enqueueWarning: string | null = null;
      try {
        const { hrOutboundIngresoService } = await import('../services/hrOutboundIngresoService');
        await hrOutboundIngresoService.enqueueFromDirectOpsflowCreate(
          newWorker,
          unit,
          currentUser?.name || currentUser?.email,
        );
      } catch (enqueueErr) {
        console.error('No se pudo encolar ingreso HR tras alta directa:', enqueueErr);
        enqueueWarning =
          enqueueErr instanceof Error ? enqueueErr.message : String(enqueueErr);
      }

      setNotification({
        type: enqueueWarning ? 'warning' : 'success',
        message: enqueueWarning
          ? `Trabajador agregado, pero no se encoló para Envío Opalosis: ${enqueueWarning}. Usa «Sincronizar cola» en Envío Opalosis.`
          : 'Trabajador agregado y encolado en Envío Opalosis (pendiente de envío).',
      });
      setTimeout(() => setNotification(null), enqueueWarning ? 8000 : 4000);
      
      // Recargar en segundo plano para sincronizar con BD (sin afectar la UI)
      setTimeout(async () => {
        try {
          const { unitsService } = await import('../services/unitsService');
          const refreshedUnit = await unitsService.getById(unit.id);
          if (refreshedUnit && onUpdate) {
            const savedTab = activeTabRef.current; // Guardar el tab antes de actualizar
            onUpdate({ ...refreshedUnit });
            // Restaurar el tab activo después de la actualización
            setTimeout(() => {
              if (activeTab !== savedTab) {
                setActiveTab(savedTab);
              }
            }, 50);
          }
        } catch (error) {
          console.error('Error al sincronizar unidad:', error);
        }
      }, 500);
    } catch (error) {
      console.error('Error al agregar trabajador:', error);
      const detail = error instanceof Error ? error.message : '';
      setNotification({
        type: 'error',
        message: /employer_company_code/i.test(detail)
          ? 'No se pudo guardar la razón social. Aplique database/migrations/add_multi_employer_unit.sql en la base de datos.'
          : 'Error al agregar el trabajador. Por favor, intente nuevamente.',
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingWorker(false);
    }
  };

  const handleSetWorkerEmployer = async (workerIds: string[], code: number | null) => {
    if (!canManageMultiEmployer || !unit.multiEmployer || !onUpdate || workerIds.length === 0) return;
    if (code !== null && !employerCompanyOption(code)) return;

    setAssigningEmployer(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');
      const { hrOutboundIngresoService } = await import('../services/hrOutboundIngresoService');
      for (const id of workerIds) {
        await resourcesService.update(id, { employerCompanyCode: code });
      }

      const queueWarnings: string[] = [];
      for (const id of workerIds) {
        try {
          await hrOutboundIngresoService.refreshPendingQueueFromResource(id);
        } catch (error) {
          queueWarnings.push(error instanceof Error ? error.message : String(error));
        }
      }

      onUpdate({
        ...unit,
        resources: unit.resources.map((resource) =>
          workerIds.includes(resource.id) ? { ...resource, employerCompanyCode: code } : resource
        ),
      });

      const label = code === null ? 'sin razón social' : employerCompanyLabel(code);
      setNotification({
        type: queueWarnings.length > 0 ? 'info' : 'success',
        message: queueWarnings.length > 0
          ? `Razón social actualizada (${label}). La cola de Opalosis no se pudo refrescar en todos los pendientes.`
          : workerIds.length === 1
            ? `Trabajador asignado a ${label}.`
            : `${workerIds.length} trabajadores asignados a ${label}.`,
      });
      setTimeout(() => setNotification(null), 5000);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo guardar la razón social.';
      setNotification({
        type: 'error',
        message: /employer_company_code/i.test(message)
          ? 'Falta aplicar database/migrations/add_multi_employer_unit.sql en la base de datos.'
          : message,
      });
      setTimeout(() => setNotification(null), 8000);
    } finally {
      setAssigningEmployer(false);
    }
  };

  const handleBulkImport = async (file: File) => {
    if (!onUpdate) return;
    
    setIsImporting(true);
    setImportResult(null);
    
    try {
      const { excelService } = await import('../services/excelService');
      const { resourcesService } = await import('../services/resourcesService');
      
      // Importar datos del Excel
      const { data: personnelData, result } = await excelService.importPersonnelFromExcel(file);
      
      setImportResult(result);
      
      if (personnelData.length === 0) {
        setNotification({ 
          type: 'error', 
          message: 'No se encontraron datos válidos en el archivo Excel' 
        });
        setTimeout(() => setNotification(null), 5000);
        return;
      }
      
      // Crear trabajadores
      const createdWorkers: Resource[] = [];
      const errors: Array<{ row: number; error: string }> = [];
      const duplicateWarnings: Array<{ row: number; warning: string; data: any }> = [];
      const documentIndex = await resourcesService.listPersonnelDocuments();
      const usedInFile = new Map<string, number>();
      
      for (let i = 0; i < personnelData.length; i++) {
        const row = personnelData[i];
        try {
          // Parsear zonas (separadas por coma o punto y coma)
          const zones = row.zonas 
            ? row.zonas.split(/[,;]/).map(z => z.trim()).filter(z => z !== '')
            : [];
          
          // El turno importado tiene que existir en el catálogo de esta unidad.
          let shift = row.turno?.trim() || '';
          if (shift) {
            const matched = matchAssignedShiftToUnit(shift, unit.unitShifts);
            if (!matched) {
              errors.push({ row: i + 2, error: `El turno "${shift}" no existe en esta unidad.` });
              continue;
            }
            shift = matched.name;
          }
          
          const dni = normalizeDocumentNumber(row.dni);
          const rowNumber = i + 2;
          if (dni) {
            const alreadyInFile = usedInFile.get(dni);
            const existing = documentIndex.filter((match) => documentNumbersMatch(match.dni, dni));
            if (existing.length > 0 || alreadyInFile) {
              const detail = existing.length > 0
                ? formatPersonnelDocumentAlert(dni, existing).replace(/\n/g, ' ')
                : `el DNI ${dni} ya aparece en la fila ${alreadyInFile} de este archivo`;
              duplicateWarnings.push({
                row: rowNumber,
                warning: `No se creó: ${detail}.`,
                data: row,
              });
              continue;
            }
            usedInFile.set(dni, rowNumber);
          }

          const newWorker = await resourcesService.create({
            name: row.nombre.trim(),
            type: ResourceType.PERSONNEL,
            quantity: 1,
            status: StaffStatus.ACTIVE,
            assignedZones: zones,
            assignedShift: shift || undefined,
            compliancePercentage: 100,
            dni: dni || undefined,
            puesto: row.puesto?.trim() || undefined,
            localidad: row.localidad?.trim() || undefined,
            phone: row.telefono?.trim() || undefined,
            email: row.email?.trim() || undefined,
            isShared: row.compartido === true || row.compartido === 'true' || row.compartido === 'Sí' || row.compartido === 'Sí' || false,
            startDate: row.fechaInicio || undefined,
            endDate: row.fechaFin || undefined, // Solo para monitoreo, NO archiva automáticamente
            personnelStatus: 'activo', // Siempre activo al crear, el cese se hace manualmente
            archived: false, // No se archiva automáticamente
            trainings: [],
            assignedAssets: []
          }, unit.id);
          
          createdWorkers.push(newWorker);
        } catch (error: any) {
          errors.push({
            row: i + 2, // +2 porque la primera fila es encabezados y empezamos desde 0
            error: error.message || 'Error al crear trabajador'
          });
        }
      }

      let enqueuedCount = 0;
      if (createdWorkers.length > 0) {
        const { hrOutboundIngresoService } = await import('../services/hrOutboundIngresoService');
        for (const worker of createdWorkers) {
          try {
            await hrOutboundIngresoService.enqueueFromDirectOpsflowCreate(
              worker,
              unit,
              currentUser?.name || currentUser?.email,
            );
            enqueuedCount += 1;
          } catch (enqueueErr) {
            errors.push({
              row: 0,
              error: `${worker.name}: creado, pero no se encoló para Opalosis (${
                enqueueErr instanceof Error ? enqueueErr.message : String(enqueueErr)
              })`,
            });
          }
        }
      }
      
      // Actualizar unidad con los nuevos trabajadores
      const updatedResources = [...unit.resources, ...createdWorkers];
      onUpdate({ ...unit, resources: updatedResources });
      
      // Mostrar resultado
      if (createdWorkers.length > 0 || duplicateWarnings.length > 0) {
        setNotification({ 
          type: duplicateWarnings.length > 0 || enqueuedCount < createdWorkers.length ? 'warning' : 'success', 
          message: `Se importaron ${createdWorkers.length} trabajador(es). ${enqueuedCount} encolado(s) para Envío Opalosis.${duplicateWarnings.length > 0 ? ` ${duplicateWarnings.length} no se crearon por DNI duplicado.` : ''}${errors.length > 0 ? ` ${errors.length} aviso(s).` : ''}` 
        });
        setTimeout(() => setNotification(null), 8000);
      }
      
      if (errors.length > 0 || duplicateWarnings.length > 0) {
        setImportResult({
          ...result,
          successful: createdWorkers.length,
          failed: result.failed + errors.length,
          errors: [...result.errors, ...errors.map((error) => ({ ...error, data: null }))],
          warnings: [...result.warnings, ...duplicateWarnings],
        });
      }
    } catch (error: any) {
      console.error('Error al importar trabajadores:', error);
      setNotification({ 
        type: 'error', 
        message: `Error al importar: ${error.message || 'Error desconocido'}` 
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsImporting(false);
    }
  };

  // NEW: Helper to add single Training/Asset directly from expanded view
  const handleAddSingleTraining = (resourceId: string) => {
      setSelectedPersonnelIds([resourceId]);
      setShowMassTrainingModal(true);
  };

  const handleAddSingleAsset = (resourceId: string) => {
      setSelectedPersonnelIds([resourceId]);
      setShowAssetAssignmentModal(true);
  };
  
  const handleDownloadTrainingCertificate = async (code: string) => {
      try {
          const { trainingService } = await import('../services/trainingService');
          const { downloadTrainingCertificatePdf } = await import('../utils/generateTrainingCertificatePdf');
          const certificate = await trainingService.getByCode(code);
          if (!certificate) {
              setNotification({ type: 'error', message: 'No se encontró el certificado.' });
              setTimeout(() => setNotification(null), 3000);
              return;
          }
          await downloadTrainingCertificatePdf(certificate);
      } catch (error) {
          console.error('Error al descargar certificado:', error);
          setNotification({ type: 'error', message: 'No se pudo generar el PDF de la capacitación.' });
          setTimeout(() => setNotification(null), 4000);
      }
  };

  const handleDeleteTraining = async (resourceId: string, trainingId: string) => {
      if(!onUpdate) return;
      
      try {
          const { resourcesService } = await import('../services/resourcesService');
          const resource = unit.resources.find(r => r.id === resourceId);
          if (!resource) return;
          const removed = resource.trainings?.find(t => t.id === trainingId);
          
          const updatedTrainings = resource.trainings?.filter(t => t.id !== trainingId) || [];
          await resourcesService.update(resourceId, { trainings: updatedTrainings });
          if (isIssuedTrainingCode(removed?.certificateUrl)) {
              const { trainingService } = await import('../services/trainingService');
              await trainingService.deleteByCode(removed!.certificateUrl!);
          }
          
          // Actualizar estado local después de guardar en BD
      const updatedResources = unit.resources.map(r => {
          if (r.id === resourceId) {
                  return { ...r, trainings: updatedTrainings };
          }
          return r;
      });
      onUpdate({ ...unit, resources: updatedResources });
      } catch (error) {
          console.error('Error al eliminar capacitación:', error);
          setNotification({ type: 'error', message: 'Error al eliminar capacitación. Por favor, intente nuevamente.' });
          setTimeout(() => setNotification(null), 5000);
      }
  };

  const handleDeleteAsset = async (resourceId: string, assetId: string) => {
      if(!onUpdate) return;
      
      try {
        const { resourcesService } = await import('../services/resourcesService');
        const resource = unit.resources.find(r => r.id === resourceId);
        
        if (!resource) {
          setNotification({ type: 'error', message: 'Recurso no encontrado' });
          setTimeout(() => setNotification(null), 3000);
          return;
        }
        
        // Filtrar el activo a eliminar del array
        const updatedAssets = (resource.assignedAssets || []).filter(a => a.id !== assetId);
        
        // Eliminar directamente de la BD actualizando solo los activos
        await resourcesService.update(resourceId, { assignedAssets: updatedAssets });
        
        // Recargar el recurso desde la BD para sincronizar
        const updatedResource = await resourcesService.getById(resourceId);
        
        if (!updatedResource) {
          throw new Error('No se pudo recargar el recurso actualizado');
        }
        
        // Actualizar solo el recurso específico en el estado local
        const updatedResources = unit.resources.map(r => 
          r.id === resourceId ? updatedResource : r
        );
        
        // Actualizar unidad solo con el recurso modificado (sin disparar actualización completa)
        onUpdate({ ...unit, resources: updatedResources });
        
        setNotification({ type: 'success', message: 'Activo eliminado correctamente' });
        setTimeout(() => setNotification(null), 3000);
      } catch (error) {
        console.error('Error al eliminar activo:', error);
        setNotification({ type: 'error', message: 'Error al eliminar activo. Por favor, intente nuevamente.' });
        setTimeout(() => setNotification(null), 5000);
      }
  };

  const handleSaveEditedAssignedAsset = async () => {
    if (!onUpdate || !selectedWorkerForAssetEdit || !editAssignedAssetForm.id) return;

    try {
      setIsUpdatingResource(true);
      const { resourcesService } = await import('../services/resourcesService');
      const worker = unit.resources.find(r => r.id === selectedWorkerForAssetEdit.id);
      if (!worker) throw new Error('Trabajador no encontrado');

      const updatedAssets = (worker.assignedAssets || []).map(a => {
        if (a.id !== editAssignedAssetForm.id) return a;
        return {
          ...a,
          name: editAssignedAssetForm.name,
          type: editAssignedAssetForm.type,
          dateAssigned: editAssignedAssetForm.dateAssigned || new Date().toISOString().split('T')[0],
          serialNumber: editAssignedAssetForm.serialNumber || undefined,
          phoneNumber: editAssignedAssetForm.phoneNumber || undefined,
          notes: editAssignedAssetForm.notes || undefined
        };
      });

      await resourcesService.update(worker.id, { assignedAssets: updatedAssets });
      const refreshedWorker = await resourcesService.getById(worker.id);
      if (!refreshedWorker) throw new Error('No se pudo recargar trabajador actualizado');

      const updatedResources = unit.resources.map(r => r.id === worker.id ? refreshedWorker : r);
      onUpdate({ ...unit, resources: updatedResources });

      setNotification({ type: 'success', message: 'Activo actualizado correctamente' });
      setTimeout(() => setNotification(null), 3000);
      setShowEditAssignedAssetModal(false);
      setSelectedWorkerForAssetEdit(null);
    } catch (error) {
      console.error('Error al actualizar activo asignado:', error);
      setNotification({ type: 'error', message: 'Error al actualizar activo. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsUpdatingResource(false);
    }
  };

  // Función para generar y descargar PDF de constancia a demanda
  const handleDownloadConstancyPDF = async (worker: Resource, asset: AssignedAsset) => {
    if (!asset.constancyCode) {
      setNotification({ 
        type: 'error', 
        message: 'Este activo no tiene constancia registrada. Asigna el activo nuevamente con la opción de generar constancia.' 
      });
      setTimeout(() => setNotification(null), 5000);
      return;
    }

    if (!worker.dni) {
      setNotification({ 
        type: 'error', 
        message: 'El trabajador no tiene DNI registrado. No se puede generar la constancia.' 
      });
      setTimeout(() => setNotification(null), 5000);
      return;
    }

    try {
      const { constancyService } = await import('../services/constancyService');
      const { pdfConstancyService } = await import('../services/pdfConstancyService');

      // Obtener la constancia desde la BD
      const constancy = await constancyService.getByCode(asset.constancyCode);
      
      if (!constancy) {
        setNotification({ 
          type: 'error', 
          message: 'No se encontró la constancia en la base de datos.' 
        });
        setTimeout(() => setNotification(null), 5000);
        return;
      }

      const assetDeliveryDate = (asset.dateAssigned || (asset as { date_assigned?: string }).date_assigned || '').slice(0, 10);
      const itemsWithDates = (constancy.items || []).map(item => ({
        ...item,
        dateAssigned: item.dateAssigned || assetDeliveryDate || undefined,
      }));

      // Generar y descargar PDF
      pdfConstancyService.downloadPDF({
        code: constancy.code,
        workerName: worker.name,
        workerDni: worker.dni,
        unitName: unit.name,
        date: assetDeliveryDate || constancy.date,
        items: itemsWithDates,
        constancyType: 'ASSET',
      }, `constancia-${constancy.code}-${worker.name.replace(/\s+/g, '-')}.pdf`);

      setNotification({ 
        type: 'success', 
        message: 'PDF de constancia descargado correctamente' 
      });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al generar PDF de constancia:', error);
      setNotification({ 
        type: 'error', 
        message: 'Error al generar el PDF. Por favor, intente nuevamente.' 
      });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const handleEmitGeneralAssetConstancy = async (worker: Resource) => {
    const assets = worker.assignedAssets || [];
    if (assets.length === 0) {
      setNotification({
        type: 'error',
        message: 'El trabajador no tiene EPP ni activos asignados para emitir un cargo general.',
      });
      setTimeout(() => setNotification(null), 5000);
      return;
    }

    if (!worker.dni) {
      setNotification({
        type: 'error',
        message: 'El trabajador no tiene DNI registrado. No se puede emitir el cargo general.',
      });
      setTimeout(() => setNotification(null), 5000);
      return;
    }

    if (generatingGeneralConstancyWorkerId) return;

    try {
      setGeneratingGeneralConstancyWorkerId(worker.id);
      const { constancyService } = await import('../services/constancyService');
      const { pdfConstancyService } = await import('../services/pdfConstancyService');
      const { authService } = await import('../services/authService');
      const currentUser = await authService.getCurrentUser();

      const constancy = await constancyService.generateAssetConstancy(
        worker.id,
        worker.name,
        worker.dni,
        unit.id,
        unit.name,
        assets,
        currentUser?.name || currentUser?.email || 'Sistema'
      );

      pdfConstancyService.downloadPDF(
        {
          code: constancy.code,
          workerName: worker.name,
          workerDni: worker.dni,
          unitName: unit.name,
          date: constancy.date,
          items: constancy.items,
          constancyType: 'ASSET',
        },
        `constancia-general-${constancy.code}-${worker.name.replace(/\s+/g, '-')}.pdf`
      );

      setNotification({
        type: 'success',
        message: `Cargo general emitido (${constancy.code}) con ${assets.length} ítem(s).`,
      });
      setTimeout(() => setNotification(null), 4000);
    } catch (error) {
      console.error('Error al emitir cargo general de dotación:', error);
      setNotification({
        type: 'error',
        message: error instanceof Error
          ? `Error al emitir el cargo general: ${error.message}`
          : 'Error al emitir el cargo general. Por favor, intente nuevamente.',
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setGeneratingGeneralConstancyWorkerId(null);
    }
  };


  const togglePersonnelExpand = async (id: string) => {
    const newExpandedId = expandedPersonnel === id ? null : id;
    setExpandedPersonnel(newExpandedId);
    
    // Cargar historial de contratos cuando se expande
    if (newExpandedId && contractHistory[newExpandedId] === undefined) {
      try {
        const { contractService } = await import('../services/contractService');
        const history = await contractService.getContractHistory(newExpandedId);
        setContractHistory(prev => ({
          ...prev,
          [newExpandedId]: history
        }));
      } catch (error) {
        console.error('Error al cargar historial de contratos:', error);
      }
    }
    
    // Cargar incrementos salariales cuando se expande
    if (newExpandedId && !salaryIncrements[newExpandedId]) {
      try {
        const { salaryIncrementsService } = await import('../services/salaryIncrementsService');
        const increments = await salaryIncrementsService.getByResourceId(newExpandedId);
        setSalaryIncrements(prev => ({ ...prev, [newExpandedId]: increments }));
      } catch (error) {
        console.error('Error al cargar incrementos salariales:', error);
      }
    }
  };

  const emptyRenewContractForm = { startDate: '', endDate: '', notes: '', monthlySalary: undefined as number | undefined, workConditionAmount: undefined as number | undefined };

  const closeRenewContractModal = () => {
    setShowRenewContractModal(false);
    setSelectedWorkerForRenewal(null);
    setEditingContract(null);
    setRenewContractForm(emptyRenewContractForm);
  };

  const openEditContractModal = (worker: Resource, contract: ContractHistory) => {
    setSelectedWorkerForRenewal(worker);
    setEditingContract(contract);
    setRenewContractForm({
      startDate: String(contract.startDate || '').slice(0, 10),
      endDate: String(contract.endDate || '').slice(0, 10),
      notes: contract.notes || '',
      monthlySalary: contract.monthlySalary,
      workConditionAmount: contract.workConditionAmount,
    });
    setShowRenewContractModal(true);
  };

  const handleSaveContractForm = async () => {
    if (!selectedWorkerForRenewal || !onUpdate || !renewContractForm.startDate || !renewContractForm.endDate) return;

    if (renewContractForm.endDate < renewContractForm.startDate) {
      setNotification({ type: 'error', message: 'La fecha de fin debe ser posterior a la fecha de inicio' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setIsRenewingContract(true);
    try {
      const { contractService } = await import('../services/contractService');
      const { resourcesService } = await import('../services/resourcesService');
      const workerId = selectedWorkerForRenewal.id;

      if (editingContract) {
        await contractService.updateContract(editingContract.id, {
          startDate: renewContractForm.startDate,
          endDate: renewContractForm.endDate,
          notes: renewContractForm.notes || undefined,
          monthlySalary: renewContractForm.monthlySalary ?? null,
          workConditionAmount: renewContractForm.workConditionAmount ?? null,
        });

        const historyBefore = contractHistory[workerId] || [];
        const firstContract = [...historyBefore].sort((a, b) => a.contractNumber - b.contractNumber)[0];
        const isFirstContract = !!firstContract && firstContract.id === editingContract.id;
        const isActiveContract = editingContract.status === 'activo';
        const resourcePatch: Partial<Resource> = { type: ResourceType.PERSONNEL };
        if (isFirstContract) resourcePatch.startDate = renewContractForm.startDate;
        if (isActiveContract) {
          resourcePatch.endDate = renewContractForm.endDate;
          const salaryChanged = (renewContractForm.monthlySalary ?? null) !== (editingContract.monthlySalary ?? null);
          const conditionChanged = (renewContractForm.workConditionAmount ?? null) !== (editingContract.workConditionAmount ?? null);
          if (salaryChanged) {
            resourcePatch.monthlySalary = renewContractForm.monthlySalary ?? (null as unknown as number);
          }
          if (conditionChanged) {
            resourcePatch.workConditionAmount = renewContractForm.workConditionAmount ?? (null as unknown as number);
          }
        }
        if (isFirstContract || isActiveContract) {
          await resourcesService.update(workerId, resourcePatch);
        }
      } else {
        await contractService.createContract(
          workerId,
          renewContractForm.startDate,
          renewContractForm.endDate,
          renewContractForm.notes || undefined,
          {
            isRenewal: true,
            monthlySalary: renewContractForm.monthlySalary,
            workConditionAmount: renewContractForm.workConditionAmount
          }
        );

        // Solo actualizar fin del último contrato en el recurso; el inicio de la relación laboral
        // permanece como el primer contrato (no se sobrescribe en renovaciones).
        await resourcesService.update(workerId, {
          endDate: renewContractForm.endDate,
          monthlySalary: renewContractForm.monthlySalary,
          workConditionAmount: renewContractForm.workConditionAmount,
          personnelStatus: 'activo',
          archived: false,
          terminationReason: null,
          terminationDetail: null,
        });
      }

      const history = await contractService.getContractHistory(workerId);
      setContractHistory(prev => ({
        ...prev,
        [workerId]: history
      }));

      const { unitsService } = await import('../services/unitsService');
      const refreshedUnit = await unitsService.getById(unit.id);
      if (refreshedUnit) {
        onUpdate(refreshedUnit);
      }

      setNotification({
        type: 'success',
        message: editingContract ? 'Contrato actualizado correctamente' : 'Contrato renovado correctamente',
      });
      setTimeout(() => setNotification(null), 3000);
      closeRenewContractModal();
    } catch (error) {
      console.error(editingContract ? 'Error al editar contrato:' : 'Error al renovar contrato:', error);
      setNotification({
        type: 'error',
        message: editingContract
          ? 'Error al guardar los cambios del contrato. Por favor, intente nuevamente.'
          : 'Error al renovar el contrato. Por favor, intente nuevamente.',
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsRenewingContract(false);
    }
  };
  
  const toggleEquipmentExpand = (id: string) => {
    setExpandedEquipment(expandedEquipment === id ? null : id);
  };

  // Funciones para gestionar incrementos salariales
  const persistWorkerResourceInUnit = async (workerId: string, monthlySalary: number) => {
    const { resourcesService } = await import('../services/resourcesService');
    const updatedResource = await resourcesService.update(workerId, {
      type: ResourceType.PERSONNEL,
      monthlySalary,
    });

    const updatedUnit = {
      ...unit,
      resources: unit.resources.map((r) => (r.id === workerId ? updatedResource : r)),
    };

    if (replaceUnitInState) {
      replaceUnitInState(updatedUnit);
    } else if (onUpdate) {
      await onUpdate(updatedUnit);
    }

    return updatedResource;
  };

  const reloadSalaryIncrements = async (workerId: string) => {
    const { salaryIncrementsService } = await import('../services/salaryIncrementsService');
    const increments = await salaryIncrementsService.getByResourceId(workerId);
    setSalaryIncrements((prev) => ({ ...prev, [workerId]: increments }));
    return increments;
  };

  const handleOpenSalaryIncrementModal = async (worker: Resource) => {
    setEditingSalaryIncrement(null);
    setSelectedWorkerForIncrement(worker);
    setNewIncrementForm({
      previousSalary: worker.monthlySalary || 0,
      newSalary: worker.monthlySalary || 0,
      incrementDate: new Date().toISOString().split('T')[0],
      effectiveDate: new Date().toISOString().split('T')[0],
      notes: ''
    });
    setShowSalaryIncrementModal(true);
    
    if (!salaryIncrements[worker.id]) {
      try {
        await reloadSalaryIncrements(worker.id);
      } catch (error) {
        console.error('Error al cargar incrementos salariales:', error);
      }
    }
  };

  const handleOpenEditSalaryIncrement = (worker: Resource, increment: SalaryIncrement) => {
    setSelectedWorkerForIncrement(worker);
    setEditingSalaryIncrement(increment);
    setNewIncrementForm({
      previousSalary: increment.previousSalary,
      newSalary: increment.newSalary,
      incrementDate: increment.incrementDate,
      effectiveDate: increment.effectiveDate,
      notes: increment.notes || '',
    });
    setShowSalaryIncrementModal(true);
  };

  const handleSaveSalaryIncrement = async () => {
    if (!selectedWorkerForIncrement) return;
    
    if (!editingSalaryIncrement && newIncrementForm.newSalary <= newIncrementForm.previousSalary) {
      setNotification({ type: 'error', message: 'El nuevo salario debe ser mayor al salario anterior' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    if (newIncrementForm.newSalary <= 0) {
      setNotification({ type: 'error', message: 'El nuevo salario debe ser mayor a cero' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    
    setIsSavingIncrement(true);
    try {
      const { salaryIncrementsService } = await import('../services/salaryIncrementsService');
      const workerId = selectedWorkerForIncrement.id;

      if (editingSalaryIncrement) {
        await salaryIncrementsService.update(editingSalaryIncrement.id, {
          previousSalary: newIncrementForm.previousSalary,
          newSalary: newIncrementForm.newSalary,
          incrementDate: newIncrementForm.incrementDate,
          effectiveDate: newIncrementForm.effectiveDate,
          notes: newIncrementForm.notes || undefined,
        });
      } else {
        await salaryIncrementsService.create({
          resourceId: workerId,
          previousSalary: newIncrementForm.previousSalary,
          newSalary: newIncrementForm.newSalary,
          incrementDate: newIncrementForm.incrementDate,
          effectiveDate: newIncrementForm.effectiveDate,
          notes: newIncrementForm.notes || undefined,
        });
      }

      const syncedSalary = await salaryIncrementsService.syncWorkerSalaryFromIncrements(workerId);
      if (syncedSalary !== null) {
        await persistWorkerResourceInUnit(workerId, syncedSalary);
      }

      await reloadSalaryIncrements(workerId);
      
      setShowSalaryIncrementModal(false);
      setEditingSalaryIncrement(null);
      setNotification({
        type: 'success',
        message: editingSalaryIncrement ? 'Incremento actualizado correctamente' : 'Incremento salarial registrado correctamente',
      });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al guardar incremento salarial:', error);
      setNotification({ type: 'error', message: 'Error al guardar el incremento salarial' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingIncrement(false);
    }
  };

  const handleDeleteSalaryIncrement = async (worker: Resource, increment: SalaryIncrement) => {
    if (!window.confirm(`¿Eliminar el incremento del ${increment.effectiveDate} (S/ ${increment.previousSalary.toFixed(2)} → S/ ${increment.newSalary.toFixed(2)})?`)) {
      return;
    }

    setIsSavingIncrement(true);
    try {
      const { salaryIncrementsService } = await import('../services/salaryIncrementsService');
      await salaryIncrementsService.delete(increment.id);

      const syncedSalary = await salaryIncrementsService.syncWorkerSalaryFromIncrements(worker.id);
      if (syncedSalary !== null) {
        await persistWorkerResourceInUnit(worker.id, syncedSalary);
      } else if (worker.monthlySalary !== undefined) {
        await persistWorkerResourceInUnit(worker.id, worker.monthlySalary);
      }

      await reloadSalaryIncrements(worker.id);
      setNotification({ type: 'success', message: 'Incremento eliminado' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al eliminar incremento salarial:', error);
      setNotification({ type: 'error', message: 'Error al eliminar el incremento salarial' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingIncrement(false);
    }
  };

  // --- ROSTERING LOGIC ---
  const changeRosterDate = (days: number) => {
      const newDate = new Date(rosterStartDate);
      newDate.setDate(newDate.getDate() + days);
      setRosterStartDate(getMonday(newDate));
  };

  const markRosterShiftDirty = (resourceId: string, date: string) => {
    setDirtyRosterShifts((prev) => {
      const next = new Set(prev);
      next.add(`${resourceId}|${date}`);
      return next;
    });
    setRosterHasUnsavedChanges(true);
  };

  const applyRosterShiftToWorker = (resourceId: string, date: string, nextShift: DailyShift) => {
    setLocalResources((prevResources) =>
      prevResources.map((r) => {
        if (r.id !== resourceId) return r;
        const schedule = r.workSchedule ? [...r.workSchedule] : [];
        const existingIdx = schedule.findIndex((s) => s.date === date);
        if (existingIdx >= 0) schedule[existingIdx] = nextShift;
        else schedule.push(nextShift);
        return { ...r, workSchedule: schedule };
      })
    );
    markRosterShiftDirty(resourceId, date);
  };

  const isProgrammedVacationDate = (resourceId: string, date: string) => {
      return (vacationDatesByResourceRef.current?.get(resourceId) || []).includes(date);
  };

  const handleRosterShiftChange = (resourceId: string, date: string, currentType: ShiftType) => {
     if (!canEditPersonnel) return;

     setRosterSelectedDate(date);

     const resource = localResources.find(r => r.id === resourceId);
     const existingShift = resource?.workSchedule?.find(s => s.date === date);
     const actualCurrentType: ShiftType = (existingShift?.type as ShiftType) || currentType;

     if (actualCurrentType === 'Vacation' && isProgrammedVacationDate(resourceId, date)) {
       setRosterShiftPicker({
         resourceId,
         workerName: resource?.name || '',
         date,
         currentType: 'Vacation',
         currentHasCoverage: isVacationWithCoverage(existingShift),
       });
       return;
     }

     let nextType: ShiftType = 'Day';
     if (actualCurrentType === 'Vacation') nextType = 'Day';
     else if (actualCurrentType === 'Day') nextType = 'Afternoon';
     else if (actualCurrentType === 'Afternoon') nextType = 'Night';
     else if (actualCurrentType === 'Night') nextType = 'OFF';
     else if (actualCurrentType === 'OFF') nextType = 'Day';
     else nextType = 'Day';

     applyRosterShiftToWorker(resourceId, date, buildShiftForType(date, nextType, resource, existingShift, unit.unitShifts));
  };

  const applyRosterVacationCoverage = (withCoverage: boolean) => {
    if (!rosterShiftPicker) return;
    const worker = localResources.find((r) => r.id === rosterShiftPicker.resourceId);
    const existingShift = worker?.workSchedule?.find((s) => s.date === rosterShiftPicker.date);
    applyRosterShiftToWorker(
      rosterShiftPicker.resourceId,
      rosterShiftPicker.date,
      buildVacationShift(rosterShiftPicker.date, withCoverage, worker, existingShift, unit.unitShifts)
    );
    setRosterShiftPicker(null);
  };

  const openRosterTimeEditor = (worker: Resource, date: string, type: ShiftType) => {
    if (!canEditPersonnel) return;
    const shift = worker.workSchedule?.find((s) => s.date === date);
    const canEditTimes = isRosterWorkShift(type) || isVacationWithCoverage(shift);
    if (!canEditTimes) return;
    setRosterSelectedDate(date);
    const window = resolveShiftWindow(shift || { date, type, hours: 8 }, worker, unit.unitShifts);
    const fallback = defaultWindowForShift(isRosterWorkShift(type) ? type : 'Day', 8, worker, unit.unitShifts);
    setRosterTimeEditor({
      resourceId: worker.id,
      workerName: worker.name,
      date,
      type,
      startTime: window?.startTime || fallback.startTime || '06:00',
      endTime: window?.endTime || fallback.endTime || '14:00',
    });
  };

  const applyRosterTimePreset = (hours: 8 | 12) => {
    setRosterTimeEditor((current) => {
      if (!current) return current;
      if (isRosterWorkShift(current.type)) {
        const preset = defaultWindowForShift(current.type, hours, undefined, unit.unitShifts);
        if (preset.startTime && preset.endTime) {
          return { ...current, startTime: preset.startTime, endTime: preset.endTime };
        }
      }
      const startTime = current.startTime || '06:00';
      return { ...current, endTime: addHoursToTime(startTime, hours) };
    });
  };

  const handleSaveRosterTimes = () => {
    if (!rosterTimeEditor) return;
    const startTime = normalizeShiftTime(rosterTimeEditor.startTime);
    const endTime = normalizeShiftTime(rosterTimeEditor.endTime);
    if (!startTime || !endTime) {
      setNotification({ type: 'error', message: 'Ingresa una hora de entrada y salida válidas.' });
      setTimeout(() => setNotification(null), 4000);
      return;
    }
    const hours = durationHours(startTime, endTime) || 8;
    const { resourceId, date, type } = rosterTimeEditor;
    const nextShift: DailyShift = {
      date,
      type,
      hours,
      startTime,
      endTime,
      ...(type === 'Vacation' ? { hasCoverage: true } : {}),
    };
    applyRosterShiftToWorker(resourceId, date, nextShift);
    setRosterTimeEditor(null);
  };

  const shiftCoverageDay = (offset: number) => {
    const [y, m, d] = rosterSelectedDate.split('-').map(Number);
    const next = new Date(y, m - 1, d + offset);
    setRosterSelectedDate(toLocalDateStr(next));
    const monday = getMonday(next);
    const visibleMonday = toLocalDateStr(rosterStartDate);
    const nextMonday = toLocalDateStr(monday);
    if (nextMonday !== visibleMonday) {
      setRosterStartDate(monday);
    }
  };

  // Función para guardar toda la planificación de rostering
  const handleSaveRoster = async () => {
     if (isSavingRoster) return;

     setIsSavingRoster(true);
     try {
         const { resourcesService } = await import('../services/resourcesService');
         const resourcesSnapshot = localResourcesRef.current;
         const dirtyKeys = dirtyRosterShiftsRef.current;
         const dirtyResourceIds = Array.from(
             new Set(
                 Array.from(dirtyKeys)
                     .map((key) => {
                       const value = String(key);
                       return value.slice(0, value.indexOf('|'));
                     })
                     .filter(Boolean)
             )
         );

         const changedShiftsByResource = new Map<string, { resource: Resource; shifts: DailyShift[] }>();

         dirtyKeys.forEach(key => {
             const separator = key.indexOf('|');
             if (separator < 0) return;
             const resourceId = key.slice(0, separator);
             const date = key.slice(separator + 1);
             const resource = resourcesSnapshot.find(r => r.id === resourceId);
             const shift = resource?.workSchedule?.find(s => s.date === date);

             if (!resource || !shift) return;

             const current = changedShiftsByResource.get(resourceId) || { resource, shifts: [] };
             current.shifts.push(shift);
             changedShiftsByResource.set(resourceId, current);
         });

         if (changedShiftsByResource.size === 0) {
             setRosterHasUnsavedChanges(false);
             setDirtyRosterShifts(new Set());
             rosterHasUnsavedChangesRef.current = false;
             dirtyRosterShiftsRef.current = new Set();
             setIsSavingRoster(false);
             return;
         }

         // Solo una papeleta emitida bloquea el día. Un Vac sin papeleta sí se puede corregir.
         try {
             for (const [resourceId, entry] of changedShiftsByResource) {
                 const papeletaDates = new Set(vacationDatesByResourceRef.current?.get(resourceId) || []);
                 entry.shifts = entry.shifts.filter((shift) => {
                     if (!papeletaDates.has(shift.date)) return true;
                     return shift.type === 'Vacation';
                 });
                 if (entry.shifts.length === 0) changedShiftsByResource.delete(resourceId);
             }
         } catch (protectError) {
             console.warn('No se pudo proteger turnos de vacaciones al guardar el roster:', protectError);
         }

         if (changedShiftsByResource.size === 0) {
             const shiftsById = await resourcesService.getDailyShiftsByResourceIds(dirtyResourceIds, rosterShiftRange(rosterStartDate, rosterWeekCount));
             const nextResources = overlayVacationDatesOnResources(
                 resourcesSnapshot.map((r) => {
                 const fromDb = shiftsById.get(r.id);
                 if (!fromDb) return r;
                 return { ...r, workSchedule: mergeShifts(r.workSchedule, fromDb) };
                 }),
                 vacationDatesByResourceRef.current,
                 unitRef.current.unitShifts
             );
             setLocalResources(nextResources);
             localResourcesRef.current = nextResources;
             replaceUnitInState?.({ ...unitRef.current, resources: nextResources });
             setRosterHasUnsavedChanges(false);
             setDirtyRosterShifts(new Set());
             rosterHasUnsavedChangesRef.current = false;
             dirtyRosterShiftsRef.current = new Set();
             setIsSavingRoster(false);
             setNotification({
                 type: 'info',
                 message: 'No se sobrescribieron días con papeleta de vacaciones. El roster se actualizó desde la base de datos.',
             });
             setTimeout(() => setNotification(null), 4000);
             return;
         }

         await resourcesService.upsertDailyShiftsBatch(
             Array.from(changedShiftsByResource.values()).map(({ resource, shifts }) => ({
                 resourceId: resource.id,
                 shifts,
             }))
         );

         const reloadIds = Array.from(new Set([...changedShiftsByResource.keys(), ...dirtyResourceIds]));
         let nextResources = resourcesSnapshot;
         try {
             const shiftsById = await resourcesService.getDailyShiftsByResourceIds(reloadIds, rosterShiftRange(rosterStartDate, rosterWeekCount));
             nextResources = overlayVacationDatesOnResources(
                 resourcesSnapshot.map((r) => {
                 const fromDb = shiftsById.get(r.id);
                 if (!fromDb) return r;
                 return { ...r, workSchedule: mergeShifts(r.workSchedule, fromDb) };
                 }),
                 vacationDatesByResourceRef.current,
                 unitRef.current.unitShifts
             );
         } catch (reloadError) {
             console.warn('Turnos guardados, pero no se pudieron recargar para confirmar:', reloadError);
         }

         setLocalResources(nextResources);
         localResourcesRef.current = nextResources;
         replaceUnitInState?.({ ...unitRef.current, resources: nextResources });

         setRosterHasUnsavedChanges(false);
         setDirtyRosterShifts(new Set());
         rosterHasUnsavedChangesRef.current = false;
         dirtyRosterShiftsRef.current = new Set();
         setNotification({ type: 'success', message: 'Planificación guardada correctamente' });
         setTimeout(() => setNotification(null), 3000);
     } catch (error: any) {
         console.error('❌ Error al guardar planificación:', error);
         const detail = error?.message ? ` ${error.message}` : '';
         setNotification({
             type: 'error',
             message: `Error al guardar la planificación.${detail} Por favor, intente nuevamente.`,
         });
         setTimeout(() => setNotification(null), 5000);
     } finally {
         setIsSavingRoster(false);
     }
  };


  const handleReplicateWeek = () => {
      const currentWeekDates = rosterDates.slice(0, 7).map(d => toLocalDateStr(d));
      const newDirtyKeys = new Set<string>();
      let preservedVacationDays = 0;
      
      const updatedResources = localResources.map(r => {
          if (r.type !== ResourceType.PERSONNEL) return r;
          
          const schedule = r.workSchedule ? [...r.workSchedule] : [];
          
          currentWeekDates.forEach(dateStr => {
              const shift = schedule.find(s => s.date === dateStr);
              if (!shift) return;

              const [y, m, d] = dateStr.split('-').map(Number);
              const targetDate = new Date(y, m - 1, d + 7);
              const targetDateStr = toLocalDateStr(targetDate);

              // La papeleta siempre manda: no pisar vacaciones programadas ni copiar Vac a un día sin papeleta.
              if (isProgrammedVacationDate(r.id, targetDateStr)) {
                  preservedVacationDays += 1;
                  return;
              }
              if (shift.type === 'Vacation' || isProgrammedVacationDate(r.id, dateStr)) {
                  return;
              }

              const existingIdx = schedule.findIndex(s => s.date === targetDateStr);
              if (existingIdx > -1) schedule.splice(existingIdx, 1);

              schedule.push({
                  date: targetDateStr,
                  type: shift.type,
                  hours: shift.hours,
                  startTime: shift.startTime,
                  endTime: shift.endTime,
                  hasCoverage: shift.hasCoverage,
              });
              newDirtyKeys.add(`${r.id}|${targetDateStr}`);
          });
          
          return { ...r, workSchedule: schedule };
      });

      const withVacations = overlayVacationDatesOnResources(updatedResources, vacationDatesByResourceRef.current, unit.unitShifts);
      
      setLocalResources(withVacations);
      setDirtyRosterShifts(prev => {
        const next = new Set(prev);
        newDirtyKeys.forEach(key => next.add(key));
        return next;
      });
      setRosterHasUnsavedChanges(rosterHasUnsavedChanges || newDirtyKeys.size > 0);
      const vacationNote = preservedVacationDays > 0
        ? ' Los días con vacaciones programadas se mantuvieron.'
        : '';
      setNotification({
        type: newDirtyKeys.size > 0 || preservedVacationDays > 0 ? 'info' : 'error',
        message: newDirtyKeys.size > 0
          ? `Turnos replicados.${vacationNote} Presiona "Guardar Planificación" para confirmar los cambios.`
          : preservedVacationDays > 0
            ? 'No se copiaron turnos sobre días con vacaciones programadas. Esos Vac se mantienen.'
            : 'No hay turnos en la semana actual para replicar.'
      });
      setTimeout(() => setNotification(null), 4000);
  };

  const prepareRosterNodeForCapture = (node: HTMLElement) => {
    const restored: Array<() => void> = [];
    const pushRestore = (el: HTMLElement, props: string[]) => {
      const prev: Record<string, string> = {};
      props.forEach((key) => {
        prev[key] = (el.style as any)[key] ?? '';
      });
      restored.push(() => {
        Object.entries(prev).forEach(([key, value]) => {
          (el.style as any)[key] = value;
        });
      });
    };

    const nameColPx = '260px';

    // Solo expandir el scroll horizontal para capturar la tabla completa.
    // No quitar overflow de las celdas de nombre: eso hace que se superpongan a los turnos.
    node.querySelectorAll<HTMLElement>('.roster-scroll').forEach((el) => {
      pushRestore(el, ['overflow', 'overflowX', 'overflowY']);
      el.style.overflow = 'visible';
      el.style.overflowX = 'visible';
      el.style.overflowY = 'visible';
    });

    // sticky + html-to-image pinta la columna de nombres encima de las de turnos
    node.querySelectorAll<HTMLElement>('.roster-name-col').forEach((el) => {
      pushRestore(el, ['position', 'left', 'zIndex', 'maxWidth', 'width', 'minWidth', 'overflow', 'overflowX', 'whiteSpace']);
      el.style.position = 'static';
      el.style.left = 'auto';
      el.style.zIndex = 'auto';
      el.style.maxWidth = nameColPx;
      el.style.width = nameColPx;
      el.style.minWidth = nameColPx;
      el.style.overflow = 'hidden';
      el.style.overflowX = 'hidden';
      el.style.whiteSpace = 'normal';
      el.querySelectorAll<HTMLElement>('*').forEach((child) => {
        pushRestore(child, ['maxWidth', 'overflow', 'overflowX']);
        child.style.maxWidth = '100%';
        if (child.classList.contains('roster-worker-name')) return;
        child.style.overflow = 'hidden';
        child.style.overflowX = 'hidden';
      });
    });

    node.querySelectorAll<HTMLElement>('.roster-worker-name').forEach((el) => {
      pushRestore(el, ['whiteSpace', 'overflow', 'textOverflow', 'wordBreak', 'overflowWrap', 'maxWidth', 'width']);
      el.style.whiteSpace = 'normal';
      el.style.overflow = 'visible';
      el.style.textOverflow = 'clip';
      el.style.wordBreak = 'break-word';
      el.style.overflowWrap = 'anywhere';
      el.style.maxWidth = '100%';
      el.style.width = '100%';
    });

    const weekTableWidth = 260 + rosterWeekCount * 8 * 76;
    const coverageTableWidth = 260 + 24 * 32;
    node.querySelectorAll('table').forEach((table) => {
      if (!(table instanceof HTMLElement)) return;
      const isCoverage = table.closest('.roster-hour-coverage');
      const tableWidth = isCoverage ? coverageTableWidth : weekTableWidth;
      pushRestore(table, ['tableLayout', 'width', 'minWidth']);
      table.style.tableLayout = 'fixed';
      table.style.width = `${tableWidth}px`;
      table.style.minWidth = `${tableWidth}px`;
    });

    pushRestore(node, ['overflow', 'height', 'maxHeight', 'paddingBottom']);
    node.style.overflow = 'visible';
    node.style.height = 'auto';
    node.style.maxHeight = 'none';
    node.style.paddingBottom = '16px';
    return () => restored.forEach((fn) => fn());
  };

  const captureRosterCanvas = async (): Promise<HTMLCanvasElement> => {
    const node = rosterExportRef.current;
    if (!node) throw new Error('No se encontró la programación para exportar');
    const { toCanvas } = await import('html-to-image');
    const restore = prepareRosterNodeForCapture(node);
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const width = Math.ceil(Math.max(node.scrollWidth, node.offsetWidth));
      const height = Math.ceil(Math.max(node.scrollHeight, node.offsetHeight)) + 2;
      const options = {
        pixelRatio: 2 as const,
        backgroundColor: '#ffffff',
        cacheBust: true,
        width,
        height,
        style: {
          width: `${width}px`,
          height: `${height}px`,
          overflow: 'visible',
          transform: 'none',
        },
      };
      try {
        return await toCanvas(node, options);
      } catch {
        return await toCanvas(node, {
          ...options,
          filter: (element: HTMLElement) => {
            if (!(element instanceof HTMLElement)) return true;
            return element.tagName !== 'IMG';
          },
        });
      }
    } finally {
      restore();
    }
  };

  const rosterExportBasename = () => {
    const start = rosterDates[0] ? toLocalDateStr(rosterDates[0]) : '';
    const end = rosterDates[rosterDates.length - 1] ? toLocalDateStr(rosterDates[rosterDates.length - 1]) : '';
    const unitSlug = (unit.name || 'unidad').replace(/[^\wáéíóúñÁÉÍÓÚÑ]+/gi, '_').replace(/^_|_$/g, '');
    return `programacion_${unitSlug}_${start}_${end}`;
  };

  const handleExportRosterPng = async () => {
    if (isExportingRoster) return;
    setIsExportingRoster(true);
    try {
      const canvas = await captureRosterCanvas();
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png');
      });
      if (!blob) throw new Error('No se pudo generar el PNG');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${rosterExportBasename()}.png`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      setNotification({ type: 'success', message: 'Programación descargada en PNG' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error exportando roster PNG:', error);
      setNotification({ type: 'error', message: 'No se pudo generar la imagen de la programación.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsExportingRoster(false);
    }
  };

  const handleExportRosterPdf = async () => {
    if (isExportingRoster) return;
    setIsExportingRoster(true);
    try {
      const canvas = await captureRosterCanvas();
      const dataUrl = canvas.toDataURL('image/png');
      const { jsPDF } = await import('jspdf');
      const pxWidth = canvas.width;
      const pxHeight = canvas.height;
      const { guardPdfText } = await import('../utils/pdfText');
      const pdf = new jsPDF({
        orientation: pxWidth >= pxHeight ? 'landscape' : 'portrait',
        unit: 'px',
        format: [pxWidth, pxHeight],
        hotfixes: ['px_scaling'],
      });
      guardPdfText(pdf);
      pdf.addImage(dataUrl, 'PNG', 0, 0, pxWidth, pxHeight);
      pdf.save(`${rosterExportBasename()}.pdf`);
      setNotification({ type: 'success', message: 'Programación descargada en PDF' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error exportando roster PDF:', error);
      setNotification({ type: 'error', message: 'No se pudo generar el PDF de la programación.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsExportingRoster(false);
    }
  };

  const handleExportRosterExcel = async () => {
    if (isExportingRoster) return;
    setIsExportingRoster(true);
    try {
      const { downloadRosterExcel } = await import('../utils/rosterExcel');
      await downloadRosterExcel({
        unitName: unit.name,
        dates: rosterDates,
        weekCount: rosterWeekCount,
        groupByShift: rosterGroupByShift,
        selectedDate: rosterSelectedDate,
        workers: rosterPersonnel,
        unitShiftHours: unit.unitShifts,
        hasUnsavedChanges: rosterHasUnsavedChanges,
      });
      setNotification({ type: 'success', message: 'Programación descargada en Excel' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error exportando roster Excel:', error);
      setNotification({ type: 'error', message: 'No se pudo generar el Excel de la programación.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsExportingRoster(false);
    }
  };

  // Limpiar duplicados de activos asignados
  const handleCleanupDuplicateAssets = async () => {
    if (!confirm('¿Está seguro de ejecutar la limpieza de duplicados?\n\nEsto eliminará registros duplicados de activos asignados, manteniendo solo uno de cada duplicado (priorizando los que tienen constancia).\n\nEsta acción puede tardar varios minutos si hay muchos duplicados.')) {
      return;
    }

    setIsCleaningDuplicates(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');
      
      setNotification({ 
        type: 'info', 
        message: 'Iniciando limpieza de duplicados... Esto puede tardar varios minutos.' 
      });
      
      const result = await resourcesService.cleanupDuplicateAssets();
      
      setNotification({ 
        type: 'success', 
        message: `Limpieza completada: ${result.totalDuplicates} duplicado(s) eliminado(s) de ${result.cleanedResources} recurso(s).` 
      });
      setTimeout(() => setNotification(null), 8000);
      
      // Recargar la unidad para reflejar los cambios
      if (onUpdate) {
        const { unitsService } = await import('../services/unitsService');
        const updatedUnit = await unitsService.getById(unit.id);
        if (updatedUnit) {
          onUpdate(updatedUnit);
        }
      }
    } catch (error) {
      console.error('Error al limpiar duplicados:', error);
      setNotification({ 
        type: 'error', 
        message: 'Error al limpiar duplicados. Por favor, intente nuevamente.' 
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsCleaningDuplicates(false);
    }
  };

  // Exportar tabla de personal a Excel
  const handleExportPersonnelToExcel = async () => {
    try {
      const { excelService } = await import('../services/excelService');
      
      // Preparar datos para exportación
      const personnelToExport = showArchivedPersonnel ? archivedPersonnel : personnel;
      
      const headers = [
        'Colaborador',
        'DNI',
        'Puesto',
        'Localidad',
        'Teléfono',
        'Correo',
        'Zonas Asignadas',
        'Estado',
        'Motivo del Cese',
        'Detalle del motivo',
        'Fecha Inicio',
        'Fecha Fin',
        'Turno',
        'Jornada',
        'Cumplimiento (%)',
        'Salario Mensual (S/)',
        'Condición Trabajo (S/)',
        'Bono (S/)',
        'Asignación familiar',
        'Régimen laboral',
        'En Capacitación',
        'Archivado',
        'Cantidad Capacitaciones',
        'Cantidad Activos Asignados',
        ...(unit.multiEmployer ? ['Razón social'] : []),
      ];
      
      const data = personnelToExport.map(worker => ({
        'Colaborador': worker.name,
        'DNI': worker.dni || '',
        'Puesto': worker.puesto || '',
        'Localidad': worker.localidad || '',
        'Teléfono': worker.phone || '',
        'Correo': worker.email || '',
        'Zonas Asignadas': worker.assignedZones?.join(', ') || 'Sin zona',
        'Estado': worker.personnelStatus === 'cesado' ? 'Cesado' : (worker.status || 'Activo'),
        'Motivo del Cese': worker.terminationReason || '',
        'Detalle del motivo': worker.terminationDetail || '',
        'Fecha Inicio': (() => {
          const rel = getLaborRelationshipDisplayDates(worker, contractHistory[worker.id]);
          return rel.start ? formatDateFromString(rel.start) : '';
        })(),
        'Fecha Fin': (() => {
          const rel = getLaborRelationshipDisplayDates(worker, contractHistory[worker.id]);
          return rel.end ? formatDateFromString(rel.end) : '';
        })(),
        'Turno': worker.assignedShift || '',
        'Jornada': worker.jornadaType || '',
        'Cumplimiento (%)': worker.compliancePercentage || 0,
        'Salario Mensual (S/)': worker.monthlySalary ? `S/ ${worker.monthlySalary.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '',
        'Condición Trabajo (S/)': worker.workConditionAmount != null ? `S/ ${worker.workConditionAmount.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '',
        'Bono (S/)': worker.mobilityBonus != null ? `S/ ${Number(worker.mobilityBonus).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '',
        'Asignación familiar':
          worker.familyAllowance === true ? 'Sí corresponde' : worker.familyAllowance === false ? 'No corresponde' : '',
        'Régimen laboral': worker.laborRegime || '',
        'En Capacitación': worker.inTraining ? 'Sí' : 'No',
        'Archivado': worker.archived ? 'Sí' : 'No',
        'Cantidad Capacitaciones': worker.trainings?.length || 0,
        'Cantidad Activos Asignados': worker.assignedAssets?.length || 0,
        ...(unit.multiEmployer
          ? { 'Razón social': employerCompanyLabel(worker.employerCompanyCode) || 'Sin razón social' }
          : {}),
      }));
      
      const filename = `personal_${unit.name}_${showArchivedPersonnel ? 'archivado' : 'activo'}_${new Date().toISOString().split('T')[0]}.xlsx`;
      
      await excelService.exportToExcel(data, headers, {
        filename,
        sheetName: 'Personal'
      });
      
      setNotification({ 
        type: 'success', 
        message: `Se exportaron ${data.length} colaborador${data.length !== 1 ? 'es' : ''} a Excel correctamente.` 
      });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al exportar personal a Excel:', error);
      setNotification({ 
        type: 'error', 
        message: 'Error al exportar a Excel. Por favor, intente nuevamente.' 
      });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const getShiftColor = (type: string, shift?: DailyShift) => {
      switch(type) {
          case 'Day': return 'bg-blue-500 text-white hover:bg-blue-600';
          case 'Afternoon': return 'bg-amber-500 text-white hover:bg-amber-600';
          case 'Night': return 'bg-indigo-600 text-white hover:bg-indigo-700';
          case 'OFF': return 'bg-slate-200 text-slate-500 hover:bg-slate-300';
          case 'Vacation':
            return isVacationWithCoverage(shift)
              ? 'bg-orange-500 text-white hover:bg-orange-600'
              : 'bg-orange-300 text-white hover:bg-orange-400';
          default: return 'bg-slate-100 text-slate-400 hover:bg-slate-200';
      }
  };


  // --- Logistics Actions (Updated for Integration) ---
  const handleSyncInventory = async (resource: Resource) => {
     if (!onUpdate || !resource.externalId) return;
     
     setIsSyncing(resource.id);
     try {
         const externalData = await syncResourceWithInventory(resource.externalId);
         if (externalData) {
             const updatedResources = unit.resources.map(r => r.id === resource.id ? {
                 ...r,
                 quantity: externalData.currentStock,
                 status: externalData.status === 'Disponible' ? (r.type === ResourceType.MATERIAL ? 'Stock OK' : 'Operativo') : externalData.status,
                 lastSync: new Date().toISOString()
             } : r);
             onUpdate({ ...unit, resources: updatedResources });
             // If editing, update form too
             if (editingResource?.id === resource.id) {
                 setEditingResource({
                     ...editingResource,
                     quantity: externalData.currentStock,
                     status: externalData.status === 'Disponible' ? (editingResource.type === ResourceType.MATERIAL ? 'Stock OK' : 'Operativo') : externalData.status,
                     lastSync: new Date().toISOString()
                 });
             }
         } else {
             alert('No se encontró el SKU en el sistema externo.');
         }
     } catch (e) {
         console.error(e);
         alert('Error de conexión con App de Inventarios.');
     } finally {
         setIsSyncing(null);
     }
  };

  const handleUpdateResource = async () => {
    if (!onUpdate || !editingResource) return;
    if (editingResource.assignedShift && !findUnitShiftByName(unit.unitShifts, editingResource.assignedShift)) {
      setNotification({ type: 'error', message: 'Seleccione un turno de esta unidad.' });
      setTimeout(() => setNotification(null), 4000);
      return;
    }
    setIsUpdatingResource(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');
      
      // endDate es solo para monitoreo, NO cambia automáticamente el estado
      // El cese/archivo se hace manualmente mediante el proceso de cese
      
      // Excluir assignedAssets, trainings y workSchedule del objeto de actualización
      // Estos campos se manejan por separado y solo se actualizan si se modifican explícitamente
      const { assignedAssets, trainings, workSchedule, ...resourceData } = editingResource;
      const finalResourceImage = await uploadWorkerImageIfNeeded(editingResource.image, editingResource.id);
      const originalWorker = unit.resources.find(r => r.id === editingResource.id);
      const lockedPhone = originalWorker?.phone?.trim();
      const lockedJornada = originalWorker?.jornadaType?.trim();
      
      // Asegurar que si el trabajador NO está archivado, el estado sea "activo"
      // endDate es solo referencial y NO debe cambiar el estado automáticamente
      const resourceToUpdate = {
        ...resourceData,
        dni: normalizeDocumentNumber(editingResource.dni),
        image: finalResourceImage,
        phone: lockedPhone || editingResource.phone?.trim() || undefined,
        jornadaType: lockedJornada || editingResource.jornadaType?.trim() || undefined,
        // La fecha de fin no cesa. Un cesado o un archivado histórico conserva su estado.
        personnelStatus: editingResource.personnelStatus === 'cesado' || editingResource.personnelStatus === 'archivado'
          ? editingResource.personnelStatus
          : 'activo'
      };
      
      // Guardar en la BD y usar la respuesta ya recargada del servicio.
      const updatedResourceFromDB = await resourcesService.update(editingResource.id, resourceToUpdate);
      
      if (!updatedResourceFromDB) {
        throw new Error('No se pudo recargar el recurso actualizado');
      }

      if (updatedResourceFromDB.type === ResourceType.PERSONNEL) {
        try {
          const { hrOutboundIngresoService } = await import('../services/hrOutboundIngresoService');
          await hrOutboundIngresoService.refreshPendingQueueFromResource(updatedResourceFromDB.id);
        } catch (enqueueErr) {
          console.warn('Trabajador actualizado, pero no se refrescó la cola Opalosis:', enqueueErr);
        }
      }
      
      // Actualizar solo el recurso localmente con los datos de la BD
      const updatedResources = unit.resources.map(r => 
        r.id === editingResource.id ? updatedResourceFromDB : r
      );

      if (updatedResourceFromDB.contractHistory) {
        setContractHistory(prev => ({
          ...prev,
          [editingResource.id]: updatedResourceFromDB.contractHistory || [],
        }));
      }
      
      const currentTab = activeTabRef.current; // Guardar el tab actual
      onUpdate({ ...unit, resources: updatedResources });
      
      // Asegurar que el tab se mantenga
      setTimeout(() => {
        if (activeTab !== currentTab) {
          setActiveTab(currentTab);
        }
      }, 100);
      
      // Cerrar modal y mostrar notificación
      setEditingResource(null);
      // Verificar si se archivó explícitamente (no basado en endDate)
      const wasArchived = editingResource.archived === true && editingResource.personnelStatus === 'archivado';
      const message = wasArchived 
        ? 'Trabajador cesado y archivado correctamente' 
        : 'Cambios guardados correctamente';
      setNotification({ type: 'success', message });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al actualizar trabajador:', error);
      setNotification({ type: 'error', message: 'Error al actualizar el trabajador. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsUpdatingResource(false);
    }
  };

  const handleDeleteResource = async () => {
    if ((!onUpdate && !replaceUnitInState) || !editingResource) return;
    if (!confirm('¿Estás seguro de eliminar este recurso?')) return;

    setIsDeletingResource(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');
      await resourcesService.delete(editingResource.id);
      const nextUnit = {
        ...unit,
        resources: unit.resources.filter((r) => r.id !== editingResource.id),
      };
      if (replaceUnitInState) replaceUnitInState(nextUnit);
      else await onUpdate?.(nextUnit);
      setEditingResource(null);
      setNotification({ type: 'success', message: 'Recurso eliminado.' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error: unknown) {
      console.error('Error al eliminar recurso:', error);
      const msg = error instanceof Error ? error.message : 'No se pudo eliminar el recurso.';
      setNotification({ type: 'error', message: msg });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsDeletingResource(false);
    }
  };

  const handleAddResource = async () => {
    if (!onUpdate) return;
    const name = (newResourceForm.name || '').trim();
    if (!name) {
      setNotification({ type: 'error', message: 'Ingrese el nombre del recurso.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setIsAddingLogisticsResource(true);
    try {
      const { resourcesService } = await import('../services/resourcesService');

      const created = await resourcesService.create(
        {
          name,
          type: newResourceType,
          quantity: newResourceForm.quantity || 1,
          status: newResourceType === ResourceType.MATERIAL ? 'Stock OK' : 'Operativo',
          unitOfMeasure: newResourceForm.unitOfMeasure,
          assignedZones: newResourceForm.assignedZones || [],
          nextMaintenance: newResourceForm.nextMaintenance,
          lastRestock: newResourceForm.lastRestock,
          image: newResourceForm.image,
          externalId: newResourceForm.externalId || undefined,
        },
        unit.id
      );

      onUpdate({ ...unit, resources: [...unit.resources, created] });

      let constancyOk = false;
      if (newResourceType === ResourceType.EQUIPMENT && generateEquipmentConstancy && equipmentResponsibleWorkerId) {
        const responsibleWorker = unit.resources.find(
          r => r.id === equipmentResponsibleWorkerId && r.type === ResourceType.PERSONNEL
        );

        if (!responsibleWorker) {
          setNotification({
            type: 'warning',
            message: 'Recurso guardado. No se encontró el trabajador seleccionado para la constancia.',
          });
          setTimeout(() => setNotification(null), 5000);
        } else if (!responsibleWorker.dni) {
          setNotification({
            type: 'warning',
            message: `Recurso guardado. ${responsibleWorker.name} no tiene DNI; no se generó la constancia.`,
          });
          setTimeout(() => setNotification(null), 5000);
        } else {
          try {
            const { constancyService } = await import('../services/constancyService');
            const { pdfConstancyService } = await import('../services/pdfConstancyService');
            const { authService } = await import('../services/authService');

            const currentUser = await authService.getCurrentUser();

            const constancy = await constancyService.generateEquipmentConstancy(
              responsibleWorker.id,
              responsibleWorker.name,
              responsibleWorker.dni,
              unit.id,
              unit.name,
              created,
              currentUser?.name || currentUser?.email || 'Sistema'
            );

            pdfConstancyService.downloadPDF(
              {
                code: constancy.code,
                workerName: responsibleWorker.name,
                workerDni: responsibleWorker.dni,
                unitName: unit.name,
                date: constancy.date,
                items: constancy.items,
                constancyType: 'EQUIPMENT',
              },
              `constancia-maquinaria-${constancy.code}-${responsibleWorker.name.replace(/\s+/g, '-')}.pdf`
            );
            constancyOk = true;
          } catch (error) {
            console.error('Error al generar constancia de maquinaria:', error);
            setNotification({
              type: 'warning',
              message: 'Recurso guardado. No se pudo generar el PDF de constancia.',
            });
            setTimeout(() => setNotification(null), 5000);
          }
        }
      }

      if (!constancyOk && !(newResourceType === ResourceType.EQUIPMENT && generateEquipmentConstancy && equipmentResponsibleWorkerId)) {
        setNotification({ type: 'success', message: 'Recurso registrado correctamente.' });
        setTimeout(() => setNotification(null), 3000);
      } else if (constancyOk) {
        setNotification({ type: 'success', message: 'Recurso registrado y constancia generada.' });
        setTimeout(() => setNotification(null), 5000);
      }

      setShowAddResourceModal(false);
      setNewResourceForm({ name: '', quantity: 1, status: 'Operativo', externalId: '', assignedZones: [] });
      setEquipmentResponsibleWorkerId('');
      setGenerateEquipmentConstancy(false);
    } catch (error: unknown) {
      console.error('Error al registrar recurso de logística:', error);
      const msg = error instanceof Error ? error.message : 'Error al registrar el recurso. Verifique permisos y conexión.';
      setNotification({ type: 'error', message: msg });
      setTimeout(() => setNotification(null), 6000);
    } finally {
      setIsAddingLogisticsResource(false);
    }
  };

  const openAddResourceModal = (type: ResourceType) => {
    setNewResourceType(type);
    setNewResourceForm({ name: '', quantity: 1, status: type === ResourceType.MATERIAL ? 'Stock OK' : 'Operativo', externalId: '', assignedZones: [] });
    setEquipmentResponsibleWorkerId('');
    setGenerateEquipmentConstancy(false);
    closeAllModalsExcept('addResource');
    setShowAddResourceModal(true);
  }

  // --- Maintenance History (Equipment) Actions ---
  const toggleMaintenanceResponsible = (id: string) => {
      if (newMaintenanceResponsibles.includes(id)) {
          setNewMaintenanceResponsibles(newMaintenanceResponsibles.filter(r => r !== id));
      } else {
          setNewMaintenanceResponsibles([...newMaintenanceResponsibles, id]);
      }
  };

  const handleAddImageToMaintenance = () => {
    if (!newMaintenanceImageUrl) return;
    setNewMaintenanceImages([...newMaintenanceImages, newMaintenanceImageUrl]);
    setNewMaintenanceImageUrl('');
  };

  const handleFileUploadForMaintenance = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const imageUrl = URL.createObjectURL(file);
      setNewMaintenanceImages([...newMaintenanceImages, imageUrl]);
    }
  };

  const handleAddMaintenance = () => {
    if (!onUpdate || !maintenanceResource) return;
    
    const newRecord: MaintenanceRecord = {
        id: `m-${Date.now()}`,
        date: newMaintenanceForm.date,
        type: newMaintenanceForm.type as any,
        description: newMaintenanceForm.description,
        technician: newMaintenanceForm.technician,
        status: 'Realizado',
        responsibleIds: newMaintenanceResponsibles,
        images: newMaintenanceImages
    };

    const updatedResource = {
        ...maintenanceResource,
        maintenanceHistory: [...(maintenanceResource.maintenanceHistory || []), newRecord]
    };

    const updatedResources = unit.resources.map(r => r.id === maintenanceResource.id ? updatedResource : r);
    onUpdate({ ...unit, resources: updatedResources });
    
    // Update local state and close modal
    setMaintenanceResource(null); // Close modal after saving
    setNewMaintenanceForm({ date: '', type: 'Preventivo', description: '', technician: '' });
    setNewMaintenanceResponsibles([]);
    setNewMaintenanceImages([]);
  };

  // --- Event/Log Actions ---
  const toggleEventResponsible = (id: string) => {
    if (newEventResponsibles.includes(id)) {
        setNewEventResponsibles(newEventResponsibles.filter(r => r !== id));
    } else {
        setNewEventResponsibles([...newEventResponsibles, id]);
    }
  };

  const toggleEditLogResponsible = (id: string) => {
    if (!editingLog) return;
    const current = editingLog.responsibleIds || [];
    if (current.includes(id)) {
        setEditingLog({...editingLog, responsibleIds: current.filter(r => r !== id)});
    } else {
        setEditingLog({...editingLog, responsibleIds: [...current, id]});
    }
  };

  const handleCreateEvent = async () => {
    if (!onUpdate) return;
    
    // Validar campos requeridos
    if (!newEventForm.date || !newEventForm.description.trim()) {
      setNotification({ type: 'error', message: 'Por favor, complete la fecha y descripción del evento' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    
    setIsSavingWorker(true);
    setNotification({ type: 'info', message: 'Guardando evento...' });
    
    try {
      // Importar servicios dinámicamente
      const { logsService } = await import('../services/logsService');
      const { storageService } = await import('../services/storageService');
      
      // Subir imágenes blob a storage ANTES de guardar el log (en paralelo)
      let processedImages = newEventImages;
      if (newEventImages.length > 0) {
        const imageUploadPromises = newEventImages.map(async (imgUrl) => {
          if (imgUrl.startsWith('blob:')) {
            // Convertir blob URL a File
            const response = await fetch(imgUrl);
            const blob = await response.blob();
            const file = new File([blob], `event-image-${Date.now()}.jpg`, { type: blob.type });
            
            // Subir a storage
            const uploadedUrl = await storageService.uploadImage(file, 'unit-images');
            return uploadedUrl;
          }
          return imgUrl; // Ya es una URL permanente
        });
        
        processedImages = await Promise.all(imageUploadPromises);
      }
      
      // Preparar responsables con información de tipo
      // Necesitamos distinguir entre staff y resources para guardarlos correctamente
      const staffIds = new Set(availableStaff.map(s => s.id));
      const personnelIds = new Set(personnel.map(p => p.id));
      
      const responsibleData = newEventResponsibles.map(id => {
        if (staffIds.has(id)) {
          return { id, type: 'staff' as const };
        } else if (personnelIds.has(id)) {
          return { id, type: 'resource' as const };
        }
        // Por defecto, asumir que es resource
        return { id, type: 'resource' as const };
      });
      
      // Obtener nombre del usuario actual
      let authorName = 'Admin';
      try {
        const { authService } = await import('../services/authService');
        const currentUserData = await authService.getCurrentUser();
        if (currentUserData?.name) {
          authorName = currentUserData.name;
        } else if (userRole === 'OPERATIONS') {
          authorName = 'Operaciones';
        }
      } catch (e) {
        // Si falla, usar el rol como fallback
        authorName = userRole === 'OPERATIONS' ? 'Operaciones' : 'Admin';
      }
      
      // Asegurar que la fecha se guarde correctamente (sin problemas de timezone)
      // La fecha viene en formato YYYY-MM-DD, mantenerla así
      const eventDate = newEventForm.date;
      
      // Crear el log directamente en la base de datos (ahora con URLs permanentes)
      const savedLog = await logsService.create({
        date: eventDate,
      type: newEventForm.type as any,
      description: newEventForm.description,
        author: authorName,
        images: processedImages,
        responsibleIds: newEventResponsibles
      }, unit.id);
      
      // Actualizar estado local directamente (sin recargar toda la unidad)
      const updatedUnit = { ...unit, logs: [...unit.logs, savedLog] };
      
      // Actualizar solo el estado local, sin llamar a onUpdate que recarga todo
      // Esto es más rápido porque no recarga recursos, imágenes, etc.
      if (onUpdate) {
        // Llamar a onUpdate pero no esperar (optimistic update)
        onUpdate(updatedUnit);
      }
      
      // Cerrar modal y limpiar formulario inmediatamente
    setShowEventModal(false);
    setNewEventForm({ type: 'Coordinacion', date: '', description: '' });
    setNewEventImages([]);
    setNewEventResponsibles([]);
      
      // Notificación de éxito
      setNotification({ type: 'success', message: 'Evento guardado correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al guardar evento:', error);
      setNotification({ type: 'error', message: 'Error al guardar el evento. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingWorker(false);
    }
  };

  // Document Management Functions
  const handleUploadDocument = async () => {
    if (!onUpdate || !selectedDocumentFile) {
      setNotification({ type: 'error', message: 'Por favor, seleccione un archivo' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    if (!newDocumentName.trim()) {
      setNotification({ type: 'error', message: 'Por favor, ingrese un nombre para el documento' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setUploadingDocument(true);
    setNotification({ type: 'info', message: 'Subiendo documento...' });

    try {
      const { documentsService } = await import('../services/documentsService');
      
      const newDocument = await documentsService.create({
        name: newDocumentName,
        description: newDocumentDescription || undefined,
      }, unit.id, selectedDocumentFile);

      // Actualizar la unidad con el nuevo documento
      const updatedUnit = {
        ...unit,
        documents: [...(unit.documents || []), newDocument]
      };

      if (onUpdate) {
        await onUpdate(updatedUnit);
      }

      // Limpiar formulario
      setNewDocumentName('');
      setNewDocumentDescription('');
      setSelectedDocumentFile(null);
      
      setNotification({ type: 'success', message: 'Documento subido correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al subir documento:', error);
      setNotification({ type: 'error', message: 'Error al subir el documento. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setUploadingDocument(false);
    }
  };

  const handleDeleteDocument = async (documentId: string) => {
    if (!onUpdate) return;

    if (!confirm('¿Está seguro de que desea eliminar este documento?')) {
      return;
    }

    setUploadingDocument(true);
    setNotification({ type: 'info', message: 'Eliminando documento...' });

    try {
      const { documentsService } = await import('../services/documentsService');
      await documentsService.delete(documentId);

      // Actualizar la unidad eliminando el documento
      const updatedUnit = {
        ...unit,
        documents: (unit.documents || []).filter(doc => doc.id !== documentId)
      };

      if (onUpdate) {
        await onUpdate(updatedUnit);
      }

      setNotification({ type: 'success', message: 'Documento eliminado correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al eliminar documento:', error);
      setNotification({ type: 'error', message: 'Error al eliminar el documento. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setUploadingDocument(false);
    }
  };

  const handleDownloadDocument = async (unitDocument: UnitDocument) => {
    try {
      const { documentsService } = await import('../services/documentsService');
      await documentsService.download(unitDocument);
    } catch (error) {
      console.error('Error al descargar documento:', error);
      setNotification({ type: 'error', message: 'Error al descargar el documento. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const handleAddImageToNewEvent = () => {
    if (!newEventImageUrl) return;
    setNewEventImages([...newEventImages, newEventImageUrl]);
    setNewEventImageUrl('');
  };

  const handleFileUploadForNewEvent = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const imageUrl = URL.createObjectURL(file);
      setNewEventImages([...newEventImages, imageUrl]);
    }
  };

  const handleUpdateLog = async () => {
    if (!onUpdate || !editingLog) return;
    
    setIsSavingWorker(true);
    setNotification({ type: 'info', message: 'Guardando cambios...' });
    
    try {
      // Importar logsService dinámicamente
      const { logsService } = await import('../services/logsService');
      
      // Obtener nombre del usuario actual para el autor
      let authorName = editingLog.author; // Mantener el autor original si no se cambia
      try {
        const { authService } = await import('../services/authService');
        const currentUserData = await authService.getCurrentUser();
        if (currentUserData?.name) {
          authorName = currentUserData.name;
        }
      } catch (e) {
        // Si falla, mantener el autor existente
      }
      
      // Preparar responsables con información de tipo (igual que en handleCreateEvent)
      const staffIds = new Set(availableStaff.map(s => s.id));
      const personnelIds = new Set(personnel.map(p => p.id));
      
      const responsibleData = (editingLog.responsibleIds || []).map(id => {
        if (staffIds.has(id)) {
          return { id, type: 'staff' as const };
        } else if (personnelIds.has(id)) {
          return { id, type: 'resource' as const };
        }
        return { id, type: 'resource' as const };
      });
      
      // Asegurar que la fecha se guarde correctamente (sin problemas de timezone)
      // La fecha viene en formato YYYY-MM-DD, mantenerla así
      const eventDate = editingLog.date;
      
      // Actualizar el log directamente en la base de datos
      const savedLog = await logsService.update(editingLog.id, {
        ...editingLog,
        date: eventDate,
        author: authorName,
        responsibleIds: editingLog.responsibleIds,
        ...({ responsibleData } as any) // Pasar información adicional sobre el tipo
      });
      
      // Actualizar estado local con el log guardado
      const updatedLogs = unit.logs.map(l => l.id === editingLog.id ? savedLog : l);
      
      // Actualizar la unidad en el estado
      const result = onUpdate({ ...unit, logs: updatedLogs });
      if (result instanceof Promise) {
        await result;
      }
      
    setEditingLog(null);
      
      setNotification({ type: 'success', message: 'Evento actualizado correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al actualizar evento:', error);
      setNotification({ type: 'error', message: 'Error al actualizar el evento. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingWorker(false);
    }
  };

  // Eliminar evento (solo para equipo operativo)
  const handleDeleteLog = async (logId: string) => {
    if (!onUpdate) return;
    
    // Verificar permisos: solo OPERATIONS puede eliminar eventos
    if (userRole !== 'OPERATIONS' && userRole !== 'ADMIN' && userRole !== 'SUPER_ADMIN') {
      setNotification({ type: 'error', message: 'No tienes permisos para eliminar eventos.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    
    const logToDelete = unit.logs.find(l => l.id === logId);
    if (!logToDelete) return;
    
    if (!confirm(`¿Está seguro de eliminar este evento?\n\nTipo: ${logToDelete.type}\nDescripción: ${logToDelete.description}\n\nEsta acción no se puede deshacer.`)) {
      return;
    }
    
    setIsSavingWorker(true);
    setNotification({ type: 'info', message: 'Eliminando evento...' });
    
    try {
      const { logsService } = await import('../services/logsService');
      await logsService.delete(logId);
      
      // Actualizar estado local
      const updatedLogs = unit.logs.filter(l => l.id !== logId);
      const result = onUpdate({ ...unit, logs: updatedLogs });
      if (result instanceof Promise) {
        await result;
      }
      
      setNotification({ type: 'success', message: 'Evento eliminado correctamente' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al eliminar evento:', error);
      setNotification({ type: 'error', message: 'Error al eliminar el evento. Por favor, intente nuevamente.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingWorker(false);
    }
  };

  const handleAddImageToLog = () => {
    if (!editingLog || !newLogImageUrl) return;
    setEditingLog({
      ...editingLog,
      images: [...(editingLog.images || []), newLogImageUrl]
    });
    setNewLogImageUrl('');
  };

  const handleFileUploadForLog = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (editingLog && e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        const imageUrl = URL.createObjectURL(file);
        setEditingLog({
            ...editingLog,
            images: [...(editingLog.images || []), imageUrl]
        });
    }
  };

  // --- Helper Data ---
  // Usar localResources para el rostering (actualizaciones rápidas), unit.resources para el resto
  const resourcesForRoster = personnelViewMode === 'roster' ? localResources : unit.resources;
  
  // Calcular personal archivado usando useMemo para asegurar disponibilidad
  // Incluye solo personal EXPLÍCITAMENTE archivado (archived = true)
  const archivedPersonnel = useMemo(() => {
    return unit.resources.filter(r => 
      r.type === ResourceType.PERSONNEL && 
      r.archived === true // Solo trabajadores explícitamente archivados
    );
  }, [unit.resources]);

  // Incluye trabajadores cesados pero NO archivados
  const cesadoPersonnel = useMemo(() => {
    return unit.resources.filter(r => 
      r.type === ResourceType.PERSONNEL && 
      r.personnelStatus === 'cesado' && 
      !r.archived // Cesados pero no archivados
    );
  }, [unit.resources]);
  
  const personnel = useMemo(() => {
    return resourcesForRoster.filter(r => {
      if (r.type !== ResourceType.PERSONNEL) return false;
      // Si estamos viendo archivados, mostrar solo los EXPLÍCITAMENTE archivados
      if (showArchivedPersonnel) {
        return r.archived === true; // Solo trabajadores explícitamente archivados
      }
      // Si estamos viendo cesados, mostrar solo trabajadores cesados (no archivados)
      if (showCesadoPersonnel) {
        return r.personnelStatus === 'cesado' && !r.archived;
      }
      // Si estamos viendo activos, mostrar solo trabajadores activos
      // endDate es solo referencial y NO debe afectar la visualización
      // Un trabajador solo debe aparecer como "cesado" si fue explícitamente cesado mediante el proceso de cese
      // Los trabajadores con endDate pero activos SÍ deben mostrarse (endDate es solo para monitoreo)
      // NO mostrar trabajadores con personnelStatus = 'cesado' en la vista de activos
      return !r.archived && r.personnelStatus !== 'cesado';
    });
  }, [resourcesForRoster, showArchivedPersonnel, showCesadoPersonnel]);

  const rosterPersonnel = useMemo(() => {
    if (!rosterGroupByShift) return personnel;
    return [...personnel].sort((a, b) => {
      const groupA = getRosterShiftGroup(a);
      const groupB = getRosterShiftGroup(b);
      if (groupA.order !== groupB.order) return groupA.order - groupB.order;
      if (groupA.key === 'other') {
        const labelCmp = groupA.label.localeCompare(groupB.label, 'es-PE', { sensitivity: 'base' });
        if (labelCmp !== 0) return labelCmp;
      }
      return (a.name || '').localeCompare(b.name || '', 'es-PE', { sensitivity: 'base' });
    });
  }, [personnel, rosterGroupByShift]);

  const rosterDayTotals = useMemo(() => {
    return rosterDates.map((date) => {
      const dateStr = toLocalDateStr(date);
      const counts = { programmed: 0, day: 0, afternoon: 0, night: 0, off: 0, vacation: 0 };
      personnel.forEach((worker) => {
        const type = worker.workSchedule?.find((s) => s.date === dateStr)?.type || 'OFF';
        if (type === 'Day') {
          counts.day += 1;
          counts.programmed += 1;
        } else if (type === 'Afternoon') {
          counts.afternoon += 1;
          counts.programmed += 1;
        } else if (type === 'Night') {
          counts.night += 1;
          counts.programmed += 1;
        } else if (type === 'Vacation') {
          counts.vacation += 1;
        } else {
          counts.off += 1;
        }
      });
      return { dateStr, ...counts };
    });
  }, [rosterDates, personnel]);

  const rosterWeekSummaries = useMemo(() => {
    return rosterWeeks.map((weekDates) => {
      const dateStrs = weekDates.map(toLocalDateStr);
      const programmedIds = new Set<string>();
      personnel.forEach((worker) => {
        const hasShift = dateStrs.some((dateStr) =>
          isProgrammedWorkShift(worker.workSchedule?.find((s) => s.date === dateStr)?.type)
        );
        if (hasShift) programmedIds.add(worker.id);
      });
      const programmedByDay = dateStrs.reduce((acc, dateStr) => {
        const day = rosterDayTotals.find((t) => t.dateStr === dateStr);
        return acc + (day?.programmed || 0);
      }, 0);
      return { programmedWorkers: programmedIds.size, programmedShifts: programmedByDay };
    });
  }, [rosterWeeks, personnel, rosterDayTotals]);

  const getPersonnelSortValue = (worker: Resource, key: PersonnelSortKey): string | number => {
    switch (key) {
      case 'name':
        return `${worker.name || ''} ${worker.puesto || ''}`.trim().toLocaleLowerCase('es-PE');
      case 'dni':
        return worker.dni || '';
      case 'birthDate': {
        if (!worker.birthDate) return Number.MAX_SAFE_INTEGER;
        const [, month, day] = worker.birthDate.split('-').map(Number);
        return month && day ? month * 100 + day : Number.MAX_SAFE_INTEGER;
      }
      case 'status':
        return (worker.personnelStatus === 'cesado' ? 'Cesado' : (worker.status || 'Activo')).toLocaleLowerCase('es-PE');
      case 'dates': {
        const rel = getLaborRelationshipDisplayDates(worker, contractHistory[worker.id]);
        return parseLocalDateTime(rel.start || rel.end) ?? Number.MAX_SAFE_INTEGER;
      }
      case 'shift':
        return (worker.assignedShift || '').toLocaleLowerCase('es-PE');
      case 'jornada':
        return (worker.jornadaType || '').toLocaleLowerCase('es-PE');
      case 'compliance':
        return worker.compliancePercentage ?? 0;
      case 'salary':
        return worker.monthlySalary ?? 0;
      case 'zones':
        return (worker.assignedZones || []).join(', ').toLocaleLowerCase('es-PE');
      case 'localidad':
        return (worker.localidad || '').toLocaleLowerCase('es-PE');
      case 'phone':
        return worker.phone || '';
      default:
        return '';
    }
  };

  const handlePersonnelSort = (key: PersonnelSortKey) => {
    setPersonnelSort(current => {
      if (!current || current.key !== key) {
        return { key, direction: 'asc' };
      }

      return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
    });
  };

  const employerBreakdown = useMemo(() => {
    const counts = new Map<number, number>();
    let unassigned = 0;
    for (const worker of personnel) {
      if (worker.employerCompanyCode) {
        counts.set(worker.employerCompanyCode, (counts.get(worker.employerCompanyCode) || 0) + 1);
      } else {
        unassigned += 1;
      }
    }
    return { counts, unassigned };
  }, [personnel]);

  // Filtrar personal basado en la búsqueda y, si aplica, la razón social
  const filteredPersonnel = useMemo(() => {
    const byEmployer = !unit.multiEmployer || employerFilter === 'all'
      ? personnel
      : personnel.filter((worker) =>
          employerFilter === 'unassigned'
            ? !worker.employerCompanyCode
            : worker.employerCompanyCode === employerFilter
        );
    const query = personnelSearchQuery.toLowerCase().trim();
    const filtered = query ? byEmployer.filter(worker => {
      const name = (worker.name || '').toLowerCase();
      const dni = (worker.dni || '').toLowerCase();
      const puesto = (worker.puesto || '').toLowerCase();
      const zones = (worker.assignedZones || []).join(' ').toLowerCase();
      const localidad = (worker.localidad || '').toLowerCase();
      const email = (worker.email || '').toLowerCase();
      const phone = (worker.phone || '').toLowerCase();
      const employer = employerCompanyLabel(worker.employerCompanyCode).toLowerCase();
      
      return name.includes(query) || 
             dni.includes(query) || 
             puesto.includes(query) || 
             zones.includes(query) ||
             localidad.includes(query) ||
             email.includes(query) ||
             phone.includes(query) ||
             employer.includes(query);
    }) : byEmployer;

    if (!personnelSort) {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      const aValue = getPersonnelSortValue(a, personnelSort.key);
      const bValue = getPersonnelSortValue(b, personnelSort.key);

      let comparison = 0;
      if (typeof aValue === 'number' && typeof bValue === 'number') {
        comparison = aValue - bValue;
      } else {
        comparison = String(aValue).localeCompare(String(bValue), 'es-PE', {
          numeric: true,
          sensitivity: 'base',
        });
      }

      return personnelSort.direction === 'asc' ? comparison : -comparison;
    });
  }, [personnel, personnelSearchQuery, personnelSort, contractHistory, employerFilter, unit.multiEmployer]);

  const allUnitPersonnel = useMemo(() => (
    unit.resources.filter(r => r.type === ResourceType.PERSONNEL)
  ), [unit.resources]);

  const formatMoney = (amount: number) => `S/ ${amount.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const loadVariableCompensations = async (options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    if (!silent) setIsLoadingCompensations(true);
    try {
      const data = await variableCompensationsService.getByUnitAndMonth(unit.id, compensationMonth);
      setVariableCompensations(data);
    } catch (error: unknown) {
      console.error('Error al cargar comisiones variables:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Error al cargar comisiones/remuneraciones variables. Revise permisos (RLS) o la conexión.';
      setNotification({ type: 'error', message: msg });
      setTimeout(() => setNotification(null), 6000);
    } finally {
      if (!silent) setIsLoadingCompensations(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'compensation') return;
    loadVariableCompensations();
  }, [activeTab, unit.id, compensationMonth]);

  const getWorkerById = (resourceId: string) => allUnitPersonnel.find(worker => worker.id === resourceId);

  const handleSaveVariableCompensation = async () => {
    if (!canEditPersonnel) return;
    if (!compensationForm.resourceId || !compensationForm.amount) {
      setNotification({ type: 'error', message: 'Seleccione un trabajador e ingrese un monto.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    const amount = Number(compensationForm.amount);
    if (!amount || amount <= 0) {
      setNotification({ type: 'error', message: 'El monto debe ser mayor a cero.' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setIsSavingCompensation(true);
    try {
      const created = await variableCompensationsService.create({
        unitId: unit.id,
        resourceId: compensationForm.resourceId,
        periodMonth: compensationMonth,
        amount,
        concept: compensationForm.concept || 'Comisión',
        paymentDate: compensationForm.paymentDate || undefined,
        notes: compensationForm.notes || undefined,
        source: 'manual'
      });

      setVariableCompensations((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setCompensationForm({
        resourceId: '',
        amount: '',
        concept: 'Comisión',
        paymentDate: new Date().toISOString().split('T')[0],
        notes: ''
      });
      setNotification({ type: 'success', message: 'Comisión/remuneración variable registrada.' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al guardar comisión variable:', error);
      const msg =
        error instanceof Error ? error.message : 'Error al guardar la comisión/remuneración variable.';
      setNotification({ type: 'error', message: msg });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingCompensation(false);
    }
  };

  const handleDeleteVariableCompensation = async (id: string) => {
    if (!canEditPersonnel) return;
    if (!confirm('¿Eliminar este registro variable?')) return;

    try {
      await variableCompensationsService.delete(id);
      setVariableCompensations(prev => prev.filter(item => item.id !== id));
      setNotification({ type: 'success', message: 'Registro eliminado.' });
      setTimeout(() => setNotification(null), 3000);
    } catch (error) {
      console.error('Error al eliminar comisión variable:', error);
      setNotification({ type: 'error', message: 'Error al eliminar el registro.' });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const handleImportVariableCompensations = async (file: File | null) => {
    if (!canEditPersonnel) return;
    if (!file) return;
    setIsSavingCompensation(true);

    try {
      const { excelService } = await import('../services/excelService');
      const { data, result } = await excelService.importVariableCompensationsFromExcel(file);
      const unmatched: string[] = [];

      const rowsToCreate = data.flatMap(row => {
        const worker = allUnitPersonnel.find(person => {
          const sameDni = row.dni && person.dni && person.dni.trim() === row.dni.trim();
          const sameName = row.trabajador && person.name.trim().toLowerCase() === row.trabajador.trim().toLowerCase();
          return sameDni || sameName;
        });

        if (!worker) {
          unmatched.push(row.dni || row.trabajador || 'Fila sin identificación');
          return [];
        }

        return [{
          unitId: unit.id,
          resourceId: worker.id,
          periodMonth: row.mes || compensationMonth,
          amount: row.monto,
          concept: row.concepto || 'Comisión',
          paymentDate: row.fechaPago,
          notes: row.notas,
          source: 'import' as const
        }];
      });

      if (rowsToCreate.length > 0) {
        const inserted = await variableCompensationsService.createMany(rowsToCreate);
        setVariableCompensations((prev) => {
          const next = [...inserted, ...prev];
          const byId = new Map(next.map((row) => [row.id, row]));
          return Array.from(byId.values());
        });
      }
      const skippedText = unmatched.length > 0 ? ` ${unmatched.length} fila(s) no coincidieron con trabajadores de esta unidad.` : '';
      const failedText = result.failed > 0 ? ` ${result.failed} fila(s) tenían errores de formato.` : '';
      setNotification({
        type: unmatched.length || result.failed ? 'info' : 'success',
        message: `Importación completada: ${rowsToCreate.length} registro(s) cargado(s).${skippedText}${failedText}`
      });
      setTimeout(() => setNotification(null), 8000);
    } catch (error) {
      console.error('Error al importar comisiones variables:', error);
      setNotification({ type: 'error', message: 'Error al importar la tabla de comisiones/remuneraciones variables.' });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsSavingCompensation(false);
    }
  };

  const handleExportVariableCompensations = async () => {
    try {
      const { excelService } = await import('../services/excelService');
      const headers = ['Mes', 'Trabajador', 'DNI', 'Puesto', 'Concepto', 'Monto', 'Fecha Pago', 'Origen', 'Notas'];
      const data = variableCompensations.map(item => {
        const worker = getWorkerById(item.resourceId);
        return {
          'Mes': item.periodMonth,
          'Trabajador': worker?.name || 'Trabajador no encontrado',
          'DNI': worker?.dni || '',
          'Puesto': worker?.puesto || '',
          'Concepto': item.concept,
          'Monto': item.amount,
          'Fecha Pago': item.paymentDate || '',
          'Origen': item.source === 'import' ? 'Importado' : 'Manual',
          'Notas': item.notes || ''
        };
      });

      await excelService.exportToExcel(data, headers, {
        filename: `comisiones_${unit.name}_${compensationMonth}.xlsx`,
        sheetName: 'Comisiones'
      });
    } catch (error) {
      console.error('Error al exportar comisiones variables:', error);
      setNotification({ type: 'error', message: 'Error al exportar comisiones/remuneraciones variables.' });
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const personnelIdsKey = useMemo(
    () => personnel.map(p => p.id).sort().join(','),
    [personnel]
  );

  useEffect(() => {
    if (activeTab !== 'personnel') return;
    setContractHistory(prev => {
      const next = { ...prev };
      let changed = false;
      for (const person of personnel) {
        if (next[person.id] === undefined && Array.isArray(person.contractHistory)) {
          next[person.id] = person.contractHistory;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    const ids = personnel.map(p => p.id).filter(id => {
      if (contractHistoryRef.current[id] !== undefined) return false;
      const worker = personnel.find(p => p.id === id);
      return !Array.isArray(worker?.contractHistory);
    });
    if (ids.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const { contractService } = await import('../services/contractService');
        const results = await Promise.all(
          ids.map(async (id) => {
            const h = await contractService.getContractHistory(id);
            return [id, h] as const;
          })
        );
        if (cancelled) return;
        setContractHistory(prev => {
          const next = { ...prev };
          for (const [id, h] of results) {
            if (next[id] === undefined) next[id] = h;
          }
          return next;
        });
      } catch (e) {
        console.error('Error precargando historial de contratos:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, personnelIdsKey, personnel]);
  
  const equipment = unit.resources.filter(r => r.type === ResourceType.EQUIPMENT);
  const materials = unit.resources.filter(r => r.type === ResourceType.MATERIAL);

  const getUpcomingEvents = () => {
    const today = new Date();
    today.setHours(0,0,0,0);
    const events = [
      ...unit.logs.filter(l => new Date(l.date) >= today).map(l => ({ date: l.date, title: l.type, desc: l.description, type: 'log' })),
      ...unit.resources.filter(r => r.nextMaintenance && new Date(r.nextMaintenance) >= today).map(r => ({ date: r.nextMaintenance!, title: 'Mantenimiento', desc: `Equipo: ${r.name}`, type: 'maintenance' })),
      ...unit.resources.flatMap(r => r.trainings || []).filter(t => t.status === 'Programado' || (new Date(t.date) >= today && t.status !== 'Completado')).map(t => ({ date: t.date, title: 'Capacitación', desc: t.topic, type: 'training' }))
    ];
    return events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  };
  const upcomingEvents = getUpcomingEvents();

  const getAssetIcon = (type: string) => {
    switch (type) {
        case 'Uniforme': return <Shirt size={16} className="text-blue-500" />;
        case 'Tecnologia': return <Laptop size={16} className="text-purple-500" />;
        case 'EPP': return <HardHat size={16} className="text-orange-500" />;
        default: return <Briefcase size={16} className="text-slate-500" />;
    }
  };

  const getPersonName = (id: string) => {
     const worker = personnel.find(p => p.id === id);
     if (worker) return worker.name;
     const manager = availableStaff.find(m => m.id === id);
     if (manager) return manager.name;
     return id;
  };

  const resolveTeamContact = (contact?: UnitContact): UnitContact | undefined => {
    if (!contact) return undefined;
    const staffMember = contact.id ? availableStaff.find((member) => member.id === contact.id) : undefined;
    if (!staffMember) return contact;
    const email = (staffMember.email || contact.email || '').trim();
    const phone = (staffMember.phone || contact.phone || '').trim();
    return {
      id: staffMember.id,
      name: staffMember.name || contact.name,
      photo: staffMember.photo || contact.photo,
      phone: phone || undefined,
      email: email || undefined,
    };
  };

  const coordinatorContact = resolveTeamContact(unit.coordinator);
  const residentContact = resolveTeamContact(unit.residentSupervisor);
  const rovingContact = resolveTeamContact(unit.rovingSupervisor);

  // Helper component for multi-zone selection
  const ZoneMultiSelect = ({ selectedZones, onChange }: { selectedZones: string[], onChange: (zones: string[]) => void }) => {
     const toggleZone = (zoneName: string) => {
        if (selectedZones.includes(zoneName)) {
           onChange(selectedZones.filter(z => z !== zoneName));
        } else {
           onChange([...selectedZones, zoneName]);
        }
     }
     
     return (
        <div className="border border-slate-300 rounded-lg p-2 max-h-32 overflow-y-auto bg-white">
           {unit.zones.map(z => (
               <label key={z.id} className="flex items-center p-1 hover:bg-slate-50 cursor-pointer text-sm">
                   <input 
                      type="checkbox" 
                      className="mr-2"
                      checked={selectedZones.includes(z.name)}
                      onChange={() => toggleZone(z.name)}
                   />
                   <span className="text-slate-700">{z.name}</span>
               </label>
           ))}
           {unit.zones.length === 0 && <span className="text-xs text-slate-400 italic p-1">No hay zonas definidas.</span>}
        </div>
     );
  };

  // --- CLIENT REQUESTS RENDERER ---
  const renderClientRequests = () => {
    const requests = unit.requests || [];
    
    return (
        <div className="space-y-6 animate-in fade-in duration-300 pb-10">
            <div className="flex justify-between items-center mb-4">
                <div>
                   <h3 className="font-bold text-slate-700 text-lg flex items-center"><MessageSquarePlus className="mr-2"/> Requerimientos y Observaciones</h3>
                   <p className="text-slate-500 text-sm">Solicitudes del cliente, reclamos del formulario público y seguimiento de acuerdos.</p>
                </div>
                {canCreateRequests && (
                    <button 
                       onClick={() => {
                         closeAllModalsExcept('request');
                         setShowRequestModal(true);
                       }} 
                       className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center shadow-sm"
                    >
                        <Plus size={16} className="mr-1.5"/> Nueva Solicitud
                    </button>
                )}
            </div>

            <PublicIncidentDesk
              unitId={unit.id}
              canManage={canManagePublicIncidents}
              hideDni={userRole === 'CLIENT'}
            />

            <div className="grid grid-cols-1 gap-4">
                {requests.length === 0 && (
                    <div className="bg-slate-50 rounded-xl border border-slate-200 border-dashed p-10 flex flex-col items-center justify-center text-slate-400">
                        <MessageSquarePlus size={48} className="mb-4 opacity-30"/>
                        <p className="font-medium">No hay requerimientos registrados.</p>
                    </div>
                )}
                
                {requests.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(req => {
                    const relatedRes = req.relatedResourceId ? unit.resources.find(r => r.id === req.relatedResourceId) : null;
                    const hasAttachments = req.attachments && req.attachments.length > 0;

                    return (
                        <div key={req.id} className={`bg-white rounded-xl border shadow-sm transition-shadow hover:shadow-md ${req.status === 'RESOLVED' ? 'border-l-4 border-l-green-500 border-slate-200' : 'border-l-4 border-l-yellow-500 border-slate-200'}`}>
                             <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
                                 {/* LEFT COLUMN: DETAILS */}
                                 <div className="lg:col-span-2 p-5 border-b lg:border-b-0 lg:border-r border-slate-100">
                                     <div className="flex justify-between items-start mb-3">
                                         <div>
                                             <div className="flex items-center gap-2 mb-1">
                                                 <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${REQUEST_STATUS_STYLES[req.status]}`}>
                                                     {req.status === 'IN_PROGRESS' ? 'En Proceso' : req.status === 'RESOLVED' ? 'Resuelto' : 'Pendiente'}
                                                 </span>
                                                 <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${PRIORITY_STYLES[req.priority]}`}>
                                                     {req.priority === 'HIGH' ? 'Alta' : req.priority === 'MEDIUM' ? 'Media' : 'Baja'}
                                                 </span>
                                                 <span className="text-xs text-slate-400 font-mono">{req.date}</span>
                                             </div>
                                             {req.title && (
                                                 <h4 className="font-bold text-slate-800 text-base mb-1">
                                                     {req.title}
                                                 </h4>
                                             )}
                                             <h4 className="font-bold text-slate-800 text-sm">
                                                 {req.caseKind && req.caseKind !== 'REQUERIMIENTO' ? requestCaseKindLabel(req.caseKind) : (req.category === 'PERSONNEL' ? 'Personal' : req.category === 'LOGISTICS' ? 'Logística' : 'General')}
                                                 {relatedRes && <span className="font-normal text-slate-500 ml-1">sobre: {relatedRes.name}</span>}
                                             </h4>
                                             {(req.zoneName || req.occurredAt || req.source === 'PUBLIC_FORM' || (req.reporterDni && userRole !== 'CLIENT')) && (
                                                 <p className="text-xs text-slate-500 mt-1">
                                                   {req.source === 'PUBLIC_FORM' && <span className="mr-2">Formulario público</span>}
                                                   {req.zoneName && <span className="mr-2">Zona: {req.zoneName}</span>}
                                                   {req.occurredAt && <span className="mr-2">Hecho: {formatRequestMoment(req.occurredAt)}</span>}
                                                   {req.reporterDni && userRole !== 'CLIENT' && <span>DNI {req.reporterDni}</span>}
                                                 </p>
                                             )}
                                         </div>
                                         
                                         <div className="flex items-center gap-1">
                                             {/* Old Edit Button - Kept for Resolving/Changing Status */}
                                             <button 
                                                onClick={() => {
                                                    setEditingRequest(req);
                                                    setResolveAttachments(req.responseAttachments || []);
                                                    setResolveStatus(req.status);
                                                    setResolveResponse(req.response || '');
                                                    setResolveTitle(req.title || '');
                                                }} 
                                                className="text-xs bg-slate-50 hover:bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg font-medium transition-colors border border-slate-200"
                                                title="Gestionar Estado / Resolver"
                                             >
                                                 <Edit2 size={14}/>
                                             </button>
                                             {canDeleteRequests && (
                                                 <button 
                                                     onClick={() => handleDeleteRequest(req.id)} 
                                                     className="text-xs bg-slate-50 hover:bg-red-50 text-slate-600 hover:text-red-600 px-3 py-1.5 rounded-lg font-medium transition-colors border border-slate-200 hover:border-red-200"
                                                     title="Eliminar requerimiento"
                                                 >
                                                     <Trash2 size={14}/>
                                                 </button>
                                             )}
                                         </div>
                                     </div>
                                     
                                     <p className="text-slate-700 text-sm mb-4 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100 italic">
                                        "{req.description}"
                                     </p>

                                     {hasAttachments && (
                                         <div className="mb-4">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase mb-2 flex items-center"><Paperclip size={12} className="mr-1"/> Evidencias Cliente ({req.attachments!.length})</p>
                                            <div className="flex gap-2 overflow-x-auto pb-2">
                                                {req.attachments!.map((img, i) => (
                                                    <RequestAttachmentThumb
                                                      key={i}
                                                      url={img}
                                                      alt={`Evidencia ${i + 1}`}
                                                      onOpen={(src) => {
                                                        setImageModalUrl(src);
                                                        setShowImageModal(true);
                                                      }}
                                                    />
                                                ))}
                                            </div>
                                         </div>
                                     )}

                                     <div className="text-xs text-slate-400 flex items-center justify-between border-t border-slate-50 pt-2">
                                         <span>Autor: {req.author}</span>
                                         {req.resolvedDate && <span className="text-green-600 font-bold flex items-center"><CheckCircle size={12} className="mr-1"/> Resuelto el: {req.resolvedDate}</span>}
                                     </div>

                                     {/* Resolved Response Preview */}
                                     {req.status === 'RESOLVED' && req.response && (
                                         <div className="mt-2 pt-2 border-t border-slate-100">
                                             <p className="text-xs font-bold text-slate-500 uppercase mb-1 flex items-center"><UserCheck size={12} className="mr-1"/> Solución Final:</p>
                                             <p className="text-sm text-slate-600 line-clamp-2">{req.response}</p>
                                         </div>
                                     )}

                                     {/* Response Attachments Display (Admin Evidence) */}
                                     {req.responseAttachments && req.responseAttachments.length > 0 && (
                                         <div className="mt-3 pt-3 border-t border-slate-100">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase mb-2 flex items-center"><Paperclip size={12} className="mr-1"/> Evidencias de Respuesta ({req.responseAttachments.length})</p>
                                            <div className="flex gap-2 overflow-x-auto pb-2">
                                                {req.responseAttachments.map((img, i) => (
                                                    <RequestAttachmentThumb
                                                      key={i}
                                                      url={img}
                                                      alt={`Evidencia respuesta ${i + 1}`}
                                                      frameClassName="border-green-200 hover:border-green-400"
                                                      onOpen={(src) => {
                                                        setImageModalUrl(src);
                                                        setShowImageModal(true);
                                                      }}
                                                    />
                                                ))}
                                            </div>
                                         </div>
                                     )}
                                 </div>

                                 {/* RIGHT COLUMN: INLINE CHAT */}
                                 <div className="bg-slate-50/50 flex flex-col h-full min-h-[280px] lg:min-h-0 border-l border-slate-100">
                                     <div className="p-3 border-b border-slate-200 bg-slate-50 flex-shrink-0">
                                         <h6 className="text-[10px] uppercase font-bold text-slate-500 flex items-center">
                                             <MessageCircle size={12} className="mr-1.5" /> Discusión / Chat
                                         </h6>
                                     </div>
                                     
                                     <RequestDiscussionThread
                                       comments={req.comments}
                                       userRole={userRole}
                                       variant="inline"
                                       onDeleteComment={handleDeleteRequestComment}
                                     />

                                     {/* Input Area */}
                                     <div className="p-3 border-t border-slate-200 bg-white">
                                         <div className="flex gap-2">
                                             <input 
                                                 type="text" 
                                                 className="flex-1 border border-slate-300 rounded-md px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-blue-500"
                                                 placeholder="Escribir comentario..."
                                                 value={commentDrafts[req.id] || ''}
                                                 onChange={(e) => setCommentDrafts({...commentDrafts, [req.id]: e.target.value})}
                                                 onKeyDown={(e) => {
                                                   if (e.key === 'Enter') {
                                                     e.preventDefault();
                                                     void handleInlineCommentSubmit(req.id);
                                                   }
                                                 }}
                                             />
                                             <button 
                                                 type="button"
                                                 onClick={() => void handleInlineCommentSubmit(req.id)} 
                                                 disabled={!commentDrafts[req.id]?.trim()} 
                                                 className="bg-slate-800 text-white p-1.5 rounded-md hover:bg-slate-900 disabled:opacity-50 transition-colors"
                                             >
                                                 <Send size={14} />
                                             </button>
                                         </div>
                                     </div>
                                 </div>
                             </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
  };


  // Hook para detectar si estamos en móvil
  const [isMobile, setIsMobile] = useState(false);
  
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const renderZoneManagement = () => {
    const shiftLabels: Record<string, string> = {
      Day: 'Día',
      Afternoon: 'Tarde',
      Night: 'Noche',
      OFF: 'Descanso',
      Vacation: 'Vacaciones',
      Sick: 'Enfermedad',
    };

    return (
      <div className="pt-4 border-t border-slate-100">
        <label className="block text-sm font-medium text-slate-700 mb-2">Gestión de Zonas y Turnos</label>
        {editForm.zones.map(z => {
          const displayShifts = z.shifts.map(s => shiftLabels[s] || s).join(', ');
          return (
            <div key={z.id} className="flex justify-between items-center bg-slate-50 p-2 rounded mb-2 border border-slate-100">
              <div>
                <span className="font-bold text-sm">{z.name}</span>
                <span className="text-xs text-slate-500"> ({displayShifts})</span>
              </div>
              <button onClick={() => handleDeleteZone(z.id)} className="text-red-500 hover:text-red-700" title="Eliminar zona">
                <Trash2 size={16}/>
              </button>
            </div>
          );
        })}
        <div className="flex flex-col gap-2 mt-2">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Nombre Zona"
              className="flex-1 border border-slate-300 rounded p-1.5 text-sm"
              value={newZoneName}
              onChange={e => setNewZoneName(e.target.value)}
            />
            <button
              type="button"
              onClick={handleAddZone}
              className="bg-blue-600 text-white px-3 py-1.5 rounded text-sm hover:bg-blue-700"
            >
              Agregar
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="text-xs text-slate-600 self-center">Turnos:</span>
            {(['Day', 'Afternoon', 'Night', 'OFF', 'Vacation', 'Sick'] as const).map(shift => {
              const isSelected = newZoneShifts.includes(shift);
              return (
                <button
                  key={shift}
                  type="button"
                  onClick={() => {
                    if (isSelected) {
                      setNewZoneShifts(newZoneShifts.filter(s => s !== shift));
                    } else {
                      setNewZoneShifts([...newZoneShifts, shift]);
                    }
                  }}
                  className={`px-3 py-1 rounded text-xs border transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {shiftLabels[shift] || shift}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // --- BLUEPRINT RENDERER ---
  const renderBlueprint = () => {
    const zonesToUse = editForm.zones ?? unit.zones;
    
    const selectedZone = zonesToUse.find(z => z.id === selectedZoneId);
    
    // Filter resources that have this zone in their assignedZones array
    const zoneResources = selectedZone ? unit.resources.filter(r => r.assignedZones?.includes(selectedZone.name)) : [];

    // Split for better display in sidebar
    const zonePersonnel = zoneResources.filter(r => isActiveOperationalPersonnel(r));
    const zoneEquipment = zoneResources.filter(r => r.type === ResourceType.EQUIPMENT);
    const zoneMaterials = zoneResources.filter(r => r.type === ResourceType.MATERIAL);
    const zoneAssignedAssets = zoneResources.filter(r => r.type === ResourceType.PERSONNEL).flatMap(worker =>
      (worker.assignedAssets || []).map(asset => ({
        ...asset,
        workerId: worker.id,
        workerName: worker.name,
      }))
    );

    // Summary Calculations for Header
    const totalArea = zonesToUse.reduce((acc, z) => acc + (z.area || 0), 0);
    const totalPersonnel = unit.resources.filter(r => isActiveOperationalPersonnel(r)).length;
    const totalEquipment = unit.resources.filter(r => r.type === ResourceType.EQUIPMENT).length;
    const totalMaterials = unit.resources.filter(r => r.type === ResourceType.MATERIAL).length;
    
    // Filter zones for current layer. Zonas sin nivel, o con un nivel que ya no existe, se muestran en el primer nivel.
    const activeLayers = unit.blueprintLayers || [];
    const currentZones = zonesToUse.filter(z => zoneBelongsToLayer(z, activeLayerId, activeLayers));
    const displayZones = withVisibleLayouts(currentZones);
    const neededRows = displayZones.reduce((max, z) => Math.max(max, (z.layout?.y || 1) + (z.layout?.h || 1) - 1), 12);
    const rowCount = Math.max(gridRows, neededRows);
    planRowsRef.current = rowCount;
    const hiddenCount = zonesToUse.length - currentZones.length;
    const layerWithZones = activeLayers.find(layer => zonesToUse.some(z => z.layout?.layerId === layer.id));

    return (
    <div className="flex flex-col animate-in fade-in duration-300 pb-10">
       
       {/* 1. TOP SUMMARY HEADER */}
       <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Área Total</p>
                  <p className="text-xl font-bold text-slate-800">{totalArea} m²</p>
              </div>
              <div className="p-2 bg-slate-100 rounded-lg text-slate-500"><Maximize size={20}/></div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Dotación Total</p>
                  <p className="text-xl font-bold text-slate-800">{totalPersonnel}</p>
              </div>
              <div className="p-2 bg-blue-100 rounded-lg text-blue-600"><Users size={20}/></div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Maquinaria</p>
                  <p className="text-xl font-bold text-slate-800">{totalEquipment}</p>
              </div>
              <div className="p-2 bg-orange-100 rounded-lg text-orange-600"><Truck size={20}/></div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Insumos/Mat</p>
                  <p className="text-xl font-bold text-slate-800">{totalMaterials}</p>
              </div>
              <div className="p-2 bg-purple-100 rounded-lg text-purple-600"><Package size={20}/></div>
          </div>
       </div>

       {/* Toolbar & Layer Tabs */}
       <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm sticky top-0 z-20 mb-4">
           <div className="flex justify-between items-center mb-4">
               <div>
                   <h3 className="font-bold text-slate-700 text-lg flex items-center"><LayoutGrid className="mr-2"/> Plano de Distribución</h3>
                   <p className="text-xs text-slate-500">
                     {zonesToUse.length === 0
                       ? 'Sin zonas cargadas. Usa Editar plano para agregarlas.'
                       : currentZones.length === 0
                         ? `Hay ${zonesToUse.length} zona(s), pero ninguna en este nivel.`
                         : `${currentZones.length} zona(s) en este nivel${hiddenCount > 0 ? ` · ${hiddenCount} en otros niveles` : ''}.`}
                   </p>
               </div>
               {canEditBlueprint && (
                   <button 
                      onClick={() => {
                        if (isEditingBlueprint) {
                          // Al finalizar edición, confirmar que se guardaron los cambios
                          setNotification({ type: 'success', message: 'Cambios en plano guardados correctamente' });
                          setTimeout(() => setNotification(null), 3000);
                        }
                        setIsEditingBlueprint(!isEditingBlueprint);
                      }} 
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center shadow-sm ${isEditingBlueprint ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                   >
                       {isEditingBlueprint ? <CheckSquare size={16} className="mr-2"/> : <Edit2 size={16} className="mr-2"/>} 
                       {isEditingBlueprint ? 'Finalizar Edición' : 'Editar Plano'}
                   </button>
               )}
           </div>

           {/* Layer Tabs */}
           <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-100">
                {activeLayers.map(layer => (
                    <div 
                        key={layer.id}
                        className={`px-4 py-2 rounded-t-lg text-sm font-medium cursor-pointer flex items-center gap-2 border-b-2 transition-colors
                            ${activeLayerId === layer.id ? 'border-blue-500 text-blue-600 bg-blue-50/50' : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'}
                        `}
                        onClick={() => setActiveLayerId(layer.id)}
                    >
                        <Layers size={14}/>
                        {isEditingBlueprint ? (
                            <input 
                                type="text" 
                                className="bg-transparent border-b border-slate-300 outline-none w-20 text-xs" 
                                value={layer.name} 
                                onChange={(e) => handleRenameLayer(layer.id, e.target.value)}
                                onClick={e => e.stopPropagation()}
                            />
                        ) : (
                            <span>{layer.name}</span>
                        )}
                        {isEditingBlueprint && (
                            <button onClick={(e) => { e.stopPropagation(); handleDeleteLayer(layer.id); }} className="text-slate-300 hover:text-red-500"><X size={12}/></button>
                        )}
                    </div>
                ))}
                
                {isEditingBlueprint && (
                    <button onClick={handleAddLayer} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-full transition-colors" title="Agregar Nivel/Página">
                        <Plus size={16}/>
                    </button>
                )}
           </div>
           {displayZones.length > 0 && (
             <div className="flex flex-wrap gap-2 mt-3">
               {displayZones.map(zone => (
                 <button
                   key={zone.id}
                   type="button"
                   onClick={() => setSelectedZoneId(zone.id)}
                   className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${selectedZoneId === zone.id ? 'border-slate-800 text-slate-900 bg-slate-50' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                 >
                   <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: zone.layout?.color || '#94a3b8' }} />
                   {zone.name}
                 </button>
               ))}
             </div>
           )}
           {currentZones.length === 0 && zonesToUse.length > 0 && (
             <p className="text-xs text-amber-700 mt-3">
               Las zonas ingresadas no aparecen en este nivel.
               {layerWithZones && activeLayerId !== layerWithZones.id && (
                 <button type="button" className="ml-2 underline font-semibold" onClick={() => setActiveLayerId(layerWithZones.id)}>
                   Ver {layerWithZones.name}
                 </button>
               )}
             </p>
           )}
       </div>

       <div className="flex flex-col lg:flex-row gap-6 w-full">
           {/* MAP CANVAS */}
           <div 
              className={`flex-1 bg-slate-900 rounded-xl relative shadow-inner border-2 border-slate-700 select-none flex flex-col overflow-hidden ${
                isMobile ? 'aspect-square' : ''
              }`}
              style={{ 
                // En móvil: mantener relación de aspecto 1:1 (cuadrado) para mostrar miniatura proporcional
                // En desktop: altura flexible
                width: '100%',
                minHeight: isMobile ? 'auto' : '600px',
                height: isMobile ? 'auto' : '600px',
                maxHeight: isMobile ? '100vw' : 'none',
                display: 'flex',
                flexDirection: 'column'
              }}
           >
              {/* Scrollable Container */}
              <div 
                  ref={gridRef}
                  className="flex-1 overflow-auto relative custom-scrollbar bg-slate-900"
                  style={{ 
                    minHeight: '0',
                    position: 'relative',
                    width: '100%',
                    height: '100%',
                    flex: '1 1 auto'
                  }}
                  onMouseMove={handleGridMouseMove}
                  onMouseUp={handleGridMouseUp}
                  onMouseLeave={handleGridMouseUp}
              >
                  {/* Grid Background Pattern */}
                  <div 
                    className="absolute inset-0 opacity-20 pointer-events-none" 
                    style={{ 
                      backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', 
                      backgroundSize: '8.33% 8.33%',
                      zIndex: 1
                    }}
                  ></div>
                  
                  {/* Grid Container (12 cols x 12 rows fixed per page) */}
                  <div 
                    className={`grid grid-cols-12 w-full relative ${
                      isMobile ? 'gap-0.5 p-1' : 'gap-2 p-2 md:p-8'
                    }`}
                    style={{ 
                      gridTemplateRows: `repeat(${rowCount}, minmax(52px, 1fr))`,
                      height: isMobile ? '100%' : `${Math.max(600, rowCount * 56)}px`,
                      minHeight: isMobile ? '100%' : undefined,
                      minWidth: '100%',
                      position: 'relative',
                      zIndex: 2,
                      aspectRatio: isMobile ? '1 / 1' : undefined
                    }}
                  >
                      {displayZones.length === 0 && (
                        <div className="col-span-12 row-span-3 flex items-center justify-center p-6">
                          <p className="text-slate-300 text-sm text-center max-w-xs">
                            {zonesToUse.length === 0
                              ? 'No hay zonas en esta unidad.'
                              : 'No hay zonas en este nivel.'}
                          </p>
                        </div>
                      )}
                      {displayZones.map(zone => {
                          // Count resources in this zone (checking inclusion in array)
                          const zP = unit.resources.filter(r => isActiveOperationalPersonnel(r) && r.assignedZones?.includes(zone.name)).length;
                          const zE = unit.resources.filter(r => r.type === ResourceType.EQUIPMENT && r.assignedZones?.includes(zone.name)).length;
                          const zM = unit.resources.filter(r => r.type === ResourceType.MATERIAL && r.assignedZones?.includes(zone.name)).length;
                          const zA = unit.resources
                            .filter(r => r.type === ResourceType.PERSONNEL && r.assignedZones?.includes(zone.name))
                            .reduce((count, r) => count + (r.assignedAssets || []).length, 0);
                          
                          const layout = zone.layout || { x: 1, y: 1, w: 2, h: 2, color: '#94a3b8' };
                          const isSelected = selectedZoneId === zone.id;
                          
                          return (
                              <div 
                                    key={zone.id}
                                    onMouseDown={(e) => isEditingBlueprint ? handleGridMouseDown(e, zone, 'drag') : setSelectedZoneId(zone.id)}
                                    onClick={() => !isEditingBlueprint && setSelectedZoneId(zone.id)}
                                    className={`rounded-xl flex flex-col shadow-lg transition-all border-2 relative overflow-hidden group
                                        ${isEditingBlueprint ? 'cursor-move' : 'cursor-pointer'}
                                        ${isSelected ? 'ring-4 ring-white ring-offset-2 ring-offset-slate-900 z-20 shadow-2xl scale-[1.02]' : 'border-transparent/20 hover:scale-[1.01]'}
                                    `}
                                    style={{
                                        gridColumnStart: layout.x,
                                        gridColumnEnd: `span ${layout.w}`,
                                        gridRowStart: layout.y,
                                        gridRowEnd: `span ${layout.h}`,
                                        backgroundColor: layout.color,
                                        color: '#1e293b'
                                    }}
                              >
                                  {/* Zone Header */}
                                  <div className={`flex justify-between items-center bg-white/20 backdrop-blur-sm ${isMobile ? 'p-1' : 'p-3'}`}>
                                      <span className={`font-bold leading-tight uppercase tracking-wide truncate ${
                                        isMobile ? 'text-[8px]' : 'text-xs md:text-sm'
                                      }`}>{zone.name}</span>
                                      {isEditingBlueprint && <Move size={isMobile ? 8 : 12} className="opacity-50"/>}
                                  </div>
                                  
                                  {/* Zone Content (Icons) */}
                                  <div className={`flex-1 flex flex-col justify-center items-center ${isMobile ? 'p-0.5 gap-0.5' : 'p-2 gap-2'}`}>
                                      <div className={`flex items-center justify-center ${isMobile ? 'gap-1' : 'gap-4'}`}>
                                          {zP > 0 && (
                                              <div className="flex flex-col items-center">
                                                  <Users size={isMobile ? 12 : 24} className={`opacity-80 ${isMobile ? 'mb-0' : 'mb-0.5'}`} />
                                                  <span className={`font-bold bg-white/40 rounded-full ${
                                                    isMobile ? 'text-[7px] px-0.5' : 'text-[10px] px-1.5'
                                                  }`}>{zP}</span>
                                              </div>
                                          )}
                                          {zE > 0 && (
                                              <div className="flex flex-col items-center">
                                                  <Truck size={isMobile ? 12 : 24} className={`opacity-80 ${isMobile ? 'mb-0' : 'mb-0.5'}`} />
                                                  <span className={`font-bold bg-white/40 rounded-full ${
                                                    isMobile ? 'text-[7px] px-0.5' : 'text-[10px] px-1.5'
                                                  }`}>{zE}</span>
                                              </div>
                                          )}
                                            {zM > 0 && (
                                              <div className="flex flex-col items-center">
                                                  <Package size={isMobile ? 12 : 24} className={`opacity-80 ${isMobile ? 'mb-0' : 'mb-0.5'}`} />
                                                  <span className={`font-bold bg-white/40 rounded-full ${
                                                    isMobile ? 'text-[7px] px-0.5' : 'text-[10px] px-1.5'
                                                  }`}>{zM}</span>
                                              </div>
                                          )}
                                          {zA > 0 && (
                                              <div className="flex flex-col items-center">
                                                  <Briefcase size={isMobile ? 12 : 24} className={`opacity-80 ${isMobile ? 'mb-0' : 'mb-0.5'}`} />
                                                  <span className={`font-bold bg-white/40 rounded-full ${
                                                    isMobile ? 'text-[7px] px-0.5' : 'text-[10px] px-1.5'
                                                  }`}>{zA}</span>
                                              </div>
                                          )}
                                      </div>
                                  </div>

                                  {/* Zone Footer */}
                                  <div className={`flex justify-between items-end ${isMobile ? 'p-0.5' : 'p-2'}`}>
                                      <div className={`bg-white/50 rounded-full font-mono font-medium backdrop-blur-sm shadow-sm ${
                                        isMobile ? 'text-[7px] px-1 py-0' : 'text-[10px] px-2 py-0.5'
                                      }`}>
                                          {zone.area || 0} m²
                                      </div>
                                      
                                      {/* Resize Handle (Only visible in edit mode) */}
                                      {isEditingBlueprint && (
                                          <div 
                                              className={`bg-white rounded-full shadow-md flex items-center justify-center cursor-se-resize hover:scale-110 transition-transform absolute ${
                                                isMobile ? 'w-4 h-4 bottom-0.5 right-0.5' : 'w-6 h-6 bottom-1 right-1'
                                              }`}
                                              onMouseDown={(e) => handleGridMouseDown(e, zone, 'resize')}
                                          >
                                              <Maximize2 size={isMobile ? 8 : 12} className="text-slate-600"/>
                                          </div>
                                      )}
                                  </div>
                              </div>
                          );
                      })}
                  </div>
              </div>
              
              {/* Bottom Resize Handle for Infinite Canvas */}
              {isEditingBlueprint && (
                  <div 
                    className="h-4 bg-slate-800 border-t border-slate-700 cursor-ns-resize flex items-center justify-center hover:bg-slate-700 transition-colors z-30"
                    onMouseDown={handleMapResizeStart}
                    title="Arrastrar para ampliar el mapa hacia abajo"
                  >
                      <GripHorizontal className="text-slate-500" size={16}/>
                  </div>
              )}
           </div>

           {/* DYNAMIC SIDEBAR */}
           <div className="w-full lg:w-96 flex flex-col gap-6">
               {isEditingBlueprint && (
                   <div className="bg-white rounded-xl border border-slate-200 shadow-lg p-5">
                       {renderZoneManagement()}
                   </div>
               )}
               
               {/* 1. Edit Zone Details Panel */}
               {selectedZone ? (
                   <div className="bg-white rounded-xl border border-slate-200 shadow-lg p-5 flex flex-col animate-in slide-in-from-right duration-300">
                       <div className="flex justify-between items-center mb-4 border-b border-slate-100 pb-2">
                           <div className="flex items-center">
                               <div className="w-4 h-4 rounded-full mr-2 shadow-sm" style={{ backgroundColor: selectedZone.layout?.color }}></div>
                               <h4 className="font-bold text-slate-800">Detalle de Zona</h4>
                           </div>
                           <button onClick={() => setSelectedZoneId(null)} className="text-slate-400 hover:text-slate-600"><X size={16}/></button>
                       </div>
                       
                       <div className="space-y-4 mb-4">
                            {/* Editable Fields */}
                           <div className="grid grid-cols-2 gap-4">
                               <div>
                                   <label className="text-xs font-bold text-slate-500 uppercase mb-1 block">Nombre</label>
                                   {isEditingBlueprint ? (
                                       <input type="text" className="w-full border border-slate-300 rounded p-1.5 text-sm outline-none" value={selectedZone.name} onChange={e => updateSelectedZoneDetails('name', e.target.value)} />
                                   ) : <p className="text-sm font-medium">{selectedZone.name}</p>}
                               </div>
                               <div>
                                   <label className="text-xs font-bold text-slate-500 uppercase mb-1 block">Área (m²)</label>
                                   {isEditingBlueprint ? (
                                       <input type="number" className="w-full border border-slate-300 rounded p-1.5 text-sm outline-none" value={selectedZone.area || 0} onChange={e => updateSelectedZoneDetails('area', Number(e.target.value))} />
                                   ) : <p className="text-sm font-medium">{selectedZone.area} m²</p>}
                               </div>
                           </div>
                           
                           {isEditingBlueprint && (
                               <div>
                                   <label className="text-xs font-bold text-slate-500 uppercase mb-1 block">Color Identificativo</label>
                                   <div className="flex gap-2 flex-wrap">
                                       {['#dbeafe', '#dcfce7', '#fef3c7', '#fee2e2', '#f3e8ff', '#ffedd5', '#e2e8f0', '#cbd5e1'].map(c => (
                                           <div 
                                             key={c} 
                                             onClick={() => updateSelectedZoneDetails('color', c)}
                                             className={`w-8 h-8 rounded-full cursor-pointer shadow-sm border-2 transition-transform hover:scale-110 ${selectedZone.layout?.color === c ? 'border-slate-800 scale-110' : 'border-transparent'}`}
                                             style={{ backgroundColor: c }}
                                           />
                                       ))}
                                   </div>
                               </div>
                           )}
                       </div>

                       {/* 2. Resources List for Selected Zone (CATEGORIZED) */}
                       <div className="border-t border-slate-100 pt-4 flex-1 overflow-hidden flex flex-col">
                            <h5 className="font-bold text-slate-600 text-sm mb-3 flex items-center"><ClipboardList className="mr-2" size={16}/> Recursos Asignados</h5>
                            
                            <div className="overflow-y-auto pr-1 custom-scrollbar space-y-4 flex-1">
                                {zoneResources.length === 0 && zoneAssignedAssets.length === 0 && (
                                    <div className="text-center py-6 text-slate-400 text-sm italic border-2 border-dashed border-slate-100 rounded-lg">
                                        Zona libre de recursos asignados.
                                    </div>
                                )}
                                
                                {/* PERSONNEL GROUP */}
                                {zonePersonnel.length > 0 && (
                                    <div>
                                        <h6 className="text-[10px] font-bold text-blue-500 uppercase mb-2">Personal ({zonePersonnel.length})</h6>
                                        <div className="space-y-2">
                                            {zonePersonnel.map(res => {
                                                const isShared = (res.assignedZones?.length || 0) > 1;
                                                return (
                                                <div key={res.id} className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex items-center justify-between">
                                                    <div className="flex items-center">
                                                        <div className={`p-1 rounded-full mr-2 ${isShared ? 'bg-indigo-100 text-indigo-600' : 'bg-blue-100 text-blue-600'}`}>
                                                            {isShared ? <Share2 size={12}/> : <UserCheck size={12}/>}
                                                        </div>
                                                        <div className="truncate">
                                                            <p className="text-xs font-bold text-slate-700">{res.name}</p>
                                                            <p className="text-[9px] text-slate-500">
                                                                {isShared 
                                                                  ? `Compartido (${res.assignedZones?.length} zonas)` 
                                                                  : 'Exclusivo'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className={`w-2 h-2 rounded-full ${res.status === 'Activo' ? 'bg-green-500' : 'bg-red-500'}`}></div>
                                                </div>
                                            )})}
                                        </div>
                                    </div>
                                )}

                                {/* ASSIGNED ASSETS GROUP */}
                                {zoneAssignedAssets.length > 0 && (
                                    <div>
                                        <h6 className="text-[10px] font-bold text-orange-500 uppercase mb-2">Dotación / EPP ({zoneAssignedAssets.length})</h6>
                                        <div className="space-y-2">
                                            {zoneAssignedAssets.map(asset => {
                                                const assetDate = asset.dateAssigned || (asset as any).date_assigned;
                                                const serialNumber = asset.serialNumber || (asset as any).serial_number;
                                                const phoneNumber = asset.phoneNumber || (asset as any).phone_number;
                                                return (
                                                <div key={`${asset.workerId}-${asset.id}`} className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex items-center justify-between">
                                                    <div className="flex items-center min-w-0">
                                                        <div className="p-1 rounded-full mr-2 bg-orange-100 text-orange-600 shrink-0">
                                                            {getAssetIcon(asset.type)}
                                                        </div>
                                                        <div className="truncate">
                                                            <p className="text-xs font-bold text-slate-700 truncate">{asset.name}</p>
                                                            <p className="text-[9px] text-slate-500 truncate">
                                                                {asset.workerName}
                                                                {assetDate ? ` • ${assetDate}` : ''}
                                                                {serialNumber ? ` • SN: ${serialNumber}` : ''}
                                                                {phoneNumber ? ` • Tel: ${phoneNumber}` : ''}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-600 shrink-0">
                                                        {asset.type}
                                                    </span>
                                                </div>
                                            )})}
                                        </div>
                                    </div>
                                )}

                                {/* EQUIPMENT GROUP */}
                                {zoneEquipment.length > 0 && (
                                    <div>
                                        <h6 className="text-[10px] font-bold text-orange-500 uppercase mb-2">Maquinaria ({zoneEquipment.length})</h6>
                                        <div className="space-y-2">
                                            {zoneEquipment.map(res => {
                                                const isShared = (res.assignedZones?.length || 0) > 1;
                                                return (
                                                <div key={res.id} className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex items-center justify-between">
                                                    <div className="flex items-center">
                                                        <div className={`p-1 rounded-full mr-2 ${isShared ? 'bg-indigo-100 text-indigo-600' : 'bg-orange-100 text-orange-600'}`}>
                                                            {isShared ? <Share2 size={12}/> : <Truck size={12}/>}
                                                        </div>
                                                        <div className="truncate">
                                                            <p className="text-xs font-bold text-slate-700">{res.name}</p>
                                                            <p className="text-[9px] text-slate-500">{isShared ? `Compartido (${res.assignedZones?.length})` : 'Exclusivo'}</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            )})}
                                        </div>
                                    </div>
                                )}

                                {/* MATERIALS GROUP */}
                                {zoneMaterials.length > 0 && (
                                    <div>
                                        <h6 className="text-[10px] font-bold text-purple-500 uppercase mb-2">Insumos ({zoneMaterials.length})</h6>
                                        <div className="space-y-2">
                                            {zoneMaterials.map(res => {
                                                const isShared = (res.assignedZones?.length || 0) > 1;
                                                return (
                                                <div key={res.id} className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex items-center justify-between">
                                                    <div className="flex items-center">
                                                        <div className={`p-1 rounded-full mr-2 ${isShared ? 'bg-indigo-100 text-indigo-600' : 'bg-purple-100 text-purple-600'}`}>
                                                            {isShared ? <Share2 size={12}/> : <Package size={12}/>}
                                                        </div>
                                                        <div className="truncate">
                                                            <p className="text-xs font-bold text-slate-700">{res.name}</p>
                                                            <p className="text-[9px] text-slate-500">{isShared ? `Compartido (${res.assignedZones?.length})` : 'Exclusivo'}</p>
                                                        </div>
                                                    </div>
                                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${res.status === 'Stock Bajo' ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                                                        {res.quantity}
                                                    </span>
                                                </div>
                                            )})}
                                        </div>
                                    </div>
                                )}
                            </div>
                       </div>
                   </div>
               ) : (
                   // Placeholder State
                   <div className="bg-slate-50 rounded-xl border border-slate-200 border-dashed h-full flex flex-col items-center justify-center text-slate-400 p-8 text-center">
                       <LayoutGrid size={48} className="mb-4 opacity-20"/>
                       <h4 className="font-bold text-slate-500">Ninguna Zona Seleccionada</h4>
                       <p className="text-sm mt-2">Haz clic en una zona del mapa para ver sus detalles, editarla o consultar los recursos asignados.</p>
                   </div>
               )}
           </div>
       </div>
    </div>
  )};

  const renderOverview = () => (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
      {unitClass === 'BPO' && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl p-4 flex items-start gap-3">
          <Briefcase className="w-5 h-5 text-violet-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-violet-900">Unidad BPO</p>
            <p className="text-sm text-violet-700 mt-1">
              Servicios administrativos: planilla, contabilidad, bienestar social y otros. La configuración específica de esta unidad se irá definiendo en las pestañas disponibles.
            </p>
          </div>
        </div>
      )}
      {/* Photo Gallery */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 aspect-video md:aspect-auto md:h-80 rounded-xl overflow-hidden shadow-sm relative group bg-slate-200">
          {unit.images && unit.images.length > 0 ? (
            <SafeImage 
              src={unit.images[0]} 
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 cursor-pointer" 
              alt="Imagen principal de la unidad"
              bucket="unit-images"
              fallback={<div className="w-full h-full flex items-center justify-center text-slate-400"><Camera size={48} /></div>}
              onClick={() => {
                closeAllModalsExcept('image');
                setImageModalUrl(unit.images[0]);
                setShowImageModal(true);
              }}
              onError={() => {
                console.warn('⚠️ Imagen principal de unidad falló al cargar');
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400"><Camera size={48} /></div>
          )}
          <div className="absolute bottom-4 left-4"><span className="bg-black/50 backdrop-blur-sm text-white px-3 py-1 rounded-full text-xs font-medium">Portada</span></div>
        </div>
        <div className="hidden md:flex flex-col gap-4 h-80">
           <div className="flex-1 rounded-xl overflow-hidden shadow-sm relative bg-slate-100">
             {unit.images && unit.images[1] ? (
               <SafeImage 
                 src={unit.images[1]} 
                 className="w-full h-full object-cover cursor-pointer hover:opacity-90 transition-opacity" 
                 alt="Imagen secundaria de la unidad"
                 bucket="unit-images"
                 fallback={<div className="w-full h-full flex items-center justify-center text-slate-300"><Camera size={24} /></div>}
                 onClick={() => {
                  closeAllModalsExcept('image');
                  setImageModalUrl(unit.images[1]);
                  setShowImageModal(true);
                 }}
               />
             ) : (
               <div className="w-full h-full flex items-center justify-center text-slate-300"><Camera size={24} /></div>
             )}
           </div>
           <div className="flex-1 rounded-xl overflow-hidden shadow-sm relative bg-slate-100">
             {unit.images && unit.images[2] ? (
               <SafeImage 
                 src={unit.images[2]} 
                 className="w-full h-full object-cover cursor-pointer hover:opacity-90 transition-opacity" 
                 alt="Imagen terciaria de la unidad"
                 bucket="unit-images"
                 fallback={<div className="w-full h-full flex items-center justify-center text-slate-300"><Camera size={24} /></div>}
                 onClick={() => {
                  closeAllModalsExcept('image');
                  setImageModalUrl(unit.images[2]);
                  setShowImageModal(true);
                 }}
               />
             ) : (
               <div className="w-full h-full flex items-center justify-center text-slate-300"><Camera size={24} /></div>
             )}
             {unit.images && unit.images.length > 3 && (
               <div 
                 className="absolute inset-0 bg-black/60 flex items-center justify-center text-white font-bold cursor-pointer hover:bg-black/70 transition-colors"
                 onClick={() => {
                   // Mostrar galería completa o la primera imagen adicional
                  closeAllModalsExcept('image');
                  setImageModalUrl(unit.images[3]);
                  setShowImageModal(true);
                 }}
               >
                 +{unit.images.length - 3}
               </div>
             )}
           </div>
        </div>
      </div>

      {/* --- Management Team (Horizontal Large Cards) --- */}
      {!isEditing && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h3 className="text-lg font-semibold text-slate-800 flex items-center mb-6"><Users className="w-5 h-5 mr-2 text-slate-500" /> Equipo de Gestión y Supervisión</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Coordinator Card */}
                <div className="flex flex-col items-center text-center p-6 bg-slate-50 rounded-xl border border-slate-100 hover:shadow-md transition-shadow">
                    <div className="w-40 h-40 rounded-full bg-blue-100 overflow-hidden flex-shrink-0 border-4 border-white shadow-md mb-4">
                        <SafeImage 
                            src={coordinatorContact?.photo} 
                            alt={coordinatorContact?.name || "Coordinador"} 
                            className="w-full h-full object-cover"
                            bucket="unit-images"
                            fallback={<div className="w-full h-full flex items-center justify-center text-blue-400 font-bold text-4xl">CO</div>}
                        />
                    </div>
                    <p className="text-base font-bold text-slate-800 mb-1">{coordinatorContact?.name || "Sin Asignar"}</p>
                    <div className="flex items-center text-xs text-blue-700 bg-blue-100 px-3 py-1 rounded-full font-medium mb-3">
                        <BadgeCheck size={12} className="mr-1"/> Coordinador General
                    </div>
                    {coordinatorContact?.phone && (
                        <div className="flex items-center text-sm text-slate-600 mb-1">
                            <Phone size={14} className="mr-2 text-slate-400"/> {coordinatorContact.phone}
                        </div>
                    )}
                    {coordinatorContact?.email && (
                        <div className="flex items-center text-sm text-slate-600 break-all">
                            <Mail size={14} className="mr-2 text-slate-400 shrink-0"/> {coordinatorContact.email}
                        </div>
                    )}
                </div>
                {/* Resident Supervisor */}
                <div className="flex flex-col items-center text-center p-6 bg-slate-50 rounded-xl border border-slate-100 hover:shadow-md transition-shadow">
                    <div className="w-40 h-40 rounded-full bg-indigo-100 overflow-hidden flex-shrink-0 border-4 border-white shadow-md mb-4">
                        <SafeImage 
                            src={residentContact?.photo} 
                            alt={residentContact?.name || "Supervisor Residente"} 
                            className="w-full h-full object-cover"
                            bucket="unit-images"
                            fallback={<div className="w-full h-full flex items-center justify-center text-indigo-400 font-bold text-4xl">SR</div>}
                        />
                    </div>
                    <p className="text-base font-bold text-slate-800 mb-1">{residentContact?.name || "Sin Asignar"}</p>
                    <div className="flex items-center text-xs text-indigo-700 bg-indigo-100 px-3 py-1 rounded-full font-medium mb-3">
                        <ShieldCheck size={12} className="mr-1"/> Supervisor Residente
                    </div>
                    {residentContact?.phone && (
                        <div className="flex items-center text-sm text-slate-600 mb-1">
                            <Phone size={14} className="mr-2 text-slate-400"/> {residentContact.phone}
                        </div>
                    )}
                    {residentContact?.email && (
                        <div className="flex items-center text-sm text-slate-600 break-all">
                            <Mail size={14} className="mr-2 text-slate-400 shrink-0"/> {residentContact.email}
                        </div>
                    )}
                </div>
                {/* Roving Supervisor */}
                <div className="flex flex-col items-center text-center p-6 bg-slate-50 rounded-xl border border-slate-100 hover:shadow-md transition-shadow">
                    <div className="w-40 h-40 rounded-full bg-slate-200 overflow-hidden flex-shrink-0 border-4 border-white shadow-md mb-4">
                        <SafeImage 
                            src={rovingContact?.photo} 
                            alt={rovingContact?.name || "Supervisor de Ronda"} 
                            className="w-full h-full object-cover"
                            bucket="unit-images"
                            fallback={<div className="w-full h-full flex items-center justify-center text-slate-500 font-bold text-4xl">RO</div>}
                        />
                    </div>
                    <p className="text-base font-bold text-slate-800 mb-1">{rovingContact?.name || "Sin Asignar"}</p>
                    <div className="flex items-center text-xs text-slate-700 bg-slate-200 px-3 py-1 rounded-full font-medium mb-3">
                        <UserCheck size={12} className="mr-1"/> Supervisor de Ronda
                    </div>
                    {rovingContact?.phone && (
                        <div className="flex items-center text-sm text-slate-600 mb-1">
                            <Phone size={14} className="mr-2 text-slate-400"/> {rovingContact.phone}
                        </div>
                    )}
                    {rovingContact?.email && (
                        <div className="flex items-center text-sm text-slate-600 break-all">
                            <Mail size={14} className="mr-2 text-slate-400 shrink-0"/> {rovingContact.email}
                        </div>
                    )}
                </div>
            </div>
            
            {/* Additional Staff Members */}
            {unit.assignedStaff && unit.assignedStaff.length > 0 && (
              <div className="mt-6 pt-6 border-t border-slate-200">
                <h4 className="text-sm font-semibold text-slate-700 mb-4 flex items-center">
                  <UserPlus size={16} className="mr-2 text-slate-500" /> Miembros Adicionales del Equipo
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {unit.assignedStaff.map(staffId => {
                    const staff = availableStaff.find(s => s.id === staffId);
                    if (!staff) return null;
                    return (
                      <div key={staffId} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200 hover:shadow-sm transition-shadow">
                        <div className="w-12 h-12 rounded-full bg-slate-200 overflow-hidden flex-shrink-0 border-2 border-white">
                          <SafeImage 
                            src={staff.photo} 
                            alt={staff.name} 
                            className="w-full h-full object-cover"
                            bucket="unit-images"
                            fallback={<div className="w-full h-full flex items-center justify-center text-slate-400 font-bold text-sm">{staff.name.charAt(0)}</div>}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{staff.name}</p>
                          <p className="text-xs text-slate-500">
                            {staff.role === 'COORDINATOR' ? 'Coordinador' : 
                             staff.role === 'RESIDENT_SUPERVISOR' ? 'Supervisor Residente' : 
                             'Supervisor de Ronda'}
                          </p>
                          {staff.email && (
                            <p className="text-xs text-slate-500 truncate flex items-center mt-0.5">
                              <Mail size={11} className="mr-1 text-slate-400 shrink-0"/> {staff.email}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      )}
      
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="col-span-1 lg:col-span-2 space-y-6">
          {/* General Information Card */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm relative">
             <div className="absolute top-4 right-4 flex space-x-2">
                {canEditGeneral && (
                  <button 
                    onClick={() => {
                      if (isEditing) {
                        setEditForm(unit);
                        setIsEditing(false);
                      } else {
                        setEditForm({ ...unit, unitShifts: normalizeUnitShifts(unit.unitShifts) });
                        setIsEditing(true);
                      }
                    }}
                    disabled={isSavingUnit}
                    className="flex items-center bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Edit2 size={16} className="mr-1.5"/> {isEditing ? 'Cancelar Edición' : 'Editar Información'}
                  </button>
                )}
             </div>

             <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center">
               <Box className="w-5 h-5 mr-2 text-slate-500" /> Información General
             </h3>
             
             {isEditing ? (
               <div className="space-y-4">
                  <div><label className="block text-sm font-medium text-slate-700">Nombre Unidad</label><input type="text" className="w-full border border-slate-300 rounded p-2" value={editForm.name} onChange={e => setEditForm({...editForm, name: e.target.value})} /></div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Cliente</label>
                    {userRole === 'OPERATIONS' && currentUser?.linkedClientNames && currentUser.linkedClientNames.length > 0 ? (
                      // Para OPERATIONS: solo puede seleccionar entre clientes asignados
                      <select 
                        className="w-full border border-slate-300 rounded p-2" 
                        value={editForm.clientName} 
                        onChange={e => setEditForm({...editForm, clientName: e.target.value})}
                      >
                        <option value="">Seleccionar cliente...</option>
                        {currentUser.linkedClientNames.map(clientName => (
                          <option key={clientName} value={clientName}>{clientName}</option>
                        ))}
                      </select>
                    ) : (userRole === 'ADMIN' || userRole === 'SUPER_ADMIN') && availableClients.length > 0 ? (
                      // Para ADMIN y SUPER_ADMIN: puede seleccionar entre todos los clientes
                      <select 
                        className="w-full border border-slate-300 rounded p-2" 
                        value={editForm.clientName} 
                        onChange={e => setEditForm({...editForm, clientName: e.target.value})}
                      >
                        <option value="">Seleccionar cliente...</option>
                        {availableClients.map(client => (
                          <option key={client.id} value={client.name}>{client.name}</option>
                        ))}
                      </select>
                    ) : (
                      // Para otros roles o si no hay clientes: input deshabilitado o de solo lectura
                      <input 
                        type="text" 
                        className="w-full border border-slate-300 rounded p-2 bg-slate-50" 
                        value={editForm.clientName} 
                        readOnly
                        disabled
                        title={userRole === 'OPERATIONS' ? 'No tienes clientes asignados. Contacta al administrador.' : 'No puedes modificar el cliente.'}
                      />
                    )}
                  </div>
                  <div><label className="block text-sm font-medium text-slate-700">Dirección</label><input type="text" className="w-full border border-slate-300 rounded p-2" value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} /></div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Estado</label>
                    <select className="w-full border border-slate-300 rounded p-2" value={editForm.status} onChange={e => setEditForm({...editForm, status: e.target.value as UnitStatus})}>
                      <option value={UnitStatus.ACTIVE}>Activo</option>
                      <option value={UnitStatus.PENDING}>Pendiente</option>
                      <option value={UnitStatus.ISSUE}>Con Incidencias</option>
                      <option value={UnitStatus.DEACTIVATED}>Desactivado</option>
                    </select>
                    {editForm.status === UnitStatus.DEACTIVATED && (
                      <p className="text-xs text-amber-700 mt-1">
                        Al desactivar, la unidad y sus datos (personal, equipos, etc.) dejan de contar en todos los procesos del sistema.
                      </p>
                    )}
                  </div>
                  <div><label className="block text-sm font-medium text-slate-700">Descripción Operativa</label><textarea className="w-full border border-slate-300 rounded p-2" value={editForm.description || ''} onChange={e => setEditForm({...editForm, description: e.target.value})} /></div>

                  {canManageMultiEmployer && (
                    <label className="flex items-start gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                      <input
                        type="checkbox"
                        className="mt-1 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                        checked={editForm.multiEmployer === true}
                        onChange={(e) => setEditForm({ ...editForm, multiEmployer: e.target.checked })}
                      />
                      <span>
                        <span className="block text-sm font-medium text-slate-800">Agrupar varias razones sociales</span>
                        <span className="block text-xs text-slate-600 mt-1">
                          Para unidades de staff, como Staff Opalo. Los trabajadores siguen en esta unidad y cada uno puede pertenecer a Opalo Peru, Opalo Intermediación u Opalo Tercerización. Una empresa cliente administrada (Elaia, ITC) se elige en Envío Opalosis. Solo un administrador asigna la razón social.
                        </span>
                      </span>
                    </label>
                  )}

                  {/* Staff Selectors */}
                  <div>
                      <label className="block text-sm font-medium text-slate-700">Coordinador General</label>
                      <select className="w-full border border-slate-300 rounded p-2" value={editForm.coordinator?.id || ''} onChange={e => handleSelectStaff('coordinator', e.target.value)}>
                          <option value="">Seleccionar...</option>
                          {availableStaff.filter(s => s.role === 'COORDINATOR').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                  </div>
                   <div><label className="block text-sm font-medium text-slate-700">Supervisor Residente</label><select className="w-full border border-slate-300 rounded p-2" value={editForm.residentSupervisor?.id || ''} onChange={e => handleSelectStaff('residentSupervisor', e.target.value)}><option value="">Seleccionar...</option>{availableStaff.filter(s => s.role === 'RESIDENT_SUPERVISOR').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                   <div><label className="block text-sm font-medium text-slate-700">Supervisor de Ronda</label><select className="w-full border border-slate-300 rounded p-2" value={editForm.rovingSupervisor?.id || ''} onChange={e => handleSelectStaff('rovingSupervisor', e.target.value)}><option value="">Seleccionar...</option>{availableStaff.filter(s => s.role === 'ROVING_SUPERVISOR').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>

                  {/* Additional Staff Management */}
                  <div className="pt-4 border-t border-slate-100">
                    <label className="block text-sm font-medium text-slate-700 mb-2">Miembros Adicionales del Equipo</label>
                    <p className="text-xs text-slate-500 mb-3">Agregue miembros adicionales del equipo de gestión y supervisión a esta unidad</p>
                    <div className="space-y-2 mb-3 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-2 bg-slate-50">
                      {(editForm.assignedStaff || []).map(staffId => {
                        const staff = availableStaff.find(s => s.id === staffId);
                        if (!staff) return null;
                        return (
                          <div key={staffId} className="flex items-center justify-between bg-white p-2 rounded border border-slate-200">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600">
                                {staff.name.charAt(0)}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-slate-700">{staff.name}</p>
                                <p className="text-xs text-slate-500">
                                  {staff.role === 'COORDINATOR' ? 'Coordinador' : 
                                   staff.role === 'RESIDENT_SUPERVISOR' ? 'Supervisor Residente' : 
                                   'Supervisor de Ronda'}
                                </p>
                              </div>
                            </div>
                            <button 
                              onClick={() => {
                                const current = editForm.assignedStaff || [];
                                setEditForm({...editForm, assignedStaff: current.filter(id => id !== staffId)});
                              }}
                              className="text-red-500 hover:text-red-700 p-1"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        );
                      })}
                      {(editForm.assignedStaff || []).length === 0 && (
                        <p className="text-xs text-slate-400 text-center py-4">No hay miembros adicionales asignados</p>
                      )}
                    </div>
                    <select 
                      className="w-full border border-slate-300 rounded p-2 text-sm"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          const current = editForm.assignedStaff || [];
                          // Evitar duplicados y evitar agregar los que ya están en roles principales
                          const mainStaffIds = [
                            editForm.coordinator?.id,
                            editForm.residentSupervisor?.id,
                            editForm.rovingSupervisor?.id
                          ].filter(Boolean);
                          
                          if (!current.includes(e.target.value) && !mainStaffIds.includes(e.target.value)) {
                            setEditForm({...editForm, assignedStaff: [...current, e.target.value]});
                          }
                          e.target.value = '';
                        }
                      }}
                    >
                      <option value="">Agregar miembro del equipo...</option>
                      {availableStaff
                        .filter(s => {
                          const current = editForm.assignedStaff || [];
                          const mainStaffIds = [
                            editForm.coordinator?.id,
                            editForm.residentSupervisor?.id,
                            editForm.rovingSupervisor?.id
                          ].filter(Boolean);
                          return !current.includes(s.id) && !mainStaffIds.includes(s.id);
                        })
                        .map(s => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.role === 'COORDINATOR' ? 'Coordinador' : s.role === 'RESIDENT_SUPERVISOR' ? 'Supervisor Residente' : 'Supervisor de Ronda'})
                          </option>
                        ))}
                    </select>
                  </div>

                  <UnitShiftHoursEditor
                    value={editForm.unitShifts}
                    editing
                    onChange={(unitShifts) => setEditForm({ ...editForm, unitShifts })}
                  />

                  {/* Zones Management */}
                  {canManageZones && renderZoneManagement()}

                  {/* Image Management */}
                  <div className="pt-4 border-t border-slate-100">
                     <label className="block text-sm font-medium text-slate-700 mb-2">Galería de Fotos</label>
                     <div className="flex gap-2 mb-2">
                        <label className="flex-1 bg-slate-100 px-3 py-1.5 rounded cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center gap-2">
                          <Camera size={18} className="text-slate-600"/>
                          <span className="text-sm text-slate-700">Seleccionar imagen</span>
                          <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForEdit} />
                        </label>
                     </div>
                     <div className="flex gap-2 overflow-x-auto pb-2">
                        {editForm.images.map((img, idx) => (
                            <div key={idx} className="relative shrink-0 w-20 h-20 group">
                                <img 
                                  src={img} 
                                  alt="thumb" 
                                  className="w-full h-full object-cover rounded border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity" 
                                  onClick={() => {
                                    closeAllModalsExcept('image');
                                    setImageModalUrl(img);
                                    setShowImageModal(true);
                                  }}
                                  title="Click para ver en tamaño completo"
                                />
                                {isEditing && (
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveImageFromEdit(idx);
                                    }} 
                                    className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                                    title="Eliminar imagen"
                                  >
                                    <X size={12}/>
                                  </button>
                                )}
                            </div>
                        ))}
                     </div>
                  </div>

                  <button 
                    onClick={handleSaveUnit} 
                    disabled={uploadingImages.size > 0 || isSavingUnit}
                    className={`w-full py-2.5 rounded font-medium transition-colors ${
                      uploadingImages.size > 0 || isSavingUnit
                        ? 'bg-slate-400 text-white cursor-not-allowed' 
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {uploadingImages.size > 0 
                      ? `Subiendo ${uploadingImages.size} imagen(es)...` 
                      : isSavingUnit
                        ? 'Guardando...'
                        : 'Guardar Cambios'
                    }
                  </button>
               </div>
             ) : (
               <div className="text-sm text-slate-600 space-y-3">
                 <p className="line-clamp-3">{unit.description || "Sin descripción."}</p>
                 {unit.multiEmployer && (
                   <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
                     Esta unidad agrupa personal de varias razones sociales: Opalo Peru, Opalo Intermediación y Opalo Tercerización.
                   </div>
                 )}
                 <div className="grid grid-cols-2 gap-4 pt-2">
                    <div>
                        <span className="block text-xs font-semibold text-slate-400 uppercase">Cliente</span>
                        <span className="font-medium text-slate-900">{unit.clientName}</span>
                    </div>
                    <div>
                        <span className="block text-xs font-semibold text-slate-400 uppercase">Ubicación</span>
                        <span className="font-medium text-slate-900">{unit.address}</span>
                    </div>
                 </div>
                 
                 <UnitShiftHoursEditor value={unit.unitShifts} editing={false} />

                 {/* Zones Read-Only */}
                 <div className="pt-4">
                    <span className="block text-xs font-semibold text-slate-400 uppercase mb-2">Zonas y Turnos</span>
                    <div className="flex flex-wrap gap-2">
                        {unit.zones.map(z => (
                            <span key={z.id} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200">
                                {z.name} <span className="ml-1 text-slate-400">| {z.shifts.length} Turnos</span>
                            </span>
                        ))}
                    </div>
                 </div>
               </div>
             )}
          </div>

          {/* Agenda / Upcoming Events */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
             <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold text-slate-800 flex items-center">
                  <Calendar className="w-5 h-5 mr-2 text-slate-500" /> Agenda Operativa (30 Días)
                </h3>
                {canEditLogs && <button onClick={() => {
                  closeAllModalsExcept('event');
                  setShowEventModal(true);
                }} className="text-sm bg-blue-50 text-blue-600 px-3 py-1 rounded-full font-medium hover:bg-blue-100 flex items-center"><Plus size={14} className="mr-1"/> Agendar Evento</button>}
             </div>
             
             <div className="space-y-3">
                {upcomingEvents.length > 0 ? upcomingEvents.slice(0, 5).map((ev, i) => (
                    <div key={i} className="flex items-start p-3 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors">
                        <div className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 mr-3 ${ev.type === 'log' ? 'bg-blue-400' : ev.type === 'maintenance' ? 'bg-orange-400' : 'bg-green-400'}`} />
                        <div>
                            <p className="text-sm font-semibold text-slate-800">{ev.title} <span className="text-xs font-normal text-slate-500 ml-1">• {ev.date}</span></p>
                            <p className="text-xs text-slate-600 line-clamp-1">{ev.desc}</p>
                        </div>
                    </div>
                )) : <p className="text-slate-400 text-sm italic">No hay eventos próximos.</p>}
             </div>
          </div>
        </div>

        <div className="col-span-1 space-y-6">
           {/* Compliance Mini Chart */}
           <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
             <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center">
               <ShieldCheck className="w-5 h-5 mr-2 text-slate-500" /> Nivel de Cumplimiento
             </h3>
             <div className="flex items-end space-x-2 h-32 w-full justify-between px-2">
                {unit.complianceHistory.map((h, i) => (
                    <div key={i} className="flex flex-col items-center flex-1 group relative overflow-hidden">
                        <div className="absolute -top-8 bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity">{h.score}%</div>
                        <div 
                           className={`w-full rounded-t transition-all duration-500 ${h.score >= 95 ? 'bg-green-500' : h.score >= 90 ? 'bg-yellow-400' : 'bg-red-500'}`} 
                           style={{ height: `${h.score}%` }}
                        ></div>
                        <span className="text-xs text-slate-500 mt-2 font-medium">{h.month}</span>
                    </div>
                ))}
             </div>
           </div>

           {/* Required Positions Section */}
           <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
             <div className="flex justify-between items-center mb-4">
               <h3 className="text-lg font-semibold text-slate-800 flex items-center">
                 <Briefcase className="w-5 h-5 mr-2 text-slate-500" /> Puestos Requeridos
               </h3>
               {canEditGeneral && (
                 <button
                   type="button"
                   onClick={() => openRequiredPositionModal()}
                   className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 transition-colors flex items-center"
                 >
                   <Plus size={14} className="mr-1.5" /> Agregar Puesto
                 </button>
               )}
             </div>
             
             {(() => {
               const requiredPositions = unit.requiredPositions || [];
               const personnel = unit.resources.filter(r => isActiveOperationalPersonnel(r));
               
               if (requiredPositions.length === 0) {
                 return (
                   <div className="text-center py-8 text-slate-400">
                     <Briefcase size={48} className="mx-auto mb-4 opacity-20" />
                     <p className="text-sm">No hay puestos requeridos definidos</p>
                     {canEditGeneral && (
                       <button
                         type="button"
                         onClick={() => openRequiredPositionModal()}
                         className="mt-4 text-blue-600 hover:text-blue-700 text-sm font-medium"
                       >
                         Agregar el primer puesto requerido
                       </button>
                     )}
                   </div>
                 );
               }

               return (
                 <div className="space-y-3">
                   {requiredPositions.map((reqPos, index) => {
                     const positionName = reqPos.positionName || positions.find(p => p.id === reqPos.positionId)?.name || 'Desconocido';
                     
                     // Helper para obtener turno del trabajador
                     const getWorkerShift = (worker: Resource): string | undefined => {
                       if (worker.assignedShift) return worker.assignedShift;
                       if (worker.workSchedule && worker.workSchedule.length > 0) {
                         const today = new Date().toISOString().split('T')[0];
                         const todayShift = worker.workSchedule.find(s => s.date === today);
                         if (todayShift && todayShift.type !== 'OFF' && todayShift.type !== 'Vacation' && todayShift.type !== 'Sick') {
                           return todayShift.type;
                         }
                       }
                       return undefined;
                     };
                     
                     // Helper para hacer match entre turnos
                     const matchesShift = (workerShift: string | undefined, requiredShift: string | undefined): boolean => {
                       if (!requiredShift) return true;
                       if (!workerShift) return false;
                       const normalizeShift = (shift: string): string => {
                         const lower = shift.toLowerCase();
                         if (lower.includes('day') || lower.includes('mañana') || lower.includes('diurno') || lower.includes('morning')) return 'Day';
                         if (lower.includes('afternoon') || lower.includes('tarde') || lower.includes('vespertino')) return 'Afternoon';
                         if (lower.includes('night') || lower.includes('noche') || lower.includes('nocturno')) return 'Night';
                         return shift;
                       };
                       return normalizeShift(workerShift) === normalizeShift(requiredShift);
                     };
                     
                     // Filtrar trabajadores por puesto Y turno
                     const matchingPersonnel = personnel.filter(p => {
                       const matchesPosition = p.puesto === positionName || p.puesto === reqPos.positionId;
                       if (!matchesPosition) return false;
                       if (reqPos.shift) {
                         const workerShift = getWorkerShift(p);
                         return matchesShift(workerShift, reqPos.shift);
                       }
                       return true;
                     });
                     
                     const covered = matchingPersonnel.length;
                     const deficit = reqPos.quantity - covered;
                     const coverage = reqPos.quantity > 0 ? (covered / reqPos.quantity) * 100 : 0;
                     const shiftLabel = reqPos.shift ? (reqPos.shift === 'Day' ? 'Mañana' : reqPos.shift === 'Afternoon' ? 'Tarde' : reqPos.shift === 'Night' ? 'Noche' : reqPos.shift) : 'Todos';
                     
                     return (
                       <div key={index} className="border border-slate-200 rounded-lg p-4 bg-slate-50">
                         <div className="flex items-center justify-between mb-2">
                           <div className="flex-1">
                             <h4 className="font-medium text-slate-800">{positionName}</h4>
                             {reqPos.shift && (
                               <p className="text-xs text-slate-500 mt-1">Turno: {shiftLabel}</p>
                             )}
                             <div className="flex items-center space-x-4 mt-2 text-sm">
                               <span className="text-slate-600">Requerido: <strong>{reqPos.quantity}</strong></span>
                               <span className={covered >= reqPos.quantity ? 'text-green-600' : 'text-orange-600'}>
                                 Cubierto: <strong>{covered}</strong>
                               </span>
                               {deficit > 0 && (
                                 <span className="text-red-600 flex items-center">
                                   <AlertCircle size={14} className="mr-1" /> Falta: <strong>{deficit}</strong>
                                   {reqPos.shift && <span className="ml-1 text-xs">({shiftLabel})</span>}
                                 </span>
                               )}
                               {deficit === 0 && (
                                 <span className="text-green-600 flex items-center">
                                   <CheckCircle size={14} className="mr-1" /> Completo
                                 </span>
                               )}
                             </div>
                           </div>
                           {canEditGeneral && (
                             <div className="flex items-center space-x-2">
                               <button
                                 type="button"
                                 onClick={() => openRequiredPositionModal(reqPos, index)}
                                 className="text-blue-600 hover:text-blue-800 p-1"
                                 title="Editar"
                               >
                                 <Edit2 size={16} />
                               </button>
                               <button
                                 type="button"
                                 onClick={() => {
                                   if (confirm(`¿Eliminar el puesto requerido "${positionName}"?`)) {
                                     const updated = (unit.requiredPositions || []).filter((_, i) => i !== index);
                                     void persistRequiredPositions(updated, 'Puesto requerido eliminado');
                                   }
                                 }}
                                 className="text-red-600 hover:text-red-800 p-1"
                                 title="Eliminar"
                               >
                                 <Trash2 size={16} />
                               </button>
                             </div>
                           )}
                         </div>
                         <div className="mt-2">
                           <div className="w-full bg-slate-200 rounded-full h-2">
                             <div
                               className={`h-2 rounded-full transition-all ${
                                 coverage >= 100 ? 'bg-green-600' : coverage >= 80 ? 'bg-yellow-500' : 'bg-red-600'
                               }`}
                               style={{ width: `${Math.min(coverage, 100)}%` }}
                             />
                           </div>
                           <p className="text-xs text-slate-500 mt-1">Cobertura: {coverage.toFixed(1)}%</p>
                         </div>
                       </div>
                     );
                   })}
                 </div>
               );
             })()}
           </div>
        </div>
      </div>
    </div>
  );

  const renderPersonnelSortHeader = (
    key: PersonnelSortKey,
    label: string,
    className: string,
    align: 'left' | 'center' | 'right' = 'left'
  ) => {
    const isActive = personnelSort?.key === key;
    const nextDirection = isActive && personnelSort.direction === 'asc' ? 'descendente' : 'ascendente';
    const justifyClass = align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start';

    return (
      <button
        type="button"
        onClick={() => handlePersonnelSort(key)}
        className={`${className} group inline-flex items-center gap-1 ${justifyClass} whitespace-nowrap hover:text-slate-800 transition-colors`}
        title={`Ordenar ${label} de forma ${nextDirection}`}
      >
        <span>{label}</span>
        {isActive ? (
          personnelSort.direction === 'asc'
            ? <ChevronUp size={12} className="text-blue-600" />
            : <ChevronDown size={12} className="text-blue-600" />
        ) : (
          <ChevronDown size={12} className="opacity-0 group-hover:opacity-50 transition-opacity" />
        )}
      </button>
    );
  };

  const renderPersonnel = () => (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">
            Gestión de Personal ({
              showArchivedPersonnel ? archivedPersonnel.length : 
              showCesadoPersonnel ? cesadoPersonnel.length : 
              personnel.length
            })
            {!showArchivedPersonnel && !showCesadoPersonnel && (
              <>
                {cesadoPersonnel.length > 0 && (
                  <span className="text-sm font-normal text-slate-500 ml-2">
                    ({cesadoPersonnel.length} cesado{cesadoPersonnel.length > 1 ? 's' : ''})
                  </span>
                )}
                {archivedPersonnel.length > 0 && (
                  <span className="text-sm font-normal text-slate-500 ml-2">
                    ({archivedPersonnel.length} archivado{archivedPersonnel.length > 1 ? 's' : ''})
                  </span>
                )}
              </>
            )}
          </h3>
          <p className="text-slate-500 text-sm">
            {showArchivedPersonnel
              ? 'Personal archivado. Abajo de cada ficha están el salario, el bono, la asignación, el turno y las demás condiciones de ingreso anteriores al archivo.'
              : showCesadoPersonnel
              ? 'Personal cesado. El cierre queda en esta unidad. Abajo de cada ficha están las condiciones anteriores al cese. Recuperar devuelve la ficha a activos.'
              : 'Administración de colaboradores, asistencias y capacitaciones.'}
          </p>
        </div>
        {canViewPersonnel && (
          <div className="flex gap-2">
             <div className="bg-slate-100 rounded-lg p-1 flex">
                 <button 
                    onClick={() => setPersonnelViewMode('list')} 
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center ${personnelViewMode === 'list' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}
                    disabled={showArchivedPersonnel || showCesadoPersonnel}
                 >
                     <Users size={14} className="mr-1.5"/> Lista
                 </button>
                 <button 
                    onClick={() => setPersonnelViewMode('roster')} 
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center ${personnelViewMode === 'roster' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}
                    disabled={showArchivedPersonnel || showCesadoPersonnel}
                 >
                     <Calendar size={14} className="mr-1.5"/> Turnos / Rostering
                 </button>
             </div>
             {/* Botón para mostrar/ocultar personal cesado */}
             {cesadoPersonnel.length > 0 && (
               <button
                 onClick={() => {
                   setShowCesadoPersonnel(!showCesadoPersonnel);
                   setShowArchivedPersonnel(false); // Asegurar que solo una vista esté activa
                 }}
                 className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center ${
                   showCesadoPersonnel 
                     ? 'bg-red-100 text-red-700 hover:bg-red-200' 
                     : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                 }`}
               >
                 <UserCheck size={16} className="mr-2"/>
                 {showCesadoPersonnel ? 'Ver Activos' : `Ver Cesados (${cesadoPersonnel.length})`}
               </button>
             )}
             {/* Botón para mostrar/ocultar personal archivado */}
             {archivedPersonnel.length > 0 && (
               <button
                 onClick={() => {
                   setShowArchivedPersonnel(!showArchivedPersonnel);
                   setShowCesadoPersonnel(false); // Asegurar que solo una vista esté activa
                 }}
                 className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center ${
                   showArchivedPersonnel 
                     ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' 
                     : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                 }`}
               >
                 <Archive size={16} className="mr-2"/>
                 {showArchivedPersonnel ? 'Ver Activos' : `Ver Archivados (${archivedPersonnel.length})`}
               </button>
             )}
             
            {canManageMultiEmployer && unit.multiEmployer && selectedPersonnelIds.length > 0 && personnelViewMode === 'list' && (
              <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-100 rounded-lg px-2 py-1">
                <select
                  value={bulkEmployerCode}
                  onChange={(e) => setBulkEmployerCode(e.target.value)}
                  disabled={assigningEmployer}
                  className="border border-indigo-200 rounded-md px-2 py-1.5 text-sm bg-white text-slate-700"
                  aria-label="Razón social para los trabajadores seleccionados"
                >
                  <option value="">Razón social...</option>
                  {HR_EMPRESA_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code}>{option.label} — RUC {option.ruc}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkEmployerCode || assigningEmployer}
                  onClick={() => handleSetWorkerEmployer(selectedPersonnelIds, Number(bulkEmployerCode))}
                  className="text-sm font-medium text-indigo-700 hover:text-indigo-900 disabled:opacity-50 whitespace-nowrap"
                >
                  {assigningEmployer ? 'Guardando...' : `Asignar (${selectedPersonnelIds.length})`}
                </button>
              </div>
            )}
            {canEditPersonnel && selectedPersonnelIds.length > 0 && personnelViewMode === 'list' && (
              <>
                <button onClick={() => {
                  closeAllModalsExcept('massTraining');
                  setShowMassTrainingModal(true);
                }} className="bg-indigo-50 text-indigo-600 px-3 py-2 rounded-lg text-sm font-medium hover:bg-indigo-100 transition-colors flex items-center">
                   <Award size={16} className="mr-2"/> + Capacitación ({selectedPersonnelIds.length})
                </button>
                <button onClick={() => {
                  closeAllModalsExcept('assetAssignment');
                  setShowAssetAssignmentModal(true);
                }} className="bg-orange-50 text-orange-600 px-3 py-2 rounded-lg text-sm font-medium hover:bg-orange-100 transition-colors flex items-center">
                   <Briefcase size={16} className="mr-2"/> + Entrega EPP ({selectedPersonnelIds.length})
                </button>
              </>
            )}
            {canEditPersonnel && (
              <div className="flex gap-2">
                <button onClick={() => {
                  closeAllModalsExcept('bulkImport');
                  setShowBulkImportModal(true);
                }} className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-700 transition-colors flex items-center shadow-sm">
                  <Upload size={18} className="mr-2" /> Carga Masiva
                </button>
                <button onClick={() => {
                  closeAllModalsExcept('addWorker');
                  setShowAddWorkerModal(true);
                }} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center shadow-sm">
              <UserPlus size={18} className="mr-2" /> Nuevo Colaborador
            </button>
              </div>
            )}
            {canViewPersonnel && personnel.length > 0 && (
              <>
                <button 
                  onClick={handleExportPersonnelToExcel}
                  className="bg-slate-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-700 transition-colors flex items-center shadow-sm"
                  title="Exportar tabla de personal a Excel"
                >
                  <Download size={18} className="mr-2" /> Exportar Excel
                </button>
                {canEditPersonnel && (
                  <button 
                    onClick={handleCleanupDuplicateAssets}
                    className="bg-amber-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-amber-700 transition-colors flex items-center shadow-sm"
                    title="Limpiar activos duplicados en la base de datos"
                    disabled={isCleaningDuplicates}
                  >
                    {isCleaningDuplicates ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                        Limpiando...
                      </>
                    ) : (
                      <>
                        <RefreshCw size={18} className="mr-2" /> Limpiar Duplicados
                      </>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Notification Toast */}
      {notification && (
        <div className={`fixed top-4 right-4 z-[300] max-w-md p-4 rounded-lg shadow-lg flex items-start gap-3 animate-in slide-in-from-right duration-300 ${
          notification.type === 'success' ? 'bg-green-50 border border-green-200 text-green-800' : 
          notification.type === 'error' ? 'bg-red-50 border border-red-200 text-red-800' :
          'bg-blue-50 border border-blue-200 text-blue-800'
        }`}>
          {notification.type === 'success' ? (
            <CheckCircle size={20} className="text-green-600" />
          ) : notification.type === 'error' ? (
            <AlertCircle size={20} className="text-red-600" />
          ) : (
            <Clock3 size={20} className="text-blue-600" />
          )}
          <span className="text-sm font-medium leading-snug">{notification.message}</span>
          <button onClick={() => setNotification(null)} className="text-slate-400 hover:text-slate-600">
            <X size={16} />
          </button>
        </div>
      )}

      {personnelViewMode === 'list' ? (
      <div className="space-y-4">
        {/* Barra de búsqueda */}
        <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Buscar por nombre, DNI, puesto, localidad, zona, email o teléfono..."
              value={personnelSearchQuery}
              onChange={(e) => setPersonnelSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            />
            {personnelSearchQuery && (
              <button
                onClick={() => setPersonnelSearchQuery('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title="Limpiar búsqueda"
              >
                <X size={18} />
              </button>
            )}
          </div>
          {unit.multiEmployer && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEmployerFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-medium border ${
                  employerFilter === 'all'
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Todas ({personnel.length})
              </button>
              {HR_EMPRESA_OPTIONS.map((option) => (
                <button
                  key={option.code}
                  type="button"
                  onClick={() => setEmployerFilter(option.code)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border ${
                    employerFilter === option.code
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                  }`}
                >
                  {option.alias} ({employerBreakdown.counts.get(option.code) || 0})
                </button>
              ))}
              <button
                type="button"
                onClick={() => setEmployerFilter('unassigned')}
                className={`px-3 py-1 rounded-full text-xs font-medium border ${
                  employerFilter === 'unassigned'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50'
                }`}
              >
                Sin razón social ({employerBreakdown.unassigned})
              </button>
            </div>
          )}
          {(personnelSearchQuery || (unit.multiEmployer && employerFilter !== 'all')) && (
            <p className="mt-2 text-xs text-slate-500">
              Mostrando {filteredPersonnel.length} de {personnel.length} colaborador{personnel.length !== 1 ? 'es' : ''}
              {showCesadoPersonnel && (
                <span className="text-red-600 font-medium ml-2">(Cesados)</span>
              )}
              {showArchivedPersonnel && (
                <span className="text-amber-600 font-medium ml-2">(Archivados)</span>
              )}
            </p>
          )}
        </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
         {/* Table Header */}
         <div className={`grid grid-cols-9 md:grid-cols-[repeat(16,minmax(0,1fr))] border-b border-slate-200 p-3 text-xs font-bold text-slate-500 uppercase tracking-wider gap-2 min-w-[1280px] ${
           showArchivedPersonnel ? 'bg-amber-50' : 'bg-slate-50'
         }`}>
            <div className="col-span-1 flex items-center justify-center">
               {!showArchivedPersonnel && (
                 <input type="checkbox" onChange={selectAllPersonnel} checked={selectedPersonnelIds.length === filteredPersonnel.length && filteredPersonnel.length > 0} className="rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
               )}
            </div>
            {renderPersonnelSortHeader('name', 'Colaborador', 'col-span-3 md:col-span-2 lg:col-span-2')}
            {renderPersonnelSortHeader('dni', 'DNI', 'col-span-2 hidden md:inline-flex lg:col-span-1', 'center')}
            {renderPersonnelSortHeader('phone', 'Teléfono', 'col-span-1 hidden md:inline-flex', 'center')}
            {renderPersonnelSortHeader('birthDate', 'Cumpleaños', 'col-span-2 hidden md:inline-flex lg:col-span-1', 'center')}
            {renderPersonnelSortHeader('status', 'Estado', 'col-span-2 md:col-span-1 lg:col-span-1', 'center')}
            {renderPersonnelSortHeader('dates', 'Fechas', 'col-span-2 hidden md:inline-flex lg:col-span-1', 'center')}
            {renderPersonnelSortHeader('shift', 'Turno', 'col-span-1 hidden md:inline-flex lg:col-span-1', 'center')}
            {renderPersonnelSortHeader('jornada', 'Jornada', 'col-span-1 hidden lg:inline-flex', 'center')}
            {renderPersonnelSortHeader('compliance', 'Cumpl.', 'col-span-1 hidden md:inline-flex lg:col-span-1', 'center')}
            {renderPersonnelSortHeader('salary', 'Salario', 'col-span-1 hidden lg:inline-flex', 'center')}
            {renderPersonnelSortHeader('zones', 'Zona/Grupo', 'col-span-1 hidden lg:inline-flex', 'center')}
            {renderPersonnelSortHeader('localidad', 'Localidad', 'col-span-1 hidden lg:inline-flex', 'center')}
            <div className="col-span-3 md:col-span-2 lg:col-span-2 text-right whitespace-nowrap">Acciones</div>
         </div>

         <div className="divide-y divide-slate-100">
            {filteredPersonnel.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Archive size={48} className="mx-auto mb-4 opacity-20"/>
                <p className="font-medium">
                  {personnelSearchQuery 
                    ? `No se encontraron colaboradores que coincidan con "${personnelSearchQuery}"`
                    : showArchivedPersonnel 
                      ? 'No hay personal archivado' 
                      : 'No hay personal registrado'}
                </p>
              </div>
            ) : (
              filteredPersonnel.map(worker => (
                <div key={worker.id} className={`group transition-colors hover:bg-slate-50 ${showArchivedPersonnel ? 'bg-amber-50/30' : ''}`}>
                 {/* Main Row */}
                 <div className={`grid grid-cols-9 md:grid-cols-[repeat(16,minmax(0,1fr))] p-4 items-center gap-2 min-w-[1280px] ${isArchivingPersonnel === worker.id ? 'opacity-50' : ''}`}>
                    <div className="col-span-1 flex items-center justify-center">
                       {!showArchivedPersonnel && (
                         <input type="checkbox" checked={selectedPersonnelIds.includes(worker.id)} onChange={() => togglePersonnelSelection(worker.id)} className="rounded border-slate-300 text-blue-600 focus:ring-blue-500" disabled={isArchivingPersonnel === worker.id} />
                       )}
                    </div>
                    <div className="col-span-3 md:col-span-2 lg:col-span-2 flex items-center min-w-0">
                       {worker.image ? (
                         <SafeImage
                           src={worker.image}
                           alt={worker.name}
                           bucket="unit-images"
                           className="w-16 h-16 rounded-full object-cover mr-4 shrink-0 bg-slate-200 cursor-pointer hover:opacity-90 hover:ring-2 hover:ring-blue-400 transition"
                           onClick={() => {
                             closeAllModalsExcept('image');
                             setImageModalUrl(worker.image!);
                             setShowImageModal(true);
                           }}
                           title="Click para ver foto en tamaño completo"
                           fallback={
                             <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-lg font-bold text-slate-600 mr-4 shrink-0">
                               {getWorkerInitial(worker.name)}
                             </div>
                           }
                         />
                       ) : (
                         <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-lg font-bold text-slate-600 mr-4 shrink-0">
                            {getWorkerInitial(worker.name)}
                         </div>
                       )}
                       <button
                         type="button"
                         onClick={() => togglePersonnelExpand(worker.id)}
                         className="min-w-0 flex-1 text-left group/name focus:outline-none"
                         disabled={isArchivingPersonnel === worker.id}
                         title={worker.name ? `Ver datos completos: ${worker.name}` : 'Ver datos completos'}
                       >
                         <div className="flex items-center gap-2">
                           <p
                             className={`text-sm font-medium text-slate-900 underline decoration-dotted group-hover/name:decoration-solid group-hover/name:text-blue-700 ${
                               expandedPersonnel === worker.id ? 'whitespace-normal break-words' : 'truncate'
                             }`}
                             title={worker.name}
                           >
                             {worker.name}
                           </p>
                           {worker.inTraining && (
                             <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 shrink-0">
                               En Capacitación
                             </span>
                           )}
                         </div>
                         {unit.multiEmployer && (
                           <span className={`mt-1 inline-flex max-w-full items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                             worker.employerCompanyCode
                               ? 'bg-indigo-100 text-indigo-800'
                               : 'bg-amber-100 text-amber-800'
                           }`}>
                             {employerCompanyOption(worker.employerCompanyCode)?.alias || 'Sin razón social'}
                           </span>
                         )}
                         {/* Zona/Grupo: solo en columna dedicada (lg+). En <lg la columna está oculta: mostrar aquí */}
                         <p className="text-xs min-w-0 lg:hidden">
                           <span className="text-slate-500">
                             {worker.puesto ? `${worker.puesto} • ` : ''}
                           </span>
                           {(worker.assignedZones?.length ?? 0) > 0 ? (
                             <ZoneNameBadges unitZones={unit.zones} zoneNames={worker.assignedZones!} size="xs" />
                           ) : (
                             <span className="text-slate-400 italic">Sin zona</span>
                           )}
                           {worker.localidad?.trim() ? (
                             <span className="text-slate-600"> • {worker.localidad.trim()}</span>
                           ) : null}
                         </p>
                         {worker.puesto ? (
                           <p
                             className={`hidden lg:block text-xs min-w-0 text-slate-500 ${
                               expandedPersonnel === worker.id ? 'whitespace-normal break-words' : 'truncate'
                             }`}
                             title={worker.puesto}
                           >
                             {worker.puesto}
                           </p>
                         ) : null}
                       </button>
                    </div>
                    <div className="col-span-2 hidden md:flex lg:col-span-1 items-center justify-center text-sm text-slate-500 font-mono">
                       {worker.dni || <span className="text-slate-300 italic">-</span>}
                    </div>
                    <div className="col-span-1 hidden md:flex items-center justify-center min-w-0 px-1">
                       {worker.phone?.trim() ? (
                         <button
                           type="button"
                           onClick={() => togglePersonnelExpand(worker.id)}
                           className={`max-w-full font-mono text-sm text-slate-600 hover:text-blue-700 underline decoration-dotted hover:decoration-solid text-center ${
                             expandedPersonnel === worker.id ? 'whitespace-normal break-all' : 'truncate'
                           }`}
                           title={`Ver datos completos: ${worker.phone.trim()}`}
                           disabled={isArchivingPersonnel === worker.id}
                         >
                           {worker.phone.trim()}
                         </button>
                       ) : (
                         <span className="text-slate-300 italic">-</span>
                       )}
                    </div>
                    <div className="col-span-2 hidden md:flex lg:col-span-1 items-center justify-center text-xs text-slate-600">
                       {worker.birthDate ? (
                         <div className="text-center">
                           <div className="whitespace-nowrap">{formatDateFromString(worker.birthDate)}</div>
                           {(() => {
                             const birthdayStatus = getBirthdayStatus(worker.birthDate);
                             if (!birthdayStatus) return null;

                             if (birthdayStatus.daysUntil === 0) {
                               return <div className="text-pink-600 font-bold text-[10px] mt-0.5">🎉 Hoy</div>;
                             } else if (birthdayStatus.daysUntil > 0 && birthdayStatus.daysUntil <= 7) {
                               return <div className="text-pink-500 text-[10px] mt-0.5">En {birthdayStatus.daysUntil} día{birthdayStatus.daysUntil !== 1 ? 's' : ''}</div>;
                             }
                             return null;
                           })()}
                         </div>
                       ) : (
                         <span className="text-slate-300 italic">-</span>
                       )}
                    </div>
                    <div className="col-span-2 md:col-span-1 lg:col-span-1 flex items-center justify-center">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          worker.personnelStatus === 'cesado' 
                            ? 'bg-red-100 text-red-700' 
                            : STATUS_COLORS[worker.status as string] || 'bg-green-100 text-green-700'
                        }`}>
                           {worker.personnelStatus === 'cesado' ? 'Cesado' : (worker.status || 'Activo')}
                        </span>
                    </div>
                    <div className="col-span-2 hidden md:flex lg:col-span-1 flex-col items-center justify-center text-xs text-slate-500">
                       {(() => {
                         const rel = getLaborRelationshipDisplayDates(worker, contractHistory[worker.id]);
                         return (
                           <>
                             {rel.start && (
                               <div className="whitespace-nowrap">Inicio: {formatDateFromString(rel.start)}</div>
                             )}
                             {rel.end && (
                               <div className="text-red-600 whitespace-nowrap">Fin: {formatDateFromString(rel.end)}</div>
                             )}
                             {!rel.start && !rel.end && <span className="text-slate-300 italic">-</span>}
                           </>
                         );
                       })()}
                            </div>
                    <div className="col-span-1 hidden md:flex lg:col-span-1 items-center justify-center text-sm text-slate-600">{worker.assignedShift || '-'}</div>
                    <div className="col-span-1 hidden lg:flex items-center justify-center text-sm text-slate-600">
                       {worker.jornadaType?.trim() ? worker.jornadaType : <span className="text-slate-300 italic">-</span>}
                    </div>
                    <div className="col-span-1 hidden md:flex lg:col-span-1 items-center justify-center">
                        <div className="flex items-center">
                            <div className="w-12 bg-slate-200 rounded-full h-1.5 mr-1">
                                <div className={`h-1.5 rounded-full ${worker.compliancePercentage && worker.compliancePercentage >= 90 ? 'bg-green-500' : 'bg-yellow-500'}`} style={{ width: `${worker.compliancePercentage || 0}%` }}></div>
                        </div>
                            <span className="text-xs font-medium">{worker.compliancePercentage || 0}%</span>
                    </div>
                    </div>
                    <div className="col-span-1 hidden lg:flex items-center justify-center text-sm text-slate-700 font-medium">
                       {worker.monthlySalary != null ? `S/ ${worker.monthlySalary.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : <span className="text-slate-300 italic">-</span>}
                    </div>
                    <div className="col-span-1 hidden lg:flex items-center justify-center text-xs">
                       {(worker.assignedZones?.length ?? 0) > 0 ? (
                         <ZoneNameBadges
                           unitZones={unit.zones}
                           zoneNames={worker.assignedZones!}
                           className="justify-center"
                         />
                       ) : (
                         <span className="text-slate-300 italic">Sin zona</span>
                       )}
                    </div>
                    <div className="col-span-1 hidden lg:flex items-center justify-center text-sm text-slate-600 min-w-0 px-1">
                       {worker.localidad?.trim() ? (
                         <span
                           className={`max-w-full text-center ${
                             expandedPersonnel === worker.id ? 'whitespace-normal break-words' : 'truncate'
                           }`}
                           title={worker.localidad.trim()}
                         >
                           {worker.localidad.trim()}
                         </span>
                       ) : (
                         <span className="text-slate-300 italic">-</span>
                       )}
                    </div>
                    <div className="col-span-3 md:col-span-2 lg:col-span-2 flex justify-end items-center gap-2">
                        <button onClick={() => togglePersonnelExpand(worker.id)} className="text-slate-400 hover:text-blue-600 p-1" disabled={isArchivingPersonnel === worker.id}>
                            {expandedPersonnel === worker.id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </button>
                        {canEditPersonnel && (
                            <>
                                {!showArchivedPersonnel && (
                                    <button onClick={() => { setEditingResource(worker); }} className="text-blue-600 hover:text-blue-900 p-1" title="Editar" disabled={isArchivingPersonnel === worker.id || isUpdatingResource}>
                                        {isUpdatingResource && editingResource?.id === worker.id ? (
                                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                                        ) : (
                                    <Edit2 size={16} />
                                        )}
                                </button>
                                )}
                                {!showArchivedPersonnel && worker.personnelStatus === 'activo' && (
                                    <button
                                        onClick={() => setWorkerToTransfer(worker)}
                                        className="text-indigo-600 hover:text-indigo-900 p-1"
                                        title="Trasladar o intercambiar de unidad"
                                        disabled={isArchivingPersonnel === worker.id || isUpdatingResource}
                                    >
                                        <ArrowLeftRight size={16} />
                                    </button>
                                )}
                                {!showArchivedPersonnel && worker.personnelStatus === 'activo' && (
                                    <button 
                                        onClick={() => {
                                            setSelectedWorkerForTermination(worker);
                                            setTerminationDate(new Date().toISOString().split('T')[0]);
                                            setTerminationReasonPreset('');
                                            setTerminationDetail('');
                                            setShowTerminateModal(true);
                                        }}
                                        className="text-orange-600 hover:text-orange-900 p-1" 
                                        title="Cesar trabajador"
                                        disabled={isArchivingPersonnel === worker.id || isUpdatingResource || isTerminating}
                                    >
                                        <XCircle size={16} />
                                    </button>
                                )}
                                {!showArchivedPersonnel && (
                                  <>
                                    <button 
                                        onClick={async () => {
                                            if (confirm(`¿Está seguro de eliminar a ${worker.name}? Esta acción no se puede deshacer.`)) {
                                            if (!onUpdate && !replaceUnitInState) return;
                                            try {
                                                const { resourcesService } = await import('../services/resourcesService');
                                                await resourcesService.delete(worker.id);
                                                const nextUnit = {
                                                    ...unit,
                                                    resources: unit.resources.filter(r => r.id !== worker.id),
                                                };
                                                if (replaceUnitInState) replaceUnitInState(nextUnit);
                                                else await onUpdate?.(nextUnit);
                                                setNotification({ type: 'success', message: 'Trabajador eliminado correctamente' });
                                                setTimeout(() => setNotification(null), 3000);
                                            } catch (error) {
                                                console.error('Error al eliminar trabajador:', error);
                                                const detail = error instanceof Error ? error.message : '';
                                                const message = detail.includes('client_requests')
                                                  ? 'No se pudo eliminar: el trabajador sigue vinculado a un requerimiento del cliente.'
                                                  : 'No se pudo eliminar el trabajador. Sigue en la unidad.';
                                                setNotification({ type: 'error', message });
                                                setTimeout(() => setNotification(null), 5000);
                                            }
                                        }
                                    }}
                                    className="text-red-600 hover:text-red-900 p-1" 
                                    title="Eliminar trabajador"
                                    disabled={isArchivingPersonnel === worker.id || isUpdatingResource}
                                >
                                    <Trash2 size={16} />
                                </button>
                                {showCesadoPersonnel && worker.personnelStatus === 'cesado' && !worker.archived && (
                                    <button
                                        onClick={async () => {
                                            if (!confirm(`¿Recuperar a ${worker.name}? Vuelve a la lista activa y se quita el cese de esta ficha.`)) return;
                                            setIsArchivingPersonnel(worker.id);
                                            try {
                                                const { resourcesService } = await import('../services/resourcesService');
                                                const { findActivePersonnelByDocument } = await import('../services/workerRehireService');
                                                if (worker.dni) {
                                                    const active = await findActivePersonnelByDocument(worker.dni);
                                                    if (active && active.id !== worker.id) {
                                                        setNotification({ type: 'error', message: `No se puede recuperar: el documento ya tiene una relación activa (${active.name}).` });
                                                        setTimeout(() => setNotification(null), 5000);
                                                        return;
                                                    }
                                                }
                                                await resourcesService.update(worker.id, {
                                                    archived: false,
                                                    personnelStatus: 'activo',
                                                    endDate: null,
                                                    terminationReason: null,
                                                    terminationDetail: null,
                                                });
                                                if (onUpdate) {
                                                    const { unitsService } = await import('../services/unitsService');
                                                    const refreshedUnit = await unitsService.getById(unit.id);
                                                    if (refreshedUnit) onUpdate(refreshedUnit);
                                                }
                                                setNotification({ type: 'success', message: 'Trabajador recuperado. El cese de esta ficha quedó quitado.' });
                                                setTimeout(() => setNotification(null), 4000);
                                            } catch (error) {
                                                console.error('Error al recuperar trabajador:', error);
                                                setNotification({ type: 'error', message: 'No se pudo recuperar al trabajador.' });
                                                setTimeout(() => setNotification(null), 5000);
                                            } finally {
                                                setIsArchivingPersonnel(null);
                                            }
                                        }}
                                        className="text-green-600 hover:text-green-900 p-1 disabled:opacity-50"
                                        title="Recuperar: devuelve esta ficha a activos y quita el cese"
                                        disabled={isArchivingPersonnel === worker.id || isUpdatingResource}
                                    >
                                        <RefreshCw size={16} />
                                    </button>
                                )}
                                {showCesadoPersonnel && worker.personnelStatus === 'cesado' && !worker.archived && (
                                    <button
                                        onClick={async () => {
                                            try {
                                                const { unitsService } = await import('../services/unitsService');
                                                const { listRehireBadges } = await import('../services/workerRehireService');
                                                if (rehireUnits.length === 0) {
                                                    setRehireUnits(await unitsService.getAll());
                                                }
                                                const badges = await listRehireBadges([worker.id]);
                                                setCesadoRehireSuccessor(badges.get(worker.id) || null);
                                                setCesadoRehireWorker(worker);
                                            } catch (error) {
                                                console.error('Error al preparar la recontratación:', error);
                                                setNotification({ type: 'error', message: 'No se pudieron cargar las unidades para recontratar.' });
                                                setTimeout(() => setNotification(null), 5000);
                                            }
                                        }}
                                        className="text-indigo-600 hover:text-indigo-900 p-1"
                                        title="Recontratar: abre otra relación laboral. Este cese permanece."
                                        disabled={isArchivingPersonnel === worker.id || isUpdatingResource || rehiringWorker}
                                    >
                                        <UserPlus size={16} />
                                    </button>
                                )}
                              </>
                            )}
                            {showArchivedPersonnel && (
                                <>
                                    <button 
                                        onClick={() => {
                                            setSelectedWorkerForTermination(worker);
                                            setTerminationDate(worker.endDate || new Date().toISOString().split('T')[0]);
                                            const split = splitTerminationReason(worker.terminationReason);
                                            setTerminationReasonPreset(split.preset);
                                            setTerminationDetail(initialTerminationDetail(worker.terminationReason, worker.terminationDetail));
                                            setShowTerminateModal(true);
                                        }}
                                        className="text-blue-600 hover:text-blue-900 p-1" 
                                        title="Editar datos del cese"
                                        disabled={isArchivingPersonnel === worker.id || isUpdatingResource || isTerminating}
                                    >
                                        <Edit2 size={16} />
                                    </button>
                                    <button 
                                        onClick={async () => {
                                            if (confirm(`¿Recuperar a ${worker.name}? Vuelve a la lista activa y se quita el cese de esta ficha.`)) {
                                                setIsArchivingPersonnel(worker.id);
                                                try {
                                                    const { resourcesService } = await import('../services/resourcesService');
                                                    // Desarchivar: cambiar a activo, eliminar archived, y eliminar endDate (es solo referencial)
                                                    await resourcesService.update(worker.id, { 
                                                        archived: false, 
                                                        personnelStatus: 'activo',
                                                        endDate: null, // Eliminar fecha de fin (es solo referencial, no debe afectar el estado)
                                                        terminationReason: null,
                                                        terminationDetail: null,
                                                    });
                                                    // Recargar recursos desde BD
                                                    if (onUpdate) {
                                                        const { unitsService } = await import('../services/unitsService');
                                                        const refreshedUnit = await unitsService.getById(unit.id);
                                                        if (refreshedUnit) {
                                                            onUpdate(refreshedUnit);
                                                        }
                                                    }
                                                    setNotification({ type: 'success', message: 'Trabajador recuperado. El cese de esta ficha quedó quitado.' });
                                                    setTimeout(() => setNotification(null), 3000);
                                                } catch (error) {
                                                    console.error('Error al desarchivar trabajador:', error);
                                                    setNotification({ type: 'error', message: 'Error al desarchivar el trabajador. Por favor, intente nuevamente.' });
                                                    setTimeout(() => setNotification(null), 5000);
                                                } finally {
                                                    setIsArchivingPersonnel(null);
                                                }
                                            }
                                        }}
                                        className="text-green-600 hover:text-green-900 p-1 disabled:opacity-50" 
                                        title="Recuperar: devuelve esta ficha a activos y quita el cese"
                                        disabled={isArchivingPersonnel === worker.id || isUpdatingResource}
                                    >
                                        {isArchivingPersonnel === worker.id ? (
                                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-green-600"></div>
                                        ) : (
                                          <Archive size={16} />
                                        )}
                                    </button>
                                </>
                            )}
                            </>
                        )}
                    </div>
                 </div>

                 {(showArchivedPersonnel || showCesadoPersonnel) && (
                   <div className="space-y-3 px-4 pb-4">
                     <PersonnelEconomicSummary
                       person={worker}
                       tone={showCesadoPersonnel ? 'terminated' : 'archive'}
                       title={showCesadoPersonnel ? 'Condiciones económicas antes del cese' : 'Condiciones económicas antes del archivo'}
                     />
                     <HrOpalosisCeseStatus resourceId={worker.id} />
                   </div>
                 )}

                 {/* Expanded Details */}
                 {expandedPersonnel === worker.id && (
                    <div className="bg-slate-50/50 p-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6 animate-in slide-in-from-top-2 duration-200">
                        {/* Datos completos: evita que nombres/teléfonos/localidad queden cortados en pantallas estrechas */}
                        <div className="md:col-span-2 bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <h5 className="text-xs font-bold text-slate-500 uppercase mb-3 flex items-center">
                              <UserCheck size={14} className="mr-1.5" /> Datos del colaborador
                            </h5>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-sm">
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Nombre</p>
                                <p className="font-medium text-slate-900 break-words">{worker.name || '—'}</p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Puesto</p>
                                <p className="text-slate-700 break-words">{worker.puesto?.trim() || '—'}</p>
                              </div>
                              {unit.multiEmployer && (
                                <div className="min-w-0 sm:col-span-2">
                                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Razón social</p>
                                  {canManageMultiEmployer ? (
                                    <select
                                      className="mt-1 w-full max-w-sm border border-slate-300 rounded-lg p-2 text-sm bg-white"
                                      value={worker.employerCompanyCode ?? ''}
                                      disabled={assigningEmployer}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        handleSetWorkerEmployer([worker.id], raw ? Number(raw) : null);
                                      }}
                                    >
                                      <option value="">Sin razón social</option>
                                      {HR_EMPRESA_OPTIONS.map((option) => (
                                        <option key={option.code} value={option.code}>{option.label} — RUC {option.ruc}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <p className="text-slate-700">{employerCompanyLabel(worker.employerCompanyCode) || 'Sin razón social'}</p>
                                  )}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Teléfono</p>
                                {worker.phone?.trim() ? (
                                  <a
                                    href={`tel:${worker.phone.trim().replace(/\s+/g, '')}`}
                                    className="inline-flex items-center gap-1.5 font-mono text-slate-800 break-all hover:text-blue-700"
                                  >
                                    <Phone size={14} className="shrink-0 text-slate-400" />
                                    {worker.phone.trim()}
                                  </a>
                                ) : (
                                  <p className="text-slate-400 italic">—</p>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Correo</p>
                                {worker.email?.trim() ? (
                                  <a
                                    href={`mailto:${worker.email.trim()}`}
                                    className="inline-flex items-center gap-1.5 text-slate-800 break-all hover:text-blue-700"
                                  >
                                    <Mail size={14} className="shrink-0 text-slate-400" />
                                    {worker.email.trim()}
                                  </a>
                                ) : (
                                  <p className="text-slate-400 italic">—</p>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">DNI</p>
                                <p className="font-mono text-slate-700">{worker.dni || '—'}</p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Cumpleaños</p>
                                <p className="text-slate-700">
                                  {worker.birthDate ? formatDateFromString(worker.birthDate) : '—'}
                                </p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Localidad</p>
                                <p className="text-slate-700 break-words flex items-start gap-1.5">
                                  {worker.localidad?.trim() ? (
                                    <>
                                      <MapPin size={14} className="shrink-0 text-slate-400 mt-0.5" />
                                      <span>{worker.localidad.trim()}</span>
                                    </>
                                  ) : (
                                    <span className="text-slate-400 italic">—</span>
                                  )}
                                </p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Estado</p>
                                <p className="text-slate-700">
                                  {worker.personnelStatus === 'cesado' ? 'Cesado' : (worker.status || 'Activo')}
                                </p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Turno</p>
                                <p className="text-slate-700 break-words">{worker.assignedShift || '—'}</p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Jornada</p>
                                <p className="text-slate-700">{worker.jornadaType?.trim() || '—'}</p>
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Zona / Grupo</p>
                                {(worker.assignedZones?.length ?? 0) > 0 ? (
                                  <ZoneNameBadges unitZones={unit.zones} zoneNames={worker.assignedZones!} size="xs" />
                                ) : (
                                  <p className="text-slate-400 italic">Sin zona</p>
                                )}
                              </div>
                            </div>
                        </div>

                        {/* Training History */}
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <div className="flex justify-between items-center mb-3">
                                <h5 className="text-xs font-bold text-slate-500 uppercase flex items-center"><Award size={14} className="mr-1.5"/> Capacitaciones</h5>
                                {canEditPersonnel && <button onClick={() => handleAddSingleTraining(worker.id)} className="text-xs text-blue-600 hover:underline flex items-center"><Plus size={12} className="mr-1"/> Agregar</button>}
                            </div>
                            <div className="space-y-2">
                                {(worker.trainings || []).length > 0 ? worker.trainings?.map(t => (
                                    <div key={t.id} className="flex justify-between items-start text-sm border-b border-slate-50 last:border-0 pb-2 last:pb-0">
                                        <div>
                                            <p className="font-medium text-slate-700">{t.topic}</p>
                                            <p className="text-xs text-slate-500">{t.date} • {t.status}</p>
                                            {isIssuedTrainingCode(t.certificateUrl) && (
                                                <p className="text-[11px] text-blue-600">{t.certificateUrl}</p>
                                            )}
                                        </div>
                                        <div className="flex items-center">
                                            {t.score && <span className={`text-xs font-bold px-1.5 py-0.5 rounded mr-2 ${t.score >= 13 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{t.score}</span>}
                                            {isIssuedTrainingCode(t.certificateUrl) && (
                                                <button type="button" onClick={() => handleDownloadTrainingCertificate(t.certificateUrl!)} className="text-slate-400 hover:text-blue-600 mr-2" title="Descargar PDF"><Download size={12}/></button>
                                            )}
                                            {canEditPersonnel && <button onClick={() => handleDeleteTraining(worker.id, t.id)} className="text-slate-300 hover:text-red-500"><Trash2 size={12}/></button>}
                                        </div>
                                    </div>
                                )) : <p className="text-xs text-slate-400 italic">Sin registro de capacitaciones.</p>}
                            </div>
                        </div>

                        {/* Assigned Assets */}
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <div className="flex justify-between items-center mb-3 gap-2">
                                <h5 className="text-xs font-bold text-slate-500 uppercase flex items-center"><Briefcase size={14} className="mr-1.5"/> Dotación (EPP / Activos)</h5>
                                <div className="flex items-center gap-3 shrink-0">
                                    {(worker.assignedAssets || []).length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => handleEmitGeneralAssetConstancy(worker)}
                                            disabled={generatingGeneralConstancyWorkerId === worker.id}
                                            className="text-xs text-blue-600 hover:underline flex items-center disabled:opacity-50 disabled:no-underline"
                                            title="Emitir un solo cargo con todos los EPP y activos asignados"
                                        >
                                            {generatingGeneralConstancyWorkerId === worker.id ? (
                                                <Loader2 size={12} className="mr-1 animate-spin" />
                                            ) : (
                                                <FileText size={12} className="mr-1" />
                                            )}
                                            Cargo general
                                        </button>
                                    )}
                                    {canEditPersonnel && (
                                        <button onClick={() => handleAddSingleAsset(worker.id)} className="text-xs text-orange-600 hover:underline flex items-center">
                                            <Plus size={12} className="mr-1"/> Asignar
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div className="space-y-2">
                                {(worker.assignedAssets || []).length > 0 ? worker.assignedAssets?.map(a => {
                                    // Debug: verificar si tiene código de constancia
                                    const hasConstancy = !!a.constancyCode;
                                    if (hasConstancy) {
                                      console.log(`✅ Activo con constancia encontrado:`, { 
                                        name: a.name, 
                                        code: a.constancyCode,
                                        worker: worker.name 
                                      });
                                    }
                                    return (
                                    <div key={a.id} className="flex justify-between items-center text-sm border-b border-slate-50 last:border-0 pb-2 last:pb-0">
                                        <div className="flex items-center flex-1 min-w-0">
                                            <div className="mr-2 shrink-0">{getAssetIcon(a.type)}</div>
                                            <div className="min-w-0 flex-1">
                                                <p className="font-medium text-slate-700 break-words" title={a.name}>{a.name}</p>
                                                <p className="text-xs text-slate-500 break-words" title={[
                                                    a.dateAssigned,
                                                    (a.serialNumber || (a as any).serial_number) && `SN: ${a.serialNumber || (a as any).serial_number}`,
                                                    (a.phoneNumber || (a as any).phone_number) && `Tel: ${a.phoneNumber || (a as any).phone_number}`,
                                                    a.constancyCode && `Const: ${a.constancyCode}`,
                                                ].filter(Boolean).join(' • ')}>
                                                    {a.dateAssigned} 
                                                    {(a.serialNumber || (a as any).serial_number) && ` • SN: ${a.serialNumber || (a as any).serial_number}`}
                                                    {(a.phoneNumber || (a as any).phone_number) && ` • Tel: ${a.phoneNumber || (a as any).phone_number}`}
                                                    {a.constancyCode && ` • Const: ${a.constancyCode}`}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {hasConstancy ? (
                                                <button 
                                                    onClick={() => handleDownloadConstancyPDF(worker, a)} 
                                                    className="text-blue-600 hover:text-blue-700 p-1 hover:bg-blue-50 rounded transition-colors flex items-center justify-center" 
                                                    title={`Descargar constancia PDF (${a.constancyCode})`}
                                                >
                                                    <FileText size={16} className="text-blue-600"/>
                                                </button>
                                            ) : (
                                                <span className="text-xs text-slate-400 italic">Sin constancia</span>
                                            )}
                                            {canEditPersonnel && (
                                                <button
                                                    onClick={() => handleOpenEditAssignedAsset(worker, a)}
                                                    className="text-slate-300 hover:text-blue-600 p-1 hover:bg-blue-50 rounded transition-colors"
                                                    title="Editar activo"
                                                >
                                                    <Edit2 size={12}/>
                                                </button>
                                            )}
                                            {canEditPersonnel && (
                                                <button 
                                                    onClick={() => handleDeleteAsset(worker.id, a.id)} 
                                                    className="text-slate-300 hover:text-red-500 p-1 hover:bg-red-50 rounded transition-colors"
                                                    title="Eliminar activo"
                                                >
                                                    <Trash2 size={12}/>
                                                </button>
                                            )}
                                    </div>
                                    </div>
                                    );
                                }) : <p className="text-xs text-slate-400 italic">Sin activos asignados.</p>}
                            </div>
                        </div>

                        {/* Contract History */}
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm md:col-span-2">
                            <div className="flex justify-between items-center mb-3">
                                <h5 className="text-xs font-bold text-slate-500 uppercase flex items-center"><FileText size={14} className="mr-1.5"/> Historial de Contratos</h5>
                                {canEditPersonnel && worker.personnelStatus === 'activo' && (
                                    <button 
                                        onClick={() => {
                                            setEditingContract(null);
                                            setSelectedWorkerForRenewal(worker);
                                            const activeContract = contractHistory[worker.id]?.find((c: any) => c.status === 'activo');
                                            setRenewContractForm({ 
                                                startDate: activeContract?.endDate ? new Date(new Date(activeContract.endDate).getTime() + 86400000).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
                                                endDate: '',
                                                notes: '',
                                                monthlySalary: worker.monthlySalary,
                                                workConditionAmount: worker.workConditionAmount
                                            });
                                            setShowRenewContractModal(true);
                                        }} 
                                        className="text-xs text-blue-600 hover:underline flex items-center"
                                    >
                                        <Plus size={12} className="mr-1"/> Renovar Contrato
                                    </button>
                                )}
                            </div>
                            <div className="space-y-2 max-h-48 overflow-y-auto">
                                {(contractHistory[worker.id] || []).length > 0 ? (contractHistory[worker.id] || []).map((contract: ContractHistory) => (
                                    <div key={contract.id} className="flex justify-between items-start text-sm border-b border-slate-50 last:border-0 pb-2 last:pb-0 bg-blue-50/50 p-2 rounded gap-2">
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 mb-1">
                                                <FileText size={12} className="text-blue-600" />
                                                <p className="font-medium text-slate-700">
                                                    Contrato #{contract.contractNumber}
                                                </p>
                                                <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                                                    contract.status === 'activo' ? 'bg-green-100 text-green-700' :
                                                    contract.status === 'renovado' ? 'bg-blue-100 text-blue-700' :
                                                    'bg-slate-100 text-slate-700'
                                                }`}>
                                                    {contract.status}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500">
                                                {contract.startDate} - {contract.endDate}
                                                {contract.notes && ` • ${contract.notes}`}
                                            </p>
                                            {(contract.monthlySalary !== undefined || contract.workConditionAmount !== undefined) && (
                                              <p className="text-xs text-slate-600 mt-1">
                                                {contract.monthlySalary !== undefined ? `Salario: S/ ${Number(contract.monthlySalary).toFixed(2)}` : 'Salario: -'}
                                                {' • '}
                                                {contract.workConditionAmount !== undefined ? `Condición (movilidad): S/ ${Number(contract.workConditionAmount).toFixed(2)}` : 'Condición: -'}
                                              </p>
                                            )}
                                        </div>
                                        {canEditPersonnel && (
                                          <button
                                            type="button"
                                            onClick={() => openEditContractModal(worker, contract)}
                                            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded shrink-0"
                                            title="Editar contrato"
                                          >
                                            <Edit2 size={14} />
                                          </button>
                                        )}
                                    </div>
                                )) : <p className="text-xs text-slate-400 italic">Sin registro de contratos. El contrato inicial se creará automáticamente al renovar.</p>}
                            </div>
                        </div>

                        {/* Salary Information */}
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm md:col-span-2">
                            <div className="flex justify-between items-center mb-3">
                                <h5 className="text-xs font-bold text-slate-500 uppercase flex items-center"><DollarSign size={14} className="mr-1.5"/> Información Salarial</h5>
                                {canEditPersonnel && <button onClick={() => handleOpenSalaryIncrementModal(worker)} className="text-xs text-green-600 hover:underline flex items-center"><TrendingUp size={12} className="mr-1"/> Registrar Incremento</button>}
                            </div>
                            <p className="text-xs text-slate-500 mb-4">
                                Incluye salario bruto, condición de trabajo (movilidad), bono, asignación familiar y régimen laboral. La movilidad va solo en condición de trabajo; el bono es un monto aparte.
                            </p>
                            <div className="grid grid-cols-2 gap-4 mb-4">
                                <div>
                                    <p className="text-xs text-slate-500 mb-1">Salario Bruto Mensual</p>
                                    <p className="text-sm font-semibold text-slate-700">
                                        {worker.monthlySalary != null ? `S/ ${worker.monthlySalary.toFixed(2)}` : 'No registrado'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500 mb-1">Condición de Trabajo (movilidad)</p>
                                    <p className="text-sm font-semibold text-slate-700">
                                        {worker.workConditionAmount != null ? `S/ ${worker.workConditionAmount.toFixed(2)}` : 'No registrado'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500 mb-1">Bono</p>
                                    <p className="text-sm font-semibold text-slate-700">
                                        {worker.mobilityBonus != null ? `S/ ${Number(worker.mobilityBonus).toFixed(2)}` : 'No registrado'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500 mb-1">Asignación familiar</p>
                                    <p className="text-sm font-semibold text-slate-700">
                                        {worker.familyAllowance === true
                                          ? 'Sí corresponde'
                                          : worker.familyAllowance === false
                                            ? 'No corresponde'
                                            : 'No registrado'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500 mb-1">Régimen laboral</p>
                                    <p className="text-sm font-semibold text-slate-700">
                                        {worker.laborRegime?.trim() || 'No registrado'}
                                    </p>
                                </div>
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-slate-500 mb-2">Historial de Incrementos</p>
                                <div className="space-y-2 max-h-48 overflow-y-auto">
                                    {(salaryIncrements[worker.id] || []).length > 0 ? (salaryIncrements[worker.id] || []).map(increment => (
                                        <div key={increment.id} className="flex justify-between items-start text-sm border-b border-slate-50 last:border-0 pb-2 last:pb-0 bg-green-50/50 p-2 rounded gap-2">
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                    <TrendingUp size={12} className="text-green-600 shrink-0" />
                                                    <p className="font-medium text-slate-700">
                                                        S/ {increment.previousSalary.toFixed(2)} → S/ {increment.newSalary.toFixed(2)}
                                                    </p>
                                                    <span className="text-xs font-bold text-green-600">
                                                        (+S/ {(increment.newSalary - increment.previousSalary).toFixed(2)})
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-500">
                                                    Registrado: {increment.incrementDate} • Aplicado: {increment.effectiveDate}
                                                </p>
                                                {increment.notes && (
                                                    <p className="text-xs text-slate-400 italic mt-1">{increment.notes}</p>
                                                )}
                                            </div>
                                            {canEditPersonnel && (
                                              <div className="flex gap-1 shrink-0">
                                                <button
                                                  onClick={() => handleOpenEditSalaryIncrement(worker, increment)}
                                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"
                                                  title="Editar incremento"
                                                >
                                                  <Edit2 size={14} />
                                                </button>
                                                <button
                                                  onClick={() => handleDeleteSalaryIncrement(worker, increment)}
                                                  className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                  title="Eliminar incremento"
                                                  disabled={isSavingIncrement}
                                                >
                                                  <Trash2 size={14} />
                                                </button>
                                              </div>
                                            )}
                                        </div>
                                    )) : <p className="text-xs text-slate-400 italic">Sin incrementos registrados.</p>}
                                </div>
                            </div>
                        </div>

                        <div className="md:col-span-2">
                          <WorkerComplementaryPanel
                            worker={worker}
                            canEdit={canEditPersonnel}
                            onSaved={(updated) => {
                              const updatedResources = unit.resources.map((r) =>
                                r.id === updated.id ? updated : r,
                              );
                              setLocalResources(updatedResources);
                              if (onUpdate) {
                                void onUpdate({ ...unit, resources: updatedResources });
                              }
                            }}
                          />
                        </div>

                        {unitClass === 'BPO' && (
                          <div className="md:col-span-2">
                            <BpoPersonnelProfilePanel
                              resourceId={worker.id}
                              unitId={unit.id}
                              workerName={worker.name}
                              canEdit={canEditPersonnel}
                              inboundSourceData={worker.inboundSourceData}
                            />
                          </div>
                        )}
                    </div>
                 )}
                </div>
              ))
            )}
         </div>
      </div>
      </div>
      ) : (
          // --- ROSTER VIEW (GRID) ---
          <>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-in fade-in duration-300">
             {/* Roster Controls */}
             <div className="flex flex-wrap justify-between items-center gap-3 p-4 border-b border-slate-200 bg-slate-50">
                <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => changeRosterDate(-7 * rosterWeekCount)} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600"><ChevronLeft size={18}/></button>
                    <div className="flex items-center space-x-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                        <Calendar size={14} className="text-slate-500"/>
                        <span className="text-sm font-bold text-slate-700">
                             {rosterDates[0]?.toLocaleDateString('es-PE', { month: 'short', day: 'numeric' })}
                             {' - '}
                             {rosterDates[rosterDates.length - 1]?.toLocaleDateString('es-PE', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                    </div>
                    <button onClick={() => changeRosterDate(7 * rosterWeekCount)} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600"><ChevronRight size={18}/></button>
                    <div className="bg-slate-200/70 rounded-lg p-0.5 flex ml-1">
                        {([1, 2, 4] as RosterWeekCount[]).map((weeks) => (
                            <button
                                key={weeks}
                                type="button"
                                onClick={() => setRosterWeekCount(weeks)}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                    rosterWeekCount === weeks ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                                }`}
                            >
                                {weeks} sem
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() => setRosterGroupByShift((current) => !current)}
                        className={`flex items-center px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-sm ml-1 ${
                            rosterGroupByShift
                                ? 'bg-blue-600 text-white hover:bg-blue-700'
                                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Agrupa primero Supervisión (supervisor y cargos similares o superiores) y luego Diurno, Tarde y Nocturno. No cambia el orden de la vista Lista."
                    >
                        <Layers size={14} className="mr-1.5"/>
                        {rosterGroupByShift ? 'Agrupado por turno' : 'Agrupar por turno'}
                    </button>
                    <div className="hidden md:flex items-center gap-1.5 text-[10px] font-bold ml-1">
                        <span className="px-1.5 py-0.5 rounded bg-blue-500 text-white">Día</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white">Tarde</span>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white">Noche</span>
                        <span className="px-1.5 py-0.5 rounded bg-orange-500 text-white">Vac cob.</span>
                        <span className="px-1.5 py-0.5 rounded bg-orange-300 text-white">Vac s/cob.</span>
                        <span className="text-slate-400 font-medium">Vac. con cobertura muestra horas de reemplazo</span>
                    </div>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                    {rosterHasUnsavedChanges && (
                        <div className="flex items-center space-x-2 text-amber-600 text-xs font-medium mr-1">
                            <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse"></div>
                            <span>Cambios sin guardar</span>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={handleExportRosterPng}
                        disabled={isExportingRoster || personnel.length === 0}
                        className="flex items-center bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-50"
                        title="Descargar PNG en alta resolución. En WhatsApp envíalo como documento (clip / archivo), no como foto, para que el zoom conserve la calidad."
                    >
                        <ImageIcon size={14} className="mr-1.5"/> {isExportingRoster ? 'Generando...' : 'PNG'}
                    </button>
                    <button
                        type="button"
                        onClick={handleExportRosterPdf}
                        disabled={isExportingRoster || personnel.length === 0}
                        className="flex items-center bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-50"
                        title="Descargar la programación visible como PDF"
                    >
                        <FileText size={14} className="mr-1.5"/> PDF
                    </button>
                    <button
                        type="button"
                        onClick={handleExportRosterExcel}
                        disabled={isExportingRoster || personnel.length === 0}
                        className="flex items-center bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-50"
                        title="Descargar la programación visible en Excel, con la grilla de turnos y la cobertura por hora"
                    >
                        <FileSpreadsheet size={14} className="mr-1.5"/> Excel
                    </button>
                    {canEditPersonnel ? (
                        <>
                    <div className="text-xs text-slate-400 font-medium hidden lg:block">Clic en el color cambia la franja. En vacaciones elige con o sin cobertura. Horario abre entrada/salida.</div>
                    <button 
                        onClick={handleReplicateWeek}
                        className="flex items-center bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors shadow-sm"
                        title="Copia la primera semana visible a la siguiente. Los días con vacaciones programadas no se pisan."
                    >
                        <Copy size={14} className="mr-1.5"/> Copiar a Sem. Siguiente
                    </button>
                            <button 
                                onClick={handleSaveRoster}
                                disabled={!rosterHasUnsavedChanges || isSavingRoster}
                                className={`flex items-center px-4 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-sm ${
                                    rosterHasUnsavedChanges && !isSavingRoster
                                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                                        : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                                }`}
                                title={rosterHasUnsavedChanges ? 'Guardar todos los cambios de la planificación' : 'No hay cambios para guardar'}
                            >
                                {isSavingRoster ? (
                                    <>
                                        <RefreshCw size={14} className="mr-1.5 animate-spin"/> Guardando...
                                    </>
                                ) : (
                                    <>
                                        <Save size={14} className="mr-1.5"/> Guardar Planificación
                                    </>
                                )}
                            </button>
                        </>
                    ) : (
                        <div className="text-xs text-slate-500 font-medium italic">Modo consulta - Solo lectura</div>
                    )}
                </div>
             </div>
             
             {/* Roster Grid */}
             <div ref={rosterExportRef} className="bg-white">
                 <div className="px-4 py-3 border-b border-slate-100">
                     <h4 className="text-sm font-bold text-slate-800">{unit.name} — Programación de turnos</h4>
                     <p className="text-xs text-slate-500 mt-0.5">
                         {rosterDates[0]?.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' })}
                         {' a '}
                         {rosterDates[rosterDates.length - 1]?.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                         {` · ${rosterWeekCount} semana${rosterWeekCount > 1 ? 's' : ''}`}
                     </p>
                 </div>
             <div className="roster-scroll overflow-x-auto">
                 <table
                     className="divide-y divide-slate-200 table-fixed"
                     style={{ minWidth: 260 + rosterWeekCount * 8 * 76, width: 260 + rosterWeekCount * 8 * 76 }}
                 >
                     <colgroup>
                         <col style={{ width: 260 }} />
                         {rosterWeeks.map((weekDates, weekIdx) => (
                             <React.Fragment key={`cols-${weekIdx}`}>
                                 {weekDates.map((_, i) => (
                                     <col key={`col-${weekIdx}-${i}`} style={{ width: 76 }} />
                                 ))}
                                 <col key={`col-hrs-${weekIdx}`} style={{ width: 76 }} />
                             </React.Fragment>
                         ))}
                     </colgroup>
                     <thead className="bg-white">
                         {rosterWeekCount > 1 && (
                             <tr>
                                 <th className="roster-name-col sticky left-0 z-20 bg-white w-[260px] min-w-[260px] max-w-[260px] border-r border-slate-200" />
                                 {rosterWeeks.map((weekDates, weekIdx) => (
                                     <th
                                         key={`week-h-${weekIdx}`}
                                         colSpan={8}
                                         className={`px-2 py-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600 border-r-2 border-slate-300 ${weekIdx % 2 === 0 ? 'bg-slate-50' : 'bg-white'}`}
                                     >
                                         Semana {weekIdx + 1} · {weekDates[0].toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })} – {weekDates[6].toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}
                                     </th>
                                 ))}
                             </tr>
                         )}
                         <tr>
                             <th className="roster-name-col px-3 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider sticky left-0 bg-white z-20 w-[260px] min-w-[260px] max-w-[260px] border-r border-slate-200">Colaborador</th>
                             {rosterWeeks.map((weekDates, weekIdx) => (
                                 <React.Fragment key={`week-days-${weekIdx}`}>
                                     {weekDates.map((date, i) => {
                                         const dateStr = toLocalDateStr(date);
                                         const isSelectedDay = dateStr === rosterSelectedDate;
                                         return (
                                         <th key={`${weekIdx}-${i}`} className={`px-1.5 py-2 text-center text-xs font-bold uppercase tracking-wider min-w-[72px] ${isSelectedDay ? 'bg-blue-50 text-blue-700' : date.toDateString() === new Date().toDateString() ? 'bg-blue-50/50 text-blue-700' : 'text-slate-500'}`}>
                                             <button
                                                 type="button"
                                                 onClick={() => setRosterSelectedDate(dateStr)}
                                                 className="w-full flex flex-col items-center"
                                                 title="Ver cobertura por hora de este día"
                                             >
                                                 <span>{date.toLocaleDateString('es-PE', { weekday: 'short' })}</span>
                                                 <span className="text-xs opacity-70 font-semibold">{date.getDate()}</span>
                                             </button>
                                         </th>
                                         );
                                     })}
                                     <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider min-w-[64px] border-r-2 border-slate-300 bg-slate-50">Hrs</th>
                                 </React.Fragment>
                             ))}
                         </tr>
                     </thead>
                     <tbody className="bg-white divide-y divide-slate-100">
                         {rosterPersonnel.length === 0 && (
                             <tr>
                                 <td colSpan={1 + rosterWeekCount * 8} className="px-4 py-8 text-center text-sm text-slate-400 italic">
                                     No hay colaboradores activos para programar turnos.
                                 </td>
                             </tr>
                         )}
                         {rosterPersonnel.map((worker, index) => {
                             const shiftGroup = getRosterShiftGroup(worker);
                             const prevGroup = index > 0 ? getRosterShiftGroup(rosterPersonnel[index - 1]) : null;
                             const nextGroup = index < rosterPersonnel.length - 1 ? getRosterShiftGroup(rosterPersonnel[index + 1]) : null;
                             const showGroupHeader = rosterGroupByShift && (!prevGroup || !rosterShiftGroupsMatch(prevGroup, shiftGroup));
                             const showGroupSubtotal = rosterGroupByShift && (!nextGroup || !rosterShiftGroupsMatch(nextGroup, shiftGroup));
                             let groupWorkers: Resource[] = [];
                             if (showGroupHeader || showGroupSubtotal) {
                                 let start = index;
                                 while (start > 0 && rosterShiftGroupsMatch(getRosterShiftGroup(rosterPersonnel[start - 1]), shiftGroup)) {
                                     start -= 1;
                                 }
                                 let end = index;
                                 while (end < rosterPersonnel.length - 1 && rosterShiftGroupsMatch(getRosterShiftGroup(rosterPersonnel[end + 1]), shiftGroup)) {
                                     end += 1;
                                 }
                                 groupWorkers = rosterPersonnel.slice(start, end + 1);
                             }
                             const groupCount = groupWorkers.length;
                             return (
                             <React.Fragment key={worker.id}>
                                 {showGroupHeader && (
                                     <tr>
                                         <td className={`roster-name-col sticky left-0 z-10 px-3 py-1.5 border-r border-slate-200 w-[260px] min-w-[260px] max-w-[260px] ${rosterShiftGroupRowClass[shiftGroup.key]}`}>
                                             <p className="text-[10px] font-bold uppercase tracking-wider leading-tight">{shiftGroup.label}</p>
                                             <p className="text-[10px] font-semibold leading-tight mt-0.5">{workerCountLabel(groupCount)}</p>
                                         </td>
                                         <td colSpan={rosterWeekCount * 8} className={`py-1.5 ${rosterShiftGroupRowClass[shiftGroup.key]}`} />
                                     </tr>
                                 )}
                                 <tr className="hover:bg-slate-50/50 group">
                                     <td className="roster-name-col px-3 py-2 sticky left-0 bg-white group-hover:bg-slate-50 z-10 border-r border-slate-200 w-[260px] min-w-[260px] max-w-[260px] overflow-hidden align-middle whitespace-normal">
                                         <div className="flex items-start gap-2 min-w-0 max-w-full overflow-hidden">
                                            {worker.image ? (
                                                <SafeImage
                                                    src={worker.image}
                                                    alt={worker.name}
                                                    bucket="unit-images"
                                                    className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-200 cursor-pointer hover:opacity-90 hover:ring-2 hover:ring-blue-400 transition"
                                                    onClick={() => {
                                                        closeAllModalsExcept('image');
                                                        setImageModalUrl(worker.image!);
                                                        setShowImageModal(true);
                                                    }}
                                                    title="Click para ver foto en tamaño completo"
                                                    fallback={
                                                        <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                                                            {getWorkerInitial(worker.name)}
                                                        </div>
                                                    }
                                                />
                                            ) : (
                                                <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                                                    {getWorkerInitial(worker.name)}
                                                </div>
                                            )}
                                             <div className="min-w-0 flex-1 overflow-hidden">
                                                 <p className="roster-worker-name text-sm font-medium text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">{worker.name}</p>
                                                 <p className="text-[10px] text-slate-400 leading-tight break-words [overflow-wrap:anywhere]">{worker.assignedShift || 'N/A'}</p>
                                             </div>
                                         </div>
                                     </td>
                                     {rosterWeeks.map((weekDates, weekIdx) => {
                                         const weekHours = weekDates.reduce((acc, d) => {
                                             const dateStr = toLocalDateStr(d);
                                             const shift = worker.workSchedule?.find(s => s.date === dateStr);
                                             const window = resolveShiftWindow(shift, worker, unit.unitShifts);
                                             return acc + (window?.hours || shift?.hours || 0);
                                         }, 0);
                                         return (
                                             <React.Fragment key={`${worker.id}-w-${weekIdx}`}>
                                                 {weekDates.map((date, i) => {
                                                     const dateStr = toLocalDateStr(date);
                                                     const shift = worker.workSchedule?.find(s => s.date === dateStr);
                                                     const type = shift?.type || 'OFF';
                                                     const vacationCovered = isVacationWithCoverage(shift);
                                                     const window = resolveShiftWindow(shift, worker, unit.unitShifts);
                                                     const isSelectedDay = dateStr === rosterSelectedDate;
                                                     return (
                                                         <td key={`${worker.id}-${dateStr}`} className={`px-1 py-1.5 text-center ${isSelectedDay ? 'bg-blue-50/70' : ''}`}>
                                                             {canEditPersonnel ? (
                                                             <div className="flex flex-col items-stretch gap-0.5">
                                                             <button 
                                                                 onClick={() => handleRosterShiftChange(worker.id, dateStr, type)}
                                                                 className={`w-full py-1 rounded text-[11px] font-bold transition-all shadow-sm active:scale-95 leading-tight ${getShiftColor(type, shift)}`}
                                                                 title={type === 'Vacation'
                                                                   ? 'Elegir vacaciones con o sin cobertura'
                                                                   : 'Cambiar franja (Día / Tarde / Noche / OFF)'}
                                                             >
                                                                     <span className="block">{rosterShiftShortLabel(type)}</span>
                                                                     {type === 'Vacation' && (
                                                                         <span className="block text-[9px] font-semibold opacity-95">
                                                                             {vacationCovered ? 'Cob' : 'S/cob'}
                                                                         </span>
                                                                     )}
                                                                     {window && (
                                                                         <>
                                                                             <span className="block text-[9px] font-semibold opacity-95">{formatShiftTimeRange(window.startTime, window.endTime)}</span>
                                                                             <span className="block text-[9px] font-medium opacity-80">{window.hours}h</span>
                                                                         </>
                                                                     )}
                                                             </button>
                                                             {(isRosterWorkShift(type) || vacationCovered) && (
                                                                 <button
                                                                     type="button"
                                                                     onClick={() => openRosterTimeEditor(worker, dateStr, type)}
                                                                     className="text-[9px] font-bold text-slate-500 hover:text-blue-700"
                                                                 >
                                                                     horario
                                                                 </button>
                                                             )}
                                                             </div>
                                                             ) : (
                                                                 <div className={`w-full py-1 rounded text-[11px] font-bold leading-tight ${getShiftColor(type, shift)} opacity-75`}>
                                                                     <span className="block">{rosterShiftShortLabel(type)}</span>
                                                                     {type === 'Vacation' && (
                                                                         <span className="block text-[9px] font-semibold">
                                                                             {vacationCovered ? 'Cob' : 'S/cob'}
                                                                         </span>
                                                                     )}
                                                                     {window && (
                                                                         <>
                                                                             <span className="block text-[9px] font-semibold">{formatShiftTimeRange(window.startTime, window.endTime)}</span>
                                                                             <span className="block text-[9px]">{window.hours}h</span>
                                                                         </>
                                                                     )}
                                                                 </div>
                                                             )}
                                                         </td>
                                                     );
                                                 })}
                                                 <td className="px-2 py-2 text-center whitespace-nowrap border-r-2 border-slate-300 bg-slate-50/80">
                                                     <span className="text-sm font-bold text-slate-700">{weekHours}</span>
                                                     <span className="text-xs text-slate-400 ml-0.5">h</span>
                                                 </td>
                                             </React.Fragment>
                                         );
                                     })}
                                 </tr>
                                 {showGroupSubtotal && (
                                     <tr>
                                         <td className={`roster-name-col sticky left-0 z-10 px-3 py-2 border-t border-slate-200 border-r border-slate-200 w-[260px] min-w-[260px] max-w-[260px] ${rosterShiftGroupRowClass[shiftGroup.key]}`}>
                                             <p className="text-[10px] font-bold uppercase tracking-wider leading-tight">Subtotal {shiftGroup.label}</p>
                                             <p className="text-sm font-bold leading-tight mt-0.5">{workerCountLabel(groupCount)}</p>
                                         </td>
                                         {rosterWeeks.map((weekDates, weekIdx) => {
                                             const weekHours = groupWorkers.reduce((acc, groupWorker) => (
                                                 acc + weekDates.reduce((weekAcc, date) => {
                                                     const dateStr = toLocalDateStr(date);
                                                     const shift = groupWorker.workSchedule?.find((s) => s.date === dateStr);
                                                     const window = resolveShiftWindow(shift, groupWorker, unit.unitShifts);
                                                     return weekAcc + (window?.hours || 0);
                                                 }, 0)
                                             ), 0);
                                             return (
                                                 <React.Fragment key={`${shiftGroup.key}-sub-${weekIdx}`}>
                                                     {weekDates.map((date) => {
                                                         const dateStr = toLocalDateStr(date);
                                                         const totals = countRosterShiftsForDate(groupWorkers, dateStr);
                                                         return (
                                                             <td key={`${shiftGroup.key}-sub-${dateStr}`} className={`px-1.5 py-2 text-center border-t border-slate-200 ${rosterShiftGroupRowClass[shiftGroup.key]} ${dateStr === rosterSelectedDate ? 'ring-1 ring-inset ring-blue-300' : ''}`}>
                                                                 <div className="text-sm font-bold">{totals.programmed}</div>
                                                                 <div className="text-[9px] leading-tight mt-0.5 opacity-80">
                                                                     <span className="text-blue-600 font-semibold">{totals.day}D</span>
                                                                     {' '}
                                                                     <span className="text-amber-600 font-semibold">{totals.afternoon}T</span>
                                                                     {' '}
                                                                     <span className="text-indigo-600 font-semibold">{totals.night}N</span>
                                                                 </div>
                                                             </td>
                                                         );
                                                     })}
                                                     <td className={`px-2 py-2 text-center whitespace-nowrap border-t border-slate-200 border-r-2 border-slate-300 ${rosterShiftGroupRowClass[shiftGroup.key]}`}>
                                                         <span className="text-sm font-bold">{weekHours}</span>
                                                         <span className="text-xs opacity-70 ml-0.5">h</span>
                                                     </td>
                                                 </React.Fragment>
                                             );
                                         })}
                                     </tr>
                                 )}
                             </React.Fragment>
                             );
                         })}
                     </tbody>
                     <tfoot className="bg-slate-50 border-t-2 border-slate-300">
                         <tr>
                             <td className="roster-name-col px-3 py-2 sticky left-0 z-10 bg-slate-50 border-r border-slate-200 w-[260px] min-w-[260px] max-w-[260px] overflow-hidden">
                                 <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">Programados</p>
                                 <p className="text-[10px] text-slate-400">Dia / Tarde / Noche</p>
                             </td>
                             {rosterWeeks.map((weekDates, weekIdx) => {
                                 const summary = rosterWeekSummaries[weekIdx];
                                 return (
                                     <React.Fragment key={`tot-w-${weekIdx}`}>
                                         {weekDates.map((date) => {
                                             const dateStr = toLocalDateStr(date);
                                             const totals = rosterDayTotals.find((t) => t.dateStr === dateStr);
                                             return (
                                                 <td key={`tot-${dateStr}`} className={`px-1.5 py-2 text-center ${dateStr === rosterSelectedDate ? 'bg-blue-50' : ''}`}>
                                                     <div className="text-sm font-bold text-slate-800">{totals?.programmed ?? 0}</div>
                                                     <div className="text-[9px] text-slate-500 leading-tight mt-0.5">
                                                         <span className="text-blue-600 font-semibold">{totals?.day ?? 0}D</span>
                                                         {' '}
                                                         <span className="text-amber-600 font-semibold">{totals?.afternoon ?? 0}T</span>
                                                         {' '}
                                                         <span className="text-indigo-600 font-semibold">{totals?.night ?? 0}N</span>
                                                     </div>
                                                 </td>
                                             );
                                         })}
                                         <td className="px-2 py-2 text-center border-r-2 border-slate-300 bg-slate-100">
                                             <div className="text-sm font-bold text-slate-800">{summary?.programmedWorkers ?? 0}</div>
                                             <div className="text-[9px] text-slate-500 leading-tight">trab. / {summary?.programmedShifts ?? 0} turnos</div>
                                         </td>
                                     </React.Fragment>
                                 );
                             })}
                         </tr>
                     </tfoot>
                 </table>
             </div>
             <RosterHourCoverageGrid
                workers={rosterPersonnel}
                unitShiftHours={unit.unitShifts}
                dateStr={rosterSelectedDate}
                dateLabel={(() => {
                    const [y, m, d] = rosterSelectedDate.split('-').map(Number);
                    const selected = new Date(y, (m || 1) - 1, d || 1);
                    return selected.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
                })()}
                onPrevDay={() => shiftCoverageDay(-1)}
                onNextDay={() => shiftCoverageDay(1)}
             />
             </div>
          </div>
          {rosterShiftPicker && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setRosterShiftPicker(null)}>
                <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
                    <h4 className="text-sm font-bold text-slate-800">Vacaciones</h4>
                    <p className="text-xs text-slate-500 mt-1">{rosterShiftPicker.workerName} · {rosterShiftPicker.date}</p>
                    <p className="text-[11px] text-slate-500 mt-2">Indique si hay operador de reemplazo para este día.</p>
                    <div className="grid grid-cols-1 gap-2 mt-4">
                        <button
                            type="button"
                            onClick={() => applyRosterVacationCoverage(true)}
                            className={`text-left rounded-xl border px-3 py-3 hover:border-orange-400 hover:bg-orange-50 ${
                              rosterShiftPicker.currentHasCoverage === true ? 'border-orange-500 bg-orange-50' : 'border-slate-200'
                            }`}
                        >
                            <p className="text-sm font-bold text-orange-700">Con cobertura</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">Hay reemplazo asignado. Las horas se muestran cubiertas como si el puesto estuviera operando.</p>
                        </button>
                        <button
                            type="button"
                            onClick={() => applyRosterVacationCoverage(false)}
                            className={`text-left rounded-xl border px-3 py-3 hover:border-slate-400 hover:bg-slate-50 ${
                              rosterShiftPicker.currentHasCoverage === false ? 'border-slate-500 bg-slate-50' : 'border-slate-200'
                            }`}
                        >
                            <p className="text-sm font-bold text-slate-700">Sin cobertura</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">No se envía reemplazo. Las horas del día quedan vacías.</p>
                        </button>
                    </div>
                    <div className="flex justify-end mt-4">
                        <button type="button" onClick={() => setRosterShiftPicker(null)} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
                    </div>
                </div>
            </div>
          )}
          {rosterTimeEditor && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setRosterTimeEditor(null)}>
                <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
                    <h4 className="text-sm font-bold text-slate-800">
                      {rosterTimeEditor.type === 'Vacation'
                        ? 'Horario del reemplazo'
                        : `Horario del turno ${rosterTimeEditor.type === 'Day' ? 'Día' : rosterTimeEditor.type === 'Afternoon' ? 'Tarde' : 'Noche'}`}
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">{rosterTimeEditor.workerName} · {rosterTimeEditor.date}</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {rosterTimeEditor.type === 'Vacation'
                        ? 'Vacaciones con cobertura: estas horas se muestran como cubiertas por el operador de reemplazo.'
                        : 'El color sigue siendo la franja. Aquí solo se define entrada y salida.'}
                    </p>
                    <div className="grid grid-cols-2 gap-3 mt-4">
                        <label className="text-xs font-bold text-slate-600">
                            Entrada
                            <input
                                type="time"
                                value={rosterTimeEditor.startTime}
                                onChange={(e) => setRosterTimeEditor({ ...rosterTimeEditor, startTime: e.target.value })}
                                className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                            />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                            Salida
                            <input
                                type="time"
                                value={rosterTimeEditor.endTime}
                                onChange={(e) => setRosterTimeEditor({ ...rosterTimeEditor, endTime: e.target.value })}
                                className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                            />
                        </label>
                    </div>
                    <div className="flex items-center gap-2 mt-3">
                        <button type="button" onClick={() => applyRosterTimePreset(8)} className="px-2.5 py-1 rounded-lg text-xs font-bold border border-slate-300 hover:bg-slate-50">8h</button>
                        <button type="button" onClick={() => applyRosterTimePreset(12)} className="px-2.5 py-1 rounded-lg text-xs font-bold border border-slate-300 hover:bg-slate-50">12h</button>
                        <span className="text-xs text-slate-500 ml-auto">
                            Duración {durationHours(rosterTimeEditor.startTime, rosterTimeEditor.endTime) || 0}h
                        </span>
                    </div>
                    <div className="flex justify-end gap-2 mt-5">
                        <button type="button" onClick={() => setRosterTimeEditor(null)} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
                        <button type="button" onClick={handleSaveRosterTimes} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700">Aplicar</button>
                    </div>
                </div>
            </div>
          )}
          </>
      )}

    </div>
  );

  const renderLogistics = () => (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
       <UnitWarehouseOrders
         unitId={unit.id}
         unitName={unit.name}
         requestedBy={currentUser?.name || 'Operaciones'}
         requestedByUserId={currentUser?.id || ''}
         canRequest={canEditLogistics}
         workers={(unit.resources || [])
           .filter((resource) => resource.type === ResourceType.PERSONNEL && !resource.archived && resource.personnelStatus !== 'cesado' && resource.personnelStatus !== 'archivado')
           .map((resource) => ({ id: resource.id, name: resource.name, dni: resource.dni }))}
       />
       <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">Logística y Equipamiento</h3>
          <p className="text-slate-500 text-sm">Control de inventario, maquinaria y materiales.</p>
        </div>
        {canEditLogistics && (
          <div className="flex gap-2">
             <button onClick={() => openAddResourceModal(ResourceType.EQUIPMENT)} className="bg-white border border-slate-300 text-slate-700 px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors flex items-center">
                <Truck size={16} className="mr-2"/> + Maquinaria
             </button>
             <button onClick={() => openAddResourceModal(ResourceType.MATERIAL)} className="bg-blue-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center shadow-sm">
                <Package size={16} className="mr-2"/> + Material
             </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
         {/* Equipment Section */}
         <div className="space-y-4">
             <h4 className="font-bold text-slate-700 flex items-center text-sm uppercase tracking-wide"><Truck size={16} className="mr-2"/> Equipos y Maquinaria</h4>
             <div className="space-y-3">
                 {equipment.map(eq => (
                     <div key={eq.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden group">
                         <div className="p-4 flex gap-4">
                             <div className="w-20 h-20 rounded-lg bg-slate-100 shrink-0 overflow-hidden">
                                 {eq.image ? (
                                   <SafeImage 
                                     src={eq.image} 
                                     alt={eq.name} 
                                     className="w-full h-full object-cover"
                                     bucket="unit-images"
                                     fallback={<div className="w-full h-full flex items-center justify-center text-slate-400"><Truck size={24}/></div>}
                                   />
                                 ) : (
                                   <div className="w-full h-full flex items-center justify-center text-slate-400"><Truck size={24}/></div>
                                 )}
                             </div>
                             <div className="flex-1 min-w-0">
                                 <div className="flex justify-between items-start">
                                     <div>
                                         <h5 className="font-bold text-slate-800 text-sm truncate">{eq.name}</h5>
                                         <div className="flex items-center gap-2 mt-1">
                                             <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${STATUS_COLORS[eq.status as string] || 'bg-slate-100 text-slate-600'}`}>{eq.status}</span>
                                             {eq.nextMaintenance && <span className="text-[10px] bg-orange-50 text-orange-600 px-2 py-0.5 rounded-full flex items-center"><Wrench size={10} className="mr-1"/> Mant: {eq.nextMaintenance}</span>}
                                         </div>
                                     </div>
                                     <div className="flex gap-1">
                                         {eq.externalId && (
                                             <button 
                                                onClick={() => handleSyncInventory(eq)} 
                                                disabled={isSyncing === eq.id}
                                                className={`p-1.5 rounded hover:bg-slate-100 ${isSyncing === eq.id ? 'animate-spin text-blue-600' : 'text-slate-400 hover:text-blue-600'}`} 
                                                title="Sincronizar Stock"
                                             >
                                                 <RefreshCw size={14}/>
                                             </button>
                                         )}
                                         <button onClick={() => toggleEquipmentExpand(eq.id)} className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-blue-600">
                                            {expandedEquipment === eq.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                         </button>
                                         {canEditLogistics && (
                                            <button onClick={() => setEditingResource(eq)} className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-blue-600"><Edit2 size={14}/></button>
                                         )}
                                     </div>
                                 </div>
                                 <p className="text-xs text-slate-500 mt-2 line-clamp-1">Ubicación: {eq.assignedZones?.join(', ') || 'Sin asignar'}</p>
                             </div>
                         </div>
                         
                         {/* Maintenance History Expanded */}
                         {expandedEquipment === eq.id && (
                             <div className="bg-slate-50 border-t border-slate-100 p-4">
                                 <div className="flex justify-between items-center mb-3">
                                     <h6 className="text-xs font-bold text-slate-500 uppercase">Historial de Mantenimiento</h6>
                                     {canEditLogistics && (
                                         <button 
                                            onClick={() => { setMaintenanceResource(eq); /* Should trigger modal logic */ }} 
                                            className="text-xs bg-white border border-slate-300 px-2 py-1 rounded hover:bg-slate-100 text-slate-600 flex items-center"
                                         >
                                             <Plus size={12} className="mr-1"/> Registrar
                                         </button>
                                     )}
                                 </div>
                                 <div className="space-y-3">
                                     {(eq.maintenanceHistory || []).length > 0 ? eq.maintenanceHistory?.map(m => (
                                         <div key={m.id} className="text-sm bg-white p-2 rounded border border-slate-200">
                                             <div className="flex justify-between">
                                                 <span className="font-bold text-slate-700">{m.type}</span>
                                                 <span className="text-xs text-slate-400">{m.date}</span>
                                             </div>
                                             <p className="text-xs text-slate-600 mt-1">{m.description}</p>
                                             <p className="text-[10px] text-slate-400 mt-1">Téc: {m.technician} • Estado: {m.status}</p>
                                         </div>
                                     )) : <p className="text-xs text-slate-400 italic text-center py-2">Sin registros.</p>}
                                 </div>
                             </div>
                         )}
                     </div>
                 ))}
                 {equipment.length === 0 && <p className="text-sm text-slate-400 italic">No hay equipos registrados.</p>}
             </div>
         </div>

         {/* Materials Section */}
         <div className="space-y-4">
             <h4 className="font-bold text-slate-700 flex items-center text-sm uppercase tracking-wide"><Package size={16} className="mr-2"/> Insumos y Materiales</h4>
             <div className="grid grid-cols-1 gap-3">
                 {materials.map(mat => (
                     <div key={mat.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex gap-4 items-center group">
                         <div className="w-12 h-12 rounded bg-purple-50 flex items-center justify-center text-purple-600 shrink-0 border border-purple-100">
                             {mat.image ? (
                               <SafeImage 
                                 src={mat.image} 
                                 alt={mat.name} 
                                 className="w-full h-full object-cover rounded"
                                 bucket="unit-images"
                                 fallback={<Package size={20}/>}
                               />
                             ) : (
                               <Package size={20}/>
                             )}
                         </div>
                         <div className="flex-1 min-w-0">
                             <div className="flex justify-between items-start">
                                 <div>
                                     <h5 className="font-bold text-slate-800 text-sm truncate">{mat.name}</h5>
                                     <p className="text-xs text-slate-500">Stock: <span className="font-bold text-slate-700">{mat.quantity} {mat.unitOfMeasure}</span></p>
                                 </div>
                                 <div className="flex gap-1">
                                      {mat.externalId && (
                                         <button 
                                            onClick={() => handleSyncInventory(mat)} 
                                            disabled={isSyncing === mat.id}
                                            className={`p-1 rounded hover:bg-slate-100 ${isSyncing === mat.id ? 'animate-spin text-blue-600' : 'text-slate-400 hover:text-blue-600'}`}
                                         >
                                             <RefreshCw size={14}/>
                                         </button>
                                      )}
                                      {canEditLogistics && (
                                         <button onClick={() => setEditingResource(mat)} className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-blue-600"><Edit2 size={14}/></button>
                                      )}
                                 </div>
                             </div>
                             <div className="flex items-center gap-2 mt-1.5">
                                 <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${STATUS_COLORS[mat.status as string] || 'bg-slate-100 text-slate-600'}`}>{mat.status}</span>
                                 <span className="text-[10px] text-slate-400">Restock: {mat.lastRestock || '-'}</span>
                             </div>
                         </div>
                     </div>
                 ))}
                 {materials.length === 0 && <p className="text-sm text-slate-400 italic">No hay materiales registrados.</p>}
             </div>
         </div>
      </div>
    </div>
  );

  const renderVariableCompensations = () => {
    const totalMonth = variableCompensations.reduce((sum, item) => sum + item.amount, 0);
    const totalsByWorker = allUnitPersonnel.map(worker => {
      const workerTotal = variableCompensations
        .filter(item => item.resourceId === worker.id)
        .reduce((sum, item) => sum + item.amount, 0);
      return { worker, total: workerTotal };
    }).filter(item => item.total > 0).sort((a, b) => b.total - a.total);

    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 flex items-center">
              <DollarSign className="mr-2 text-green-600" size={24} />
              Comisiones y Remuneraciones Variables
            </h2>
            <p className="text-sm text-slate-500">Registre y consulte pagos variables por trabajador y mes.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canEditPersonnel && (
              <>
                <button
                  onClick={async () => {
                    const { excelService } = await import('../services/excelService');
                    await excelService.generateVariableCompensationsTemplate();
                  }}
                  className="px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 flex items-center text-sm"
                >
                  <FileSpreadsheet size={16} className="mr-2" /> Plantilla
                </button>
                <label className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center text-sm cursor-pointer">
                  <Upload size={16} className="mr-2" /> Importar Excel
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      handleImportVariableCompensations(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>
              </>
            )}
            <button
              onClick={handleExportVariableCompensations}
              disabled={variableCompensations.length === 0}
              className="px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-slate-300 flex items-center text-sm"
            >
              <Download size={16} className="mr-2" /> Exportar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <label className="block text-sm font-semibold text-slate-700 mb-2">Mes de consulta</label>
            <input
              type="month"
              className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-green-500"
              value={compensationMonth}
              onChange={(e) => setCompensationMonth(e.target.value)}
            />
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <p className="text-sm text-slate-500">Total pagado en el mes</p>
            <p className="text-3xl font-bold text-green-700 mt-2">{formatMoney(totalMonth)}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <p className="text-sm text-slate-500">Trabajadores con variable</p>
            <p className="text-3xl font-bold text-slate-800 mt-2">{totalsByWorker.length}</p>
          </div>
        </div>

        {canEditPersonnel ? (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-bold text-slate-800 mb-4 flex items-center">
              <Plus size={18} className="mr-2 text-green-600" />
              Registro manual
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
              <select
                className="lg:col-span-2 border border-slate-300 rounded-lg p-2 outline-none"
                value={compensationForm.resourceId}
                onChange={(e) => setCompensationForm({ ...compensationForm, resourceId: e.target.value })}
              >
                <option value="">Seleccionar trabajador...</option>
                {allUnitPersonnel.map(worker => (
                  <option key={worker.id} value={worker.id}>
                    {worker.name}{worker.dni ? ` - ${worker.dni}` : ''}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                step="0.01"
                className="border border-slate-300 rounded-lg p-2 outline-none"
                placeholder="Monto"
                value={compensationForm.amount}
                onChange={(e) => setCompensationForm({ ...compensationForm, amount: e.target.value })}
              />
              <input
                type="text"
                className="border border-slate-300 rounded-lg p-2 outline-none"
                placeholder="Concepto"
                value={compensationForm.concept}
                onChange={(e) => setCompensationForm({ ...compensationForm, concept: e.target.value })}
              />
              <DateInput
                className="border border-slate-300 rounded-lg p-2 outline-none"
                value={compensationForm.paymentDate}
                onChange={(paymentDate) => setCompensationForm({ ...compensationForm, paymentDate })}
              />
              <button
                onClick={handleSaveVariableCompensation}
                disabled={isSavingCompensation}
                className="bg-green-600 text-white rounded-lg px-4 py-2 hover:bg-green-700 disabled:bg-slate-300 flex items-center justify-center"
              >
                <Save size={16} className="mr-2" /> Guardar
              </button>
            </div>
            <input
              type="text"
              className="mt-3 w-full border border-slate-300 rounded-lg p-2 outline-none"
              placeholder="Notas u observaciones (opcional)"
              value={compensationForm.notes}
              onChange={(e) => setCompensationForm({ ...compensationForm, notes: e.target.value })}
            />
          </div>
        ) : (
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 text-sm text-slate-600">
            Solo lectura: no tiene permisos de edición en Personal para registrar o importar pagos variables.
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-bold text-slate-800">Detalle de pagos variables</h3>
              {isLoadingCompensations && <span className="text-xs text-slate-500">Cargando...</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">Trabajador</th>
                    <th className="text-left px-4 py-3">Concepto</th>
                    <th className="text-right px-4 py-3">Monto</th>
                    <th className="text-left px-4 py-3">Fecha pago</th>
                    <th className="text-left px-4 py-3">Origen</th>
                    {canEditPersonnel && <th className="px-4 py-3"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {variableCompensations.map(item => {
                    const worker = getWorkerById(item.resourceId);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-800">{worker?.name || 'Trabajador no encontrado'}</p>
                          <p className="text-xs text-slate-500">{worker?.dni || worker?.puesto || ''}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-700">{item.concept}</p>
                          {item.notes && <p className="text-xs text-slate-400">{item.notes}</p>}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-green-700">{formatMoney(item.amount)}</td>
                        <td className="px-4 py-3 text-slate-600">{item.paymentDate || '-'}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${item.source === 'import' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>
                            {item.source === 'import' ? 'Importado' : 'Manual'}
                          </span>
                        </td>
                        {canEditPersonnel && (
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => handleDeleteVariableCompensation(item.id)}
                              className="text-slate-400 hover:text-red-600 p-1"
                              title="Eliminar"
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {variableCompensations.length === 0 && (
                    <tr>
                      <td colSpan={canEditPersonnel ? 6 : 5} className="px-4 py-10 text-center text-slate-400">
                        No hay comisiones o remuneraciones variables registradas para este mes.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 h-fit">
            <h3 className="font-bold text-slate-800 mb-4">Resumen por trabajador</h3>
            <div className="space-y-3">
              {totalsByWorker.map(({ worker, total }) => (
                <div key={worker.id} className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-700">{worker.name}</p>
                    <p className="text-xs text-slate-400">{worker.puesto || worker.dni || 'Sin puesto'}</p>
                  </div>
                  <span className="font-bold text-green-700">{formatMoney(total)}</span>
                </div>
              ))}
              {totalsByWorker.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">Sin pagos variables en el mes.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderDocuments = () => (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex justify-between items-center">
          <div>
            <h3 className="text-lg font-semibold text-slate-800 flex items-center">
              <FileText className="w-5 h-5 mr-2 text-slate-500" /> Documentos del Servicio
            </h3>
            <p className="text-slate-500 text-sm mt-1">Documentos relacionados al servicio disponibles para descarga</p>
          </div>
          {canEditGeneral && (
            <button
              onClick={() => {
                closeAllModalsExcept('documents');
                setShowDocumentsModal(true);
              }}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center shadow-sm"
            >
              <Upload size={18} className="mr-2" /> Gestionar Documentos
            </button>
          )}
        </div>
        <div className="p-6">
          {unit.documents && unit.documents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {unit.documents.map((doc) => (
                <div key={doc.id} className="border border-slate-200 rounded-lg p-4 hover:shadow-md transition-shadow bg-white">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-12 h-12 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                        <FileText size={24} className="text-blue-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-semibold text-slate-800 truncate">{doc.name}</h4>
                        {doc.description && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-2">{doc.description}</p>
                        )}
                      </div>
                    </div>
                    {canEditGeneral && (
                      <button
                        onClick={() => handleDeleteDocument(doc.id)}
                        className="text-red-500 hover:text-red-700 p-1 flex-shrink-0"
                        title="Eliminar documento"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
                    <span>{formatFileSize(doc.fileSize)}</span>
                    <span>{new Date(doc.uploadedAt).toLocaleDateString('es-PE')}</span>
                  </div>
                  <button
                    onClick={() => handleDownloadDocument(doc)}
                    className="w-full bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center transition-colors"
                  >
                    <Download size={16} className="mr-2" /> Descargar
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-slate-400">
              <FileText size={48} className="mx-auto mb-4 opacity-20" />
              <p>No hay documentos disponibles</p>
              {canEditGeneral && (
                <p className="text-sm mt-2">Haga clic en "Gestionar Documentos" para agregar documentos</p>
              )}
            </div>
          )}
         </div>
      </div>
    </div>
  );

  const renderManagement = () => (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
       <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">{managementSectionLabels.title}</h3>
          <p className="text-slate-500 text-sm">{managementSectionLabels.subtitle}</p>
        </div>
        {canEditLogs && (
              <button onClick={() => {
                closeAllModalsExcept('event');
                setShowEventModal(true);
              }} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center shadow-sm">
             <Plus size={18} className="mr-2" /> Registrar Evento
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="divide-y divide-slate-100">
              {[...unit.logs].sort((a,b) => {
                // Parsear fechas manualmente para evitar problemas de timezone
                const parseDate = (dateStr: string) => {
                  const [year, month, day] = dateStr.split('-').map(Number);
                  return new Date(year, month - 1, day).getTime();
                };
                return parseDate(b.date) - parseDate(a.date);
              }).map(log => {
                // Parsear fecha manualmente para evitar problemas de timezone
                const parseDate = (dateStr: string) => {
                  const [year, month, day] = dateStr.split('-').map(Number);
                  return new Date(year, month - 1, day);
                };
                const logDate = parseDate(log.date);
                return (
                  <div key={log.id} className="p-6 hover:bg-slate-50 transition-colors">
                      <div className="flex flex-col md:flex-row gap-4">
                          <div className="flex-shrink-0 flex flex-col items-center">
                              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 font-bold text-xs mb-2">
                                  {logDate.getDate()}
                                  <span className="block text-[8px] uppercase">{logDate.toLocaleString('default', { month: 'short' })}</span>
                              </div>
                              <div className={`h-full w-0.5 bg-slate-200 my-2`}></div>
                          </div>
                          <div className="flex-1">
                              <div className="flex justify-between items-start mb-2">
                                  <div>
                                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium mb-2
                                          ${log.type === 'Incidencia' ? 'bg-red-100 text-red-800' : 
                                            log.type === 'Supervision' ? 'bg-blue-100 text-blue-800' : 
                                            log.type === 'Capacitacion' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                                          {log.type}
                                      </span>
                                      <h4 className="text-base font-bold text-slate-800">{log.description}</h4>
                                  </div>
                                  <div className="flex items-center gap-1">
                                      {canEditLogs && (
                                          <button onClick={() => setEditingLog(log)} className="text-slate-400 hover:text-blue-600 p-2 hover:bg-slate-100 rounded-lg transition-colors" title="Editar evento">
                                              <Edit2 size={16}/>
                                          </button>
                                      )}
                                      {/* Botón de eliminación: visible para equipo operativo */}
                                      {(userRole === 'OPERATIONS' || userRole === 'ADMIN' || userRole === 'SUPER_ADMIN') && (
                                          <button 
                                              onClick={() => handleDeleteLog(log.id)} 
                                              className="text-slate-400 hover:text-red-600 p-2 hover:bg-red-50 rounded-lg transition-colors" 
                                              title="Eliminar evento"
                                          >
                                              <Trash2 size={16}/>
                                          </button>
                                      )}
                                  </div>
                              </div>
                              
                              <div className="flex flex-wrap gap-4 text-sm text-slate-500 mb-3">
                                  <span className="flex items-center"><UserCheck size={14} className="mr-1.5"/> Autor: {log.author}</span>
                                  {log.responsibleIds && log.responsibleIds.length > 0 && (
                                      <span className="flex items-center"><Users size={14} className="mr-1.5"/> {log.responsibleIds.length} Involucrado{log.responsibleIds.length > 1 ? 's' : ''}</span>
                                  )}
                              </div>
                              
                              {/* Responsible avatars and names if any */}
                              {log.responsibleIds && log.responsibleIds.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-2 mb-3">
                                      {log.responsibleIds.map(rid => {
                                          const name = getPersonName(rid);
                                          return (
                                              <div key={rid} className="flex items-center gap-2 bg-slate-50 rounded-lg px-2 py-1 border border-slate-200">
                                                  <div className="w-7 h-7 rounded-full bg-slate-200 border-2 border-white flex items-center justify-center text-[10px] font-bold text-slate-600 shrink-0">
                                                  {name.charAt(0)}
                                                  </div>
                                                  <span className="text-sm text-slate-700 font-medium">{name}</span>
                                              </div>
                                          );
                                      })}
                                  </div>
                              )}

                              {/* Images */}
                              {log.images && log.images.length > 0 && (
                                  <div className="flex gap-2 overflow-x-auto pb-2">
                                      {log.images.map((img, i) => (
                                          <div key={i} className="h-20 w-20 shrink-0 rounded-lg overflow-hidden border border-slate-200">
                                              <SafeImage 
                                                src={img} 
                                                alt="Evidence" 
                                                className="w-full h-full object-cover cursor-pointer hover:scale-110 transition-transform" 
                                                bucket="unit-images"
                                                onClick={() => {
                                                  setImageModalUrl(img);
                                                  setShowImageModal(true);
                                                }}
                                              />
                                          </div>
                                      ))}
                                  </div>
                              )}
                          </div>
                      </div>
                  </div>
                );
              })}
              {unit.logs.length === 0 && (
                  <div className="p-12 text-center text-slate-400">
                      <ClipboardList size={48} className="mx-auto mb-4 opacity-20"/>
                      <p>No hay registros en la bitácora aún.</p>
                  </div>
              )}
          </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col w-full relative min-h-screen">
      <div className="sticky top-0 z-40 bg-slate-50 border-b border-slate-200 mb-6 shadow-sm px-6 md:px-8 py-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center space-x-4">
            <button onClick={onBack} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-600"><ArrowLeft size={20} /></button>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{unit.name}</h1>
              <div className="flex items-center space-x-2 text-sm text-slate-500">
                <span className={`w-2 h-2 rounded-full ${
                  unit.status === UnitStatus.ACTIVE
                    ? 'bg-green-500'
                    : unit.status === UnitStatus.DEACTIVATED
                      ? 'bg-slate-500'
                      : 'bg-red-500'
                }`}></span><span>{unit.status}</span><span>•</span><span>{unit.clientName}</span>
                <span>•</span>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${unitClass === 'BPO' ? 'bg-violet-100 text-violet-700' : 'bg-slate-200 text-slate-600'}`}>
                  {UNIT_CLASS_LABELS[unitClass]}
                </span>
              </div>
            </div>
          </div>
        </div>
        {!isUnitOperational(unit) && (
          <div className="mb-3 rounded-lg border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700 flex items-start gap-2">
            <AlertCircle size={18} className="shrink-0 mt-0.5 text-slate-500" />
            <div>
              <p className="font-semibold text-slate-800">Unidad desactivada</p>
              <p className="text-slate-600">
                No forma parte de los conteos ni procesos operativos del sistema (dashboard, headcount, personal, equipos, vacaciones, etc.). Edita el estado para reactivarla.
              </p>
            </div>
          </div>
        )}
        <div className="flex flex-nowrap gap-1 bg-slate-100 p-1 rounded-lg w-full md:w-fit overflow-x-auto">
          {checkPermission(userRole, 'UNIT_OVERVIEW', 'view') && isTabVisibleForUnitClass('overview', unit.unitClass) && (
              <button onClick={() => setActiveTab('overview')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'overview' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('overview', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'PERSONNEL', 'view') && isTabVisibleForUnitClass('personnel', unit.unitClass) && (
              <button onClick={() => setActiveTab('personnel')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'personnel' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('personnel', unit.unitClass)}</button>
          )}
          {canViewPersonnel && isTabVisibleForUnitClass('attendance', unit.unitClass) && (
              <button onClick={() => setActiveTab('attendance')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'attendance' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('attendance', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'VACATIONS', 'view') && isTabVisibleForUnitClass('vacations', unit.unitClass) && (
              <button onClick={() => setActiveTab('vacations')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 flex items-center gap-1.5 ${activeTab === 'vacations' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                <Palmtree size={14} className="text-emerald-600" /> {getTabLabelForUnitClass('vacations', unit.unitClass)}
              </button>
          )}
          {checkPermission(userRole, 'PERSONNEL', 'view') && isTabVisibleForUnitClass('compensation', unit.unitClass) && (
              <button onClick={() => setActiveTab('compensation')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'compensation' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('compensation', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'UNIT_OVERVIEW', 'view') && isTabVisibleForUnitClass('contacts', unit.unitClass) && (
              <button onClick={() => setActiveTab('contacts')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'contacts' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('contacts', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'UNIT_OVERVIEW', 'view') && isTabVisibleForUnitClass('banks', unit.unitClass) && (
              <button onClick={() => setActiveTab('banks')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'banks' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('banks', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'LOGISTICS', 'view') && isTabVisibleForUnitClass('logistics', unit.unitClass) && (
              <button onClick={() => setActiveTab('logistics')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'logistics' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('logistics', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'LOGS', 'view') && isTabVisibleForUnitClass('management', unit.unitClass) && (
              <button onClick={() => setActiveTab('management')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'management' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('management', unit.unitClass)}</button>
          )}
          {canViewWorkPlan && isTabVisibleForUnitClass('workplan', unit.unitClass) && (
              <button onClick={() => setActiveTab('workplan')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 flex items-center gap-1.5 ${activeTab === 'workplan' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                <CalendarClock size={14} className="text-blue-700" /> {getTabLabelForUnitClass('workplan', unit.unitClass)}
              </button>
          )}
          {checkPermission(userRole, 'BLUEPRINT', 'view') && isTabVisibleForUnitClass('blueprint', unit.unitClass) && (
              <button onClick={() => setActiveTab('blueprint')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'blueprint' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('blueprint', unit.unitClass)}</button>
          )}
          {checkPermission(userRole, 'CLIENT_REQUESTS', 'view') && isTabVisibleForUnitClass('requests', unit.unitClass) && (
              <button onClick={() => setActiveTab('requests')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'requests' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('requests', unit.unitClass)}</button>
          )}
          {canViewPersonnel && isTabVisibleForUnitClass('documents', unit.unitClass) && (
              <button onClick={() => setActiveTab('documents')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 ${activeTab === 'documents' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{getTabLabelForUnitClass('documents', unit.unitClass)}</button>
          )}
          {canViewUnitBook && isTabVisibleForUnitClass('unitbook', unit.unitClass) && (
              <button onClick={() => setActiveTab('unitbook')} className={`px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap capitalize shrink-0 flex items-center gap-1.5 ${activeTab === 'unitbook' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                <BookOpen size={14} className="text-indigo-600" /> {getTabLabelForUnitClass('unitbook', unit.unitClass)}
              </button>
          )}
          {isNightSupervisionVisibleForUnitClass(unit.unitClass) && (
          <button 
            onClick={openNightSupervisionModal}
            className="px-4 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap text-blue-600 hover:text-blue-800 hover:bg-blue-50 flex items-center gap-2 shrink-0"
            title="Ver reportes de supervisión nocturna"
          >
            <Moon className="w-4 h-4" />
            Supervisión Nocturna
          </button>
          )}
        </div>
      </div>

      <div className="px-6 md:px-8 pb-10">
        {activeTab === 'overview' && renderOverview()}
        {activeTab === 'personnel' && renderPersonnel()}
        {activeTab === 'compensation' && renderVariableCompensations()}
        {activeTab === 'contacts' && (
          <BpoContactsTab unitId={unit.id} canEdit={canEditGeneral} />
        )}
        {activeTab === 'banks' && (
          <BpoBanksTab unitId={unit.id} canEdit={canEditGeneral} />
        )}
        {activeTab === 'logistics' && renderLogistics()}
        {activeTab === 'management' && renderManagement()}
        {activeTab === 'blueprint' && renderBlueprint()}
        {activeTab === 'requests' && renderClientRequests()}
        {activeTab === 'documents' && renderDocuments()}
        {activeTab === 'unitbook' && canViewUnitBook && (
          <UnitBookTab
            unit={unit}
            canEdit={canEditUnitBook}
            currentUserId={currentUser?.id}
            downloadOnly={userRole === 'CLIENT'}
          />
        )}
        {activeTab === 'workplan' && canViewWorkPlan && (
          <UnitWorkPlanTab unit={unit} canEdit={canEditWorkPlan} currentUserId={currentUser?.id} currentUserName={currentUser?.name} />
        )}
        {activeTab === 'attendance' && (
          <AttendanceReportsTab
            unit={unit}
            canUpload={canEditPersonnel}
            canDelete={canDeleteAttendanceIncidents(currentUser)}
          />
        )}
        {activeTab === 'vacations' && currentUser && (
          <Vacations
            units={[unit]}
            currentUser={currentUser}
            fixedUnitId={unit.id}
            embedded
          />
        )}
      </div>
      
      {/* --- MODALS SECTION --- */}
      
      {/* 1. Client Request Modal (Updated with Photos) */}
      {showRequestModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
              <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
                  {/* Header fijo para móvil */}
                  <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                      <h3 className="font-bold text-base md:text-lg flex items-center"><MessageSquarePlus className="mr-2" size={18} /><span className="hidden sm:inline">Nuevo Requerimiento</span><span className="sm:hidden">Nuevo</span></h3>
                      <button onClick={() => setShowRequestModal(false)} className="text-white/80 hover:text-white shrink-0"><X size={20} /></button>
                  </div>
                  <div className="p-6 space-y-4 md:pt-0 overflow-y-auto flex-1">
                      <p className="text-sm text-slate-600">Por favor, detalle su observación o solicitud para que nuestro equipo pueda atenderla.</p>
                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Título <span className="text-red-500">*</span></label>
                          <input 
                            type="text"
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Ej: Solicitud de memorándum - Inasistencia"
                            value={newRequestForm.title}
                            onChange={(e) => setNewRequestForm({...newRequestForm, title: e.target.value})}
                          />
                      </div>
                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Categoría</label>
                          <select 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                            value={newRequestForm.category}
                            onChange={(e) => setNewRequestForm({...newRequestForm, category: e.target.value, relatedResourceId: ''})}
                          >
                              <option value="GENERAL">General / Adicional</option>
                              <option value="PERSONNEL">Personal</option>
                              <option value="LOGISTICS">Logística (Equipos/Insumos)</option>
                          </select>
                      </div>

                      {newRequestForm.category === 'PERSONNEL' && (
                          <div>
                              <label className="block text-sm font-medium text-slate-700 mb-1">Trabajador Relacionado (Opcional)</label>
                              <select 
                                className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                value={newRequestForm.relatedResourceId}
                                onChange={(e) => setNewRequestForm({...newRequestForm, relatedResourceId: e.target.value})}
                              >
                                  <option value="">-- Seleccionar Trabajador --</option>
                                  {unit.resources.filter(r => r.type === ResourceType.PERSONNEL).map(p => (
                                      <option key={p.id} value={p.id}>{p.name}</option>
                                  ))}
                              </select>
                          </div>
                      )}

                      {newRequestForm.category === 'LOGISTICS' && (
                          <div>
                              <label className="block text-sm font-medium text-slate-700 mb-1">Recurso Relacionado (Opcional)</label>
                              <select 
                                className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                value={newRequestForm.relatedResourceId}
                                onChange={(e) => setNewRequestForm({...newRequestForm, relatedResourceId: e.target.value})}
                              >
                                  <option value="">-- Seleccionar Equipo/Insumo --</option>
                                  {unit.resources.filter(r => r.type !== ResourceType.PERSONNEL).map(r => (
                                      <option key={r.id} value={r.id}>{r.name}</option>
                                  ))}
                              </select>
                          </div>
                      )}

                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Prioridad</label>
                          <select 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                            value={newRequestForm.priority}
                            onChange={(e) => setNewRequestForm({...newRequestForm, priority: e.target.value})}
                          >
                              <option value="LOW">Baja</option>
                              <option value="MEDIUM">Media</option>
                              <option value="HIGH">Alta</option>
                          </select>
                      </div>

                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Descripción</label>
                          <textarea 
                             className="w-full border border-slate-300 rounded-lg p-2 outline-none h-24" 
                             placeholder="Describa su solicitud..."
                             value={newRequestForm.description}
                             onChange={(e) => setNewRequestForm({...newRequestForm, description: e.target.value})}
                          />
                      </div>
                      
                      {/* NEW: Client Attachments */}
                      <div>
                           <label className="block text-sm font-medium text-slate-700 mb-1">Evidencias / Fotos (Opcional)</label>
                           <div className="flex gap-2">
                               <input type="text" className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm" placeholder="URL..." value={newRequestImageUrl} onChange={e => setNewRequestImageUrl(e.target.value)} />
                                <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                                  <Camera size={20} className="text-slate-600"/>
                                  <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForRequest} />
                                </label>
                               <button onClick={handleAddImageToRequest} disabled={!newRequestImageUrl} className="bg-slate-100 p-2 rounded hover:bg-slate-200 disabled:opacity-50"><Plus size={20}/></button>
                           </div>
                           {newRequestImages.length > 0 && (
                               <div className="mt-3">
                                   <p className="text-xs text-slate-500 mb-2">Evidencias agregadas ({newRequestImages.length}):</p>
                                   <div className="flex gap-2 overflow-x-auto pb-2">
                                       {newRequestImages.map((img, i) => (
                                           <div key={i} className="w-24 h-24 shrink-0 relative group rounded-lg border-2 border-slate-200 overflow-hidden bg-slate-100 hover:border-blue-400 transition-colors cursor-pointer">
                                               <SafeImage 
                                                  src={img} 
                                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform" 
                                                  alt={`Evidencia ${i + 1}`}
                                                  bucket="unit-images"
                                                  onClick={() => {
                                                    setImageModalUrl(img);
                                                    setShowImageModal(true);
                                                  }}
                                                />
                                               <button 
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setNewRequestImages(newRequestImages.filter((_, idx) => idx !== i));
                                                  }} 
                                                  className="absolute top-1 right-1 bg-red-500 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-lg hover:bg-red-600 z-10"
                                                  title="Eliminar evidencia"
                                                >
                                                  <X size={12} />
                                                </button>
                                               <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                                                   <Camera size={16} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                               </div>
                                           </div>
                                       ))}
                                   </div>
                               </div>
                           )}
                      </div>

                      <button 
                        onClick={handleCreateRequest} 
                        disabled={!newRequestForm.title?.trim() || !newRequestForm.description.trim() || isSavingRequest}
                        className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2 disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                          {isSavingRequest ? (
                            <>
                              <RefreshCw size={16} className="animate-spin" />
                              <span>Guardando...</span>
                            </>
                          ) : (
                            <span>Enviar Solicitud</span>
                          )}
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* 2. Tracking / Resolution / Comment Modal (Replaces old Admin Resolve Modal) */}
      {editingRequest && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
              <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-lg flex flex-col animate-in fade-in zoom-in-95 duration-200 relative md:max-h-[90vh]">
                  {/* Header fijo para móvil */}
                  <div className="bg-slate-800 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                      <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><Edit2 className="mr-2 shrink-0" size={18} /><span className="truncate">Seguimiento de Solicitud</span></h3>
                      <button onClick={() => setEditingRequest(null)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
                  </div>
                  
                  <div className="p-4 md:p-6 overflow-y-auto flex-1 min-h-0 custom-scrollbar">
                      {/* Original Request Info */}
                      <div className="mb-6">
                          <div className="flex justify-between items-start mb-2">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${REQUEST_STATUS_STYLES[editingRequest.status]}`}>
                                 {editingRequest.status === 'IN_PROGRESS' ? 'En Proceso' : editingRequest.status === 'RESOLVED' ? 'Resuelto' : 'Pendiente'}
                              </span>
                              <span className="text-xs text-slate-400">{editingRequest.date}</span>
                          </div>
                          {editingRequest.title && (
                              <h4 className="font-bold text-slate-800 text-base mb-2">{editingRequest.title}</h4>
                          )}
                          <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded border border-slate-100 italic mb-3">"{editingRequest.description}"</p>
                          
                          {/* Client Attachments Display */}
                          {editingRequest.attachments && editingRequest.attachments.length > 0 && (
                             <div className="mb-4">
                                 <p className="text-xs font-bold text-slate-400 uppercase mb-2 flex items-center"><Paperclip size={12} className="mr-1"/> Adjuntos del Cliente ({editingRequest.attachments.length})</p>
                                 <div className="flex gap-2 overflow-x-auto pb-2">
                                     {editingRequest.attachments.map((img, i) => (
                                         <button
                                           key={i}
                                           type="button"
                                           className="w-24 h-24 shrink-0 rounded-lg border-2 border-slate-200 overflow-hidden bg-slate-100 hover:border-blue-400 transition-colors cursor-pointer group relative p-0 block"
                                           onClick={() => {
                                             setImageModalUrl(img);
                                             setShowImageModal(true);
                                           }}
                                           title="Ver evidencia en grande"
                                         >
                                             <SafeImage 
                                               src={img} 
                                               className="w-full h-full object-cover group-hover:scale-105 transition-transform pointer-events-none" 
                                               alt={`Evidencia cliente ${i + 1}`}
                                               bucket="unit-images"
                                             />
                                             <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center pointer-events-none">
                                                 <Camera size={16} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                             </div>
                                         </button>
                                     ))}
                                 </div>
                             </div>
                          )}
                      </div>

                      {/* Comment Thread (Chat) */}
                      <div className="mb-6 border-t border-slate-100 pt-4">
                          <h4 className="font-bold text-slate-700 text-sm mb-3 flex items-center"><MessageCircle size={16} className="mr-2"/> Historial de Comentarios</h4>
                          <RequestDiscussionThread
                            comments={editingRequest.comments}
                            userRole={userRole}
                            variant="modal"
                            onDeleteComment={handleDeleteRequestComment}
                          />
                      </div>

                      {/* Admin Resolution Section (Only visible to non-clients or if resolved) */}
                      {(userRole !== 'CLIENT' || editingRequest.status === 'RESOLVED') && (
                          <div className="border-t border-slate-100 pt-4 mt-4">
                              <h4 className="font-bold text-slate-700 text-sm mb-3 flex items-center"><CheckCircle size={16} className="mr-2"/> Resolución / Cambio de Estado</h4>
                              
                              {userRole !== 'CLIENT' ? (
                                  <div className="space-y-4">
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Título (Opcional)</label>
                                          <input 
                                            type="text"
                                            className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                                            placeholder="Agregar o editar título del requerimiento"
                                            value={resolveTitle}
                                            onChange={(e) => setResolveTitle(e.target.value)}
                                          />
                                      </div>
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Nuevo Estado</label>
                                          <select 
                                            className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                            value={resolveStatus}
                                            onChange={(e) => setResolveStatus(e.target.value as 'PENDING' | 'IN_PROGRESS' | 'RESOLVED')}
                                          >
                                              <option value="PENDING">Pendiente</option>
                                              <option value="IN_PROGRESS">En Proceso</option>
                                              <option value="RESOLVED">Resuelto</option>
                                          </select>
                                      </div>

                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Respuesta Final / Resumen</label>
                                          <textarea 
                                             className="w-full border border-slate-300 rounded-lg p-2 outline-none h-20" 
                                             placeholder="Indique las acciones tomadas..."
                                             value={resolveResponse}
                                             onChange={(e) => setResolveResponse(e.target.value)}
                                          />
                                      </div>

                                      {/* NEW: Admin Attachments (Sustento) */}
                                      <div>
                                           <label className="block text-sm font-medium text-slate-700 mb-1">Evidencias de Respuesta (Fotos/Docs)</label>
                                           <div className="flex gap-2">
                                               <input type="text" className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm" placeholder="URL..." value={resolveImageUrl} onChange={e => setResolveImageUrl(e.target.value)} />
                                                <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                                                  <Camera size={20} className="text-slate-600"/>
                                                  <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForResolve} />
                                                </label>
                                               <button onClick={handleAddResolveImage} disabled={!resolveImageUrl} className="bg-slate-100 p-2 rounded hover:bg-slate-200 disabled:opacity-50"><Plus size={20}/></button>
                                           </div>
                                           {resolveAttachments.length > 0 && (
                                               <div className="mt-3">
                                                   <p className="text-xs text-slate-500 mb-2">Evidencias de respuesta ({resolveAttachments.length}):</p>
                                                   <div className="flex gap-2 overflow-x-auto pb-2">
                                                       {resolveAttachments.map((img, i) => (
                                                           <div key={i} className="w-24 h-24 shrink-0 relative group rounded-lg border-2 border-slate-200 overflow-hidden bg-slate-100 hover:border-blue-400 transition-colors">
                                                               <SafeImage 
                                                                  src={img} 
                                                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform pointer-events-none relative z-0" 
                                                                  alt={`Evidencia respuesta ${i + 1}`}
                                                                  bucket="unit-images"
                                                                />
                                                               <button
                                                                 type="button"
                                                                 className="absolute inset-0 z-10 w-full h-full cursor-pointer bg-transparent"
                                                                 onClick={() => {
                                                                   setImageModalUrl(img);
                                                                   setShowImageModal(true);
                                                                 }}
                                                                 title="Ver evidencia en grande"
                                                                 aria-label="Ver evidencia en grande"
                                                               />
                                                               <button 
                                                                  type="button"
                                                                  onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleRemoveResolveImage(i);
                                                                  }} 
                                                                  className="absolute top-1 right-1 bg-red-500 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-lg hover:bg-red-600 z-20 pointer-events-auto"
                                                                  title="Eliminar evidencia"
                                                                >
                                                                  <X size={12} />
                                                                </button>
                                                               <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center pointer-events-none z-[11]">
                                                                   <Camera size={16} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                                               </div>
                                                           </div>
                                                       ))}
                                                   </div>
                                               </div>
                                           )}
                                      </div>

                                      <button 
                                        onClick={() => {
                                            handleUpdateRequestStatus(resolveStatus, resolveResponse, resolveAttachments, resolveTitle);
                                        }}
                                        disabled={isSavingRequest}
                                        className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                      >
                                          {isSavingRequest ? (
                                            <>
                                              <RefreshCw size={16} className="animate-spin" />
                                              <span>Guardando...</span>
                                            </>
                                          ) : (
                                            <span>Actualizar Estado</span>
                                          )}
                                      </button>
                                  </div>
                              ) : (
                                  <div className="bg-green-50 p-4 rounded-lg border border-green-100">
                                      <p className="text-sm font-bold text-green-800 mb-1">Respuesta Final:</p>
                                      <p className="text-sm text-green-700">{editingRequest.response || "Sin respuesta final registrada."}</p>
                                      {/* Show attachments preview in read-only mode */}
                                      {editingRequest.responseAttachments && editingRequest.responseAttachments.length > 0 && (
                                         <div className="mt-3 pt-3 border-t border-green-200/50">
                                            <p className="text-xs font-bold text-green-700 mb-2 flex items-center"><Paperclip size={12} className="mr-1"/> Evidencias de Respuesta ({editingRequest.responseAttachments.length})</p>
                                            <div className="flex gap-2 overflow-x-auto pb-2">
                                                {editingRequest.responseAttachments.map((att, i) => (
                                                    <button
                                                      key={i}
                                                      type="button"
                                                      className="w-24 h-24 shrink-0 rounded-lg border-2 border-green-200 overflow-hidden bg-slate-100 hover:border-green-400 transition-colors cursor-pointer group relative p-0 block"
                                                      onClick={() => {
                                                        setImageModalUrl(att);
                                                        setShowImageModal(true);
                                                      }}
                                                      title="Ver evidencia en grande"
                                                    >
                                                      <SafeImage 
                                                        src={att} 
                                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform pointer-events-none"
                                                        alt={`Evidencia respuesta ${i + 1}`}
                                                        bucket="unit-images"
                                                      />
                                                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center pointer-events-none">
                                                          <Camera size={16} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                                      </div>
                                                    </button>
                                                ))}
                                            </div>
                                         </div>
                                     )}
                                  </div>
                              )}
                          </div>
                      )}
                  </div>
              </div>
          </div>
      )}

      {/* 3. New Event Modal */}
      {showEventModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center"><Plus className="mr-2 shrink-0" size={18} /><span className="truncate">Nuevo Evento</span></h3>
                <button onClick={() => setShowEventModal(false)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Tipo de Evento</label>
                    <select className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newEventForm.type} onChange={e => setNewEventForm({...newEventForm,type: e.target.value})}>
                        <option value="Coordinacion">Coordinación</option>
                        <option value="Supervision">Supervisión</option>
                        <option value="Incidencia">Incidencia</option>
                        <option value="Capacitacion">Capacitación</option>
                        <option value="Visita Cliente">Visita Cliente</option>
                    </select>
                </div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Fecha</label><DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newEventForm.date} onChange={date => setNewEventForm({...newEventForm, date})} /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Descripción</label><textarea className="w-full border border-slate-300 rounded-lg p-2 outline-none h-24" value={newEventForm.description} onChange={e => setNewEventForm({...newEventForm, description: e.target.value})} /></div>
                
                <div>
                   <label className="block text-sm font-medium text-slate-700 mb-2">Responsables / Involucrados</label>
                   <div className="border border-slate-200 rounded-lg max-h-32 overflow-y-auto p-2 bg-slate-50 space-y-1">
                      <p className="text-xs text-slate-400 uppercase font-bold px-1">Staff Gestión</p>
                      {availableStaff.map(s => (
                          <div key={s.id} onClick={() => toggleEventResponsible(s.id)} className={`flex items-center p-1.5 rounded cursor-pointer ${newEventResponsibles.includes(s.id) ? 'bg-blue-100' : 'hover:bg-slate-100'}`}>
                              <div className={`w-3 h-3 border rounded mr-2 ${newEventResponsibles.includes(s.id) ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}></div>
                              <span className="text-xs text-slate-700">{s.name}</span>
                          </div>
                      ))}
                      <p className="text-xs text-slate-400 uppercase font-bold px-1 mt-2">Personal Unidad</p>
                      {personnel.map(p => (
                          <div key={p.id} onClick={() => toggleEventResponsible(p.id)} className={`flex items-center p-1.5 rounded cursor-pointer ${newEventResponsibles.includes(p.id) ? 'bg-blue-100' : 'hover:bg-slate-100'}`}>
                              <div className={`w-3 h-3 border rounded mr-2 ${newEventResponsibles.includes(p.id) ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}></div>
                              <span className="text-xs text-slate-700">{p.name}</span>
                          </div>
                      ))}
                   </div>
                </div>

                <div>
                   <label className="block text-sm font-medium text-slate-700 mb-1">Fotos (Evidencias)</label>
                   <div className="flex gap-2">
                     <input type="text" className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm" placeholder="URL..." value={newEventImageUrl} onChange={e => setNewEventImageUrl(e.target.value)} />
                      <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                        <Camera size={20} className="text-slate-600"/>
                        <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForNewEvent} />
                      </label>
                     <button onClick={handleAddImageToNewEvent} disabled={!newEventImageUrl} className="bg-slate-100 p-2 rounded hover:bg-slate-200 disabled:opacity-50"><Plus size={20}/></button>
                   </div>
                   {newEventImages.length > 0 && (
                     <div className="flex gap-2 mt-2 overflow-x-auto pb-2">
                       {newEventImages.map((img, i) => (
                         <div key={i} className="w-12 h-12 shrink-0 relative group">
                            <SafeImage 
                              src={img} 
                              className="w-full h-full object-cover rounded border border-slate-200" 
                              alt="ev"
                              bucket="unit-images"
                              onClick={() => {
                                setImageModalUrl(img);
                                setShowImageModal(true);
                              }}
                            />
                            <button onClick={() => setNewEventImages(newEventImages.filter((_, idx) => idx !== i))} className="absolute top-0 right-0 bg-red-500 text-white p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"><X size={10} /></button>
                         </div>
                       ))}
                     </div>
                   )}
                </div>

                <button 
                  onClick={handleCreateEvent} 
                  disabled={isSavingWorker}
                  className={`w-full py-2.5 rounded-lg font-medium transition-colors mt-2 ${
                    isSavingWorker 
                      ? 'bg-slate-400 text-white cursor-not-allowed' 
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {isSavingWorker ? 'Guardando...' : 'Guardar Evento'}
                </button>
             </div>
          </div>
        </div>
      )}
      
      {/* 4. Bulk Import Modal */}
      {showBulkImportModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-2xl md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
            {/* Header fijo para móvil */}
            <div className="bg-green-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
              <h3 className="font-bold text-base md:text-lg flex items-center min-w-0">
                <FileSpreadsheet className="mr-2 shrink-0" size={18}/> <span className="truncate">Carga Masiva</span>
              </h3>
              <button onClick={() => { setShowBulkImportModal(false); setImportResult(null); }} className="text-white/80 hover:text-white shrink-0 ml-2">
                <X size={20} />
              </button>
            </div>
            <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h4 className="font-semibold text-blue-900 mb-2">Formato del archivo Excel</h4>
                <p className="text-sm text-blue-800 mb-3">
                  El archivo debe tener las siguientes columnas (la primera fila debe ser encabezados):
                </p>
                <ul className="text-sm text-blue-700 space-y-1 list-disc list-inside">
                  <li><strong>Nombre</strong> (requerido) - Nombre completo del trabajador</li>
                  <li><strong>DNI</strong> (opcional) - DNI, carné de extranjería o pasaporte (puede incluir letras)</li>
                  <li><strong>Puesto</strong> (opcional) - Cargo o puesto del trabajador</li>
                  <li><strong>Localidad</strong> (opcional) - Distrito, ciudad u otro lugar de referencia</li>
                  <li><strong>Teléfono</strong> (opcional) - Número de contacto del trabajador</li>
                  <li><strong>Correo</strong> / <strong>Email</strong> (opcional) - Correo electrónico de contacto</li>
                  <li><strong>Zonas</strong> (opcional) - Zonas asignadas, separadas por coma o punto y coma</li>
                  <li><strong>Turno</strong> (opcional) - Nombre de un turno creado en esta unidad</li>
                  <li><strong>Fecha Inicio</strong> (opcional) - Formato: YYYY-MM-DD o DD/MM/YYYY</li>
                  <li><strong>Fecha Fin</strong> (opcional) - Formato: YYYY-MM-DD o DD/MM/YYYY</li>
                </ul>
                <p className="text-xs text-blue-600 mt-3">
                  <strong>Nota:</strong> Los encabezados pueden estar en español o inglés y no son case-sensitive.
                </p>
              </div>

              <div className="flex gap-2 mb-4">
                <button
                  onClick={async () => {
                    try {
                      const { excelService } = await import('../services/excelService');
                      await excelService.generatePersonnelTemplate();
                      setNotification({ 
                        type: 'success', 
                        message: 'Plantilla descargada correctamente' 
                      });
                      setTimeout(() => setNotification(null), 3000);
                    } catch (error: any) {
                      setNotification({ 
                        type: 'error', 
                        message: `Error al generar plantilla: ${error.message}` 
                      });
                      setTimeout(() => setNotification(null), 5000);
                    }
                  }}
                  className="flex-1 bg-slate-100 text-slate-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-200 transition-colors flex items-center justify-center"
                >
                  <FileSpreadsheet size={18} className="mr-2" /> Descargar Plantilla
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Seleccionar archivo Excel (.xlsx, .xls)
                </label>
                <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-green-500 transition-colors">
                  <input
                    type="file"
                    accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        handleBulkImport(file);
                      }
                    }}
                    className="hidden"
                    id="bulk-import-file"
                    disabled={isImporting}
                  />
                  <label
                    htmlFor="bulk-import-file"
                    className={`cursor-pointer flex flex-col items-center ${isImporting ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <Upload size={48} className="text-slate-400 mb-2" />
                    <span className="text-sm font-medium text-slate-700">
                      {isImporting ? 'Procesando...' : 'Haz clic para seleccionar archivo'}
                    </span>
                    <span className="text-xs text-slate-500 mt-1">
                      Solo archivos Excel (.xlsx, .xls)
                    </span>
                  </label>
                </div>
              </div>

              {isImporting && (
                <div className="flex items-center justify-center py-4">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600"></div>
                  <span className="ml-3 text-slate-600">Procesando archivo...</span>
                </div>
              )}

              {importResult && (
                <div className="border border-slate-200 rounded-lg p-4">
                  <h4 className="font-semibold text-slate-800 mb-3">Resultado de la importación</h4>
                  <div className="grid grid-cols-3 gap-4 mb-4">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-slate-600">{importResult.totalRows}</div>
                      <div className="text-xs text-slate-500">Total</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-green-600">{importResult.successful}</div>
                      <div className="text-xs text-slate-500">Exitosos</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-red-600">{importResult.failed}</div>
                      <div className="text-xs text-slate-500">Errores</div>
                    </div>
                  </div>

                  {importResult.errors.length > 0 && (
                    <div className="mt-4">
                      <h5 className="font-medium text-red-700 mb-2">Errores:</h5>
                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {importResult.errors.map((error, idx) => (
                          <div key={idx} className="text-xs bg-red-50 border border-red-200 rounded p-2">
                            <span className="font-medium">Fila {error.row}:</span> {error.error}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {importResult.warnings.length > 0 && (
                    <div className="mt-4">
                      <h5 className="font-medium text-yellow-700 mb-2">Advertencias:</h5>
                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {importResult.warnings.map((warning, idx) => (
                          <div key={idx} className="text-xs bg-yellow-50 border border-yellow-200 rounded p-2">
                            <span className="font-medium">Fila {warning.row}:</span> {warning.warning}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4">
                <button
                  onClick={() => { setShowBulkImportModal(false); setImportResult(null); }}
                  className="px-4 py-2 text-slate-600 hover:text-slate-800 font-medium"
                  disabled={isImporting}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Add Worker Modal */}
      {showAddWorkerModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><UserPlus className="mr-2 shrink-0" size={18}/> <span className="truncate">Nuevo Colaborador</span></h3>
                <button onClick={() => setShowAddWorkerModal(false)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  {newWorkerForm.image ? (
                    <SafeImage
                      src={newWorkerForm.image}
                      alt={newWorkerForm.name || 'Nuevo colaborador'}
                      bucket="unit-images"
                      className="w-16 h-16 rounded-full object-cover bg-slate-200 shrink-0"
                      fallback={
                        <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-lg font-bold text-slate-600 shrink-0">
                          {getWorkerInitial(newWorkerForm.name)}
                        </div>
                      }
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-lg font-bold text-slate-600 shrink-0">
                      {getWorkerInitial(newWorkerForm.name)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">Foto del trabajador</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center rounded-lg bg-white px-3 py-2 text-sm font-medium text-blue-600 border border-blue-200 hover:bg-blue-50 transition-colors">
                        <Camera size={16} className="mr-2" />
                        Subir foto
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            handleWorkerImageSelection(e.target.files?.[0], newWorkerForm.image, (imageUrl) => setNewWorkerForm({ ...newWorkerForm, image: imageUrl }));
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {newWorkerForm.image && (
                        <button
                          type="button"
                          onClick={() => {
                            if (newWorkerForm.image?.startsWith('blob:')) {
                              URL.revokeObjectURL(newWorkerForm.image);
                            }
                            setNewWorkerForm({ ...newWorkerForm, image: undefined });
                          }}
                          className="text-sm text-red-600 hover:text-red-800"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Se guardará como imagen de perfil del colaborador.</p>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nombre Completo *</label>
                  <input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newWorkerForm.name} onChange={e => setNewWorkerForm({...newWorkerForm, name: e.target.value})} required />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">DNI / documento</label>
                  <input type="text" className={`w-full border rounded-lg p-2 outline-none ${duplicateDniMatches.length > 0 ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`} value={newWorkerForm.dni || ''} onChange={e => setNewWorkerForm({...newWorkerForm, dni: e.target.value})} placeholder="DNI, CE o pasaporte" />
                  <p className="mt-1 text-xs text-slate-500">Puede incluir letras (p. ej. pasaporte). Necesario para que el referido complete la ficha en /ficha y para el envío a Opalosis.</p>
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
                      <p className="mt-2 text-xs">Al guardar se pedirá confirmación antes de crear otra ficha con este documento.</p>
                    </div>
                  )}
                </div>
                
                {unit.multiEmployer && canManageMultiEmployer && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Razón social *</label>
                    <select
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                      value={newWorkerForm.employerCompanyCode ?? ''}
                      onChange={e => setNewWorkerForm({
                        ...newWorkerForm,
                        employerCompanyCode: e.target.value ? Number(e.target.value) : undefined,
                      })}
                    >
                      <option value="">Seleccionar empresa del grupo...</option>
                      {HR_EMPRESA_OPTIONS.map((option) => (
                        <option key={option.code} value={option.code}>{option.label} — RUC {option.ruc}</option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-500 mt-1">Empresa del grupo donde se registra este trabajador. Si la empleadora es una empresa cliente (Elaia, ITC), márquela como empresa administrada en Clientes y elíjala en Envío Opalosis.</p>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Puesto</label>
                  <select 
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                    value={newWorkerForm.puesto || ''} 
                    onChange={e => setNewWorkerForm({...newWorkerForm, puesto: e.target.value})}
                  >
                    <option value="">Seleccionar puesto...</option>
                    {positions.filter(p => p.isActive).map(position => (
                      <option key={position.id} value={position.name}>{position.name}</option>
                    ))}
                  </select>
                  {positions.length === 0 && (
                    <div className="text-xs text-slate-500 mt-1">
                      <p>No hay puestos definidos.</p>
                      <p className="mt-1 text-amber-600">
                        Si sabes que existen puestos en la base de datos, verifica tu conexión y sesión de Supabase Auth.
                      </p>
                      <p className="mt-1">
                        Configúralos en Configuración → Gestión de Puestos.
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Localidad</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                    value={newWorkerForm.localidad || ''}
                    onChange={e => setNewWorkerForm({ ...newWorkerForm, localidad: e.target.value })}
                    placeholder="Ej. distrito, ciudad"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Teléfono</label>
                  <input
                    type="tel"
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                    value={newWorkerForm.phone || ''}
                    onChange={e => setNewWorkerForm({ ...newWorkerForm, phone: e.target.value })}
                    placeholder="Ej. 987654321"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                    value={newWorkerForm.email || ''}
                    onChange={e => setNewWorkerForm({ ...newWorkerForm, email: e.target.value })}
                    placeholder="Ej. nombre@correo.com"
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Nacimiento</label>
                  <DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newWorkerForm.birthDate || ''} onChange={birthDate => setNewWorkerForm({...newWorkerForm, birthDate})} />
                  <p className="text-xs text-slate-500 mt-1">Se usará para generar alertas de cumpleaños</p>
                </div>
                
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Zona(s) Asignada(s)</label>
                    <ZoneMultiSelect 
                        selectedZones={newWorkerForm.zones}
                        onChange={(zones) => setNewWorkerForm({...newWorkerForm, zones})}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Turno</label>
                    <UnitShiftSelect
                      value={newWorkerForm.shift}
                      shifts={unit.unitShifts}
                      onChange={(shift, definition) => setNewWorkerForm({
                        ...newWorkerForm,
                        shift,
                        entryTime: definition?.startTime || newWorkerForm.entryTime,
                        exitTime: definition?.endTime || newWorkerForm.exitTime,
                      })}
                    />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Días de trabajo</label>
                  <div className="flex flex-wrap gap-2">
                    {WORK_DAY_OPTIONS.map((day) => {
                      const active = (newWorkerForm.workDays ?? []).includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => {
                            const current = new Set(newWorkerForm.workDays ?? []);
                            if (current.has(day)) current.delete(day);
                            else current.add(day);
                            setNewWorkerForm({
                              ...newWorkerForm,
                              workDays: WORK_DAY_OPTIONS.filter((d) => current.has(d)),
                            });
                          }}
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {day.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Hora de entrada</label>
                    <input
                      type="time"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                      value={newWorkerForm.entryTime || ''}
                      onChange={(e) => setNewWorkerForm({ ...newWorkerForm, entryTime: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Hora de salida</label>
                    <input
                      type="time"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                      value={newWorkerForm.exitTime || ''}
                      onChange={(e) => setNewWorkerForm({ ...newWorkerForm, exitTime: e.target.value })}
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newWorkerForm.isShared || false}
                      onChange={(e) => setNewWorkerForm({...newWorkerForm, isShared: e.target.checked})}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <span className="text-sm font-medium text-slate-700">Trabajador Compartido</span>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Marque esta opción si el trabajador puede trabajar en múltiples unidades. Los trabajadores compartidos solo se contarán una vez en los totales del sistema.
                      </p>
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Inicio</label>
                    <DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newWorkerForm.startDate || ''} onChange={startDate => setNewWorkerForm({...newWorkerForm, startDate})} />
             </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Fin</label>
                    <DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newWorkerForm.endDate || ''} onChange={endDate => setNewWorkerForm({...newWorkerForm, endDate})} />
                    {newWorkerForm.endDate && (
                      <p className="text-xs text-blue-600 mt-1">La fecha de fin es solo para monitorear el vencimiento. No cesa al trabajador.</p>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <h4 className="text-sm font-semibold text-slate-700 mb-1">Información Salarial</h4>
                  <p className="text-xs text-slate-500 mb-3">
                    Salario bruto, condición de trabajo (movilidad), bono, asignación familiar y régimen laboral. No mezclar: la movilidad no es el bono.
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Salario Bruto Mensual</label>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0"
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                        value={newWorkerForm.monthlySalary || ''} 
                        onChange={e => setNewWorkerForm({...newWorkerForm, monthlySalary: e.target.value ? parseFloat(e.target.value) : undefined})} 
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Condición de Trabajo (movilidad)</label>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0"
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                        value={newWorkerForm.workConditionAmount || ''} 
                        onChange={e => setNewWorkerForm({...newWorkerForm, workConditionAmount: e.target.value ? parseFloat(e.target.value) : undefined})} 
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Bono</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                        value={newWorkerForm.mobilityBonus ?? ''}
                        onChange={(e) =>
                          setNewWorkerForm({
                            ...newWorkerForm,
                            mobilityBonus: e.target.value === '' ? undefined : parseFloat(e.target.value),
                          })
                        }
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Jornada (4, 8 o 12 horas)</label>
                      <select
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                        value={newWorkerForm.jornadaType || ''}
                        onChange={(e) => setNewWorkerForm({ ...newWorkerForm, jornadaType: e.target.value })}
                      >
                        <option value="">Seleccionar...</option>
                        {jornadaOptionList(newWorkerForm.jornadaType).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Régimen</label>
                      <select
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                        value={newWorkerForm.laborRegime || ''}
                        onChange={(e) => setNewWorkerForm({ ...newWorkerForm, laborRegime: e.target.value })}
                      >
                        <option value="">Seleccionar...</option>
                        {REGIME_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Asignación familiar</label>
                      <select
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                        value={
                          newWorkerForm.familyAllowance === true
                            ? 'yes'
                            : newWorkerForm.familyAllowance === false
                              ? 'no'
                              : ''
                        }
                        onChange={(e) => {
                          const raw = e.target.value;
                          setNewWorkerForm({
                            ...newWorkerForm,
                            familyAllowance:
                              raw === 'yes' ? true : raw === 'no' ? false : undefined,
                          });
                        }}
                      >
                        <option value="">Seleccionar...</option>
                        <option value="yes">Sí corresponde</option>
                        <option value="no">No corresponde</option>
                      </select>
                    </div>
                  </div>
                </div>

                <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  Al registrar, el colaborador entra a Envío Opalosis. Como no pasó por ATS, envíele
                  el link /ficha para que complete su ficha (hasta 3 aperturas). Esos datos se
                  copian a la cola mientras el envío siga pendiente.
                </p>
                <button 
                  onClick={handleAddWorker} 
                  disabled={isSavingWorker}
                  className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {isSavingWorker ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Guardando...
                    </>
                  ) : (
                    'Registrar Colaborador'
                  )}
                </button>
             </div>
          </div>
        </div>
      )}

      {/* 6. Salary Increment Modal */}
      {showSalaryIncrementModal && selectedWorkerForIncrement && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-green-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><TrendingUp className="mr-2 shrink-0" size={18}/> <span className="truncate">{editingSalaryIncrement ? 'Editar Incremento Salarial' : 'Registrar Incremento Salarial'}</span></h3>
                <button onClick={() => { setShowSalaryIncrementModal(false); setEditingSalaryIncrement(null); }} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <p className="text-sm font-medium text-slate-700">Trabajador:</p>
                  <p className="text-base font-semibold text-slate-900">{selectedWorkerForIncrement.name}</p>
                  <p className="text-xs text-slate-500 mt-1">Salario actual: {selectedWorkerForIncrement.monthlySalary ? `S/ ${selectedWorkerForIncrement.monthlySalary.toFixed(2)}` : 'No registrado'}</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Salario Anterior</label>
                    <input 
                      type="number" 
                      step="0.01" 
                      min="0"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                      value={newIncrementForm.previousSalary || ''} 
                      onChange={e => setNewIncrementForm({...newIncrementForm, previousSalary: e.target.value ? parseFloat(e.target.value) : 0})} 
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Nuevo Salario *</label>
                    <input 
                      type="number" 
                      step="0.01" 
                      min="0"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                      value={newIncrementForm.newSalary || ''} 
                      onChange={e => setNewIncrementForm({...newIncrementForm, newSalary: e.target.value ? parseFloat(e.target.value) : 0})} 
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Registro *</label>
                    <DateInput 
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                      value={newIncrementForm.incrementDate} 
                      onChange={incrementDate => setNewIncrementForm({...newIncrementForm, incrementDate})} 
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Aplicación *</label>
                    <DateInput 
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                      value={newIncrementForm.effectiveDate} 
                      onChange={effectiveDate => setNewIncrementForm({...newIncrementForm, effectiveDate})} 
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Notas (opcional)</label>
                  <textarea 
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                    rows={3}
                    value={newIncrementForm.notes || ''} 
                    onChange={e => setNewIncrementForm({...newIncrementForm, notes: e.target.value})} 
                    placeholder="Observaciones sobre el incremento..."
                  />
                </div>

                {newIncrementForm.newSalary > newIncrementForm.previousSalary && (
                  <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                    <p className="text-sm font-medium text-green-800">Incremento:</p>
                    <p className="text-lg font-bold text-green-900">
                      +S/ {(newIncrementForm.newSalary - newIncrementForm.previousSalary).toFixed(2)}
                    </p>
                  </div>
                )}

                <button 
                  onClick={handleSaveSalaryIncrement} 
                  disabled={
                    isSavingIncrement ||
                    newIncrementForm.newSalary <= 0 ||
                    (!editingSalaryIncrement && newIncrementForm.newSalary <= newIncrementForm.previousSalary)
                  }
                  className="w-full bg-green-600 text-white py-2.5 rounded-lg font-medium hover:bg-green-700 transition-colors mt-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {isSavingIncrement ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Guardando...
                    </>
                  ) : (
                    <>
                      <Save size={18} className="mr-2" />
                      {editingSalaryIncrement ? 'Guardar cambios' : 'Registrar Incremento'}
                    </>
                  )}
                </button>
             </div>
          </div>
        </div>
      )}

      {/* 7. Mass Training Modal */}
      {showMassTrainingModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><Award className="mr-2 shrink-0" size={18}/> <span className="truncate">Registrar Capacitación</span></h3>
                <button onClick={() => setShowMassTrainingModal(false)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <p className="text-sm text-slate-600">Asignando a <span className="font-bold">{selectedPersonnelIds.length}</span> colaboradores seleccionados.</p>
                <p className="text-xs text-slate-500">Este apunte queda en la ficha. Para emitir un certificado o un acta con PDF, usa la sección Capacitaciones.</p>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Tema / Curso</label><input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={massTrainingForm.topic} onChange={e => setMassTrainingForm({...massTrainingForm, topic: e.target.value})} /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Fecha</label><DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={massTrainingForm.date} onChange={date => setMassTrainingForm({...massTrainingForm, date})} /></div>
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Estado</label>
                    <select className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={massTrainingForm.status} onChange={e => setMassTrainingForm({...massTrainingForm, status: e.target.value})}>
                        <option value="Programado">Programado</option>
                        <option value="Completado">Completado</option>
                    </select>
                </div>
                <button onClick={handleMassAssignTraining} className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2">Guardar Capacitación</button>
             </div>
          </div>
        </div>
      )}

      {/* 7. Mass Asset Assignment Modal (Was missing in previous provided text) */}
      {showAssetAssignmentModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-orange-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><Briefcase className="mr-2 shrink-0" size={18}/> <span className="truncate">Asignar EPP / Activo</span></h3>
                <button onClick={() => setShowAssetAssignmentModal(false)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <p className="text-sm text-slate-600">Asignando a <span className="font-bold">{selectedPersonnelIds.length}</span> colaboradores seleccionados.</p>
                
                {/* Opción: Usar catálogo o texto libre */}
                <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <input
                    type="checkbox"
                    id="useStandardAsset"
                    checked={useStandardAsset}
                    onChange={(e) => {
                      setUseStandardAsset(e.target.checked);
                      if (!e.target.checked) {
                        setAssetAssignmentForm({ ...assetAssignmentForm, standardAssetId: undefined, name: '', serialNumber: '', phoneNumber: '' });
                      }
                    }}
                    className="rounded"
                  />
                  <label htmlFor="useStandardAsset" className="text-sm text-slate-700 cursor-pointer">
                    Usar activo del catálogo estándar
                  </label>
                </div>

                {useStandardAsset ? (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Activo Estándar <span className="text-red-500">*</span>
                      </label>
                      <select
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                        value={assetAssignmentForm.standardAssetId || ''}
                        onChange={(e) => {
                          const selectedAsset = standardAssets.find(a => a.id === e.target.value);
                          if (selectedAsset) {
                            setAssetAssignmentForm({
                              ...assetAssignmentForm,
                              standardAssetId: selectedAsset.id,
                              name: selectedAsset.name,
                              type: selectedAsset.type as any,
                              serialNumber: selectedAsset.defaultSerialNumberPrefix || '',
                              phoneNumber: ''
                            });
                          }
                        }}
                      >
                        <option value="">Seleccionar activo del catálogo...</option>
                        {['EPP', 'Uniforme', 'Tecnologia', 'Herramienta', 'Otro'].map(type => {
                          const assetsOfType = standardAssets.filter(a => a.type === type);
                          if (assetsOfType.length === 0) return null;
                          return (
                            <optgroup key={type} label={type === 'Tecnologia' ? 'Tecnología' : type}>
                              {assetsOfType.map(asset => (
                                <option key={asset.id} value={asset.id}>
                                  {asset.name}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </select>
                      {assetAssignmentForm.standardAssetId && (
                        <p className="text-xs text-slate-500 mt-1">
                          Activo seleccionado: <span className="font-medium">{assetAssignmentForm.name}</span>
                        </p>
                      )}
                    </div>
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Tipo</label>
                      <select 
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none bg-slate-100" 
                        value={assetAssignmentForm.type} 
                        disabled
                      >
                        <option value={assetAssignmentForm.type}>
                          {assetAssignmentForm.type === 'Tecnologia' ? 'Tecnología' : assetAssignmentForm.type}
                        </option>
                      </select>
                      <p className="text-xs text-slate-500 mt-1">Tipo definido por el activo estándar</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Activo</label>
                      <input 
                        type="text" 
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                        placeholder="Ej. Botas de Seguridad" 
                        value={assetAssignmentForm.name} 
                        onChange={e => setAssetAssignmentForm({...assetAssignmentForm, name: e.target.value})} 
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Tipo</label>
                      <select 
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                        value={assetAssignmentForm.type} 
                        onChange={e => setAssetAssignmentForm({...assetAssignmentForm, type: e.target.value as any})}
                      >
                        <option value="EPP">EPP</option>
                        <option value="Uniforme">Uniforme</option>
                        <option value="Tecnologia">Tecnología (Celular/Laptop)</option>
                        <option value="Herramienta">Herramienta</option>
                        <option value="Otro">Otro</option>
                    </select>
                </div>
                  </>
                )}
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Fecha Entrega</label>
                  <DateInput 
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                    value={assetAssignmentForm.dateAssigned} 
                    onChange={dateAssigned => setAssetAssignmentForm({...assetAssignmentForm, dateAssigned})} 
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">N° Serie (Opcional)</label>
                  <input 
                    type="text" 
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                    value={assetAssignmentForm.serialNumber} 
                    onChange={e => setAssetAssignmentForm({...assetAssignmentForm, serialNumber: e.target.value})} 
                    placeholder={useStandardAsset && assetAssignmentForm.standardAssetId ? "Prefijo aplicado automáticamente" : ""}
                  />
                </div>
                {isCorporatePhoneAsset(assetAssignmentForm.name) && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">N° Telefónico (Opcional)</label>
                    <input
                      type="text"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                      value={assetAssignmentForm.phoneNumber}
                      onChange={e => setAssetAssignmentForm({ ...assetAssignmentForm, phoneNumber: e.target.value })}
                      placeholder="Ej. 987654321"
                    />
                  </div>
                )}
                
                <div className="flex items-center space-x-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <input 
                    type="checkbox" 
                    id="generateConstancy" 
                    checked={generateConstancy} 
                    onChange={(e) => setGenerateConstancy(e.target.checked)}
                    className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                  />
                  <label htmlFor="generateConstancy" className="text-sm text-slate-700 cursor-pointer">
                    <span className="font-medium">Generar constancia de entrega en PDF</span>
                    <span className="block text-xs text-slate-500 mt-0.5">
                      Se generará una constancia con declaración jurada para cada trabajador (requiere DNI)
                    </span>
                  </label>
                </div>
                
                <button onClick={handleMassAssignAsset} className="w-full bg-orange-600 text-white py-2.5 rounded-lg font-medium hover:bg-orange-700 transition-colors mt-2">Registrar Entrega</button>
             </div>
          </div>
        </div>
      )}

      {/* 8. Edit Resource Modal */}
      {editingResource && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
              <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
                  {/* Header fijo para móvil */}
                  <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                      <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><Edit2 className="mr-2 shrink-0" size={18}/> <span className="truncate">Editar Recurso</span></h3>
                      <button onClick={() => setEditingResource(null)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
                  </div>
                  <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                      <div><label className="block text-sm font-medium text-slate-700 mb-1">Nombre</label><input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingResource.name} onChange={e => setEditingResource({...editingResource, name: e.target.value})} /></div>
                      
                      {editingResource.type === ResourceType.PERSONNEL && (
                          <>
                              <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                  {editingResource.image ? (
                                      <SafeImage
                                          src={editingResource.image}
                                          alt={editingResource.name}
                                          bucket="unit-images"
                                          className="w-16 h-16 rounded-full object-cover bg-slate-200 shrink-0"
                                          fallback={
                                              <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-lg font-bold text-slate-600 shrink-0">
                                                  {getWorkerInitial(editingResource.name)}
                                              </div>
                                          }
                                      />
                                  ) : (
                                      <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-lg font-bold text-slate-600 shrink-0">
                                          {getWorkerInitial(editingResource.name)}
                                      </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                      <label className="block text-sm font-medium text-slate-700 mb-2">Foto del trabajador</label>
                                      <div className="flex flex-wrap items-center gap-2">
                                          <label className="inline-flex cursor-pointer items-center rounded-lg bg-white px-3 py-2 text-sm font-medium text-blue-600 border border-blue-200 hover:bg-blue-50 transition-colors">
                                              <Camera size={16} className="mr-2" />
                                              Cambiar foto
                                              <input
                                                  type="file"
                                                  accept="image/*"
                                                  className="hidden"
                                                  onChange={(e) => {
                                                      handleWorkerImageSelection(e.target.files?.[0], editingResource.image, (imageUrl) => setEditingResource({ ...editingResource, image: imageUrl }));
                                                      e.target.value = '';
                                                  }}
                                              />
                                          </label>
                                          {editingResource.image && (
                                              <button
                                                  type="button"
                                                  onClick={() => {
                                                      if (editingResource.image?.startsWith('blob:')) {
                                                          URL.revokeObjectURL(editingResource.image);
                                                      }
                                                      setEditingResource({ ...editingResource, image: '' });
                                                  }}
                                                  className="text-sm text-red-600 hover:text-red-800"
                                              >
                                                  Quitar
                                              </button>
                                          )}
                                      </div>
                                      <p className="text-xs text-slate-500 mt-2">La foto se guarda al presionar Guardar Cambios.</p>
                                  </div>
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">DNI / documento</label>
                                  <input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingResource.dni || ''} onChange={e => setEditingResource({...editingResource, dni: e.target.value})} placeholder="DNI, CE o pasaporte" />
                                  <p className="mt-1 text-xs text-slate-500">Puede incluir letras (p. ej. pasaporte).</p>
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Nacimiento</label>
                                  <DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingResource.birthDate || ''} onChange={birthDate => setEditingResource({...editingResource, birthDate})} />
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Puesto</label>
                                  <select 
                                    className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                                    value={editingResource.puesto || ''} 
                                    onChange={e => setEditingResource({...editingResource, puesto: e.target.value})}
                                  >
                                    <option value="">Seleccionar puesto...</option>
                                    {positions.filter(p => p.isActive).map(position => (
                                      <option key={position.id} value={position.name}>{position.name}</option>
                                    ))}
                                  </select>
                                  {positions.length === 0 && (
                                    <div className="text-xs text-slate-500 mt-1">
                                      <p>No hay puestos definidos.</p>
                                      <p className="mt-1 text-amber-600">
                                        Si sabes que existen puestos en la base de datos, verifica tu conexión y sesión de Supabase Auth.
                                      </p>
                                      <p className="mt-1">
                                        Configúralos en Configuración → Gestión de Puestos.
                                      </p>
                                    </div>
                                  )}
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Localidad</label>
                                  <input
                                      type="text"
                                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                      value={editingResource.localidad || ''}
                                      onChange={e => setEditingResource({ ...editingResource, localidad: e.target.value })}
                                      placeholder="Ej. distrito, ciudad"
                                  />
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Teléfono</label>
                                  {(() => {
                                    const savedPhone = unit.resources.find(r => r.id === editingResource.id)?.phone?.trim();
                                    if (savedPhone) {
                                      return (
                                        <>
                                          <div className="w-full border border-slate-200 rounded-lg p-2 bg-slate-50 text-slate-700 font-mono">
                                            {savedPhone}
                                          </div>
                                          <p className="text-xs text-slate-500 mt-1">El teléfono no puede modificarse una vez registrado.</p>
                                        </>
                                      );
                                    }
                                    return (
                                      <input
                                          type="tel"
                                          className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                          value={editingResource.phone || ''}
                                          onChange={e => setEditingResource({ ...editingResource, phone: e.target.value })}
                                          placeholder="Ej. 987654321"
                                      />
                                    );
                                  })()}
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Correo electrónico</label>
                                  <input
                                      type="email"
                                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                      value={editingResource.email || ''}
                                      onChange={e => setEditingResource({ ...editingResource, email: e.target.value })}
                                      placeholder="Ej. nombre@correo.com"
                                  />
                              </div>
                              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                                <label className="flex items-center space-x-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={editingResource.isShared || false}
                                    onChange={(e) => setEditingResource({...editingResource, isShared: e.target.checked})}
                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                  />
                                  <div>
                                    <span className="text-sm font-medium text-slate-700">Trabajador Compartido</span>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                      Marque esta opción si el trabajador puede trabajar en múltiples unidades. Los trabajadores compartidos solo se contarán una vez en los totales del sistema.
                                    </p>
                                  </div>
                                </label>
                              </div>
                          <div className="grid grid-cols-2 gap-4">
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Turno</label>
                                  <UnitShiftSelect
                                    value={editingResource.assignedShift}
                                    shifts={unit.unitShifts}
                                    onChange={(assignedShift, definition) => setEditingResource({
                                      ...editingResource,
                                      assignedShift,
                                      entryTime: definition?.startTime || editingResource.entryTime,
                                      exitTime: definition?.endTime || editingResource.exitTime,
                                    })}
                                  />
                              </div>
                              <div>
                                  <label className="block text-sm font-medium text-slate-700 mb-1">Estado</label>
                                  <select className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingResource.status} onChange={e => setEditingResource({...editingResource, status: e.target.value})}>
                                      <option value="Activo">Activo</option>
                                      <option value="De Licencia">De Licencia</option>
                                      <option value="Reemplazo Temporal">Reemplazo Temporal</option>
                                  </select>
                              </div>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Días de trabajo</label>
                            <div className="flex flex-wrap gap-2">
                              {WORK_DAY_OPTIONS.map((day) => {
                                const active = (editingResource.workDays ?? []).includes(day);
                                return (
                                  <button
                                    key={day}
                                    type="button"
                                    onClick={() => {
                                      const current = new Set(editingResource.workDays ?? []);
                                      if (current.has(day)) current.delete(day);
                                      else current.add(day);
                                      setEditingResource({
                                        ...editingResource,
                                        workDays: WORK_DAY_OPTIONS.filter((d) => current.has(d)),
                                      });
                                    }}
                                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                                      active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {day.slice(0, 3)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-slate-700 mb-1">Hora de entrada</label>
                              <input
                                type="time"
                                className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                value={editingResource.entryTime || ''}
                                onChange={(e) =>
                                  setEditingResource({ ...editingResource, entryTime: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-slate-700 mb-1">Hora de salida</label>
                              <input
                                type="time"
                                className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                value={editingResource.exitTime || ''}
                                onChange={(e) =>
                                  setEditingResource({ ...editingResource, exitTime: e.target.value })
                                }
                              />
                            </div>
                          </div>
                              <div className="grid grid-cols-2 gap-4">
                                  <div>
                                      <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Inicio</label>
                                      <DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingResource.startDate || ''} onChange={startDate => setEditingResource({...editingResource, startDate})} />
                                  </div>
                                  <div>
                                      <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Fin</label>
                                      <DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingResource.endDate || ''} onChange={endDate => setEditingResource({
                                          ...editingResource, 
                                          endDate,
                                          // NO cambiar automáticamente el estado basado en endDate
                                          // endDate es solo referencial para monitoreo del término del contrato
                                          // El cese/archivo se hace manualmente mediante la acción de "Cesar"
                                        })} />
                                      {editingResource.endDate && (
                                        <p className="text-xs text-blue-600 mt-1">La fecha de fin de contrato es solo referencial para monitoreo. No afecta el estado del trabajador.</p>
                                      )}
                                  </div>
                              </div>
                              <div className="border-t border-slate-200 pt-4 mt-4">
                                  <div className="flex items-center space-x-2 mb-3">
                                      <input 
                                          type="checkbox" 
                                          id="inTraining"
                                          checked={editingResource.inTraining || false} 
                                          onChange={e => {
                                              const newValue = e.target.checked;
                                              setEditingResource({
                                                  ...editingResource, 
                                                  inTraining: newValue,
                                                  trainingStartDate: newValue && !editingResource.trainingStartDate ? new Date().toISOString().split('T')[0] : editingResource.trainingStartDate
                                              });
                                          }}
                                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                      />
                                      <label htmlFor="inTraining" className="text-sm font-medium text-slate-700">
                                          En Periodo de Capacitación
                                      </label>
                                  </div>
                                  {editingResource.inTraining && (
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Inicio de Capacitación</label>
                                          <DateInput 
                                              className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                                              value={editingResource.trainingStartDate || ''} 
                                              onChange={trainingStartDate => setEditingResource({...editingResource, trainingStartDate})} 
                                          />
                                          <p className="text-xs text-slate-500 mt-1">Después de 3 días se generará una alerta para crear el contrato de trabajo</p>
                                      </div>
                                  )}
                              </div>
                              
                              {/* Información Salarial */}
                              <div className="border-t border-slate-200 pt-4 mt-4">
                                  <h4 className="text-sm font-semibold text-slate-700 mb-1 flex items-center">
                                      <DollarSign size={14} className="mr-1.5" />
                                      Información Salarial
                                  </h4>
                                  <p className="text-xs text-slate-500 mb-3">
                                      Salario bruto, condición de trabajo (movilidad), bono, asignación familiar y régimen laboral. No mezclar: la movilidad no es el bono.
                                  </p>
                                  <div className="grid grid-cols-2 gap-4">
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Salario Bruto Mensual</label>
                                          <input 
                                              type="number" 
                                              step="0.01" 
                                              min="0"
                                              className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                                              value={editingResource.monthlySalary || ''} 
                                              onChange={e => setEditingResource({...editingResource, monthlySalary: e.target.value ? parseFloat(e.target.value) : undefined})} 
                                              placeholder="0.00"
                                          />
                                      </div>
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Condición de Trabajo (movilidad)</label>
                                          <input 
                                              type="number" 
                                              step="0.01" 
                                              min="0"
                                              className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                                              value={editingResource.workConditionAmount || ''} 
                                              onChange={e => setEditingResource({...editingResource, workConditionAmount: e.target.value ? parseFloat(e.target.value) : undefined})} 
                                              placeholder="0.00"
                                          />
                                      </div>
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Bono</label>
                                          <input
                                              type="number"
                                              step="0.01"
                                              min="0"
                                              className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                              value={editingResource.mobilityBonus ?? ''}
                                              onChange={(e) =>
                                                setEditingResource({
                                                  ...editingResource,
                                                  mobilityBonus:
                                                    e.target.value === ''
                                                      ? undefined
                                                      : parseFloat(e.target.value),
                                                })
                                              }
                                              placeholder="0.00"
                                          />
                                      </div>
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Jornada (4, 8 o 12 horas)</label>
                                          {(() => {
                                            const savedJornada = unit.resources.find(r => r.id === editingResource.id)?.jornadaType?.trim();
                                            if (savedJornada) {
                                              return (
                                                <>
                                                  <div className="w-full border border-slate-200 rounded-lg p-2 bg-slate-50 text-slate-700">
                                                    {savedJornada}
                                                  </div>
                                                  <p className="text-xs text-slate-500 mt-1">La jornada no puede modificarse una vez registrada.</p>
                                                </>
                                              );
                                            }
                                            return (
                                              <select
                                                  className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                                  value={editingResource.jornadaType || ''}
                                                  onChange={(e) =>
                                                    setEditingResource({
                                                      ...editingResource,
                                                      jornadaType: e.target.value,
                                                    })
                                                  }
                                              >
                                                  <option value="">Seleccionar...</option>
                                                  {jornadaOptionList(editingResource.jornadaType).map((opt) => (
                                                    <option key={opt} value={opt}>
                                                      {opt}
                                                    </option>
                                                  ))}
                                              </select>
                                            );
                                          })()}
                                      </div>
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Régimen</label>
                                          <select
                                              className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                              value={editingResource.laborRegime || ''}
                                              onChange={(e) =>
                                                setEditingResource({
                                                  ...editingResource,
                                                  laborRegime: e.target.value,
                                                })
                                              }
                                          >
                                              <option value="">Seleccionar...</option>
                                              {REGIME_OPTIONS.map((opt) => (
                                                <option key={opt} value={opt}>
                                                  {opt}
                                                </option>
                                              ))}
                                          </select>
                                      </div>
                                      <div>
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Asignación familiar</label>
                                          <select
                                              className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                                              value={
                                                editingResource.familyAllowance === true
                                                  ? 'yes'
                                                  : editingResource.familyAllowance === false
                                                    ? 'no'
                                                    : ''
                                              }
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                setEditingResource({
                                                  ...editingResource,
                                                  familyAllowance:
                                                    raw === 'yes'
                                                      ? true
                                                      : raw === 'no'
                                                        ? false
                                                        : undefined,
                                                });
                                              }}
                                          >
                                              <option value="">Seleccionar...</option>
                                              <option value="yes">Sí corresponde</option>
                                              <option value="no">No corresponde</option>
                                          </select>
                                      </div>
                                  </div>
                              </div>
                          </>
                      )}

                      {/* Zone Multi-Select for Edit */}
                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Zona(s) Asignada(s)</label>
                          <ZoneMultiSelect 
                              selectedZones={editingResource.assignedZones || []}
                              onChange={(zones) => setEditingResource({...editingResource, assignedZones: zones})}
                          />
                      </div>
                      
                      {/* Only for Logistics: Edit SKU */}
                      {editingResource.type !== ResourceType.PERSONNEL && (
                           <div>
                              <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center"><LinkIcon size={12} className="mr-1"/> Código SKU / ID Externo</label>
                              <input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none font-mono text-sm" value={editingResource.externalId || ''} onChange={e => setEditingResource({...editingResource, externalId: e.target.value})} />
                          </div>
                      )}

                      <div className="flex gap-2 pt-2">
                          <button 
                            type="button"
                            onClick={() => void handleDeleteResource()} 
                            disabled={isUpdatingResource || isDeletingResource}
                            className="flex-1 bg-red-50 text-red-600 py-2.5 rounded-lg font-medium hover:bg-red-100 transition-colors border border-red-100 flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isDeletingResource ? (
                              <>
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-red-600 mr-2" />
                                Eliminando…
                              </>
                            ) : (
                              <>
                                <Trash2 size={16} className="mr-2"/> Eliminar
                              </>
                            )}
                          </button>
                          <button 
                            onClick={handleUpdateResource} 
                            disabled={isUpdatingResource}
                            className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                          >
                            {isUpdatingResource ? (
                              <>
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                                Guardando...
                              </>
                            ) : (
                              'Guardar Cambios'
                            )}
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}
      
      {/* 9. Add Resource Modal (Logistics) */}
      {showAddResourceModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0">
                    {newResourceType === ResourceType.EQUIPMENT ? <Truck className="mr-2 shrink-0" size={18}/> : <Package className="mr-2 shrink-0" size={18}/>} 
                    <span className="truncate">Nuevo {newResourceType === ResourceType.EQUIPMENT ? 'Equipo' : 'Material'}</span>
                </h3>
                <button onClick={() => setShowAddResourceModal(false)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Nombre</label><input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newResourceForm.name} onChange={e => setNewResourceForm({...newResourceForm, name: e.target.value})} /></div>
                
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Cantidad</label>
                        <input type="number" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newResourceForm.quantity} onChange={e => setNewResourceForm({...newResourceForm, quantity: Number(e.target.value)})} />
                    </div>
                    {newResourceType === ResourceType.MATERIAL && (
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Unidad Medida</label>
                            <input type="text" placeholder="Ej. Litros" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newResourceForm.unitOfMeasure || ''} onChange={e => setNewResourceForm({...newResourceForm, unitOfMeasure: e.target.value})} />
                        </div>
                    )}
                </div>

                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Zona(s) Asignada(s)</label>
                    <ZoneMultiSelect 
                        selectedZones={newResourceForm.assignedZones || []}
                        onChange={(zones) => setNewResourceForm({...newResourceForm, assignedZones: zones})}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center"><LinkIcon size={12} className="mr-1"/> SKU (Opcional)</label>
                    <input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none font-mono text-sm" value={newResourceForm.externalId || ''} onChange={e => setNewResourceForm({...newResourceForm, externalId: e.target.value})} />
                </div>

                {newResourceType === ResourceType.EQUIPMENT && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Trabajador Responsable (para constancia)</label>
                      <select 
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                        value={equipmentResponsibleWorkerId} 
                        onChange={e => setEquipmentResponsibleWorkerId(e.target.value)}
                      >
                        <option value="">Seleccionar trabajador...</option>
                        {unit.resources
                          .filter(r => r.type === ResourceType.PERSONNEL)
                          .map(worker => (
                            <option key={worker.id} value={worker.id}>
                              {worker.name} {worker.dni ? `(DNI: ${worker.dni})` : '(Sin DNI)'}
                            </option>
                          ))}
                      </select>
                    </div>

                    {equipmentResponsibleWorkerId && (
                      <div className="flex items-center space-x-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                        <input 
                          type="checkbox" 
                          id="generateEquipmentConstancy" 
                          checked={generateEquipmentConstancy} 
                          onChange={(e) => setGenerateEquipmentConstancy(e.target.checked)}
                          className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                        />
                        <label htmlFor="generateEquipmentConstancy" className="text-sm text-slate-700 cursor-pointer">
                          <span className="font-medium">Generar constancia de entrega de maquinaria en PDF</span>
                          <span className="block text-xs text-slate-500 mt-0.5">
                            Se generará una constancia con compromiso de uso adecuado y cuidado
                          </span>
                        </label>
                      </div>
                    )}
                  </>
                )}

                <button
                  type="button"
                  disabled={isAddingLogisticsResource}
                  onClick={handleAddResource}
                  className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isAddingLogisticsResource ? 'Guardando…' : 'Registrar'}
                </button>
             </div>
          </div>
        </div>
      )}
      
      {/* 10. Maintenance Modal (Triggered by maintenanceResource state) */}
      {maintenanceResource && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-orange-500 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><Wrench className="mr-2 shrink-0" size={18}/> <span className="truncate">Registrar Mantenimiento</span></h3>
                <button onClick={() => setMaintenanceResource(null)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <p className="text-sm text-slate-600">Equipo: <span className="font-bold">{maintenanceResource.name}</span></p>
                <div className="grid grid-cols-2 gap-4">
                    <div><label className="block text-sm font-medium text-slate-700 mb-1">Fecha</label><DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newMaintenanceForm.date} onChange={date => setNewMaintenanceForm({...newMaintenanceForm, date})} /></div>
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Tipo</label>
                        <select className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newMaintenanceForm.type} onChange={e => setNewMaintenanceForm({...newMaintenanceForm, type: e.target.value})}>
                            <option value="Preventivo">Preventivo</option>
                            <option value="Correctivo">Correctivo</option>
                            <option value="Supervision">Supervisión</option>
                            <option value="Calibracion">Calibración</option>
                        </select>
                    </div>
                </div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Descripción</label><textarea className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newMaintenanceForm.description} onChange={e => setNewMaintenanceForm({...newMaintenanceForm, description: e.target.value})} /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Técnico / Proveedor</label><input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={newMaintenanceForm.technician} onChange={e => setNewMaintenanceForm({...newMaintenanceForm, technician: e.target.value})} /></div>
                
                {/* Responsibles Selection */}
                <div>
                   <label className="block text-sm font-medium text-slate-700 mb-2">Responsables / Involucrados</label>
                   <div className="border border-slate-200 rounded-lg max-h-32 overflow-y-auto p-2 bg-slate-50 space-y-1">
                      {availableStaff.map(s => (
                          <div key={s.id} onClick={() => toggleMaintenanceResponsible(s.id)} className={`flex items-center p-1.5 rounded cursor-pointer ${newMaintenanceResponsibles.includes(s.id) ? 'bg-orange-100' : 'hover:bg-slate-100'}`}>
                              <div className={`w-3 h-3 border rounded mr-2 ${newMaintenanceResponsibles.includes(s.id) ? 'bg-orange-600 border-orange-600' : 'border-slate-300 bg-white'}`}></div>
                              <span className="text-xs text-slate-700">{s.name}</span>
                          </div>
                      ))}
                   </div>
                </div>

                 {/* Image Upload for Maintenance */}
                 <div>
                   <label className="block text-sm font-medium text-slate-700 mb-1">Fotos (Evidencias)</label>
                   <div className="flex gap-2">
                     <input type="text" className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm" placeholder="URL..." value={newMaintenanceImageUrl} onChange={e => setNewMaintenanceImageUrl(e.target.value)} />
                      <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                        <Camera size={20} className="text-slate-600"/>
                        <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForMaintenance} />
                      </label>
                     <button onClick={handleAddImageToMaintenance} disabled={!newMaintenanceImageUrl} className="bg-slate-100 p-2 rounded hover:bg-slate-200 disabled:opacity-50"><Plus size={20}/></button>
                   </div>
                   {newMaintenanceImages.length > 0 && (
                     <div className="flex gap-2 mt-2 overflow-x-auto pb-2">
                       {newMaintenanceImages.map((img, i) => (
                         <div key={i} className="w-12 h-12 shrink-0 relative group">
                            <SafeImage 
                              src={img} 
                              className="w-full h-full object-cover rounded border border-slate-200" 
                              alt="ev"
                              bucket="unit-images"
                              onClick={() => {
                                setImageModalUrl(img);
                                setShowImageModal(true);
                              }}
                            />
                            <button onClick={() => setNewMaintenanceImages(newMaintenanceImages.filter((_, idx) => idx !== i))} className="absolute top-0 right-0 bg-red-500 text-white p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"><X size={10} /></button>
                         </div>
                       ))}
                     </div>
                   )}
                </div>

                <button onClick={handleAddMaintenance} className="w-full bg-orange-600 text-white py-2.5 rounded-lg font-medium hover:bg-orange-700 transition-colors mt-2">Guardar Registro</button>
             </div>
          </div>
        </div>
      )}

      {/* 11. Edit Log Modal */}
      {editingLog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-md md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
             {/* Header fijo para móvil */}
             <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
                <h3 className="font-bold text-base md:text-lg flex items-center min-w-0"><Edit2 className="mr-2 shrink-0" size={18}/> <span className="truncate">Editar Registro</span></h3>
                <button onClick={() => setEditingLog(null)} className="text-white/80 hover:text-white shrink-0 ml-2"><X size={20} /></button>
             </div>
             <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Fecha</label><DateInput className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={editingLog.date} onChange={date => setEditingLog({...editingLog, date})} /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Descripción</label><textarea className="w-full border border-slate-300 rounded-lg p-2 outline-none h-24" value={editingLog.description} onChange={e => setEditingLog({...editingLog, description: e.target.value})} /></div>
                
                 {/* Responsible Selection in Edit Log */}
                 <div>
                   <label className="block text-sm font-medium text-slate-700 mb-2">Responsables / Involucrados</label>
                   <div className="border border-slate-200 rounded-lg max-h-32 overflow-y-auto p-2 bg-slate-50 space-y-1">
                      <p className="text-xs text-slate-400 uppercase font-bold px-1">Staff Gestión</p>
                      {availableStaff.map(s => (
                          <div key={s.id} onClick={() => toggleEditLogResponsible(s.id)} className={`flex items-center p-1.5 rounded cursor-pointer ${editingLog.responsibleIds?.includes(s.id) ? 'bg-blue-100' : 'hover:bg-slate-100'}`}>
                              <div className={`w-3 h-3 border rounded mr-2 ${editingLog.responsibleIds?.includes(s.id) ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}></div>
                              <span className="text-xs text-slate-700">{s.name}</span>
                          </div>
                      ))}
                      <p className="text-xs text-slate-400 uppercase font-bold px-1 mt-2">Personal Unidad</p>
                      {personnel.map(p => (
                          <div key={p.id} onClick={() => toggleEditLogResponsible(p.id)} className={`flex items-center p-1.5 rounded cursor-pointer ${editingLog.responsibleIds?.includes(p.id) ? 'bg-blue-100' : 'hover:bg-slate-100'}`}>
                              <div className={`w-3 h-3 border rounded mr-2 ${editingLog.responsibleIds?.includes(p.id) ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}></div>
                              <span className="text-xs text-slate-700">{p.name}</span>
                          </div>
                      ))}
                   </div>
                </div>

                <div>
                   <label className="block text-sm font-medium text-slate-700 mb-1">Agregar Fotos</label>
                   <div className="flex gap-2">
                     <input type="text" className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm" placeholder="URL..." value={newLogImageUrl} onChange={e => setNewLogImageUrl(e.target.value)} />
                      <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                        <Camera size={20} className="text-slate-600"/>
                        <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForLog} />
                      </label>
                     <button onClick={handleAddImageToLog} className="bg-slate-100 p-2 rounded hover:bg-slate-200"><Plus size={20}/></button>
                   </div>
                   {editingLog.images && (
                     <div className="flex gap-2 mt-2 overflow-x-auto pb-2">
                       {editingLog.images.map((img, i) => (
                         <div key={i} className="w-12 h-12 shrink-0 relative group">
                            <SafeImage 
                              src={img} 
                              className="w-full h-full object-cover rounded border border-slate-200" 
                              alt="ev"
                              bucket="unit-images"
                              onClick={() => {
                                setImageModalUrl(img);
                                setShowImageModal(true);
                              }}
                            />
                            <button onClick={() => setEditingLog({...editingLog, images: editingLog.images?.filter((_, idx) => idx !== i)})} className="absolute top-0 right-0 bg-red-500 text-white p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"><X size={10} /></button>
                         </div>
                       ))}
                     </div>
                   )}
                </div>
                <button 
                  onClick={handleUpdateLog} 
                  disabled={isSavingWorker}
                  className={`w-full py-2.5 rounded-lg font-medium transition-colors mt-2 ${
                    isSavingWorker 
                      ? 'bg-slate-400 text-white cursor-not-allowed' 
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {isSavingWorker ? 'Guardando...' : 'Guardar Cambios'}
                </button>
             </div>
          </div>
        </div>
      )}

      {/* Modal: Supervisión Nocturna */}
      {showNightSupervisionModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[100] p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-lg p-0 md:p-6 max-w-6xl w-full h-full md:h-auto md:max-h-[90vh] flex flex-col">
            {/* Header fijo para móvil */}
            <div className="flex justify-between items-center p-4 md:p-0 mb-4 md:mb-6 shrink-0 sticky top-0 bg-white z-10 border-b md:border-b-0 pb-4 md:pb-0">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg md:text-2xl font-bold text-gray-900 flex items-center gap-2">
                  <Moon className="w-5 h-5 md:w-6 md:h-6 shrink-0" />
                  <span className="truncate">Supervisión Nocturna{window.innerWidth >= 768 ? ` - ${unit.name}` : ''}</span>
                </h2>
                <p className="text-xs md:text-sm text-gray-600 mt-1 hidden md:block">Reportes de supervisión nocturna para esta unidad</p>
                <p className="text-xs text-gray-600 mt-1 md:hidden truncate">{unit.name}</p>
              </div>
              <button
                onClick={() => {
                  setShowNightSupervisionModal(false);
                  setSelectedShift(null);
                  setShiftCalls([]);
                  setShiftCameraReviews([]);
                }}
                className="text-gray-400 hover:text-gray-600 shrink-0 ml-2"
              >
                <X className="w-5 h-5 md:w-6 md:h-6" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto px-4 md:px-0">

            {loadingNightSupervision ? (
              <div className="text-center py-8">
                <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                <p className="mt-2 text-gray-600">Cargando...</p>
              </div>
            ) : selectedShift ? (
              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => {
                      setSelectedShift(null);
                      setShiftCalls([]);
                      setShiftCameraReviews([]);
                    }}
                    className="text-blue-600 hover:text-blue-800 flex items-center gap-2"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Volver a lista
                  </button>
                </div>

                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">
                    Turno del {formatDateFromString(selectedShift.date)}
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div>
                      <span className="text-gray-600">Supervisor:</span>
                      <p className="font-medium">{selectedShift.supervisor_name}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Horario:</span>
                      <p className="font-medium">{selectedShift.shift_start} - {selectedShift.shift_end}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Completitud:</span>
                      <p className="font-medium">{selectedShift.completion_percentage}%</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Estado:</span>
                      <p className="font-medium">{selectedShift.status}</p>
                    </div>
                  </div>
                </div>

                {/* Llamadas a Trabajadores */}
                <div className="bg-white border rounded-lg p-4">
                  <h4 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Phone className="w-5 h-5" />
                    Llamadas a Trabajadores ({shiftCalls.length})
                  </h4>
                  {shiftCalls.length === 0 ? (
                    <p className="text-gray-500 text-center py-4">No hay llamadas registradas</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-3 py-2 text-left">Trabajador</th>
                            <th className="px-3 py-2 text-left">Llamada #</th>
                            <th className="px-3 py-2 text-left">Hora Programada</th>
                            <th className="px-3 py-2 text-left">Hora Real</th>
                            <th className="px-3 py-2 text-center">Contestó</th>
                            <th className="px-3 py-2 text-center">Foto Recibida</th>
                            <th className="px-3 py-2 text-left">Observaciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {shiftCalls.map((call) => (
                            <tr key={call.id} className="border-b">
                              <td className="px-3 py-2">{call.worker_name}</td>
                              <td className="px-3 py-2">{call.call_number}</td>
                              <td className="px-3 py-2">{call.scheduled_time}</td>
                              <td className="px-3 py-2">{call.actual_time || '-'}</td>
                              <td className="px-3 py-2 text-center">
                                {call.answered ? (
                                  <CheckCircle className="w-5 h-5 text-green-600 mx-auto" />
                                ) : (
                                  <XCircle className="w-5 h-5 text-red-600 mx-auto" />
                                )}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {call.photo_received ? (
                                  <CheckCircle className="w-5 h-5 text-green-600 mx-auto" />
                                ) : (
                                  <XCircle className="w-5 h-5 text-red-600 mx-auto" />
                                )}
                              </td>
                              <td className="px-3 py-2 text-xs text-gray-600">{call.notes || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Revisiones de Cámaras */}
                <div className="bg-white border rounded-lg p-4">
                  <h4 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Camera className="w-5 h-5" />
                    Revisiones de Cámaras ({shiftCameraReviews.length}/3)
                  </h4>
                  {shiftCameraReviews.length === 0 ? (
                    <p className="text-gray-500 text-center py-4">No hay revisiones registradas</p>
                  ) : (
                    <div className="space-y-4">
                      {shiftCameraReviews.map((review) => (
                        <div key={review.id} className="border rounded-lg p-4">
                          <div className="flex justify-between items-start mb-3">
                            <div>
                              <h5 className="font-semibold text-gray-900">Revisión #{review.review_number}</h5>
                              <p className="text-sm text-gray-600">
                                Programada: {review.scheduled_time} | 
                                Real: {review.actual_time || 'No registrada'}
                              </p>
                            </div>
                          </div>
                          {review.screenshot_url && (
                            <div className="mt-3">
                              <img
                                src={review.screenshot_url}
                                alt={`Revisión ${review.review_number}`}
                                className="w-full max-w-md h-auto rounded cursor-pointer hover:opacity-90 transition-opacity"
                                onClick={() => {
                                  closeAllModalsExcept('image');
                                  setImageModalUrl(review.screenshot_url || null);
                                  setShowImageModal(true);
                                }}
                                title="Click para ver en tamaño completo"
                              />
                              <button
                                onClick={() => {
                                  closeAllModalsExcept('image');
                                  setImageModalUrl(review.screenshot_url || null);
                                  setShowImageModal(true);
                                }}
                                className="text-xs text-blue-600 hover:text-blue-800 mt-1 flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" />
                                Ver foto completa
                              </button>
                            </div>
                          )}
                          {review.notes && (
                            <div className="mt-3">
                              <p className="text-sm font-medium text-gray-700">Observaciones:</p>
                              <p className="text-sm text-gray-600 mt-1">{review.notes}</p>
                            </div>
                          )}
                          {review.non_conformity && (
                            <div className="mt-3 bg-red-50 border border-red-200 rounded p-2">
                              <p className="text-sm font-medium text-red-800">No Conformidad</p>
                              {review.non_conformity_description && (
                                <p className="text-sm text-red-700 mt-1">{review.non_conformity_description}</p>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div>
                {nightSupervisionShifts.length === 0 ? (
                  <div className="text-center py-8">
                    <Moon className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                    <p className="text-gray-600">No hay turnos de supervisión nocturna registrados para esta unidad</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Turnos Registrados</h3>
                    {nightSupervisionShifts.map((shift) => (
                      <div
                        key={shift.id}
                        className="border rounded-lg p-4 hover:bg-gray-50 cursor-pointer transition-colors"
                        onClick={() => loadShiftDetails(shift)}
                      >
                        <div className="flex justify-between items-center">
                          <div>
                            <h4 className="font-semibold text-gray-900">
                              Turno del {formatDateFromString(shift.date)}
                            </h4>
                            <p className="text-sm text-gray-600">
                              Supervisor: {shift.supervisor_name} | 
                              Completitud: {shift.completion_percentage}% | 
                              Estado: {shift.status}
                            </p>
                          </div>
                          <ChevronRight className="w-5 h-5 text-gray-400" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Ver Imagen Completa - Funciona para imágenes de unidad y fotos de supervisión */}
      {/* Este modal tiene z-index más alto porque puede abrirse desde otros modales */}
      {showImageModal && imageModalUrl && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-90 flex items-center justify-center z-[220]" 
          onClick={() => {
            closeAllModalsExcept();
            setShowImageModal(false);
          }}
        >
          <div className="relative max-w-7xl max-h-[90vh] w-full h-full flex items-center justify-center p-4">
            {/* Botón cerrar */}
            <button
              className="absolute top-4 right-4 bg-white/90 text-black rounded-full p-2 hover:bg-white z-10 shadow-lg transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setShowImageModal(false);
              }}
            >
              <X size={24} />
            </button>
            
            {/* Navegación entre imágenes (solo si hay múltiples imágenes de la unidad) */}
            {unit.images && unit.images.length > 1 && unit.images.includes(imageModalUrl) && (
              <>
                <button
                  className="absolute left-4 bg-white/90 text-black rounded-full p-3 hover:bg-white z-10 shadow-lg transition-colors"
                  onClick={(e) => {
                    e.stopPropagation();
                    const currentIndex = unit.images.findIndex(img => img === imageModalUrl);
                    const prevIndex = currentIndex > 0 ? currentIndex - 1 : unit.images.length - 1;
                    setImageModalUrl(unit.images[prevIndex]);
                  }}
                  title="Imagen anterior"
                >
                  <ChevronLeft size={24} />
                </button>
                <button
                  className="absolute right-4 bg-white/90 text-black rounded-full p-3 hover:bg-white z-10 shadow-lg transition-colors"
                  onClick={(e) => {
                    e.stopPropagation();
                    const currentIndex = unit.images.findIndex(img => img === imageModalUrl);
                    const nextIndex = currentIndex < unit.images.length - 1 ? currentIndex + 1 : 0;
                    setImageModalUrl(unit.images[nextIndex]);
                  }}
                  title="Imagen siguiente"
                >
                  <ChevronRight size={24} />
                </button>
                
                {/* Indicador de imagen actual */}
                <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded-full text-sm z-10 backdrop-blur-sm">
                  {unit.images.findIndex(img => img === imageModalUrl) + 1} / {unit.images.length}
                </div>
              </>
            )}
            
            {/* Imagen */}
            <SafeImage
              src={imageModalUrl}
              alt="Imagen completa"
              className="max-w-full max-h-full object-contain rounded-lg shadow-2xl cursor-default"
              bucket="unit-images"
              onClick={(e) => e.stopPropagation()}
              fallback={
                <div className="max-w-full max-h-full flex items-center justify-center bg-slate-800 rounded-lg p-8">
                  <div className="text-white text-center">
                    <Camera size={48} className="mx-auto mb-4 opacity-50" />
                    <p className="text-lg">Imagen no disponible</p>
                  </div>
                </div>
              }
              onError={() => {
                console.error('Error al cargar imagen en modal:', imageModalUrl);
              }}
            />
          </div>
        </div>
      )}

      {/* Required Positions Modal */}
      {showRequiredPositionsModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-blue-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center">
              <h3 className="font-bold text-lg flex items-center">
                <Briefcase className="mr-2" size={20} />
                {editingRequiredPosition ? 'Editar Puesto Requerido' : 'Agregar Puesto Requerido'}
              </h3>
              <button type="button" onClick={closeRequiredPositionModal} className="text-white/80 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Puesto <span className="text-red-500">*</span>
                </label>
                <select
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={requiredPositionForm.positionId}
                  disabled={savingRequiredPosition}
                  onChange={(e) => {
                    setRequiredPositionError(null);
                    setRequiredPositionForm({
                      ...requiredPositionForm,
                      positionId: e.target.value,
                    });
                  }}
                >
                  <option value="">Seleccionar puesto...</option>
                  {requiredPositionForm.positionId && !positions.some(p => p.id === requiredPositionForm.positionId) && (
                    <option value={requiredPositionForm.positionId}>
                      {editingRequiredPosition?.positionName || 'Puesto actual'}
                    </option>
                  )}
                  {positions.filter(p => p.isActive || p.id === requiredPositionForm.positionId).map(position => (
                    <option key={position.id} value={position.id}>{position.name}</option>
                  ))}
                </select>
                {positions.length === 0 && (
                  <div className="text-xs text-slate-500 mt-1">
                    <p>No hay puestos definidos.</p>
                    <p className="mt-1 text-amber-600">
                      Si sabes que existen puestos en la base de datos, verifica tu conexión y sesión de Supabase Auth.
                    </p>
                    <p className="mt-1">
                      Configúralos en Configuración → Gestión de Puestos.
                    </p>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Cantidad Requerida <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={savingRequiredPosition}
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={requiredPositionForm.quantity}
                  onChange={(e) => {
                    setRequiredPositionError(null);
                    const parsed = parseInt(e.target.value, 10);
                    setRequiredPositionForm({
                      ...requiredPositionForm,
                      quantity: Number.isFinite(parsed) ? parsed : 1,
                    });
                  }}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Turno <span className="text-slate-400 text-xs">(Opcional)</span>
                </label>
                <select
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={requiredPositionForm.shift || ''}
                  disabled={savingRequiredPosition}
                  onChange={(e) => {
                    setRequiredPositionError(null);
                    setRequiredPositionForm({
                      ...requiredPositionForm,
                      shift: e.target.value || undefined,
                    });
                  }}
                >
                  <option value="">Todos los turnos</option>
                  <option value="Day">Mañana (Day)</option>
                  <option value="Afternoon">Tarde (Afternoon)</option>
                  <option value="Night">Noche (Night)</option>
                </select>
                <p className="text-xs text-slate-500 mt-1">
                  Si se especifica un turno, solo se contarán trabajadores asignados a ese turno para cubrir este requerimiento.
                </p>
              </div>
              {requiredPositionError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {requiredPositionError}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end space-x-3">
              <button
                type="button"
                onClick={closeRequiredPositionModal}
                disabled={savingRequiredPosition}
                className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => { void handleSaveRequiredPosition(); }}
                disabled={savingRequiredPosition}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center disabled:opacity-60"
              >
                {savingRequiredPosition ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Save size={16} className="mr-2" />}
                {savingRequiredPosition ? 'Guardando...' : editingRequiredPosition ? 'Guardar Cambios' : 'Agregar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Documents Management Modal */}
      {showDocumentsModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-0 md:p-4">
          <div className="bg-white rounded-none md:rounded-xl shadow-xl w-full h-full md:h-auto md:max-w-2xl md:max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
            {/* Header */}
            <div className="bg-blue-600 text-white px-4 md:px-6 py-3 md:py-4 rounded-t-none md:rounded-t-xl flex justify-between items-center flex-shrink-0 min-h-[60px] w-full">
              <h3 className="font-bold text-base md:text-lg flex items-center min-w-0">
                <FileText className="mr-2 shrink-0" size={18}/> 
                <span className="truncate">Gestionar Documentos</span>
              </h3>
              <button onClick={() => setShowDocumentsModal(false)} className="text-white/80 hover:text-white shrink-0 ml-2">
                <X size={20} />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
              {/* Upload Form */}
              <div className="border border-slate-200 rounded-lg p-4 bg-slate-50">
                <h4 className="font-semibold text-slate-800 mb-3 flex items-center">
                  <Upload size={16} className="mr-2" /> Subir Nuevo Documento
                </h4>
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Documento *</label>
                    <input
                      type="text"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                      value={newDocumentName}
                      onChange={(e) => setNewDocumentName(e.target.value)}
                      placeholder="Ej: Contrato de Servicio 2024"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Descripción (opcional)</label>
                    <textarea
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none h-20"
                      value={newDocumentDescription}
                      onChange={(e) => setNewDocumentDescription(e.target.value)}
                      placeholder="Descripción del documento..."
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Archivo *</label>
                    <input
                      type="file"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setSelectedDocumentFile(e.target.files[0]);
                        }
                      }}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.jpg,.jpeg,.png"
                    />
                    {selectedDocumentFile && (
                      <p className="text-xs text-slate-500 mt-1">
                        Archivo seleccionado: {selectedDocumentFile.name} ({formatFileSize(selectedDocumentFile.size)})
                      </p>
                    )}
                  </div>
                  <button
                    onClick={handleUploadDocument}
                    disabled={uploadingDocument || !selectedDocumentFile || !newDocumentName.trim()}
                    className={`w-full py-2.5 rounded-lg font-medium transition-colors ${
                      uploadingDocument || !selectedDocumentFile || !newDocumentName.trim()
                        ? 'bg-slate-400 text-white cursor-not-allowed'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {uploadingDocument ? 'Subiendo...' : 'Subir Documento'}
                  </button>
                </div>
              </div>

              {/* Existing Documents */}
              <div>
                <h4 className="font-semibold text-slate-800 mb-3 flex items-center">
                  <FileText size={16} className="mr-2" /> Documentos Existentes ({unit.documents?.length || 0})
                </h4>
                {unit.documents && unit.documents.length > 0 ? (
                  <div className="space-y-2">
                    {unit.documents.map((doc) => (
                      <div key={doc.id} className="border border-slate-200 rounded-lg p-3 bg-white flex items-center justify-between">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                            <FileText size={20} className="text-blue-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-slate-800 truncate">{doc.name}</p>
                            <p className="text-xs text-slate-500">
                              {formatFileSize(doc.fileSize)} • {new Date(doc.uploadedAt).toLocaleDateString('es-PE')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleDownloadDocument(doc)}
                            className="text-blue-600 hover:text-blue-700 p-2 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Descargar"
                          >
                            <Download size={18} />
                          </button>
                          <button
                            onClick={() => handleDeleteDocument(doc.id)}
                            className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg transition-colors"
                            title="Eliminar"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400 text-center py-4">No hay documentos subidos aún</p>
                )}
              </div>
             </div>
          </div>
        </div>
      )}

      {workerToTransfer && (
        <TransferWorkerModal
          worker={workerToTransfer}
          fromUnit={{ id: unit.id, name: unit.name, clientName: unit.clientName }}
          onClose={() => setWorkerToTransfer(null)}
          onTransferred={(result) => {
            onPersonnelMoved?.(result);
            setExpandedPersonnel((id) => (id === result.worker.id ? null : id));
            setSelectedPersonnelIds((ids) => ids.filter((id) => id !== result.worker.id));
            const message = result.mode === 'swap'
              ? `${result.worker.name} y ${result.swappedWorker?.name || 'el otro trabajador'} se intercambiaron de unidad, con todo su historial.`
              : `${result.worker.name} fue trasladado a otra unidad con su historial de contratos, incrementos, capacitaciones y dotaciones.`;
            setNotification({ type: 'success', message });
            setTimeout(() => setNotification(null), 5000);
            setWorkerToTransfer(null);
          }}
        />
      )}

      {/* Modal de Confirmación de Cese */}
      {cesadoRehireWorker && (
        <RehireWorkerModal
          personnel={{ ...cesadoRehireWorker, originalUnitId: unit.id, originalUnitName: unit.name }}
          units={rehireUnits.length > 0 ? rehireUnits : [unit]}
          successor={cesadoRehireSuccessor}
          submitting={rehiringWorker}
          onClose={() => {
            if (rehiringWorker) return;
            setCesadoRehireWorker(null);
          }}
          onConfirm={async (input) => {
            const target = rehireUnits.find((item) => item.id === input.targetUnitId) || (input.targetUnitId === unit.id ? unit : null);
            if (!target) {
              setNotification({ type: 'error', message: 'Seleccione la unidad de la nueva relación laboral.' });
              setTimeout(() => setNotification(null), 4000);
              return;
            }
            setRehiringWorker(true);
            try {
              const { rehirePersonnel } = await import('../services/workerRehireService');
              const result = await rehirePersonnel(
                { ...cesadoRehireWorker, originalUnitId: unit.id, originalUnitName: unit.name },
                input,
                { unit: target, usuarioOf: currentUser?.email || currentUser?.name || null },
              );
              const refreshedCurrent = await unitsService.getById(unit.id);
              if (refreshedCurrent && onUpdate) await onUpdate(refreshedCurrent);
              if (target.id !== unit.id) {
                const refreshedTarget = await unitsService.getById(target.id);
                if (refreshedTarget && onUpdate) await onUpdate(refreshedTarget);
              }
              const enqueueNote = result.enqueued
                ? 'Quedó en la cola de Envío Opalosis.'
                : `La alta se creó, pero no se encoló en Opalosis: ${result.enqueueWarning || 'revise Envío Opalosis.'}`;
              setNotification({ type: 'success', message: `${cesadoRehireWorker.name} fue recontratado en ${target.name}. Este cese permanece. ${enqueueNote}` });
              setTimeout(() => setNotification(null), 7000);
              setCesadoRehireWorker(null);
            } catch (error) {
              console.error('Error al recontratar trabajador:', error);
              setNotification({ type: 'error', message: error instanceof Error ? error.message : 'No se pudo recontratar al trabajador.' });
              setTimeout(() => setNotification(null), 6000);
            } finally {
              setRehiringWorker(false);
            }
          }}
        />
      )}

      {showTerminateModal && selectedWorkerForTermination && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-800">Confirmar Cese de Trabajador</h3>
              <button
                onClick={() => {
                  setShowTerminateModal(false);
                  setSelectedWorkerForTermination(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="mb-4">
              <p className="text-sm text-slate-600 mb-4">
                {selectedWorkerForTermination.archived
                  ? <>Edite el cese de <strong>{selectedWorkerForTermination.name}</strong>. La ficha sigue en el archivo histórico.</>
                  : <>Va a cesar a <strong>{selectedWorkerForTermination.name}</strong>. Si el contrato se renovó, no corresponde este paso: el trabajador sigue activo. El cese puede registrarse en cualquier momento y pide la fecha, el motivo y el detalle que el motivo exija.</>
                }
              </p>
              
              <div className="mb-4">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Fecha de cese *
                </label>
                <DateInput
                  value={terminationDate}
                  onChange={setTerminationDate}
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <TerminationReasonFields
                preset={terminationReasonPreset}
                detail={terminationDetail}
                onPresetChange={setTerminationReasonPreset}
                onDetailChange={setTerminationDetail}
              />
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowTerminateModal(false);
                  setSelectedWorkerForTermination(null);
                }}
                className="flex-1 py-2 px-4 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
                disabled={isTerminating}
              >
                Cancelar
              </button>
              <button
                onClick={async () => {
                  if (!selectedWorkerForTermination || !onUpdate) return;
                  const reasonError = terminationReasonError(terminationReasonPreset, terminationDetail);
                  if (reasonError) {
                    setNotification({ type: 'error', message: reasonError });
                    setTimeout(() => setNotification(null), 4000);
                    return;
                  }
                  const terminationReason = buildTerminationReason(terminationReasonPreset);
                  const terminationDetailValue = terminationDetail.trim() || null;
                  
                  // Marcar que hay un proceso de cese en curso para evitar conflictos
                  isTerminatingRef.current = true;
                  setIsTerminating(true);
                  try {
                    const { resourcesService } = await import('../services/resourcesService');
                    const { contractService } = await import('../services/contractService');
                    
                    // Si el trabajador ya está archivado, solo cambiar el estado
                    if (selectedWorkerForTermination.archived) {
                      const updateData: any = {
                        personnelStatus: 'cesado',
                        terminationReason,
                        terminationDetail: terminationDetailValue,
                      };
                      
                      // Si se cambia la fecha de cese, actualizarla también
                      if (terminationDate) {
                        updateData.endDate = terminationDate;
                      }
                      
                      await resourcesService.update(selectedWorkerForTermination.id, updateData);
                    } else {
                      // Si no está archivado, es un cese nuevo
                      // Intentar finalizar el contrato activo si existe (no bloquear si falla)
                      try {
                        const activeContract = await contractService.getActiveContract(selectedWorkerForTermination.id);
                        if (activeContract) {
                          await contractService.finalizeContract(activeContract.id);
                        }
                      } catch (contractError) {
                        // No bloquear el proceso si falla la finalización del contrato
                        console.warn('⚠️ No se pudo finalizar el contrato activo (continuando con el cese):', contractError);
                      }
                      
                      // Actualizar el trabajador según el tipo de cese
                      // IMPORTANTE: Incluir type para que transformResourceToDB procese los campos de personal
                      const updateData: any = {
                        type: ResourceType.PERSONNEL, // Necesario para que transformResourceToDB procese los campos
                        personnelStatus: 'cesado',
                        archived: false,
                        endDate: terminationDate,
                        terminationReason,
                        terminationDetail: terminationDetailValue,
                      };
                      
                      console.log('🔄 [UnitDetail] Actualizando trabajador con datos:', {
                        id: selectedWorkerForTermination.id,
                        name: selectedWorkerForTermination.name,
                        updateData
                      });
                      
                      const updatedResource = await resourcesService.update(selectedWorkerForTermination.id, updateData);
                      
                      console.log('✅ [UnitDetail] Trabajador actualizado, recurso retornado:', {
                        id: updatedResource.id,
                        name: updatedResource.name,
                        personnelStatus: updatedResource.personnelStatus,
                        archived: updatedResource.archived,
                        endDate: updatedResource.endDate
                      });
                    }
                    
                    // Recargar la unidad para reflejar los cambios.
                    // No usar onUpdate: ese guardado reescribe todos los recursos y puede
                    // volver a dejar al cesado como activo en el headcount.
                    console.log('🔄 Recargando unidad para reflejar cambios...');
                    const { unitsService } = await import('../services/unitsService');
                    const refreshedUnit = await unitsService.getById(unit.id);
                    if (refreshedUnit) {
                      console.log('✅ Unidad recargada, actualizando estado local');
                      const reloadedWorker = refreshedUnit.resources.find(r => r.id === selectedWorkerForTermination.id);
                      if (reloadedWorker && (reloadedWorker.personnelStatus || '').toLowerCase() !== 'cesado') {
                        await resourcesService.update(selectedWorkerForTermination.id, {
                          type: ResourceType.PERSONNEL,
                          personnelStatus: 'cesado',
                          archived: selectedWorkerForTermination.archived === true,
                          terminationReason,
                          terminationDetail: terminationDetailValue,
                        });
                      }
                      const nextUnit = {
                        ...refreshedUnit,
                        resources: refreshedUnit.resources.map((resource) =>
                          resource.id === selectedWorkerForTermination.id
                            ? {
                                ...resource,
                                personnelStatus: 'cesado' as const,
                                archived: selectedWorkerForTermination.archived === true,
                                endDate: terminationDate || resource.endDate,
                                terminationReason,
                                terminationDetail: terminationDetailValue,
                              }
                            : resource
                        ),
                      };
                      if (replaceUnitInState) replaceUnitInState(nextUnit);
                      else await onUpdate(nextUnit);
                      
                      // Verificar que el trabajador se actualizó correctamente
                      const updatedWorker = refreshedUnit.resources.find(r => r.id === selectedWorkerForTermination.id);
                      if (updatedWorker) {
                        console.log('✅ Trabajador encontrado en unidad recargada:', {
                          id: updatedWorker.id,
                          name: updatedWorker.name,
                          personnelStatus: updatedWorker.personnelStatus,
                          archived: updatedWorker.archived,
                          endDate: updatedWorker.endDate
                        });
                      } else {
                        console.warn('⚠️ Trabajador no encontrado en unidad recargada');
                      }
                    } else {
                      console.error('❌ No se pudo recargar la unidad');
                    }
                    
                    const isNewTermination = !selectedWorkerForTermination.archived;
                    let noticeType: 'success' | 'info' | 'error' = 'success';
                    let notice = isNewTermination
                      ? 'Trabajador cesado. Queda en Ver Cesados de esta unidad.'
                      : 'Cese actualizado.';

                    if (isNewTermination) {
                      try {
                        const { hrOutboundCeseService } = await import('../services/hrOutboundCeseService');
                        const opalosis = await hrOutboundCeseService.registerAndSend({
                          resourceId: selectedWorkerForTermination.id,
                          opsflowUnitId: unit.id,
                          workerName: selectedWorkerForTermination.name,
                          documento: selectedWorkerForTermination.dni,
                          fechaCese: terminationDate,
                          terminationReason,
                          terminationDetail: terminationDetailValue,
                          personnelStatus: 'cesado',
                          usuarioOf: currentUser?.email || currentUser?.name || null,
                        });
                        notice = `${notice} ${opalosis.userMessage}`;
                        noticeType = opalosis.notificationType;
                      } catch (opalosisError) {
                        console.error('No se pudo enviar el cese a Opalosis:', opalosisError);
                        notice = `${notice} No se pudo enviar la solicitud a Opalosis. El cese en OpsFlow sí quedó registrado.`;
                        noticeType = 'info';
                      }
                    }

                    setNotification({ type: noticeType, message: notice });
                    setTimeout(() => setNotification(null), noticeType === 'success' ? 6000 : 9000);
                    
                    setShowTerminateModal(false);
                    setSelectedWorkerForTermination(null);
                  } catch (error) {
                    console.error('Error al cesar trabajador:', error);
                    setNotification({ 
                      type: 'error', 
                      message: 'Error al cesar el trabajador. Por favor, intente nuevamente.' 
                    });
                    setTimeout(() => setNotification(null), 5000);
                  } finally {
                    setIsTerminating(false);
                    // Permitir que otros procesos continúen después de un breve delay
                    setTimeout(() => {
                      isTerminatingRef.current = false;
                    }, 2000);
                  }
                }}
                className="flex-1 py-2 px-4 rounded-lg font-medium transition-colors bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isTerminating || !terminationDate || !isTerminationReasonComplete(terminationReasonPreset, terminationDetail)}
              >
                {isTerminating ? 'Procesando...' : 'Confirmar cese'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Renovación de Contrato */}
      {showEditAssignedAssetModal && selectedWorkerForAssetEdit && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-800">Editar Activo Asignado</h3>
              <button
                onClick={() => {
                  setShowEditAssignedAssetModal(false);
                  setSelectedWorkerForAssetEdit(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <p className="text-sm text-slate-600 mb-4">
              Trabajador: <strong>{selectedWorkerForAssetEdit.name}</strong>
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Activo</label>
                <input
                  type="text"
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={editAssignedAssetForm.name}
                  onChange={e => setEditAssignedAssetForm({ ...editAssignedAssetForm, name: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Tipo</label>
                <select
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={editAssignedAssetForm.type}
                  onChange={e => setEditAssignedAssetForm({ ...editAssignedAssetForm, type: e.target.value as any })}
                >
                  <option value="EPP">EPP</option>
                  <option value="Uniforme">Uniforme</option>
                  <option value="Tecnologia">Tecnología</option>
                  <option value="Herramienta">Herramienta</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Fecha Entrega</label>
                <DateInput
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={editAssignedAssetForm.dateAssigned}
                  onChange={dateAssigned => setEditAssignedAssetForm({ ...editAssignedAssetForm, dateAssigned })}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">N° Serie (Opcional)</label>
                <input
                  type="text"
                  className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  value={editAssignedAssetForm.serialNumber}
                  onChange={e => setEditAssignedAssetForm({ ...editAssignedAssetForm, serialNumber: e.target.value })}
                />
              </div>

              {isCorporatePhoneAsset(editAssignedAssetForm.name) && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">N° Telefónico (Opcional)</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    value={editAssignedAssetForm.phoneNumber}
                    onChange={e => setEditAssignedAssetForm({ ...editAssignedAssetForm, phoneNumber: e.target.value })}
                    placeholder="Ej. 987654321"
                  />
                </div>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => {
                  setShowEditAssignedAssetModal(false);
                  setSelectedWorkerForAssetEdit(null);
                }}
                className="flex-1 py-2 px-4 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
                disabled={isUpdatingResource}
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveEditedAssignedAsset}
                className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isUpdatingResource || !editAssignedAssetForm.name.trim()}
              >
                {isUpdatingResource ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Renovación / edición de Contrato */}
      {showRenewContractModal && selectedWorkerForRenewal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-800">
                {editingContract ? `Editar contrato #${editingContract.contractNumber}` : 'Renovar Contrato'}
              </h3>
              <button
                onClick={closeRenewContractModal}
                className="text-slate-400 hover:text-slate-600"
                disabled={isRenewingContract}
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="mb-4">
              <p className="text-sm text-slate-600 mb-4">
                {editingContract ? (
                  <>
                    Ajustar el contrato #{editingContract.contractNumber} de <strong>{selectedWorkerForRenewal.name}</strong>.
                    {editingContract.status === 'activo'
                      ? ' Al ser el contrato vigente, el fin, el salario y la condición de trabajo también se actualizan en la ficha.'
                      : ' Este registro ya no es el vigente, así que el cambio queda en el historial.'}
                    {(() => {
                      const history = contractHistory[selectedWorkerForRenewal.id] || [];
                      const first = [...history].sort((a, b) => a.contractNumber - b.contractNumber)[0];
                      return first?.id === editingContract.id
                        ? ' La fecha de inicio de este contrato actualiza el inicio de la relación laboral.'
                        : '';
                    })()}
                  </>
                ) : (
                  <>Renovar contrato de <strong>{selectedWorkerForRenewal.name}</strong></>
                )}
              </p>
              
              {/* Mostrar historial de contratos */}
              {contractHistory[selectedWorkerForRenewal.id] && contractHistory[selectedWorkerForRenewal.id].length > 0 && (
                <div className="mb-4 p-3 bg-slate-50 rounded-lg">
                  <div className="text-xs font-semibold text-slate-700 mb-2">Historial de Contratos:</div>
                  <div className="space-y-1">
                    {contractHistory[selectedWorkerForRenewal.id].map((contract: any) => (
                      <div key={contract.id} className="text-xs text-slate-600">
                        Contrato #{contract.contractNumber}: {contract.startDate} - {contract.endDate} 
                        <span className={`ml-2 px-2 py-0.5 rounded text-xs ${
                          contract.status === 'activo' ? 'bg-green-100 text-green-700' :
                          contract.status === 'renovado' ? 'bg-blue-100 text-blue-700' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {contract.status}
                        </span>
                        {(contract.monthlySalary !== undefined || contract.workConditionAmount !== undefined) && (
                          <span className="ml-2 text-slate-500">
                            • {contract.monthlySalary !== undefined ? `S/ ${Number(contract.monthlySalary).toFixed(2)}` : 'S/ -'}
                            {` | `}
                            {contract.workConditionAmount !== undefined ? `Cond: S/ ${Number(contract.workConditionAmount).toFixed(2)}` : 'Cond: -'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {editingContract ? 'Fecha de inicio *' : 'Fecha de inicio del nuevo contrato *'}
                  </label>
                  <DateInput
                    value={renewContractForm.startDate}
                    onChange={startDate => setRenewContractForm({ ...renewContractForm, startDate })}
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {editingContract ? 'Fecha de fin *' : 'Fecha de fin del nuevo contrato *'}
                  </label>
                  <DateInput
                    value={renewContractForm.endDate}
                    onChange={endDate => setRenewContractForm({ ...renewContractForm, endDate })}
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    required
                    min={renewContractForm.startDate}
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Salario Bruto Mensual (opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={renewContractForm.monthlySalary ?? ''}
                    onChange={(e) => setRenewContractForm({ ...renewContractForm, monthlySalary: e.target.value ? parseFloat(e.target.value) : undefined })}
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Ej: 1800.00"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Condición de Trabajo (movilidad, opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={renewContractForm.workConditionAmount ?? ''}
                    onChange={(e) => setRenewContractForm({ ...renewContractForm, workConditionAmount: e.target.value ? parseFloat(e.target.value) : undefined })}
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Ej: 200.00"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Notas (opcional)
                  </label>
                  <textarea
                    value={renewContractForm.notes}
                    onChange={(e) => setRenewContractForm({ ...renewContractForm, notes: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    rows={3}
                    placeholder="Notas adicionales sobre la renovación..."
                  />
                </div>
              </div>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={closeRenewContractModal}
                className="flex-1 py-2 px-4 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
                disabled={isRenewingContract}
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveContractForm}
                className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isRenewingContract || !renewContractForm.startDate || !renewContractForm.endDate}
              >
                {isRenewingContract
                  ? (editingContract ? 'Guardando...' : 'Renovando...')
                  : (editingContract ? 'Guardar cambios' : 'Renovar Contrato')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

