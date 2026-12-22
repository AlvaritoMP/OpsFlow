
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { LayoutDashboard, Building, Settings, Menu, X, Plus, MapPin, Users, ChevronDown, Trash2, UserPlus, Camera, Image as ImageIcon, Briefcase, LayoutList, Package, Globe, Server, Key, Save, CheckCircle2, ToggleRight, ToggleLeft, Sparkles, Palette, Shield, Lock, FileBarChart, Bell, MessageCircle, Edit2, Archive as ArchiveIcon, Activity, UserCheck, Moon, Search, Inbox, Send, Palmtree, ClipboardList, Boxes, Route, Receipt, Award, PanelLeftClose } from 'lucide-react';
import { Login } from './components/Login';
import {
  Dashboard,
  UnitDetail,
  ControlCenter,
  ClientControlCenter,
  Reports,
  OperationsDashboard,
  StandardAssetsCatalog,
  Retenes,
  NightSupervision,
  SupervisionPlanning,
  Headcount,
  Vacations,
  Trainings,
  Archive,
  WorkersManagement,
  InboundWorkerHandoff,
  AtsPresentations,
  HrOpalosisIngreso,
  InventoryManagement,
  WarehouseRequestsDesk,
  AuditLogs,
  MattermostIncidents,
  ClientBilling,
  QuoteProposals,
  KeepAlivePane,
  ViewFallback,
  ChunkLoadErrorBoundary,
} from './components/lazyAppViews';
import { Unit, UnitStatus, User, UserRole, ManagementStaff, ManagementRole, ResourceType, InventoryApiConfig, PermissionConfig, AppFeature, Client, ClientRepresentative, Position, UnitClass, WorkerTrainingRecordChange } from './types';
import { getApiConfig, saveApiConfig } from './services/inventoryService';
import { getGeminiApiKey, saveGeminiApiKey } from './services/geminiService';
import { getPermissions, savePermissions, FEATURE_LABELS, USER_ROLE_LABELS, checkPermission, canDeleteAttendanceIncidents } from './services/permissionService';
import { useUnits } from './hooks/useUnits';
import { useUsers } from './hooks/useUsers';
import { useManagementStaff } from './hooks/useManagementStaff';
import { useClients } from './hooks/useClients';
import { unitsService } from './services/unitsService';
import { usersService } from './services/usersService';
import { authService } from './services/authService';
import { LogOut, FileText, RefreshCw, Eye, Cake, Download } from 'lucide-react';
import { SafeImage } from './components/SafeImage';
import { DateInput } from './components/DateInput';
import { PositionsManagementSection } from './components/PositionsManagement';
import { vacationAuthorizationRequestService } from './services/vacationAuthorizationRequestService';
import { canActAsVacationAuthorizer } from './services/vacationAuthService';
import { employerCompanyOption } from './utils/hrIntegration';
import { PasswordReset } from './components/PasswordReset';
import { ComplementaryFichaLanding } from './components/ComplementaryFichaLanding';
import { isPublicComplementaryFichaPath } from './services/publicComplementaryFichaService';
import { isPublicHeadcountPath } from './services/publicHeadcountService';
import { PublicHeadcountView } from './components/PublicHeadcountView';
import { isPublicIncidentPath } from './services/publicIncidentService';
import { PublicIncidentForm } from './components/PublicIncidentForm';
import { inboundWorkerHandoffService } from './services/inboundWorkerHandoffService';
import { UNIT_CLASS_DESCRIPTIONS, UNIT_CLASS_LABELS, getDefaultUnitDescription } from './utils/unitClassConfig';
import { filterOperationalUnits, isUnitOperational } from './utils/unitStatus';
import { unitBelongsToLinkedClients } from './utils/unitVisibility';
import { patchUnitView, readUnitView } from './utils/unitViewMemory';
import { HelpPanel, HelpTriggerButton } from './components/HelpPanel';

/** Polling solo para badge de Presentaciones ATS (Recepción ATS quedó en archivo/consulta). */
const ATS_COUNT_POLL_MS = 3 * 60 * 1000;
const VACATION_AUTH_POLL_MS = 3 * 60 * 1000;

function SidebarGroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="pt-3 md:pt-4 pb-1 md:pb-2 px-3 md:px-4 text-xs font-semibold text-slate-600 uppercase tracking-wider first:pt-1 md:first:pt-2">
      {children}
    </div>
  );
}

const App: React.FC = () => {
  const isPublicFichaLanding = isPublicComplementaryFichaPath();
  const isPublicHeadcountLanding = isPublicHeadcountPath();
  const isPublicIncidentLanding = isPublicIncidentPath();
  const isPublicLanding = isPublicFichaLanding || isPublicHeadcountLanding || isPublicIncidentLanding;
  // Estado de autenticación
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(!isPublicLanding);
  const authRequestRef = useRef(0);
  const [appError, setAppError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [navCollapsed, setNavCollapsed] = useState(() => {
    try {
      return localStorage.getItem('opsflow.navCollapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleNavCollapsed = () => {
    setNavCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem('opsflow.navCollapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const [currentView, setCurrentView] = useState<'dashboard' | 'units' | 'settings' | 'control-center' | 'client-control-center' | 'reports' | 'audit-logs' | 'operations-dashboard' | 'assets-catalog' | 'retenes' | 'night-supervision' | 'supervision-planning' | 'headcount' | 'vacations' | 'trainings' | 'archive' | 'workers-management' | 'ats-reception' | 'ats-presentations' | 'hr-opalosis' | 'inventory' | 'warehouse-orders' | 'mattermost' | 'billing' | 'quotes'>('dashboard');
  const [mountedViews, setMountedViews] = useState<Set<string>>(() => new Set(['dashboard']));
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [unitSearchQuery, setUnitSearchQuery] = useState<string>('');
  
  // Estado para manejo de recuperación de contraseña
  const [passwordResetToken, setPasswordResetToken] = useState<string | null>(null);
  
  // Estado para gestión de unidades visibles por usuario CLIENT
  const [showVisibleUnitsModal, setShowVisibleUnitsModal] = useState(false);
  const [selectedUserForUnits, setSelectedUserForUnits] = useState<User | null>(null);
  const [selectedVisibleUnitIds, setSelectedVisibleUnitIds] = useState<string[]>([]);
  const [loadingVisibleUnits, setLoadingVisibleUnits] = useState(false);
  const [availableClientNames, setAvailableClientNames] = useState<string[]>([]); // Nombres de clientes para el usuario seleccionado
  
  // Estado para alertas de cumpleaños
  const [birthdayAlerts, setBirthdayAlerts] = useState<Array<{ name: string; unitName: string; age: number; daysUntil: number }>>([]);
  const [showBirthdayAlerts, setShowBirthdayAlerts] = useState(false);

  const [pendingVacationAuthCount, setPendingVacationAuthCount] = useState(0);
  const [vacationsNavTab, setVacationsNavTab] = useState<'approvals' | undefined>();
  const [trainingsRefresh, setTrainingsRefresh] = useState(0);

  const [atsPresentationPending, setAtsPresentationPending] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  
  // Settings accordion state
  const [settingsSections, setSettingsSections] = useState<Record<string, boolean>>({
    permissions: true, // Abierto por defecto
    branding: false,
    users: false,
    staff: false,
    clients: false,
    integrations: false,
    positions: false,
  });
  
  const toggleSettingsSection = (section: string) => {
    setSettingsSections(prev => ({ ...prev, [section]: !prev[section] }));
  };
  
  // Estado del usuario actual
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  
  // Usar hooks de Supabase (solo cargar si está autenticado)
  const { units, loading: unitsLoading, error: unitsError, createUnit, updateUnit, deleteUnit, loadUnits, hydrateUnit, replaceUnitInState, replacePersonnelResources, applyPersonnelUnitMove, releaseManagementStaffFromUnits } = useUnits(isAuthenticated, currentUser);
  const { users, loading: usersLoading, createUser, updateUser, deleteUser, loadUsers } = useUsers(isAuthenticated);
  const { staff: managementStaff, loading: staffLoading, createStaff, updateStaff, deleteStaff, archiveStaff, loadStaff } = useManagementStaff(isAuthenticated);
  const { clients, loading: clientsLoading, createClient, updateClient, deleteClient, loadClients } = useClients(isAuthenticated);
  
  // Client Management State (solo para admin)
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [clientForm, setClientForm] = useState<{
    name: string;
    ruc: string;
    administeredEmployer: boolean;
    opalosisCompanyId: string;
    showFullLogHistory: boolean;
    representatives: ClientRepresentative[];
  }>({
    name: '',
    ruc: '',
    administeredEmployer: false,
    opalosisCompanyId: '',
    showFullLogHistory: false,
    representatives: [{ name: '', phone: '', email: '' }]
  });

  // New Unit State
  const [showAddUnitModal, setShowAddUnitModal] = useState(false);
  const [newUnitForm, setNewUnitForm] = useState<Partial<Unit>>({
    name: '',
    clientName: '',
    address: '',
    status: UnitStatus.ACTIVE,
    unitClass: 'STANDARD',
  });
  // New Unit Images State
  const [newUnitImages, setNewUnitImages] = useState<string[]>([]);
  const [newUnitImageUrl, setNewUnitImageUrl] = useState('');
  const [isCreatingUnit, setIsCreatingUnit] = useState(false);

  // User Management State
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userForm, setUserForm] = useState<{name: string, email: string, dni: string, password: string, role: UserRole, linkedClientNames: string[], canDeleteAttendanceIncidents: boolean}>({ name: '', email: '', dni: '', password: '', role: 'OPERATIONS', linkedClientNames: [], canDeleteAttendanceIncidents: false });
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState<{userId: string, newPassword: string, confirmPassword: string}>({ userId: '', newPassword: '', confirmPassword: '' });
  const [userOperationLoading, setUserOperationLoading] = useState<{type: 'create' | 'update' | 'delete' | 'password' | null, userId?: string}>({ type: null });
  
  // Management Staff State (Supervisors/Coordinators)
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ManagementStaff | null>(null);
  const [newStaffForm, setNewStaffForm] = useState<Partial<ManagementStaff>>({ 
    name: '', 
    role: 'COORDINATOR', 
    email: '',
    status: 'activo',
    archived: false
  });
  const [newStaffPhotoUrl, setNewStaffPhotoUrl] = useState('');

  // API Config State
  const [apiConfig, setApiConfig] = useState<InventoryApiConfig>(() => {
    const config = getApiConfig();
    // Log reducido - solo en desarrollo
    if (process.env.NODE_ENV === 'development') {
      console.log('📦 Cargando configuración de inventario al iniciar:', config);
    }
    return config;
  });
  const [isInventoryConfigSaved, setIsInventoryConfigSaved] = useState(false);

  // Gemini API Config State
  const [geminiKey, setGeminiKey] = useState<string>(() => {
    const key = getGeminiApiKey() || '';
    // Log reducido - solo en desarrollo
    if (process.env.NODE_ENV === 'development') {
      console.log('📦 Cargando API Key de Gemini al iniciar:', key ? '***' + key.slice(-4) : 'no configurada');
    }
    return key;
  });
  const [isGeminiSaved, setIsGeminiSaved] = useState(false);

  // Google Maps Geocoding API Config State
  const [googleMapsKey, setGoogleMapsKey] = useState<string>('');
  const [isGoogleMapsSaved, setIsGoogleMapsSaved] = useState(false);
  const [isLoadingGoogleMapsKey, setIsLoadingGoogleMapsKey] = useState(true);

  // Cargar API key de Google Maps desde Supabase al iniciar
  useEffect(() => {
    const loadGoogleMapsKey = async () => {
      try {
        const { getGoogleMapsApiKey } = await import('./services/googleMapsService');
        const key = await getGoogleMapsApiKey();
        setGoogleMapsKey(key || '');
      } catch (error) {
        console.error('Error al cargar API key de Google Maps:', error);
        // Fallback a localStorage
        const localKey = localStorage.getItem('GOOGLE_MAPS_API_KEY') || '';
        setGoogleMapsKey(localKey);
      } finally {
        setIsLoadingGoogleMapsKey(false);
      }
    };

    loadGoogleMapsKey();
  }, []);


  // Branding State
  const [companyLogo, setCompanyLogo] = useState<string>(() => {
    const saved = localStorage.getItem('OPSFLOW_LOGO');
    // Validar que no sea un blob URL (no persisten)
    if (saved && !saved.startsWith('blob:')) {
      return saved;
    }
    return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjUwIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0IHdpZHRoPSIxNTAiIGhlaWdodD0iNTAiIGZpbGw9IiNmM2Y0ZjYiLz48dGV4dCB4PSI1MCUiIHk9IjUwJSIgZm9udC1mYW1pbHk9IkFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmaWxsPSIjNjY2IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkeT0iLjNlbSI+TE9HTzwvdGV4dD48L3N2Zz4=';
  });
  const [isLogoSaved, setIsLogoSaved] = useState(false);

  // Cargar logo desde la base de datos al iniciar (si está autenticado)
  useEffect(() => {
    const loadLogoFromDatabase = async () => {
      if (!isAuthenticated) return;
      
      try {
        const { supabase } = await import('./services/supabase');
        const { data, error } = await supabase
          .from('system_settings')
          .select('value')
          .eq('key', 'company_logo')
          .single();
        
        if (error) {
          // Si no existe en BD, usar localStorage como fallback
          const saved = localStorage.getItem('OPSFLOW_LOGO');
          if (saved && !saved.startsWith('blob:')) {
            setCompanyLogo(saved);
          }
          return;
        }
        
        if (data && data.value) {
          // Cargar desde la base de datos
          setCompanyLogo(data.value);
          // Sincronizar con localStorage para caché
          localStorage.setItem('OPSFLOW_LOGO', data.value);
          console.log('✅ Logo cargado desde base de datos');
        }
      } catch (error) {
        console.error('Error al cargar logo desde BD:', error);
        // Fallback a localStorage
        const saved = localStorage.getItem('OPSFLOW_LOGO');
        if (saved && !saved.startsWith('blob:')) {
          setCompanyLogo(saved);
        }
      }
    };
    
    loadLogoFromDatabase();
  }, [isAuthenticated]);

  // Recargar logo cuando cambie en localStorage (para persistencia entre navegaciones)
  useEffect(() => {
    // Limpiar blob URLs guardados (no persisten) - solo al iniciar
    const saved = localStorage.getItem('OPSFLOW_LOGO');
    if (saved && saved.startsWith('blob:')) {
      console.warn('⚠️ Se encontró un blob URL guardado, limpiando...');
      localStorage.removeItem('OPSFLOW_LOGO');
      setCompanyLogo('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjUwIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0IHdpZHRoPSIxNTAiIGhlaWdodD0iNTAiIGZpbGw9IiNmM2Y0ZjYiLz48dGV4dCB4PSI1MCUiIHk9IjUwJSIgZm9udC1mYW1pbHk9IkFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmaWxsPSIjNjY2IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkeT0iLjNlbSI+TE9HTzwvdGV4dD48L3N2Zz4=');
    }
    
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'OPSFLOW_LOGO' && e.newValue) {
        // Validar que no sea un blob URL
        if (!e.newValue.startsWith('blob:')) {
          setCompanyLogo(e.newValue);
        } else {
          console.warn('⚠️ Intento de guardar blob URL, ignorando...');
        }
      } else if (e.key === 'OPSFLOW_LOGO' && !e.newValue) {
        // Si se elimina el logo, usar el por defecto
        const defaultLogo = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjUwIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0IHdpZHRoPSIxNTAiIGhlaWdodD0iNTAiIGZpbGw9IiNmM2Y0ZjYiLz48dGV4dCB4PSI1MCUiIHk9IjUwJSIgZm9udC1mYW1pbHk9IkFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmaWxsPSIjNjY2IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkeT0iLjNlbSI+TE9HTzwvdGV4dD48L3N2Zz4=';
        setCompanyLogo(defaultLogo);
      }
    };
    
    // Escuchar cambios en localStorage (de otras pestañas)
    window.addEventListener('storage', handleStorageChange);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []); // Sin dependencias para evitar loops

  // Permissions State
  const [permissions, setPermissions] = useState<PermissionConfig>(() => {
    const perms = getPermissions();
    // Log reducido - solo en desarrollo
    if (process.env.NODE_ENV === 'development') {
      console.log('📦 Cargando permisos al iniciar');
    }
    return perms;
  });
  const [isPermsSaved, setIsPermsSaved] = useState(false);

  // User / Role Context
  const [showUserMenu, setShowUserMenu] = useState(false);

  // Verificar autenticación al cargar
  useEffect(() => {
    let mounted = true;
    
    if (isPublicFichaLanding || isPublicHeadcountLanding || isPublicIncidentLanding) {
      setAuthLoading(false);
      return;
    }

    const requestId = ++authRequestRef.current;
    const checkAuth = async () => {
      try {
        const dbUser = await authService.getCurrentUser();
        if (!mounted || requestId !== authRequestRef.current) return;
        
        if (dbUser) {
          setCurrentUser(dbUser);
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
        }
      } catch (error: any) {
        console.error('Error verificando autenticación:', error);
        if (!mounted || requestId !== authRequestRef.current) return;
        setAppError(error.message || 'Error al verificar autenticación');
        setIsAuthenticated(false);
      } finally {
        if (mounted && requestId === authRequestRef.current) {
          setAuthLoading(false);
        }
      }
    };

    checkAuth();
    
    // Verificar si hay un token de recuperación de contraseña en la URL
    const hash = window.location.hash;
    if (hash) {
      const params = new URLSearchParams(hash.substring(1)); // Remover el #
      const accessToken = params.get('access_token');
      const type = params.get('type');
      
      if (accessToken && type === 'recovery') {
        console.log('🔑 Token de recuperación de contraseña detectado en la URL');
        setPasswordResetToken(accessToken);
        // Limpiar la URL de forma segura
        try {
          const cleanPath = window.location.pathname || '/';
          const cleanUrl = cleanPath.endsWith('/') && cleanPath !== '/' 
            ? cleanPath.slice(0, -1) 
            : cleanPath;
          window.history.replaceState({}, document.title, cleanUrl);
        } catch (e) {
          console.warn('No se pudo limpiar la URL:', e);
          // Intentar con una URL más simple
          try {
            window.history.replaceState({}, document.title, '/');
          } catch (e2) {
            console.warn('No se pudo limpiar la URL con método alternativo:', e2);
          }
        }
      }
    }
    
    return () => {
      mounted = false;
    };
  }, [isPublicFichaLanding, isPublicHeadcountLanding, isPublicIncidentLanding]);

  // Actualizar currentUser cuando se carguen los usuarios
  useEffect(() => {
    if (isAuthenticated && currentUser && users.length > 0) {
      const userExists = users.find(u => u.id === currentUser.id);
      if (userExists) {
        setCurrentUser(userExists);
      }
    }
  }, [users, isAuthenticated, currentUser?.id]);

  useEffect(() => {
    setMountedViews((prev) => {
      if (prev.has(currentView)) return prev;
      const next = new Set(prev);
      next.add(currentView);
      return next;
    });
  }, [currentView]);

  useEffect(() => {
    if (currentView === 'units' && selectedUnitId) {
      void hydrateUnit(selectedUnitId);
    }
  }, [currentView, selectedUnitId, hydrateUnit]);

  const mainScrollRef = useRef<HTMLDivElement>(null);
  const suspendUnitScrollSave = useRef(false);
  const unitViewRestoredFor = useRef<string | null>(null);
  const previousOpenUnitId = useRef<string | null>(null);

  const rememberUnitsPosition = useCallback(() => {
    if (currentView === 'units' && currentUser?.id && !suspendUnitScrollSave.current) {
      const top = mainScrollRef.current?.scrollTop ?? 0;
      if (selectedUnitId) {
        patchUnitView(currentUser.id, { detailScroll: top, openUnitId: selectedUnitId, lastUnitId: selectedUnitId });
      } else {
        patchUnitView(currentUser.id, { listScroll: top, openUnitId: null });
      }
    }
    suspendUnitScrollSave.current = true;
    window.setTimeout(() => {
      suspendUnitScrollSave.current = false;
    }, 450);
  }, [currentView, currentUser?.id, selectedUnitId]);

  useEffect(() => {
    if (!currentUser?.id) {
      unitViewRestoredFor.current = null;
      previousOpenUnitId.current = null;
      return;
    }
    if (unitViewRestoredFor.current !== currentUser.id) {
      unitViewRestoredFor.current = currentUser.id;
      const saved = readUnitView(currentUser.id);
      previousOpenUnitId.current = saved?.openUnitId ?? null;
      setSelectedUnitId(saved?.openUnitId ?? null);
      return;
    }
    const saved = readUnitView(currentUser.id);
    const switchingUnit = Boolean(
      previousOpenUnitId.current && selectedUnitId && previousOpenUnitId.current !== selectedUnitId
    );
    previousOpenUnitId.current = selectedUnitId;
    patchUnitView(currentUser.id, {
      openUnitId: selectedUnitId,
      ...(selectedUnitId
        ? {
            lastUnitId: selectedUnitId,
            ...(switchingUnit || (saved?.lastUnitId && saved.lastUnitId !== selectedUnitId)
              ? { detailScroll: 0, tab: 'overview' as const, personnelView: 'list' as const }
              : {}),
          }
        : {}),
    });
  }, [selectedUnitId, currentUser?.id]);

  useEffect(() => {
    if (!selectedUnitId || unitsLoading) return;
    if (units.some((unit) => unit.id === selectedUnitId)) return;
    setSelectedUnitId(null);
  }, [selectedUnitId, units, unitsLoading]);

  useEffect(() => {
    suspendUnitScrollSave.current = true;
    const timer = window.setTimeout(() => {
      suspendUnitScrollSave.current = false;
    }, 450);
    return () => window.clearTimeout(timer);
  }, [currentView, selectedUnitId]);

  useEffect(() => {
    const node = mainScrollRef.current;
    if (!node) return;
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => rememberUnitsPosition(), 150);
    };
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      node.removeEventListener('scroll', onScroll);
    };
  }, [rememberUnitsPosition]);

  const selectedUnitHydrated = !selectedUnitId || Boolean(units.find((unit) => unit.id === selectedUnitId)?.detailsHydrated);

  useLayoutEffect(() => {
    if (currentView !== 'units' || !currentUser?.id) return;
    if (selectedUnitId && !selectedUnitHydrated) return;
    const saved = readUnitView(currentUser.id);
    if (!saved) return;
    const top = selectedUnitId
      ? saved.lastUnitId === selectedUnitId
        ? saved.detailScroll
        : 0
      : saved.listScroll;
    const node = mainScrollRef.current;
    if (!node || top <= 0) return;
    const apply = () => {
      node.scrollTop = top;
    };
    apply();
    const frame = requestAnimationFrame(apply);
    return () => cancelAnimationFrame(frame);
  }, [currentView, selectedUnitId, selectedUnitHydrated, currentUser?.id]);

  // Check screen size for responsive sidebar
  useEffect(() => {
    if (!isAuthenticated) return;
    
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize(); // Initial check
    return () => window.removeEventListener('resize', handleResize);
  }, [isAuthenticated]);

  const BIRTHDAY_DISMISS_KEY = 'opsflow.birthdayModal.dismissedDate';
  const BIRTHDAY_SHOWN_KEY = 'opsflow.birthdayModal.autoShownDate';

  const dismissBirthdayAlerts = useCallback(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    try {
      sessionStorage.setItem(BIRTHDAY_DISMISS_KEY, todayKey);
    } catch {
      /* ignore */
    }
    setShowBirthdayAlerts(false);
  }, []);

  // Calcular alertas de cumpleaños cuando se carguen las unidades (solo cumpleaños de hoy)
  useEffect(() => {
    if (!isAuthenticated || !units.length) {
      setBirthdayAlerts([]);
      setShowBirthdayAlerts(false);
      return;
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    let dismissed = false;
    let alreadyAutoShown = false;
    try {
      dismissed = sessionStorage.getItem(BIRTHDAY_DISMISS_KEY) === todayKey;
      alreadyAutoShown = sessionStorage.getItem(BIRTHDAY_SHOWN_KEY) === todayKey;
    } catch {
      /* ignore */
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentYear = today.getFullYear();
    const todayMonth = today.getMonth();
    const todayDate = today.getDate();
    const alerts: Array<{ name: string; unitName: string; age: number; daysUntil: number }> = [];

    filterOperationalUnits(units).forEach(unit => {
      unit.resources.forEach(resource => {
        if (resource.type === ResourceType.PERSONNEL &&
            resource.birthDate &&
            !resource.archived &&
            resource.personnelStatus !== 'cesado') {

          const [birthYear, birthMonthNum, birthDayNum] = resource.birthDate.split('-').map(Number);
          const birthDate = new Date(birthYear, birthMonthNum - 1, birthDayNum);
          const birthMonth = birthDate.getMonth();
          const birthDay = birthDate.getDate();

          if (birthMonth === todayMonth && birthDay === todayDate) {
            const age = currentYear - birthDate.getFullYear();
            alerts.push({
              name: resource.name,
              unitName: unit.name,
              age,
              daysUntil: 0
            });
          }
        }
      });
    });

    const todayAlerts = alerts.filter(alert => alert.daysUntil === 0);
    setBirthdayAlerts(todayAlerts);

    if (todayAlerts.length === 0) {
      setShowBirthdayAlerts(false);
      return;
    }
    if (dismissed) {
      setShowBirthdayAlerts(false);
      return;
    }
    if (!alreadyAutoShown) {
      setShowBirthdayAlerts(true);
      try {
        sessionStorage.setItem(BIRTHDAY_SHOWN_KEY, todayKey);
      } catch {
        /* ignore */
      }
    }
  }, [units, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser || !canActAsVacationAuthorizer(currentUser.role)) {
      setPendingVacationAuthCount(0);
      return;
    }
    const loadPendingVacationAuth = async () => {
      const count = await vacationAuthorizationRequestService.countPendingForAuthorizer(currentUser.id);
      setPendingVacationAuthCount(count);
    };
    void loadPendingVacationAuth();
    const interval = setInterval(() => void loadPendingVacationAuth(), VACATION_AUTH_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadPendingVacationAuth();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, currentUser?.id, currentUser?.role]);

  // Badge de Presentaciones ATS pendientes (Recepción ATS ya no alerta ni hace polling de incompletos)
  useEffect(() => {
    if (!isAuthenticated || !currentUser || !checkPermission(currentUser.role, 'ATS_RECEPTION', 'view')) {
      setAtsPresentationPending(0);
      return;
    }

    const refreshPresentationPending = async () => {
      const presentationPending = await inboundWorkerHandoffService.countPresentationPending();
      setAtsPresentationPending(presentationPending);
    };

    void refreshPresentationPending();

    const countInterval = setInterval(() => void refreshPresentationPending(), ATS_COUNT_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshPresentationPending();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(countInterval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, currentUser?.id, currentUser?.role]);

  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.role === 'COMMERCIAL') {
      if (currentView !== 'quotes') setCurrentView('quotes');
      return;
    }
    if (currentView === 'quotes' && !checkPermission(currentUser.role, 'QUOTES', 'view')) {
      setCurrentView('dashboard');
    }
  }, [currentUser?.role, currentView]);

  // Manejar login exitoso
  const handleLoginSuccess = async (user: User) => {
    authRequestRef.current += 1;
    setCurrentUser(user);
    setIsAuthenticated(true);
    setAuthLoading(false);
    if (user.role === 'COMMERCIAL') setCurrentView('quotes');
  };

  // Manejar logout
  const handleLogout = async () => {
    try {
      await authService.signOut();
      setIsAuthenticated(false);
      setCurrentUser(null);
    } catch (error) {
      console.error('Error al cerrar sesión:', error);
    }
  };

  const handleSelectUnit = useCallback((id: string) => {
    if (currentView === 'units' && !selectedUnitId && currentUser?.id) {
      patchUnitView(currentUser.id, { listScroll: mainScrollRef.current?.scrollTop ?? 0, openUnitId: null });
    }
    suspendUnitScrollSave.current = true;
    window.setTimeout(() => {
      suspendUnitScrollSave.current = false;
    }, 450);
    setSelectedUnitId(id);
    setCurrentView('units');
    if (window.innerWidth < 768) setSidebarOpen(false);
  }, [currentView, selectedUnitId, currentUser?.id]);

  const handleDeleteUnit = async (unitId: string, unitName: string) => {
    if (!confirm(`¿Está seguro de eliminar la unidad "${unitName}"?\n\nEsta acción no se puede deshacer y eliminará todos los datos asociados (personal, equipos, eventos, documentos, etc.).`)) {
      return;
    }

    try {
      await deleteUnit(unitId);
      // Si la unidad eliminada estaba seleccionada, volver a la lista
      if (selectedUnitId === unitId) {
        setSelectedUnitId(null);
      }
      // Recargar unidades para actualizar la lista
      await loadUnits();
      alert(`✅ Unidad "${unitName}" eliminada correctamente`);
    } catch (error: any) {
      console.error('Error al eliminar unidad:', error);
      alert(`Error al eliminar la unidad: ${error.message || 'Error desconocido'}`);
    }
  };

  const handleUpdateUnit = useCallback(async (updatedUnit: Unit) => {
    try {
      await updateUnit(updatedUnit.id, updatedUnit);
      
      // NO recargar automáticamente todas las unidades para evitar interrupciones
      // El estado local ya se actualiza con updateUnit, y los cambios se reflejan inmediatamente
      // Solo recargar si es realmente necesario (por ejemplo, cuando se guarda la unidad completa)
      // await loadUnits(); // Comentado para evitar recargas que interrumpen la edición
      
      // Notificación de éxito se maneja en el componente que llama
    } catch (error: any) {
      console.error('Error al actualizar unidad:', error);
      
      // Mejorar mensajes de error para el usuario
      let errorMessage = error?.message || 'Error desconocido al actualizar la unidad';
      
      if (error?.name === 'NetworkError' || error?.message?.includes('conexión') || error?.message?.includes('Failed to fetch')) {
        errorMessage = 'Error de conexión con el servidor.\n\n' +
                      'Por favor, verifica tu conexión a internet e intenta de nuevo.\n\n' +
                      'Si el problema persiste, puede ser que el servidor esté temporalmente no disponible.';
      } else if (error?.name === 'TimeoutError' || error?.message?.includes('timeout')) {
        errorMessage = 'La solicitud tardó demasiado tiempo.\n\n' +
                      'Por favor, intenta de nuevo. Si el problema persiste, verifica tu conexión a internet.';
      } else if (error?.message?.includes('permission') || error?.message?.includes('RLS') || error?.message?.includes('row-level security')) {
        errorMessage = 'Error de permisos al actualizar la unidad.\n\n' +
                      'Verifica que tengas permisos para editar unidades y que las políticas RLS estén configuradas correctamente.';
      }
      
      // Crear un nuevo error con el mensaje mejorado
      const improvedError = new Error(errorMessage);
      improvedError.name = error?.name || 'UpdateError';
      
      // El error se propaga para que el componente pueda mostrar su propia notificación
      throw improvedError;
    }
  }, [updateUnit]);

  const handleAddImageToNewUnit = () => {
    if (!newUnitImageUrl) return;
    setNewUnitImages([...newUnitImages, newUnitImageUrl]);
    setNewUnitImageUrl('');
  };

  const handleFileUploadForNewUnit = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const imageUrl = URL.createObjectURL(file);
      setNewUnitImages([...newUnitImages, imageUrl]);
    }
  };

  const handleRemoveImageFromNewUnit = (index: number) => {
    setNewUnitImages(newUnitImages.filter((_, i) => i !== index));
  };

  // --- CLIENT MANAGEMENT HANDLERS (solo admin) ---
  const openAddClientModal = () => {
    setEditingClient(null);
    setClientForm({
      name: '',
      ruc: '',
      administeredEmployer: false,
      opalosisCompanyId: '',
      showFullLogHistory: false,
      representatives: [{ name: '', phone: '', email: '' }]
    });
    setShowClientModal(true);
  };

  const openEditClientModal = (client: Client) => {
    setEditingClient(client);
    setClientForm({
      name: client.name,
      ruc: client.ruc,
      administeredEmployer: client.administeredEmployer === true,
      opalosisCompanyId: client.opalosisCompanyId ? String(client.opalosisCompanyId) : '',
      showFullLogHistory: client.showFullLogHistory === true,
      representatives: client.representatives.length > 0 
        ? client.representatives 
        : [{ name: '', phone: '', email: '' }]
    });
    setShowClientModal(true);
  };

  const handleAddRepresentative = () => {
    setClientForm({
      ...clientForm,
      representatives: [...clientForm.representatives, { name: '', phone: '', email: '' }]
    });
  };

  const handleRemoveRepresentative = (index: number) => {
    setClientForm({
      ...clientForm,
      representatives: clientForm.representatives.filter((_, i) => i !== index)
    });
  };

  const handleUpdateRepresentative = (index: number, field: keyof ClientRepresentative, value: string) => {
    const updated = [...clientForm.representatives];
    updated[index] = { ...updated[index], [field]: value };
    setClientForm({ ...clientForm, representatives: updated });
  };

  const handleSaveClient = async () => {
    if (!clientForm.name || !clientForm.ruc) {
      alert('El nombre y RUC del cliente son requeridos');
      return;
    }

    // Validar que al menos un representante tenga nombre
    const hasValidRepresentative = clientForm.representatives.some(rep => rep.name.trim() !== '');
    if (!hasValidRepresentative) {
      alert('Debe agregar al menos un representante con nombre');
      return;
    }

    let opalosisCompanyId: number | null = null;
    if (clientForm.administeredEmployer && clientForm.opalosisCompanyId.trim()) {
      const code = Number(clientForm.opalosisCompanyId);
      if (!Number.isInteger(code) || code <= 0) {
        alert('El código Opalosis debe ser un número entero.');
        return;
      }
      if (employerCompanyOption(code)) {
        alert('Ese código es de Opalo Peru, Intermediación o Tercerización. Para una empresa administrada déjelo vacío, o use el código propio de esa empresa en Opalosis.');
        return;
      }
      opalosisCompanyId = code;
    }

    try {
      // Filtrar representantes vacíos
      const validRepresentatives = clientForm.representatives.filter(
        rep => rep.name.trim() !== ''
      );

      if (editingClient) {
        await updateClient(editingClient.id, {
          name: clientForm.name,
          ruc: clientForm.ruc,
          administeredEmployer: clientForm.administeredEmployer,
          opalosisCompanyId,
          showFullLogHistory: clientForm.showFullLogHistory,
          representatives: validRepresentatives
        });
      } else {
        await createClient({
          name: clientForm.name,
          ruc: clientForm.ruc,
          administeredEmployer: clientForm.administeredEmployer,
          opalosisCompanyId,
          showFullLogHistory: clientForm.showFullLogHistory,
          representatives: validRepresentatives
        });
      }

      // Recargar lista de clientes después de guardar
      await new Promise(resolve => setTimeout(resolve, 300));
      await loadClients();
      
      setShowClientModal(false);
      setClientForm({ name: '', ruc: '', administeredEmployer: false, opalosisCompanyId: '', showFullLogHistory: false, representatives: [{ name: '', phone: '', email: '' }] });
      
      console.log('✅ Cliente guardado y recargado correctamente');
    } catch (error: any) {
      console.error('Error al guardar cliente:', error);
      alert(error.message || 'Error al guardar el cliente. Por favor, intente nuevamente.');
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    if (!confirm('¿Está seguro de eliminar este cliente? Esto no eliminará las unidades asociadas, pero las unidades quedarán sin cliente asignado.')) {
      return;
    }

    try {
      await deleteClient(clientId);
      // Recargar después de eliminar
      await new Promise(resolve => setTimeout(resolve, 300));
      await loadClients();
      console.log('✅ Cliente eliminado y lista recargada');
    } catch (error: any) {
      console.error('Error al eliminar cliente:', error);
      alert(error.message || 'Error al eliminar el cliente.');
    }
  };

  // Funciones para gestionar unidades visibles por usuario CLIENT
  const handleOpenVisibleUnitsModal = async (user: User) => {
    if (user.role !== 'CLIENT') {
      alert('Solo se pueden gestionar unidades visibles para usuarios con rol CLIENT.');
      return;
    }
    
    // Verificar que el usuario tenga clientes asignados
    if ((!user.linkedClientNames || user.linkedClientNames.length === 0) && 
        (!user.linkedClientIds || user.linkedClientIds.length === 0)) {
      alert('Este usuario CLIENT no tiene clientes asignados. Asigna clientes al usuario primero.');
      return;
    }
    
    setSelectedUserForUnits(user);
    setShowVisibleUnitsModal(true);
    setLoadingVisibleUnits(true);
    setSelectedVisibleUnitIds([]);

    try {
      // Import dinámico para evitar problemas de inicialización
      const { userVisibleUnitsService } = await import('./services/userVisibleUnitsService');
      const { supabase } = await import('./services/supabase');
      
      // Obtener nombres de clientes desde IDs si es necesario
      let clientNames = user.linkedClientNames || [];
      if ((!clientNames || clientNames.length === 0) && user.linkedClientIds && user.linkedClientIds.length > 0) {
        const { data: clientData } = await supabase
          .from('clients')
          .select('name')
          .in('id', user.linkedClientIds);
        
        if (clientData) {
          clientNames = clientData.map(c => c.name);
        }
      }
      
      // Cargar las unidades visibles para este usuario CLIENT
      const visibleUnitIds = await userVisibleUnitsService.getVisibleUnitsByUserId(user.id);
      setSelectedVisibleUnitIds(visibleUnitIds);
      
      // Guardar los nombres de clientes para usar en el modal
      setAvailableClientNames(clientNames);
      
      // Actualizar el usuario con los nombres de clientes obtenidos si fue necesario
      if (clientNames.length > 0 && (!user.linkedClientNames || user.linkedClientNames.length === 0)) {
        setSelectedUserForUnits({ ...user, linkedClientNames: clientNames });
      } else {
        // Si ya tenía nombres, usarlos
        setAvailableClientNames(user.linkedClientNames || clientNames);
      }
    } catch (error) {
      console.error('Error al cargar unidades visibles:', error);
      alert('Error al cargar las unidades visibles para este usuario.');
    } finally {
      setLoadingVisibleUnits(false);
    }
  };

  const handleToggleVisibleUnit = (unitId: string) => {
    setSelectedVisibleUnitIds(prev => {
      if (prev.includes(unitId)) {
        return prev.filter(id => id !== unitId);
      } else {
        return [...prev, unitId];
      }
    });
  };

  const handleExportUnitsToExcel = async () => {
    try {
      const { excelService } = await import('./services/excelService');
      
      // Preparar datos de las unidades para exportar
      const exportData = visibleUnits.map(unit => {
        const staffCount = unit.resources.filter(r => r.type === ResourceType.PERSONNEL && !r.archived && r.personnelStatus !== 'cesado').length;
        const equipmentCount = unit.resources.filter(r => r.type === ResourceType.EQUIPMENT).length;
        const materialsCount = unit.resources.filter(r => r.type === ResourceType.MATERIAL).length;
        const pendingRequestsCount = unit.requests?.filter(r => r.status === 'PENDING').length || 0;
        const zonesNames = unit.zones.map(z => z.name).join(', ') || 'Sin zonas';
        const lastComplianceScore = unit.complianceHistory && unit.complianceHistory.length > 0 
          ? unit.complianceHistory[unit.complianceHistory.length - 1].score 
          : 'N/A';
        
        return {
          'Nombre': unit.name,
          'Cliente': unit.clientName || '',
          'Dirección': unit.address || '',
          'Estado': unit.status || '',
          'Descripción': unit.description || '',
          'Latitud': unit.latitude || '',
          'Longitud': unit.longitude || '',
          'Personal Activo': staffCount,
          'Equipos': equipmentCount,
          'Materiales': materialsCount,
          'Total Recursos': staffCount + equipmentCount + materialsCount,
          'Zonas': unit.zones.length,
          'Nombres de Zonas': zonesNames,
          'Coordinador': unit.coordinator?.name || '',
          'Supervisor Residente': unit.residentSupervisor?.name || '',
          'Supervisor de Ronda': unit.rovingSupervisor?.name || '',
          'Documentos': unit.documents?.length || 0,
          'Puestos Requeridos': unit.requiredPositions?.length || 0,
          'Solicitudes Pendientes': pendingRequestsCount,
          'Score Cumplimiento': lastComplianceScore,
          'Imágenes': unit.images?.length || 0,
        };
      });

      const headers = [
        'Nombre',
        'Cliente',
        'Dirección',
        'Estado',
        'Descripción',
        'Latitud',
        'Longitud',
        'Personal Activo',
        'Equipos',
        'Materiales',
        'Total Recursos',
        'Zonas',
        'Nombres de Zonas',
        'Coordinador',
        'Supervisor Residente',
        'Supervisor de Ronda',
        'Documentos',
        'Puestos Requeridos',
        'Solicitudes Pendientes',
        'Score Cumplimiento',
        'Imágenes',
      ];

      await excelService.exportToExcel(exportData, headers, {
        filename: `unidades_${new Date().toISOString().split('T')[0]}.xlsx`,
        sheetName: 'Unidades',
      });

      alert(`✅ Se exportaron ${visibleUnits.length} unidad${visibleUnits.length !== 1 ? 'es' : ''} correctamente`);
    } catch (error: any) {
      console.error('Error al exportar unidades:', error);
      alert(`❌ Error al exportar: ${error.message || 'Error desconocido'}`);
    }
  };

  const handleSaveVisibleUnits = async () => {
    if (!selectedUserForUnits) return;

    setLoadingVisibleUnits(true);
    try {
      // Import dinámico para evitar problemas de inicialización
      const { userVisibleUnitsService } = await import('./services/userVisibleUnitsService');
      
      // Guardar las unidades visibles para este usuario CLIENT
      await userVisibleUnitsService.setVisibleUnitsForUser(
        selectedUserForUnits.id,
        selectedVisibleUnitIds
      );

      alert(`Unidades visibles guardadas correctamente para ${selectedUserForUnits.name}`);
      setShowVisibleUnitsModal(false);
      
      // Recargar unidades para reflejar los cambios
      // Si el usuario modificado es el usuario actual, recargar sus unidades
      if (currentUser && selectedUserForUnits.id === currentUser.id) {
        // Forzar recarga del hook useUnits
        if (loadUnits) {
          await loadUnits();
        }
      } else {
        // Si es otro usuario, solo recargar si el currentUser también es CLIENT
        // para que useUnits recalcule el filtrado
        if (currentUser && currentUser.role === 'CLIENT' && loadUnits) {
          await loadUnits();
        }
      }
    } catch (error: any) {
      console.error('Error al guardar unidades visibles:', error);
      alert(error.message || 'Error al guardar las unidades visibles.');
    } finally {
      setLoadingVisibleUnits(false);
    }
  };

  const handleAddUnit = async () => {
    if (!newUnitForm.name || !newUnitForm.clientName) return;

    setIsCreatingUnit(true);
    
    try {
      // Geocodificar la dirección para obtener coordenadas
      let latitude: number | undefined;
      let longitude: number | undefined;
      
      if (newUnitForm.address && newUnitForm.address.trim().length > 0) {
        try {
          const { geocodingService } = await import('./services/geocodingService');
          const geocodeResult = await geocodingService.geocodeAddress(newUnitForm.address, googleMapsKey);
          if (geocodeResult) {
            latitude = geocodeResult.latitude;
            longitude = geocodeResult.longitude;
            console.log(`✅ Coordenadas obtenidas para "${newUnitForm.address}":`, { latitude, longitude });
          } else {
            console.warn(`⚠️ No se pudieron obtener coordenadas para "${newUnitForm.address}"`);
          }
        } catch (geocodeError) {
          console.error('Error al geocodificar dirección:', geocodeError);
          // Continuar sin coordenadas si falla la geocodificación
        }
      }

      // Subir imágenes blob a Supabase Storage antes de crear la unidad
      const uploadedImages: string[] = [];
      
      for (const imgUrl of newUnitImages) {
        if (imgUrl.startsWith('blob:')) {
          // Convertir blob URL a File y subirlo
          try {
            const response = await fetch(imgUrl);
            const blob = await response.blob();
            const file = new File([blob], `unit-image-${Date.now()}-${Math.random().toString(36).substring(7)}.jpg`, { type: blob.type });
            
            // Subir a Supabase Storage
            const { storageService } = await import('./services/storageService');
            const uploadedUrl = await storageService.uploadFile('unit-images', file, `units/temp-${Date.now()}-${Math.random().toString(36).substring(7)}.jpg`);
            
            if (uploadedUrl) {
              uploadedImages.push(uploadedUrl);
              // Limpiar el blob URL para liberar memoria
              URL.revokeObjectURL(imgUrl);
            }
          } catch (uploadError: any) {
            console.error('Error al subir imagen:', uploadError);
            // Si falla la subida, omitir esta imagen pero continuar con las demás
            URL.revokeObjectURL(imgUrl);
          }
        } else {
          // Si ya es una URL válida (no blob), agregarla directamente
          uploadedImages.push(imgUrl);
        }
      }

      const unitClass = (newUnitForm.unitClass === 'BPO' ? 'BPO' : 'STANDARD') as UnitClass;

      const newUnitData: Partial<Unit> = {
        name: newUnitForm.name!,
        clientName: newUnitForm.clientName!,
        address: newUnitForm.address || '',
        status: newUnitForm.status as UnitStatus || UnitStatus.ACTIVE,
        unitClass,
        description: getDefaultUnitDescription(unitClass),
        images: uploadedImages,
        zones: [],
        latitude,
        longitude,
        resources: [],
        logs: [],
        requests: [],
        complianceHistory: [{ month: 'Actual', score: 100 }] // Default start
      };

      // Crear la unidad en la base de datos
      await createUnit(newUnitData);
      
      // Recargar todas las unidades desde la BD para asegurar consistencia
      await loadUnits();
      
      // Limpiar el formulario y cerrar el modal
      setShowAddUnitModal(false);
      setNewUnitForm({ name: '', clientName: '', address: '', status: UnitStatus.ACTIVE, unitClass: 'STANDARD' });
      setNewUnitImages([]);
      setNewUnitImageUrl('');
    } catch (error: any) {
      console.error('Error al crear unidad:', error);
      const errorMessage = error?.message || 'Error al crear la unidad. Por favor, intente nuevamente.';
      alert(errorMessage);
    } finally {
      setIsCreatingUnit(false);
    }
  };

  // --- USER MANAGEMENT HANDLERS ---
  const openAddUserModal = () => {
      setEditingUser(null);
      setUserForm({ name: '', email: '', dni: '', password: '', role: 'OPERATIONS', linkedClientNames: [], canDeleteAttendanceIncidents: false });
      setShowUserModal(true);
  };

  const openEditUserModal = (user: User) => {
      setEditingUser(user);
      setUserForm({ 
          name: user.name, 
          email: user.email,
          dni: user.dni || '',
          password: '', 
          role: user.role, 
          linkedClientNames: user.linkedClientNames || [],
          canDeleteAttendanceIncidents: user.canDeleteAttendanceIncidents === true,
      });
      setShowUserModal(true);
  };

  const openChangePasswordModal = (user: User) => {
      setPasswordForm({ userId: user.id, newPassword: '', confirmPassword: '' });
      setShowChangePasswordModal(true);
  };

  const handleChangePassword = async () => {
      if (!passwordForm.newPassword || passwordForm.newPassword.length < 6) {
          alert('La contraseña debe tener al menos 6 caracteres');
          return;
      }
      if (passwordForm.newPassword !== passwordForm.confirmPassword) {
          alert('Las contraseñas no coinciden');
          return;
      }
      
      try {
          setUserOperationLoading({ type: 'password', userId: passwordForm.userId });
          
          // Cambiar contraseña (el servicio verifica permisos internamente)
          await authService.updatePassword(passwordForm.userId, passwordForm.newPassword);
          
          setShowChangePasswordModal(false);
          setPasswordForm({ userId: '', newPassword: '', confirmPassword: '' });
          
          // Verificar si es el propio usuario
          const isOwnPassword = currentUser?.id === passwordForm.userId;
          if (isOwnPassword) {
            // Verificar si se creó la sesión de Auth
            try {
              const { supabase } = await import('./services/supabase');
              const { data: { session } } = await supabase.auth.getSession();
              if (session) {
                alert('✅ Contraseña actualizada correctamente.\n\nLa sesión de Supabase Auth se sincronizó automáticamente. Ahora puedes subir imágenes.');
              } else {
                alert('✅ Contraseña actualizada en la tabla users.\n\n⚠️ IMPORTANTE: Para subir imágenes, necesitas actualizar la contraseña en Supabase Auth también.\n\n' +
                      'SOLUCIÓN:\n' +
                      '1. Ve a Supabase Dashboard → Authentication → Users\n' +
                      '2. Busca tu usuario (' + currentUser.email + ')\n' +
                      '3. Cambia la contraseña para que coincida con la nueva\n' +
                      '4. Cierra sesión y vuelve a iniciar en la app\n\n' +
                      'O contacta al administrador para que use el script reset_password.js');
              }
            } catch (e) {
              alert('✅ Contraseña actualizada en la tabla users.\n\n⚠️ Para subir imágenes, actualiza la contraseña en Supabase Auth también.');
            }
          } else {
            alert('✅ Contraseña actualizada correctamente.\n\nEl usuario deberá usar la nueva contraseña en su próximo login.');
          }
      } catch (error: any) {
          console.error('Error al cambiar contraseña:', error);
          let errorMessage = error.message || 'Error al cambiar la contraseña. Por favor, intente nuevamente.';
          
          // Si el error menciona Supabase Auth, dar instrucciones más claras
          if (errorMessage.includes('Supabase Auth') || errorMessage.includes('sincronizar')) {
            errorMessage = error.message; // Usar el mensaje completo del error
          }
          
          // Si el mensaje contiene información útil, mostrarlo
          if (errorMessage.includes('email de reset') || errorMessage.includes('enviado')) {
              alert(`ℹ️ ${errorMessage}`);
          } else {
              alert(`❌ ${errorMessage}`);
          }
      } finally {
          setUserOperationLoading({ type: null });
      }
  };

  const handleToggleLinkedClient = (clientName: string) => {
      if (userForm.linkedClientNames.includes(clientName)) {
          setUserForm({ ...userForm, linkedClientNames: userForm.linkedClientNames.filter(c => c !== clientName) });
      } else {
          setUserForm({ ...userForm, linkedClientNames: [...userForm.linkedClientNames, clientName] });
      }
  };

  const handleSaveUser = async () => {
    if (!userForm.name || !userForm.email) return;
    const dni = userForm.dni.trim();
    if (dni && (dni.length < 8 || dni.length > 20)) {
      alert('El DNI debe tener entre 8 y 20 caracteres.');
      return;
    }
    
    // Si es nuevo usuario, requiere contraseña
    if (!editingUser && !userForm.password) {
      alert('Debe ingresar una contraseña para el nuevo usuario');
      return;
    }
    
    try {
      setUserOperationLoading({ type: editingUser ? 'update' : 'create', userId: editingUser?.id });
      
      const isRestrictedRole = ['CLIENT', 'OPERATIONS', 'OPERATIONS_SUPERVISOR'].includes(userForm.role);
      
      // Verificar permisos para crear/editar usuarios con roles específicos
      if (userForm.role === 'SUPER_ADMIN' && currentUser?.role !== 'SUPER_ADMIN') {
        alert('Solo los superadministradores pueden crear o editar usuarios con rol SUPER_ADMIN');
        setUserOperationLoading({ type: null });
        return;
      }
      
      if (userForm.role === 'ADMIN' && currentUser?.role !== 'SUPER_ADMIN' && currentUser?.role !== 'ADMIN') {
        alert('Solo los administradores pueden crear o editar usuarios con rol ADMIN');
        setUserOperationLoading({ type: null });
        return;
      }

      const deleteAutonomy =
        currentUser?.role === 'SUPER_ADMIN'
          ? userForm.role !== 'SUPER_ADMIN' && userForm.canDeleteAttendanceIncidents
          : undefined;

      if (editingUser) {
        // Update existing user (sin crear cuenta de Auth si ya existe)
        await updateUser(editingUser.id, {
          name: userForm.name,
          email: userForm.email,
          dni: userForm.dni.trim(),
          role: userForm.role,
          linkedClientNames: isRestrictedRole ? userForm.linkedClientNames : undefined,
          ...(deleteAutonomy !== undefined ? { canDeleteAttendanceIncidents: deleteAutonomy } : {}),
        });
      } else {
        // Create new user (sin Supabase Auth)
        const { dbUser } = await authService.signUp(userForm.email, userForm.password, {
          name: userForm.name,
          email: userForm.email,
          dni: userForm.dni.trim(),
          role: userForm.role,
          avatar: userForm.name.substring(0,2).toUpperCase(),
          linkedClientNames: isRestrictedRole ? userForm.linkedClientNames : undefined,
          ...(deleteAutonomy !== undefined ? { canDeleteAttendanceIncidents: deleteAutonomy } : {}),
        });
        
        if (!dbUser) {
          throw new Error('Error al crear el usuario en la base de datos');
        }
      }
      
      // Recargar lista de usuarios después de crear o actualizar
      // Esperar un momento para que la base de datos se actualice
      await new Promise(resolve => setTimeout(resolve, 500));
      await loadUsers();
      
      setShowUserModal(false);
      setUserForm({ name: '', email: '', dni: '', password: '', role: 'OPERATIONS', linkedClientNames: [], canDeleteAttendanceIncidents: false });
    } catch (error: any) {
      console.error('Error al guardar usuario:', error);
      const raw = String(error?.message || '');
      if (/users_role_check/i.test(raw)) {
        alert(userForm.role === 'COMMERCIAL'
          ? 'El rol Comercial aún no está habilitado en la base de datos. Ejecute migrations/MIGRATION_COMMERCIAL_ROLE.sql en Supabase y vuelva a intentarlo.'
          : userForm.role === 'WAREHOUSE_ADMIN'
            ? 'El rol Almacén Admin aún no está habilitado en la base de datos. Ejecute migrations/MIGRATION_INVENTORY_LOGISTICS.sql en Supabase y vuelva a intentarlo.'
            : 'Ese rol aún no está habilitado en la base de datos. Revise la migración de roles en Supabase y vuelva a intentarlo.');
      } else {
        alert(error.message || 'Error al guardar el usuario. Por favor, intente nuevamente.');
      }
    } finally {
      setUserOperationLoading({ type: null });
    }
  };

  const handleDeleteUser = async (userId: string) => {
    const target = users.find(u => u.id === userId);
    if (currentUser?.id === userId) {
      alert('No puedes eliminar tu propio usuario mientras tienes la sesión activa.');
      return;
    }
    if (target?.role === 'SUPER_ADMIN' && !users.some(u => u.role === 'SUPER_ADMIN' && u.id !== userId)) {
      if (!confirm('Este es el último Super Administrador. Si lo eliminas, no quedará ningún usuario con ese rol. ¿Continuar?')) {
        return;
      }
    }

    const userName = target?.name || 'este usuario';
    if (!confirm(`¿Eliminar a ${userName}?\n\nSe quitará su acceso a OpsFlow. Esta acción no se puede deshacer.`)) {
      return;
    }

    try {
      setUserOperationLoading({ type: 'delete', userId });
      await deleteUser(userId);
    } catch (error: any) {
      console.error('Error al eliminar usuario:', error);
      alert(error?.message || 'Error al eliminar el usuario. Por favor, intente nuevamente.');
    } finally {
      setUserOperationLoading({ type: null });
    }
  };

  // Management Staff Handlers
  const handleAddStaff = async () => {
      if (!newStaffForm.name || !newStaffForm.role) return;
      
      try {
        await createStaff({
          name: newStaffForm.name,
          role: newStaffForm.role,
          email: newStaffForm.email,
          photo: newStaffPhotoUrl || 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjE1MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTUwIiBoZWlnaHQ9IjE1MCIgZmlsbD0iI2U1ZTdlYiIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmb250LWZhbWlseT0iQXJpYWwsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iNDgiIGZpbGw9IiM5Y2EzYjgiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj4/PC90ZXh0Pjwvc3ZnPg=='
        });
        setShowAddStaffModal(false);
        setNewStaffForm({ name: '', role: 'COORDINATOR', email: '' });
        setNewStaffPhotoUrl('');
      } catch (error) {
        console.error('Error al agregar personal:', error);
        alert('Error al agregar el personal. Por favor, intente nuevamente.');
      }
  };

  const handleDeleteStaff = async (staffId: string) => {
      if (confirm('¿Eliminar este miembro del equipo de gestión? Esta acción no se puede deshacer.')) {
        try {
          await deleteStaff(staffId);
          releaseManagementStaffFromUnits(staffId);
        } catch (error) {
          console.error('Error al eliminar personal:', error);
          alert('Error al eliminar el personal. Por favor, intente nuevamente.');
        }
      }
  };

  const handleArchiveStaff = async (staffId: string) => {
      if (confirm('¿Archivar este trabajador? El trabajador será removido de la vista normal pero permanecerá en la base de datos para consultas en informes.')) {
        try {
          await archiveStaff(staffId);
          releaseManagementStaffFromUnits(staffId);
        } catch (error) {
          console.error('Error al archivar personal:', error);
          alert('Error al archivar el personal. Por favor, intente nuevamente.');
        }
      }
  };

  const openEditStaffModal = (staff: ManagementStaff) => {
    setEditingStaff(staff);
    setNewStaffForm({
      name: staff.name,
      role: staff.role,
      email: staff.email || '',
      phone: staff.phone || '',
      dni: staff.dni || '',
      startDate: staff.startDate || '',
      endDate: staff.endDate || '',
      status: staff.status || 'activo',
      archived: staff.archived || false
    });
    setNewStaffPhotoUrl(staff.photo || '');
    setShowAddStaffModal(true);
  };

  const handleSaveStaff = async () => {
    if (!newStaffForm.name || !newStaffForm.role) {
      alert('Por favor, complete todos los campos requeridos.');
      return;
    }

    try {
      // Limpiar fechas vacías antes de guardar
      const cleanedForm = {
        ...newStaffForm,
        startDate: (newStaffForm.startDate && newStaffForm.startDate.trim() !== '') ? newStaffForm.startDate : undefined,
        endDate: (newStaffForm.endDate && newStaffForm.endDate.trim() !== '') ? newStaffForm.endDate : undefined,
      };

      // Si hay una nueva foto (blob URL), subirla a Supabase Storage primero
      let finalPhotoUrl = newStaffPhotoUrl || editingStaff?.photo;
      
      if (newStaffPhotoUrl && newStaffPhotoUrl.startsWith('blob:')) {
        // Convertir blob URL a File y subirlo
        try {
          const response = await fetch(newStaffPhotoUrl);
          const blob = await response.blob();
          const file = new File([blob], `staff-${editingStaff?.id || Date.now()}.jpg`, { type: blob.type });
          
          // Subir a Supabase Storage (bucket, file, path)
          // Usar 'unit-images' como bucket ya que 'staff-photos' puede no existir
          const { storageService } = await import('./services/storageService');
          const uploadedUrl = await storageService.uploadFile('unit-images', file, `staff/${editingStaff?.id || Date.now()}-${Date.now()}.jpg`);
          
          if (uploadedUrl) {
            finalPhotoUrl = uploadedUrl;
            // Limpiar el blob URL para liberar memoria
            URL.revokeObjectURL(newStaffPhotoUrl);
          }
        } catch (uploadError: any) {
          console.error('Error al subir foto:', uploadError);
          alert(`Error al subir la foto: ${uploadError.message || 'Error desconocido'}. Se guardará sin foto.`);
          finalPhotoUrl = editingStaff?.photo || undefined;
        }
      }

      if (editingStaff) {
        await updateStaff(editingStaff.id, {
          ...cleanedForm,
          photo: finalPhotoUrl
        });
      } else {
        await createStaff({
          ...cleanedForm,
          photo: finalPhotoUrl || 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjE1MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTUwIiBoZWlnaHQ9IjE1MCIgZmlsbD0iI2U1ZTdlYiIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmb250LWZhbWlseT0iQXJpYWwsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iNDgiIGZpbGw9IiM5Y2EzYjgiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj4/PC90ZXh0Pjwvc3ZnPg=='
        });
      }
      
      // Recargar lista de staff después de guardar
      await new Promise(resolve => setTimeout(resolve, 300));
      await loadStaff();
      
      setShowAddStaffModal(false);
      setEditingStaff(null);
      setNewStaffForm({ name: '', role: 'COORDINATOR', email: '', status: 'activo', archived: false });
      setNewStaffPhotoUrl('');
      
      console.log('✅ Personal guardado y recargado correctamente');
    } catch (error: any) {
      console.error('Error al guardar personal:', error);
      alert(error.message || 'Error al guardar el personal. Por favor, intente nuevamente.');
    }
  };

  // API Config Handlers
  const handleSaveApiConfig = () => {
    try {
      // Validar antes de guardar
      if (!apiConfig || typeof apiConfig !== 'object') {
        throw new Error('Configuración de inventario inválida');
      }
      
      // Guardar
      saveApiConfig(apiConfig);
      
      // Recargar para asegurar persistencia
      const reloaded = getApiConfig();
      setApiConfig(reloaded);
      
      // Mostrar confirmación
      setIsInventoryConfigSaved(true);
      setTimeout(() => setIsInventoryConfigSaved(false), 3000);
      
      console.log('✅ Configuración de inventario guardada y recargada');
    } catch (error: any) {
      console.error('Error al guardar configuración de inventario:', error);
      alert(`Error al guardar la configuración: ${error.message || 'Error desconocido'}`);
    }
  };

  const handleSaveGeminiKey = () => {
    try {
      // Guardar
      saveGeminiApiKey(geminiKey);
      
      // Recargar para asegurar persistencia
      const reloaded = getGeminiApiKey() || '';
      setGeminiKey(reloaded);
      
      // Mostrar confirmación
      setIsGeminiSaved(true);
      setTimeout(() => setIsGeminiSaved(false), 3000);
      
      console.log('✅ API Key de Gemini guardada y recargada');
    } catch (error: any) {
      console.error('Error al guardar API Key de Gemini:', error);
      alert(`Error al guardar la API Key: ${error.message || 'Error desconocido'}`);
    }
  };

  // Función para convertir archivo a base64
  const convertFileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Error al convertir archivo a base64'));
        }
      };
      reader.onerror = () => reject(new Error('Error al leer el archivo'));
      reader.readAsDataURL(file);
    });
  };

  // Handler para subir archivo de logo
  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      
      // Validar que sea una imagen
      if (!file.type.startsWith('image/')) {
        alert('Por favor, seleccione un archivo de imagen válido.');
        e.target.value = ''; // Limpiar el input
        return;
      }
      
      // Validar tamaño (máximo 2MB)
      if (file.size > 2 * 1024 * 1024) {
        alert('El archivo es demasiado grande. Por favor, seleccione una imagen menor a 2MB.');
        e.target.value = ''; // Limpiar el input
        return;
      }
      
      try {
        // Convertir a base64 para persistencia
        const base64 = await convertFileToBase64(file);
        
        // Validar que el base64 sea válido
        if (!base64 || !base64.startsWith('data:image/')) {
          throw new Error('Error al convertir imagen a base64');
        }
        
        // Actualizar el estado con el base64
        setCompanyLogo(base64);
        
        // Guardar automáticamente en localStorage
        localStorage.setItem('OPSFLOW_LOGO', base64);
        
        console.log('✅ Logo convertido a base64 y guardado');
      } catch (error) {
        console.error('Error al procesar imagen:', error);
        alert('Error al procesar la imagen. Por favor, intente nuevamente.');
        e.target.value = ''; // Limpiar el input
      }
    }
  };

  const handleSaveLogo = async () => {
      try {
        if (!companyLogo || companyLogo.trim() === '') {
          alert('Por favor, ingrese una URL de logo válida o seleccione una imagen.');
          return;
        }
        
        // Validar que sea una URL válida o base64
        const isUrl = companyLogo.startsWith('http://') || companyLogo.startsWith('https://');
        const isBase64 = companyLogo.startsWith('data:image/');
        const isDataSvg = companyLogo.startsWith('data:image/svg+xml');
        
        // Rechazar blob URLs (no persisten)
        if (companyLogo.startsWith('blob:')) {
          alert('Por favor, use una URL o suba una imagen. Los archivos temporales no se pueden guardar.');
          return;
        }
        
        if (!isUrl && !isBase64 && !isDataSvg) {
          alert('Por favor, ingrese una URL válida o seleccione una imagen para subir.');
          return;
        }
        
        // Guardar en la base de datos (system_settings)
        const { supabase } = await import('./services/supabase');
        const { error: dbError } = await supabase
          .from('system_settings')
          .upsert(
            {
              key: 'company_logo',
              value: companyLogo,
              description: 'Logo de la empresa que aparece en el sidebar y reportes',
              updated_at: new Date().toISOString(),
            },
            {
              onConflict: 'key',
            }
          );
        
        if (dbError) {
          console.error('Error al guardar logo en BD:', dbError);
          // Continuar guardando en localStorage como fallback
        } else {
          console.log('✅ Logo guardado en base de datos');
        }
        
        // Guardar en localStorage también (para compatibilidad y caché)
        localStorage.setItem('OPSFLOW_LOGO', companyLogo);
        
        // Forzar actualización del estado para que se refleje inmediatamente
        setCompanyLogo(companyLogo);
        
        // Mostrar confirmación
        setIsLogoSaved(true);
        setTimeout(() => setIsLogoSaved(false), 3000);
        
        console.log('✅ Logo guardado correctamente:', isBase64 ? 'base64' : isUrl ? 'URL' : 'SVG');
      } catch (error) {
        console.error('Error al guardar logo:', error);
        alert('Error al guardar el logo. Por favor, intente nuevamente.');
      }
  };

  // Permission Handlers
  const handlePermissionChange = (role: UserRole, feature: AppFeature, type: 'view' | 'edit', value: boolean) => {
    if (feature === 'QUOTES') return;
    if (role === 'CLIENT' && (feature === 'UNIT_BOOK' || feature === 'WORK_PLAN')) return;
    if (role === 'CLIENT' && feature === 'VACATIONS' && type === 'edit') return;
    if (role === 'CLIENT' && feature === 'TRAININGS' && type === 'edit') return;
    try {
      setPermissions(prev => {
        // Crear una copia profunda para evitar mutaciones
        const newPermissions = {
          ...prev,
          [role]: {
            ...prev[role],
            [feature]: {
              ...prev[role][feature],
              [type]: value
            }
          }
        };
        return newPermissions;
      });
    } catch (error) {
      console.error('Error updating permission:', error);
      alert('Error al actualizar el permiso. Por favor, intente nuevamente.');
    }
  };

  const handleSavePermissions = () => {
      try {
        // Validar que permissions sea un objeto válido
        if (!permissions || typeof permissions !== 'object') {
          console.error('Invalid permissions object:', permissions);
          alert('Error: Configuración de permisos inválida. Por favor, recarga la página.');
          return;
        }

        // Crear una copia limpia del objeto para evitar referencias circulares
        const cleanPermissions: PermissionConfig = {
          SUPER_ADMIN: { ...permissions.SUPER_ADMIN },
          ADMIN: { ...permissions.ADMIN },
          OPERATIONS: { ...permissions.OPERATIONS },
          OPERATIONS_SUPERVISOR: { ...permissions.OPERATIONS_SUPERVISOR },
          WAREHOUSE_ADMIN: { ...permissions.WAREHOUSE_ADMIN },
          COMMERCIAL: { ...(permissions.COMMERCIAL ?? getPermissions().COMMERCIAL) },
          CLIENT: { ...permissions.CLIENT }
        };

        // Validar estructura de cada rol
        const roles: UserRole[] = ['ADMIN', 'OPERATIONS', 'OPERATIONS_SUPERVISOR', 'WAREHOUSE_ADMIN', 'COMMERCIAL', 'CLIENT'];
        for (const role of roles) {
          if (!cleanPermissions[role] || typeof cleanPermissions[role] !== 'object') {
            throw new Error(`Invalid permissions structure for role: ${role}`);
          }
          
          // Validar cada feature
          const features: AppFeature[] = ['DASHBOARD', 'UNIT_OVERVIEW', 'PERSONNEL', 'LOGISTICS', 'LOGS', 'BLUEPRINT', 'CONTROL_CENTER', 'REPORTS', 'CLIENT_REQUESTS', 'SETTINGS'];
          for (const feature of features) {
            if (!cleanPermissions[role][feature] || typeof cleanPermissions[role][feature] !== 'object') {
              throw new Error(`Invalid permissions structure for role ${role}, feature ${feature}`);
            }
            
            // Asegurar que view y edit sean booleanos
            if (typeof cleanPermissions[role][feature].view !== 'boolean' || 
                typeof cleanPermissions[role][feature].edit !== 'boolean') {
              throw new Error(`Invalid permission values for role ${role}, feature ${feature}`);
            }
          }
        }

        if (cleanPermissions.CLIENT) {
          cleanPermissions.CLIENT = {
            ...cleanPermissions.CLIENT,
            UNIT_BOOK: { view: true, edit: false },
            VACATIONS: {
              view: cleanPermissions.CLIENT.VACATIONS?.view ?? true,
              edit: false,
            },
            TRAININGS: {
              view: cleanPermissions.CLIENT.TRAININGS?.view ?? true,
              edit: false,
            },
          };
        }

        // Intentar serializar para verificar que no hay problemas
        const serialized = JSON.stringify(cleanPermissions);
        if (!serialized || serialized === '{}') {
          throw new Error('Failed to serialize permissions');
        }

        // Guardar en localStorage
        savePermissions(cleanPermissions);
        
        // Actualizar el estado local con la versión limpia
        setPermissions(cleanPermissions);
        
        // Mostrar confirmación
        setIsPermsSaved(true);
        setTimeout(() => setIsPermsSaved(false), 3000);
      } catch (error: any) {
        console.error('Error al guardar permisos:', error);
        alert(`Error al guardar la configuración de permisos: ${error.message || 'Error desconocido'}. Por favor, intente nuevamente.`);
      }
  };

  // --- UNIT FILTERING LOGIC ---
  // Now applies to ANY role that has linkedClientNames
  const permissionScopedUnits = React.useMemo(() => {
      if (!currentUser) return [];

      // Solo permisos / clientes vinculados — sin el buscador de la sección Unidades
      if (currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') {
          return units;
      }
      if (currentUser.linkedClientNames && currentUser.linkedClientNames.length > 0) {
          return units.filter(u => unitBelongsToLinkedClients(u.clientName, currentUser.linkedClientNames));
      }
      // CLIENT sin empresas vinculadas: useUnits ya recorta por user_visible_units (o deja vacío).
      return units;
  }, [units, currentUser]);

  /** Unidades operativas: excluye Desactivado de todos los procesos y conteos del sistema. */
  const operationalUnits = React.useMemo(
    () => filterOperationalUnits(permissionScopedUnits),
    [permissionScopedUnits]
  );

  const inventoryUnitOptions = React.useMemo(
    () =>
      operationalUnits.map((unit) => ({
        id: unit.id,
        name: unit.name,
        workers: (unit.resources || [])
          .filter((resource) => resource.type === ResourceType.PERSONNEL && resource.archived !== true && resource.personnelStatus !== 'archivado' && resource.personnelStatus !== 'cesado')
          .map((resource) => ({ id: resource.id, name: resource.name, dni: resource.dni })),
      })),
    [operationalUnits]
  );

  const visibleUnits = React.useMemo(() => {
      // Lista de Gestión de Unidades: incluye desactivadas para poder reactivarlas
      let filtered = permissionScopedUnits;

      // Then, apply search filter if there's a query (solo lista de Unidades)
      if (unitSearchQuery.trim()) {
          const query = unitSearchQuery.toLowerCase().trim();
          filtered = filtered.filter(unit =>
              unit.name.toLowerCase().includes(query) ||
              unit.clientName?.toLowerCase().includes(query) ||
              unit.address?.toLowerCase().includes(query) ||
              unit.status?.toLowerCase().includes(query)
          );
      }

      return filtered;
  }, [permissionScopedUnits, unitSearchQuery]);

  // Extract unique client names for the dropdown
  const availableClients = React.useMemo(() => {
      const names = new Set(units.map(u => u.clientName));
      return Array.from(names);
  }, [units]);


  const renderContent = () => {
    if (isPublicFichaLanding) {
      return <ComplementaryFichaLanding />;
    }

    // Mostrar error si hay uno crítico
    if (appError && !authLoading) {
      return (
        <div className="flex items-center justify-center h-screen">
          <div className="text-center text-red-600">
            <p className="font-bold mb-2">Error en la aplicación</p>
            <p className="text-sm mb-4">{appError}</p>
            <button 
              onClick={() => {
                setAppError(null);
                setAuthLoading(true);
                window.location.reload();
              }} 
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    
    // Mostrar loading mientras se verifica la autenticación
    if (authLoading) {
      return (
        <div className="flex items-center justify-center h-screen">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-slate-600">Verificando autenticación...</p>
          </div>
        </div>
      );
    }

    // Mostrar login si no está autenticado
    if (!isAuthenticated || !currentUser) {
      return <Login onLoginSuccess={handleLoginSuccess} />;
    }

    // Error de unidades solo si no hay datos para mostrar
    if (unitsError && units.length === 0) {
      return (
        <div className="flex items-center justify-center h-full">
          <div className="text-center text-red-600">
            <p className="font-bold mb-2">Error al cargar datos</p>
            <p className="text-sm">{unitsError}</p>
            <button 
              onClick={() => loadUnits()} 
              className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Reintentar
            </button>
          </div>
        </div>
      );
    }

    const shownView = currentUser.role === 'COMMERCIAL' ? 'quotes' : currentView;
    const renderCachedView = (id: string, node: React.ReactNode, fillHeight = false) => {
      if (currentUser.role === 'COMMERCIAL' && id !== 'quotes') return null;
      if (!mountedViews.has(id) && shownView !== id) return null;
      return (
        <KeepAlivePane key={id} active={shownView === id} fillHeight={fillHeight}>
          <React.Suspense fallback={<ViewFallback />}>{node}</React.Suspense>
        </KeepAlivePane>
      );
    };

    const keepAliveViews = (
      <ChunkLoadErrorBoundary>
      <>
        {unitsLoading && units.length === 0 && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-50/90">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <p className="text-slate-600">Cargando datos...</p>
            </div>
          </div>
        )}
        {renderCachedView('control-center', (
          <ControlCenter units={operationalUnits} managementStaff={managementStaff} onUpdateUnit={handleUpdateUnit} currentUserRole={currentUser.role} />
        ), true)}
        {renderCachedView('client-control-center', (
          <ClientControlCenter units={operationalUnits} managementStaff={managementStaff} />
        ))}
        {renderCachedView('reports', <Reports units={operationalUnits} />)}
        {renderCachedView('dashboard', (
          <Dashboard units={operationalUnits} onSelectUnit={handleSelectUnit} currentUserRole={currentUser?.role} />
        ))}
        {renderCachedView('operations-dashboard', (
          <OperationsDashboard currentUser={currentUser} users={users} />
        ))}
        {renderCachedView('audit-logs', <AuditLogs />)}
        {renderCachedView('assets-catalog', (
          <StandardAssetsCatalog currentUserRole={currentUser.role} />
        ))}
        {renderCachedView('night-supervision', (
          <NightSupervision units={operationalUnits} currentUser={currentUser} managementStaff={managementStaff} />
        ))}
        {renderCachedView('supervision-planning', (
          <SupervisionPlanning
            units={operationalUnits}
            currentUser={currentUser}
            managementStaff={managementStaff}
            canEdit={checkPermission(currentUser.role, 'SUPERVISION_PLANNING', 'edit')}
          />
        ))}
        {renderCachedView('retenes', (
          <Retenes units={operationalUnits} currentUserRole={currentUser.role} />
        ))}
        {renderCachedView('mattermost', (
          <MattermostIncidents
            canEdit={checkPermission(currentUser.role, 'MATTERMOST', 'edit')}
            canDelete={canDeleteAttendanceIncidents(currentUser)}
            onSelectUnit={handleSelectUnit}
            units={operationalUnits}
          />
        ))}
        {renderCachedView('inventory', (
          <InventoryManagement
            currentUser={currentUser}
            users={users}
            units={inventoryUnitOptions}
            canEdit={checkPermission(currentUser.role, 'INVENTORY', 'edit')}
          />
        ))}
        {renderCachedView('warehouse-orders', (
          <WarehouseRequestsDesk
            units={inventoryUnitOptions}
            userName={currentUser.name}
            canEdit={currentUser.role !== 'CLIENT' && checkPermission(currentUser.role, 'LOGISTICS', 'edit')}
          />
        ))}
        {renderCachedView('billing', (
          <ClientBilling
            units={operationalUnits}
            currentUser={currentUser}
            canEdit={checkPermission(currentUser.role, 'BILLING', 'edit')}
            onOpenHelp={() => setShowHelp(true)}
          />
        ), true)}
        {checkPermission(currentUser.role, 'QUOTES', 'view') && renderCachedView('quotes', (
          <QuoteProposals
            units={operationalUnits}
            currentUser={currentUser}
            canEdit={checkPermission(currentUser.role, 'QUOTES', 'edit')}
            onOpenHelp={() => setShowHelp(true)}
          />
        ), true)}
        {renderCachedView('headcount', (
          <Headcount
            units={operationalUnits}
            onUpdateUnit={handleUpdateUnit}
            canSharePublicLink={currentUser.role !== 'CLIENT'}
          />
        ))}
        {renderCachedView('vacations', (
          <Vacations
            units={operationalUnits}
            currentUser={currentUser}
            initialActiveView={vacationsNavTab}
            onPendingAuthCountChange={setPendingVacationAuthCount}
          />
        ))}
        {renderCachedView('trainings', (
          <Trainings
            units={operationalUnits}
            currentUser={currentUser}
            canEdit={checkPermission(currentUser.role, 'TRAININGS', 'edit')}
            refreshToken={trainingsRefresh}
            onWorkerRecordChange={(change: WorkerTrainingRecordChange) => {
              const unit = units.find((item) => item.id === change.unitId);
              if (!unit) return;
              const resources = (unit.resources || []).map((resource) => {
                if (resource.id !== change.resourceId) return resource;
                const current = resource.trainings || [];
                if (change.action === 'add') {
                  if (current.some((item) => item.certificateUrl === change.training.certificateUrl)) return resource;
                  return { ...resource, trainings: [change.training, ...current] };
                }
                return {
                  ...resource,
                  trainings: current.filter(
                    (item) => item.id !== change.training.id && item.certificateUrl !== change.training.certificateUrl
                  ),
                };
              });
              replaceUnitInState({ ...unit, resources });
            }}
          />
        ))}
        {renderCachedView('workers-management', (
          <WorkersManagement units={operationalUnits} clients={clients} currentUserRole={currentUser.role} onUpdateUnit={handleUpdateUnit} onPersonnelMoved={applyPersonnelUnitMove} onPersonnelReplaced={replacePersonnelResources} />
        ))}
        {renderCachedView('ats-reception', (
          <InboundWorkerHandoff
            canEdit={false}
            archiveMode
            units={operationalUnits}
          />
        ))}
        {renderCachedView('ats-presentations', (
          <AtsPresentations
            canEdit={checkPermission(currentUser.role, 'ATS_RECEPTION', 'edit')}
            units={operationalUnits}
            currentUserName={currentUser?.name}
            onRegistered={() => {
              void loadUnits({ silent: true });
            }}
          />
        ))}
        {renderCachedView('hr-opalosis', (
          <HrOpalosisIngreso
            canEdit={checkPermission(currentUser.role, 'HR_OPALOSIS', 'edit')}
            units={operationalUnits}
            currentUserName={currentUser?.name}
          />
        ))}
        {renderCachedView('archive', (
          <div className="w-full h-full">
            <Archive
              currentUserRole={currentUser?.role}
              currentUserName={currentUser?.name || currentUser?.email}
              onRestoreWorker={loadUnits}
            />
          </div>
        ))}
      </>
      </ChunkLoadErrorBoundary>
    );

    if (currentView === 'units') {
      if (selectedUnitId) {
        const unit = units.find(u => u.id === selectedUnitId);
        if (!unit) {
          if (unitsLoading) return <ViewFallback message="Cargando unidad..." />;
          return <div className="p-8">Unidad no encontrada</div>;
        }
        
        // Security check: Ensure user can see this unit
        const isLinked = unitBelongsToLinkedClients(unit.clientName, currentUser.linkedClientNames);
        if (currentUser.role !== 'ADMIN' && currentUser.role !== 'SUPER_ADMIN' && currentUser.linkedClientNames?.length && !isLinked) {
             return <div className="p-8 text-red-600 font-bold">Acceso Denegado a esta Unidad.</div>;
        }

        return (
          <>
            {keepAliveViews}
            {!unit.detailsHydrated ? (
              <ViewFallback message="Cargando unidad..." />
            ) : (
              <React.Suspense fallback={<ViewFallback message="Cargando unidad..." />}>
                <UnitDetail 
                  unit={unit} 
                  userRole={currentUser.role}
                  availableStaff={managementStaff}
                  currentUser={currentUser}
                  availableClients={clients.map(c => ({ id: c.id, name: c.name }))}
                  onBack={() => {
                    const top = mainScrollRef.current?.scrollTop ?? 0;
                    if (currentUser?.id && selectedUnitId) {
                      patchUnitView(currentUser.id, {
                        detailScroll: top,
                        lastUnitId: selectedUnitId,
                        openUnitId: null,
                      });
                    }
                    suspendUnitScrollSave.current = true;
                    setSelectedUnitId(null);
                  }} 
                  onUpdate={handleUpdateUnit}
                  replaceUnitInState={replaceUnitInState}
                  onPersonnelMoved={applyPersonnelUnitMove}
                  googleMapsApiKey={googleMapsKey}
                />
              </React.Suspense>
            )}
          </>
        );
      }

      return (
        <>
        {keepAliveViews}
        <div className="p-6 md:p-8 space-y-6 animate-in fade-in duration-500">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Gestión de Unidades</h1>
              <p className="text-sm text-slate-500 mt-1">
                {visibleUnits.length} {visibleUnits.length === 1 ? 'unidad encontrada' : 'unidades encontradas'}
                {unitSearchQuery && ` para "${unitSearchQuery}"`}
              </p>
            </div>
            <div className="flex gap-2">
              <button 
                onClick={handleExportUnitsToExcel}
                className="bg-green-600 text-white px-4 py-2 rounded-lg flex items-center hover:bg-green-700 transition-colors shadow-sm"
                title="Exportar unidades a Excel"
              >
                <Download size={20} className="mr-2" /> Exportar Excel
              </button>
              {checkPermission(currentUser.role, 'UNIT_OVERVIEW', 'edit') && (
                <button 
                  onClick={() => setShowAddUnitModal(true)}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center hover:bg-blue-700 transition-colors shadow-sm"
                >
                  <Plus size={20} className="mr-2" /> Nueva Unidad
                </button>
              )}
            </div>
          </div>
          
          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" size={20} />
            <input
              type="text"
              placeholder="Buscar unidades por nombre, cliente, dirección o estado..."
              value={unitSearchQuery}
              onChange={(e) => setUnitSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
            />
            {unitSearchQuery && (
              <button
                onClick={() => setUnitSearchQuery('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title="Limpiar búsqueda"
              >
                <X size={18} />
              </button>
            )}
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleUnits.map(unit => {
              const staffCount = unit.resources.filter(
                r => r.type === ResourceType.PERSONNEL && !r.archived && r.personnelStatus !== 'cesado'
              ).length;
              const logisticsCount = unit.resources.filter(r => r.type !== ResourceType.PERSONNEL).length;
              const pendingRequestsCount = unit.requests?.filter(r => r.status === 'PENDING').length || 0;

              return (
                <div 
                  key={unit.id} 
                  className={`bg-white rounded-xl shadow-sm hover:shadow-lg transition-all group overflow-hidden relative ${
                    !isUnitOperational(unit) ? 'opacity-70 border border-slate-300' :
                    pendingRequestsCount > 0 ? 'ring-2 ring-orange-500 shadow-md' : 
                    (() => {
                      // Check for contract alerts (workers with 3+ days in training)
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      const hasContractAlerts = unit.resources.some(resource => {
                        if (resource.type === ResourceType.PERSONNEL && 
                            resource.inTraining && 
                            resource.trainingStartDate && 
                            !resource.contractGenerated) {
                          const startDate = new Date(resource.trainingStartDate);
                          startDate.setHours(0, 0, 0, 0);
                          const daysDiff = Math.floor((today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
                          return daysDiff >= 3;
                        }
                        return false;
                      });
                      return hasContractAlerts ? 'ring-2 ring-red-500 shadow-md' : 'border border-slate-200';
                    })()
                  }`}
                >
                  <div className="h-40 w-full overflow-hidden relative bg-slate-200">
                    {unit.images && unit.images.length > 0 ? (
                      <img 
                        src={unit.images[0]} 
                        alt={unit.name} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Building size={48} />
                      </div>
                    )}
                    
                    {/* Status Badge */}
                    <div className="absolute top-3 right-3">
                      <span className={`text-xs font-bold px-3 py-1 rounded-full shadow-sm backdrop-blur-sm ${
                        unit.status === UnitStatus.ACTIVE
                          ? 'bg-white/90 text-green-700'
                          : unit.status === UnitStatus.DEACTIVATED
                            ? 'bg-slate-800/90 text-white'
                            : 'bg-white/90 text-red-700'
                      }`}>
                        {unit.status}
                      </span>
                    </div>

                    {/* Pending Requests Alert Badge (Top Left) */}
                    {pendingRequestsCount > 0 && (
                      <div className="absolute top-3 left-3 z-10 animate-pulse">
                        <span className="bg-orange-600 text-white text-[10px] font-bold px-3 py-1.5 rounded-full shadow-md flex items-center border border-white">
                           <Bell size={12} className="mr-1.5 fill-white"/> {pendingRequestsCount} Nuevos Req.
                        </span>
                      </div>
                    )}
                    
                    {/* Contract Alerts Badge */}
                    {(() => {
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      const contractAlertsCount = unit.resources.filter(resource => {
                        if (resource.type === ResourceType.PERSONNEL && 
                            resource.inTraining && 
                            resource.trainingStartDate && 
                            !resource.contractGenerated) {
                          const startDate = new Date(resource.trainingStartDate);
                          startDate.setHours(0, 0, 0, 0);
                          const daysDiff = Math.floor((today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
                          return daysDiff >= 3;
                        }
                        return false;
                      }).length;
                      
                      return contractAlertsCount > 0 ? (
                        <div className={`absolute ${pendingRequestsCount > 0 ? 'top-14' : 'top-3'} left-3 z-10 animate-pulse`}>
                          <span className="bg-red-600 text-white text-[10px] font-bold px-3 py-1.5 rounded-full shadow-md flex items-center border border-white">
                             <FileText size={12} className="mr-1.5 fill-white"/> {contractAlertsCount} Contrato{contractAlertsCount > 1 ? 's' : ''}
                          </span>
                        </div>
                      ) : null;
                    })()}
                  </div>

                  <div className="p-5">
                    <div className="flex justify-between items-start mb-1">
                      <h3 
                        className="font-bold text-lg text-slate-800 cursor-pointer hover:text-blue-600 transition-colors flex-1"
                        onClick={() => handleSelectUnit(unit.id)}
                      >
                        {unit.name}
                      </h3>
                      {checkPermission(currentUser.role, 'UNIT_OVERVIEW', 'edit') && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteUnit(unit.id, unit.name);
                          }}
                          className="text-red-400 hover:text-red-600 p-1.5 rounded hover:bg-red-50 transition-colors ml-2"
                          title="Eliminar unidad"
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-slate-500 mb-3">{unit.clientName}</p>
                    
                    <div className="flex items-center text-slate-500 text-sm mb-4">
                      <MapPin size={16} className="mr-1.5 flex-shrink-0" />
                      <span className="truncate">{unit.address}</span>
                    </div>

                    <div className="border-t border-slate-100 pt-3 flex justify-between text-xs font-medium text-slate-600">
                      <div className="flex items-center" title="Personal">
                        <Users size={14} className="mr-1.5 text-blue-600" />
                        {staffCount} Personal
                      </div>
                      <div className="flex items-center" title="Equipos y Materiales">
                        <Package size={14} className="mr-1.5 text-orange-600" />
                        {logisticsCount} Logística
                      </div>
                      <div className="flex items-center">
                        <Building size={14} className="mr-1.5 text-slate-400" />
                        {unit.zones.length} Zonas
                      </div>
                    </div>
                    
                    {/* Visual cue in footer if requests exist */}
                    {pendingRequestsCount > 0 && (
                       <div className="mt-3 pt-2 border-t border-orange-100 flex items-center justify-center text-orange-600 text-xs font-bold">
                           <MessageCircle size={14} className="mr-1.5"/> Atención Requerida
                       </div>
                    )}
                  </div>
                </div>
              );
            })}
            
            {visibleUnits.length === 0 && (
                <div className="col-span-1 md:col-span-3 p-12 text-center text-slate-400 bg-white rounded-xl border border-dashed border-slate-300">
                    <Building size={48} className="mx-auto mb-4 opacity-20"/>
                    <h3 className="text-lg font-semibold text-slate-600 mb-2">
                      {unitSearchQuery ? 'No se encontraron unidades' : 'No hay unidades'}
                    </h3>
                    <p>
                      {unitSearchQuery 
                        ? `No hay unidades que coincidan con "${unitSearchQuery}". Intenta con otros términos.`
                        : 'No se encontraron unidades asignadas a su cuenta.'}
                    </p>
                    {unitSearchQuery && (
                      <button
                        onClick={() => setUnitSearchQuery('')}
                        className="mt-4 text-blue-600 hover:text-blue-700 text-sm font-medium underline"
                      >
                        Limpiar búsqueda
                      </button>
                    )}
                </div>
            )}
          </div>

          {/* Add Unit Modal */}
          {showAddUnitModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
                <div className="bg-blue-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center shrink-0">
                    <div className="flex items-center font-bold text-lg"><Building className="mr-2" size={20}/> Nueva Unidad</div>
                    <button onClick={() => setShowAddUnitModal(false)} className="text-white/80 hover:text-white"><X size={20} /></button>
                </div>
                <div className="p-6 space-y-4 overflow-y-auto">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Nombre de la Unidad</label>
                      <input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500" placeholder="Ej. Edificio Central" value={newUnitForm.name} onChange={e => setNewUnitForm({...newUnitForm, name: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Cliente</label>
                      <div className="flex gap-2">
                        <select 
                          className="flex-1 border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                          value={newUnitForm.clientName}
                          onChange={e => setNewUnitForm({...newUnitForm, clientName: e.target.value})}
                        >
                          <option value="">Seleccione un cliente</option>
                          {clients.map(client => (
                            <option key={client.id} value={client.name}>{client.name}</option>
                          ))}
                        </select>
                        {(currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowAddUnitModal(false);
                              openAddClientModal();
                            }}
                            className="bg-slate-100 text-slate-700 px-3 py-2 rounded-lg hover:bg-slate-200 transition-colors border border-slate-300 flex items-center"
                            title="Crear nuevo cliente"
                          >
                            <Plus size={16} />
                          </button>
                        )}
                      </div>
                      {clients.length === 0 && (
                        <p className="text-xs text-slate-500 mt-1">
                          {(currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN')
                            ? 'No hay clientes. Cree uno primero.' 
                            : 'No hay clientes disponibles. Contacte al administrador.'}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Dirección</label>
                      <input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500" value={newUnitForm.address} onChange={e => setNewUnitForm({...newUnitForm, address: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Clase de Unidad</label>
                      <select
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                        value={newUnitForm.unitClass || 'STANDARD'}
                        onChange={e => setNewUnitForm({ ...newUnitForm, unitClass: e.target.value as UnitClass })}
                      >
                        <option value="STANDARD">{UNIT_CLASS_LABELS.STANDARD}</option>
                        <option value="BPO">{UNIT_CLASS_LABELS.BPO}</option>
                      </select>
                      <p className="text-xs text-slate-500 mt-1">
                        {UNIT_CLASS_DESCRIPTIONS[newUnitForm.unitClass === 'BPO' ? 'BPO' : 'STANDARD']}
                      </p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Estado Inicial</label>
                      <select className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500" value={newUnitForm.status} onChange={e => setNewUnitForm({...newUnitForm, status: e.target.value as UnitStatus})}>
                        <option value={UnitStatus.ACTIVE}>Activo</option>
                        <option value={UnitStatus.PENDING}>Pendiente</option>
                        <option value={UnitStatus.ISSUE}>Con Incidencias</option>
                        <option value={UnitStatus.DEACTIVATED}>Desactivado</option>
                      </select>
                      {newUnitForm.status === UnitStatus.DEACTIVATED && (
                        <p className="text-xs text-amber-700 mt-1">
                          Una unidad desactivada no participa en conteos ni procesos (personal, equipos, headcount, etc.).
                        </p>
                      )}
                    </div>

                    {/* Image Upload Section */}
                    <div>
                       <label className="block text-sm font-medium text-slate-700 mb-1">Fotos de la Unidad</label>
                       <div className="flex gap-2 mb-2">
                         <input 
                           type="text" 
                           className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm focus:ring-2 focus:ring-blue-500" 
                           placeholder="URL de imagen..." 
                           value={newUnitImageUrl} 
                           onChange={e => setNewUnitImageUrl(e.target.value)} 
                         />
                         <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                            <Camera size={20} className="text-slate-600"/>
                            <input type="file" accept="image/*" className="hidden" onChange={handleFileUploadForNewUnit} />
                         </label>
                         <button onClick={handleAddImageToNewUnit} disabled={!newUnitImageUrl} className="bg-blue-50 text-blue-600 p-2 rounded-lg hover:bg-blue-100 disabled:opacity-50 border border-blue-100"><Plus size={20} /></button>
                       </div>
                       
                       {/* Preview */}
                       {newUnitImages.length > 0 ? (
                         <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar">
                           {newUnitImages.map((img, idx) => (
                             <div key={idx} className="relative shrink-0 w-20 h-20 group">
                                <img src={img} alt="preview" className="w-full h-full object-cover rounded-lg border border-slate-200" />
                                <button onClick={() => handleRemoveImageFromNewUnit(idx)} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                                  <X size={12} />
                                </button>
                             </div>
                           ))}
                         </div>
                       ) : (
                         <div className="w-full py-4 border-2 border-dashed border-slate-200 rounded-lg flex flex-col items-center justify-center text-slate-400">
                           <ImageIcon size={24} className="mb-1 opacity-50"/>
                           <span className="text-xs">Sin fotos seleccionadas</span>
                         </div>
                       )}
                    </div>

                    <button 
                      onClick={handleAddUnit} 
                      disabled={!newUnitForm.name || !newUnitForm.clientName || isCreatingUnit}
                      className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center justify-center gap-2"
                    >
                      {isCreatingUnit ? (
                        <>
                          <RefreshCw size={16} className="animate-spin" />
                          <span>Creando unidad...</span>
                        </>
                      ) : (
                        <span>Crear Unidad</span>
                      )}
                    </button>
                </div>
              </div>
            </div>
          )}
        </div>
        </>
      );
    }

    if (currentView === 'settings') {
      return (
        <>
        {keepAliveViews}
        <div className="p-6 md:p-8 space-y-8 animate-in fade-in duration-500 pb-20">
           <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Configuración del Sistema</h1>
              <p className="text-slate-500">Administración general de la plataforma</p>
            </div>
           </div>

           {/* --- PERMISSIONS MANAGEMENT (NEW) --- */}
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <button
                  onClick={() => toggleSettingsSection('permissions')}
                  className="w-full px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center hover:bg-slate-100 transition-colors"
                >
                  <h3 className="font-bold text-slate-700 flex items-center"><Shield className="mr-2" size={18} /> Control de Accesos y Permisos</h3>
                  <div className="flex items-center gap-2">
                    {isPermsSaved && <span className="text-green-600 text-xs font-bold flex items-center"><CheckCircle2 size={14} className="mr-1"/> Guardado</span>}
                    <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.permissions ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {settingsSections.permissions && (
                <div className="p-6">
                    <p className="text-sm text-slate-600 mb-6">Defina qué pueden ver y editar los diferentes roles en la plataforma.</p>
                    
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-slate-200">
                            <thead>
                                <tr>
                                    <th className="px-4 py-3 bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider sticky left-0 z-10">Módulo / Función</th>
                                    {['ADMIN', 'OPERATIONS', 'OPERATIONS_SUPERVISOR', 'WAREHOUSE_ADMIN', 'COMMERCIAL', 'CLIENT'].map(role => (
                                        <th key={role} className="px-4 py-3 bg-slate-50 text-center text-xs font-bold text-slate-500 uppercase tracking-wider border-l border-slate-200">
                                            {role === 'ADMIN' ? 'Admin' : role === 'OPERATIONS' ? 'Operaciones' : role === 'OPERATIONS_SUPERVISOR' ? 'Sup. Ops' : role === 'WAREHOUSE_ADMIN' ? 'Almacén' : role === 'COMMERCIAL' ? 'Comercial' : 'Cliente'}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-slate-200">
                                {(Object.keys(FEATURE_LABELS) as AppFeature[]).map(feature => (
                                    <tr key={feature} className="hover:bg-slate-50">
                                        <td className="px-4 py-3 text-sm font-medium text-slate-700 sticky left-0 bg-white">{FEATURE_LABELS[feature]}</td>
                                        {['ADMIN', 'OPERATIONS', 'OPERATIONS_SUPERVISOR', 'WAREHOUSE_ADMIN', 'COMMERCIAL', 'CLIENT'].map(roleStr => {
                                            const role = roleStr as UserRole;
                                            const perm = permissions[role]?.[feature] ?? { view: false, edit: false };
                                            const quotesFixed = feature === 'QUOTES';
                                            const quotesAllowed = role === 'ADMIN' || role === 'COMMERCIAL';
                                            const clientUnitBookViewOnly = role === 'CLIENT' && feature === 'UNIT_BOOK';
                                            const lockedForClient = role === 'CLIENT' && feature === 'WORK_PLAN';
                                            const viewLocked = lockedForClient || clientUnitBookViewOnly || quotesFixed;
                                            const viewChecked = quotesFixed ? quotesAllowed : clientUnitBookViewOnly ? true : lockedForClient ? false : perm.view;
                                            const lockedClientEdit = role === 'CLIENT' && (feature === 'UNIT_BOOK' || feature === 'WORK_PLAN' || feature === 'VACATIONS' || feature === 'TRAININGS');
                                            const editLocked = lockedClientEdit || quotesFixed || !viewChecked;
                                            const editChecked = quotesFixed ? quotesAllowed : lockedClientEdit ? false : perm.edit;
                                            return (
                                                <td key={role} className="px-4 py-3 text-center border-l border-slate-200">
                                                    <div className="flex flex-col items-center gap-2">
                                                        <label className={`flex items-center space-x-2 text-xs ${viewLocked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`} title={quotesFixed ? 'El Cotizador queda reservado a Administrador, Super Administrador y Comercial' : clientUnitBookViewOnly ? 'El cliente solo descarga el folleto' : undefined}>
                                                            <input 
                                                                type="checkbox" 
                                                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                                                checked={viewChecked}
                                                                disabled={viewLocked}
                                                                onChange={(e) => handlePermissionChange(role, feature, 'view', e.target.checked)}
                                                            />
                                                            <span className={viewChecked ? 'text-slate-700' : 'text-slate-400'}>Ver</span>
                                                        </label>
                                                        <label className={`flex items-center space-x-2 text-xs ${editLocked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                                                            <input 
                                                                type="checkbox" 
                                                                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                                                                checked={editChecked}
                                                                onChange={(e) => handlePermissionChange(role, feature, 'edit', e.target.checked)}
                                                                disabled={editLocked}
                                                            />
                                                            <span className={editChecked ? 'text-slate-700' : 'text-slate-400'}>Editar</span>
                                                        </label>
                                                    </div>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="mt-6 flex justify-end">
                        <button 
                          type="button"
                          onClick={handleSavePermissions} 
                          className="bg-slate-800 text-white px-4 py-2 rounded-lg font-medium hover:bg-slate-900 transition-colors flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Save size={16} className="mr-2"/> Guardar Configuración de Permisos
                        </button>
                    </div>
                </div>
                )}
           </div>

            {/* --- Branding Configuration --- */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <button
                  onClick={() => toggleSettingsSection('branding')}
                  className="w-full px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center hover:bg-slate-100 transition-colors"
                >
                  <h3 className="font-bold text-slate-700 flex items-center"><Palette className="mr-2" size={18} /> Personalización de Marca</h3>
                  <div className="flex items-center gap-2">
                    {isLogoSaved && <span className="text-green-600 text-xs font-bold flex items-center"><CheckCircle2 size={14} className="mr-1"/> Guardado</span>}
                    <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.branding ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {settingsSections.branding && (
                <div className="p-6">
                    <p className="text-sm text-slate-600 mb-4">Actualice el logotipo que aparece en el menú lateral y en los reportes.</p>
                    <div className="flex flex-col md:flex-row gap-6 items-start">
                        <div className="w-full md:w-1/2 space-y-3">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">URL del Logo</label>
                                <div className="flex gap-2">
                                    <input 
                                        type="text" 
                                        className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                                        value={companyLogo}
                                        onChange={e => setCompanyLogo(e.target.value)}
                                        placeholder="https://..."
                                    />
                                    <label className="bg-slate-100 px-3 py-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center">
                                        <Camera size={18} className="text-slate-600"/>
                                        <input 
                                          type="file" 
                                          accept="image/*" 
                                          className="hidden" 
                                          onChange={handleLogoFileUpload}
                                        />
                                    </label>
                                </div>
                            </div>
                            <button 
                              type="button"
                              onClick={handleSaveLogo} 
                              className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={!companyLogo || companyLogo.trim() === ''}
                            >
                                <Save size={16} className="mr-2"/> Guardar Cambio
                            </button>
                        </div>
                        <div className="w-full md:w-1/2 flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50">
                            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Vista Previa</span>
                            {companyLogo ? (
                                <img src={companyLogo} alt="Logo Preview" className="h-16 object-contain" />
                            ) : (
                                <ImageIcon size={32} className="text-slate-300"/>
                            )}
                        </div>
                    </div>
                </div>
                )}
            </div>

           {/* --- Users Management --- */}
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
             <button
               onClick={() => toggleSettingsSection('users')}
               className="w-full px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center hover:bg-slate-100 transition-colors"
             >
               <h3 className="font-bold text-slate-700 flex items-center"><Users className="mr-2" size={18} /> Usuarios Registrados</h3>
               <div className="flex items-center gap-2">
                 {(currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN') && (
                   <button 
                     onClick={(e) => { e.stopPropagation(); openAddUserModal(); }} 
                     className="bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-md text-xs font-medium hover:bg-slate-50 transition-colors flex items-center"
                   >
                      <UserPlus size={14} className="mr-1.5" /> Nuevo Usuario
                   </button>
                 )}
                 <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.users ? 'rotate-180' : ''}`} />
               </div>
             </button>
             {settingsSections.users && (
             <div className="p-6">
             <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-white">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Usuario</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Email</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Rol</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Contraseña</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Empresa(s) Asignada(s)</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase tracking-wider">Acciones</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                   {usersLoading ? (
                     <tr>
                       <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                         <div className="flex items-center justify-center">
                           <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-orange-500 mr-3"></div>
                           Cargando usuarios...
                         </div>
                       </td>
                     </tr>
                   ) : users.length === 0 ? (
                     <tr>
                       <td colSpan={(currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN') ? 6 : 5} className="px-6 py-8 text-center text-slate-400">No hay usuarios registrados</td>
                     </tr>
                   ) : (
                     users.map(u => {
                       const isProcessing = userOperationLoading.type !== null && 
                         (userOperationLoading.userId === u.id || 
                          (userOperationLoading.type === 'create' && !userOperationLoading.userId));
                       return (
                         <tr key={u.id} className={`hover:bg-slate-50 ${isProcessing ? 'opacity-50' : ''}`}>
                            <td className="px-6 py-4 whitespace-nowrap flex items-center">
                              <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600 mr-3">{u.avatar}</div>
                              <span className="text-sm font-medium text-slate-900">{u.name}</span>
                              {isProcessing && (
                                <div className="ml-2 animate-spin rounded-full h-4 w-4 border-b-2 border-orange-500"></div>
                              )}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">{u.email}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-xs font-medium bg-slate-100 px-2 py-1 rounded-full text-slate-600">{USER_ROLE_LABELS[u.role] || u.role}</span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500 font-mono">
                          {u.temporaryPassword ? (
                            <span className="text-green-600" title="Contraseña temporal">{u.temporaryPassword}</span>
                          ) : (
                            <span className="text-slate-300 italic">••••••••</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                                {u.linkedClientNames && u.linkedClientNames.length > 0 ? (
                                    <span className="block truncate max-w-xs" title={u.linkedClientNames.join(', ')}>
                                        {u.linkedClientNames.join(', ')}
                                    </span>
                                ) : (
                                    <span className="text-slate-300 italic">Global / Sin asignar</span>
                                )}
                            </td>
                            {(currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN') && (
                              <td className="px-6 py-4 whitespace-nowrap text-right">
                                 <button 
                                   onClick={() => openEditUserModal(u)} 
                                   disabled={isProcessing}
                                   className="text-blue-400 hover:text-blue-600 p-1 rounded hover:bg-blue-50 mr-2 disabled:opacity-50 disabled:cursor-not-allowed" 
                                   title="Editar usuario">
                                   <Edit2 size={16}/>
                                 </button>
                                 {/* Botón de cambio de password: solo visible si el usuario actual puede cambiar passwords de este usuario */}
                                 {(() => {
                                   const canChangePassword = 
                                     currentUser?.role === 'SUPER_ADMIN' || // Super admin puede cambiar cualquier password
                                     (currentUser?.role === 'ADMIN' && u.role !== 'ADMIN' && u.role !== 'SUPER_ADMIN') || // Admin puede cambiar passwords excepto de otros admins/super_admins
                                     (currentUser?.id === u.id); // Cualquier usuario puede cambiar su propia password
                                   
                                   if (!canChangePassword) return null;
                                   
                                   return (
                                     <button 
                                       onClick={() => openChangePasswordModal(u)} 
                                       disabled={isProcessing}
                                       className="text-amber-400 hover:text-amber-600 p-1 rounded hover:bg-amber-50 mr-2 disabled:opacity-50 disabled:cursor-not-allowed" 
                                       title={
                                         currentUser?.role === 'SUPER_ADMIN' 
                                           ? 'Cambiar contraseña (Super Administrador)' 
                                           : currentUser?.role === 'ADMIN'
                                           ? 'Cambiar contraseña (Administrador)'
                                           : 'Cambiar mi contraseña'
                                       }>
                                       <Shield size={16}/>
                                     </button>
                                   );
                                 })()}
                                 {/* Botón para gestionar unidades visibles: solo para usuarios CLIENT */}
                                 {u.role === 'CLIENT' && (
                                   <button 
                                     onClick={(e) => { e.stopPropagation(); handleOpenVisibleUnitsModal(u); }} 
                                     disabled={isProcessing}
                                     className="text-green-400 hover:text-green-600 p-1 rounded hover:bg-green-50 mr-2 disabled:opacity-50 disabled:cursor-not-allowed" 
                                     title="Gestionar unidades visibles">
                                     <Eye size={16}/>
                                   </button>
                                 )}
                                 {(() => {
                                   const isSelf = currentUser?.id === u.id;
                                   return (
                                     <button 
                                       onClick={() => handleDeleteUser(u.id)} 
                                       disabled={isProcessing || isSelf}
                                       className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed" 
                                       title={isSelf ? 'No puedes eliminar tu propio usuario' : 'Eliminar usuario'}>
                                       <Trash2 size={16}/>
                                     </button>
                                   );
                                 })()}
                              </td>
                            )}
                         </tr>
                       );
                     })
                   )}
                </tbody>
             </table>
             </div>
             )}
           </div>

           {/* --- Management Staff Registry --- */}
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
             <button
               onClick={() => toggleSettingsSection('staff')}
               className="w-full px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center hover:bg-slate-100 transition-colors"
             >
               <h3 className="font-bold text-slate-700 flex items-center"><Briefcase className="mr-2" size={18} /> Gestión de Equipo de Supervisión (Global)</h3>
               <div className="flex items-center gap-2">
                 <button 
                   onClick={(e) => { e.stopPropagation(); setEditingStaff(null); setNewStaffForm({ name: '', role: 'COORDINATOR', email: '', status: 'activo', archived: false }); setNewStaffPhotoUrl(''); setShowAddStaffModal(true); }} 
                   className="bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-md text-xs font-medium hover:bg-slate-50 transition-colors flex items-center"
                 >
                    <Plus size={14} className="mr-1.5" /> Agregar Personal
                 </button>
                 <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.staff ? 'rotate-180' : ''}`} />
               </div>
             </button>
             {settingsSections.staff && (
             <div className="p-6">
               <table className="min-w-full divide-y divide-slate-200">
                 <thead className="bg-slate-50">
                   <tr>
                     <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Personal</th>
                     <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">DNI</th>
                     <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Rol</th>
                     <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Estado</th>
                     <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Fechas</th>
                     <th className="px-4 py-3 text-right text-xs font-medium text-slate-500 uppercase tracking-wider">Acciones</th>
                   </tr>
                 </thead>
                 <tbody className="bg-white divide-y divide-slate-200">
                   {staffLoading ? (
                     <tr>
                       <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                         <div className="flex items-center justify-center">
                           <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-orange-500 mr-3"></div>
                           Cargando personal...
                         </div>
                       </td>
                     </tr>
                   ) : managementStaff.length === 0 ? (
                     <tr>
                       <td colSpan={6} className="px-6 py-8 text-center text-slate-400">No hay personal registrado</td>
                     </tr>
                   ) : (
                     managementStaff.map(staff => (
                       <tr key={staff.id} className="hover:bg-slate-50">
                         <td className="px-4 py-4 whitespace-nowrap">
                           <div className="flex items-center">
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 flex-shrink-0 mr-3">
                              <SafeImage 
                                src={staff.photo} 
                                alt={staff.name} 
                                className="w-full h-full object-cover"
                                bucket="unit-images"
                                fallback={<div className="w-full h-full flex items-center justify-center font-bold text-slate-400 text-sm">?</div>}
                              />
                            </div>
                             <div>
                               <div className="text-sm font-medium text-slate-900">{staff.name}</div>
                               <div className="text-xs text-slate-500">{staff.email || 'Sin email'}</div>
                               {staff.phone && <div className="text-xs text-slate-400">{staff.phone}</div>}
                             </div>
                           </div>
                         </td>
                         <td className="px-4 py-4 whitespace-nowrap text-sm text-slate-500 font-mono">
                           {staff.dni || <span className="text-slate-300 italic">-</span>}
                         </td>
                         <td className="px-4 py-4 whitespace-nowrap">
                           <span className="text-xs font-medium bg-blue-100 px-2 py-1 rounded-full text-blue-700">
                             {staff.role === 'COORDINATOR' ? 'Coordinador' : staff.role === 'RESIDENT_SUPERVISOR' ? 'Sup. Residente' : 'Sup. Ronda'}
                           </span>
                         </td>
                         <td className="px-4 py-4 whitespace-nowrap">
                           <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                             staff.status === 'cesado' 
                               ? 'bg-red-100 text-red-700' 
                               : 'bg-green-100 text-green-700'
                           }`}>
                             {staff.status === 'cesado' ? 'Cesado' : 'Activo'}
                           </span>
                         </td>
                         <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-500">
                           {staff.startDate && (
                             <div>Inicio: {new Date(staff.startDate).toLocaleDateString('es-ES')}</div>
                           )}
                           {staff.endDate && (
                             <div className="text-red-600">Fin: {new Date(staff.endDate).toLocaleDateString('es-ES')}</div>
                           )}
                           {!staff.startDate && !staff.endDate && <span className="text-slate-300 italic">-</span>}
                         </td>
                         <td className="px-4 py-4 whitespace-nowrap text-right text-sm font-medium">
                           <div className="flex items-center justify-end space-x-2">
                             <button
                               onClick={() => openEditStaffModal(staff)}
                               className="text-blue-600 hover:text-blue-900 p-1 rounded hover:bg-blue-50"
                               title="Editar"
                             >
                               <Edit2 size={16} />
                             </button>
                             {staff.status === 'cesado' && (
                               <button
                                 onClick={() => handleArchiveStaff(staff.id)}
                                 className="text-amber-600 hover:text-amber-900 p-1 rounded hover:bg-amber-50"
                                 title="Archivar trabajador"
                               >
                                 <ArchiveIcon size={16} />
                               </button>
                             )}
                             <button
                               onClick={() => handleDeleteStaff(staff.id)}
                               className="text-red-600 hover:text-red-900 p-1 rounded hover:bg-red-50"
                               title="Eliminar"
                             >
                               <Trash2 size={16} />
                             </button>
                           </div>
                         </td>
                       </tr>
                     ))
                   )}
                 </tbody>
               </table>
             </div>
             )}
           </div>

           {/* --- Clients Management (admin y superadmin) --- */}
           {(currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') && (
             <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
               <div className="w-full border-b border-slate-100 bg-slate-50">
                 <div className="px-6 py-4 flex justify-between items-center hover:bg-slate-100 transition-colors">
                   <div
                     onClick={() => toggleSettingsSection('clients')}
                     className="flex-1 flex justify-between items-center cursor-pointer"
                   >
                     <h3 className="font-bold text-slate-700 flex items-center"><Building className="mr-2" size={18} /> Gestión de Clientes</h3>
                     <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.clients ? 'rotate-180' : ''}`} />
                   </div>
                   <button 
                     onClick={(e) => { e.stopPropagation(); openAddClientModal(); }} 
                     className="bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-md text-xs font-medium hover:bg-slate-50 transition-colors flex items-center ml-2"
                   >
                     <Plus size={14} className="mr-1.5" /> Nuevo Cliente
                   </button>
                 </div>
               </div>
               {settingsSections.clients && (
               <div className="p-6">
                 {clientsLoading ? (
                   <div className="text-center py-8 text-slate-500">
                     <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500 mx-auto mb-3"></div>
                     Cargando clientes...
                   </div>
                 ) : clients.length === 0 ? (
                   <div className="text-center py-8 text-slate-400">
                     <Building size={32} className="mx-auto mb-3 opacity-50" />
                     <p>No hay clientes registrados</p>
                     <p className="text-xs mt-1">Cree un cliente para poder asignarlo a unidades</p>
                   </div>
                 ) : (
                   <div className="space-y-4">
                     {clients.map(client => (
                       <div key={client.id} className="border border-slate-200 rounded-lg p-4 hover:bg-slate-50 transition-colors">
                         <div className="flex justify-between items-start">
                           <div className="flex-1">
                             <div className="flex items-center gap-3 mb-2">
                               <h4 className="font-bold text-slate-800">{client.name}</h4>
                               <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">
                                 RUC: {client.ruc}
                               </span>
                               {client.administeredEmployer && (
                                 <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-medium">
                                   Empresa administrada
                                 </span>
                               )}
                               {client.showFullLogHistory && (
                                 <span className="text-xs bg-violet-100 text-violet-800 px-2 py-0.5 rounded-full font-medium">
                                   Historial completo
                                 </span>
                               )}
                             </div>
                             {client.representatives.length > 0 && (
                               <div className="mt-3 space-y-2">
                                 <p className="text-xs font-bold text-slate-500 uppercase">Representantes:</p>
                                 {client.representatives.map((rep, idx) => (
                                   <div key={idx} className="text-sm text-slate-600 bg-slate-50 p-2 rounded border border-slate-100">
                                     <div className="font-medium">{rep.name}</div>
                                     {rep.phone && <div className="text-xs text-slate-500">Tel: {rep.phone}</div>}
                                     {rep.email && <div className="text-xs text-slate-500">Email: {rep.email}</div>}
                                   </div>
                                 ))}
                               </div>
                             )}
                           </div>
                           <div className="flex gap-2 ml-4">
                             <button
                               onClick={() => openEditClientModal(client)}
                               className="text-blue-600 hover:text-blue-900 p-1.5 rounded hover:bg-blue-50"
                               title="Editar cliente"
                             >
                               <Edit2 size={16} />
                             </button>
                             <button
                               onClick={() => handleDeleteClient(client.id)}
                               className="text-red-600 hover:text-red-900 p-1.5 rounded hover:bg-red-50"
                               title="Eliminar cliente"
                             >
                               <Trash2 size={16} />
                             </button>
                           </div>
                         </div>
                       </div>
                     ))}
                   </div>
                 )}
               </div>
             )}
           </div>
           )}

           {/* --- Integrations & API Configuration --- */}
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
             <button
               onClick={() => toggleSettingsSection('integrations')}
               className="w-full px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center hover:bg-slate-100 transition-colors"
             >
               <h3 className="font-bold text-slate-700 flex items-center"><Globe className="mr-2" size={18} /> Integraciones y APIs</h3>
               <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.integrations ? 'rotate-180' : ''}`} />
             </button>
             {settingsSections.integrations && (
             <div className="p-6">
               <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                 {/* --- Google Gemini API Configuration --- */}
                 <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                   <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50 to-purple-50 flex justify-between items-center">
                       <h3 className="font-bold text-slate-700 flex items-center"><Sparkles className="mr-2 text-purple-500" size={18} /> Google Gemini API (IA)</h3>
                       {isGeminiSaved && <span className="text-green-600 text-xs font-bold flex items-center"><CheckCircle2 size={14} className="mr-1"/> Guardado</span>}
                   </div>
                   <div className="p-6 space-y-4">
                    <p className="text-sm text-slate-600">Configura tu clave API para habilitar la generación de reportes ejecutivos inteligentes.</p>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center"><Key size={14} className="mr-1"/> API Key</label>
                      <input 
                        type="password" 
                        className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                        value={geminiKey}
                        onChange={e => setGeminiKey(e.target.value)}
                        placeholder="Pegar API Key de Google AI Studio..."
                      />
                    </div>
                    <div className="flex justify-between items-center mt-4">
                       <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-xs text-purple-600 hover:text-purple-800 underline">Obtener API Key</a>
                       <button onClick={handleSaveGeminiKey} className="bg-purple-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-purple-700 transition-colors flex items-center">
                          <Save size={16} className="mr-2"/> Guardar API Key
                       </button>
                    </div>
                   </div>
                 </div>

                 {/* --- Google Maps Geocoding API Configuration --- */}
                 <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                   <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-blue-50 to-green-50 flex justify-between items-center">
                       <h3 className="font-bold text-slate-700 flex items-center"><MapPin className="mr-2 text-blue-500" size={18} /> Google Maps Geocoding API</h3>
                       {isGoogleMapsSaved && <span className="text-green-600 text-xs font-bold flex items-center"><CheckCircle2 size={14} className="mr-1"/> Guardado</span>}
                   </div>
                   <div className="p-6 space-y-4">
                    <p className="text-sm text-slate-600">Configura tu clave API para geocodificación de direcciones. Se usa como respaldo cuando OpenStreetMap no encuentra resultados.</p>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center"><Key size={14} className="mr-1"/> API Key</label>
                      <input 
                        type="password" 
                        className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                        value={googleMapsKey}
                        onChange={e => setGoogleMapsKey(e.target.value)}
                        placeholder="Pegar API Key de Google Cloud Console..."
                      />
                    </div>
                    <div className="flex justify-between items-center mt-4">
                       <a href="https://console.cloud.google.com/google/maps-apis/credentials" target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:text-blue-800 underline">Obtener API Key</a>
                       <button onClick={async () => {
                         try {
                           const { saveGoogleMapsApiKey } = await import('./services/googleMapsService');
                           await saveGoogleMapsApiKey(googleMapsKey);
                           setIsGoogleMapsSaved(true);
                           setTimeout(() => setIsGoogleMapsSaved(false), 3000);
                         } catch (error) {
                           console.error('Error al guardar API key:', error);
                           alert('Error al guardar la API Key. Por favor, intente nuevamente.');
                         }
                       }} className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center">
                          <Save size={16} className="mr-2"/> Guardar API Key
                       </button>
                    </div>
                   </div>
                 </div>

                 {/* --- API Configuration Section (Inventory) --- */}
                 <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                   <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                       <h3 className="font-bold text-slate-700 flex items-center"><Server className="mr-2" size={18} /> API Inventario (Integración)</h3>
                       {isInventoryConfigSaved && <span className="text-green-600 text-xs font-bold flex items-center"><CheckCircle2 size={14} className="mr-1"/> Guardado</span>}
                   </div>
                   <div className="p-6">
                    <div className="space-y-4">
                        <div className="flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-100">
                            <div>
                                <p className="text-sm font-bold text-slate-800">Modo Simulación</p>
                                <p className="text-xs text-slate-500">Usar datos de prueba.</p>
                            </div>
                            <button onClick={() => setApiConfig({...apiConfig, useMock: !apiConfig.useMock})} className={`transition-colors ${apiConfig.useMock ? 'text-blue-600' : 'text-slate-400'}`}>
                                {apiConfig.useMock ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
                            </button>
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center"><Server size={14} className="mr-1"/> Base URL</label>
                            <input 
                              type="text" 
                              className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                              value={apiConfig.baseUrl}
                              onChange={e => setApiConfig({...apiConfig, baseUrl: e.target.value})}
                              disabled={apiConfig.useMock}
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center"><Key size={14} className="mr-1"/> Token</label>
                            <input 
                              type="password" 
                              className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                              value={apiConfig.apiKey}
                              onChange={e => setApiConfig({...apiConfig, apiKey: e.target.value})}
                              disabled={apiConfig.useMock}
                            />
                        </div>

                        <div className="mt-4 text-right">
                            <button onClick={handleSaveApiConfig} className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center ml-auto">
                                <Save size={16} className="mr-2"/> Guardar Configuración
                            </button>
                        </div>
                    </div>
                   </div>
                 </div>
               </div>
             </div>
             )}
           </div>

           {/* --- Positions Management --- */}
           {(currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN') && (
             <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
               <button
                 onClick={() => toggleSettingsSection('positions')}
                 className="w-full px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center hover:bg-slate-100 transition-colors"
               >
                 <h3 className="font-bold text-slate-700 flex items-center"><Briefcase className="mr-2" size={18} /> Gestión de Puestos Predefinidos</h3>
                 <ChevronDown size={18} className={`text-slate-500 transition-transform ${settingsSections.positions ? 'rotate-180' : ''}`} />
               </button>
               {settingsSections.positions && (
               <div className="p-6">
                 <PositionsManagementSection currentUserRole={currentUser?.role} />
               </div>
               )}
             </div>
           )}


           {/* Add/Edit User Modal */}
           {showUserModal && (
             <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col animate-in fade-in zoom-in-95 duration-200">
                  <div className="bg-blue-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center">
                      <h3 className="font-bold text-lg flex items-center">
                          {editingUser ? <><Edit2 className="mr-2" size={20}/> Editar Usuario</> : <><UserPlus className="mr-2" size={20}/> Nuevo Usuario</>}
                      </h3>
                      <button onClick={() => setShowUserModal(false)} className="text-white/80 hover:text-white"><X size={20} /></button>
                  </div>
                  <div className="p-6 space-y-4">
                      <div><label className="block text-sm font-medium text-slate-700 mb-1">Nombre</label><input type="text" className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={userForm.name} onChange={e => setUserForm({...userForm, name: e.target.value})} /></div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">DNI</label>
                        <input type="text" maxLength={20} className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={userForm.dni} onChange={e => setUserForm({...userForm, dni: e.target.value})} placeholder="Documento de quien emite" />
                        <p className="text-xs text-slate-500 mt-1">Se envía a OpaloSis al emitir una liquidación. Entre 8 y 20 caracteres.</p>
                      </div>
                      <div><label className="block text-sm font-medium text-slate-700 mb-1">Email</label><input type="email" className="w-full border border-slate-300 rounded-lg p-2 outline-none bg-slate-50" value={userForm.email} onChange={e => setUserForm({...userForm, email: e.target.value})} disabled={!!editingUser} /></div>
                      {!editingUser && (
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Contraseña</label>
                          <input 
                            type="password" 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                            value={userForm.password} 
                            onChange={e => setUserForm({...userForm, password: e.target.value})} 
                            placeholder="Mínimo 6 caracteres"
                          />
                          <p className="text-xs text-slate-500 mt-1">La contraseña se usará para iniciar sesión</p>
                        </div>
                      )}
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Rol</label>
                        <select className="w-full border border-slate-300 rounded-lg p-2 outline-none" value={userForm.role} onChange={e => setUserForm({...userForm, role: e.target.value as UserRole})}>
                          <option value="OPERATIONS">Operaciones</option>
                          <option value="OPERATIONS_SUPERVISOR">Supervisor Operaciones</option>
                          <option value="WAREHOUSE_ADMIN">Almacén Admin</option>
                          <option value="COMMERCIAL">Comercial</option>
                          <option value="CLIENT">Cliente</option>
                          <option value="ADMIN">Administrador</option>
                          {currentUser?.role === 'SUPER_ADMIN' && (
                            <option value="SUPER_ADMIN">Super Administrador</option>
                          )}
                        </select>
                        {userForm.role === 'SUPER_ADMIN' && currentUser?.role !== 'SUPER_ADMIN' && (
                          <p className="text-xs text-red-600 mt-1">Solo los superadministradores pueden crear usuarios con este rol</p>
                        )}
                      </div>
                      
                      {/* Linked Client Selection for ALL relevant roles */}
                      {['CLIENT', 'OPERATIONS', 'OPERATIONS_SUPERVISOR'].includes(userForm.role) && (
                          <div>
                              <label className="block text-sm font-medium text-slate-700 mb-2">Empresas / Clientes Asignados</label>
                              <div className="border border-slate-300 rounded-lg p-2 bg-slate-50 max-h-40 overflow-y-auto">
                                  {clientsLoading ? (
                                    <p className="text-xs text-slate-400 italic p-1">Cargando clientes...</p>
                                  ) : (() => {
                                    // Combinar clientes de la tabla clients con clientNames de unidades existentes
                                    const clientNamesFromTable = clients.map(c => c.name);
                                    const clientNamesFromUnits = Array.from(new Set(units.map(u => u.clientName).filter(Boolean)));
                                    const allClientNames = Array.from(new Set([...clientNamesFromTable, ...clientNamesFromUnits]));
                                    
                                    if (allClientNames.length === 0) {
                                      return (
                                        <p className="text-xs text-slate-400 italic p-1">
                                          {(currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN')
                                            ? 'No hay clientes creados. Cree clientes primero en la sección "Gestión de Clientes".' 
                                            : 'No hay clientes disponibles.'}
                                        </p>
                                      );
                                    }
                                    
                                    return allClientNames.map(clientName => {
                                      const clientFromTable = clients.find(c => c.name === clientName);
                                      const isFromTable = !!clientFromTable;
                                      
                                      return (
                                        <label key={clientName} className="flex items-center p-1.5 hover:bg-slate-100 rounded cursor-pointer">
                                            <input 
                                              type="checkbox" 
                                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 mr-2"
                                              checked={userForm.linkedClientNames.includes(clientName)}
                                              onChange={() => handleToggleLinkedClient(clientName)}
                                            />
                                            <span className="text-sm text-slate-700">{clientName}</span>
                                            {clientFromTable?.ruc && (
                                              <span className="text-xs text-slate-500 ml-2">({clientFromTable.ruc})</span>
                                            )}
                                            {!isFromTable && (
                                              <span className="text-xs text-amber-600 ml-2 italic">(de unidades existentes)</span>
                                            )}
                                        </label>
                                      );
                                    });
                                  })()}
                              </div>
                              <p className="text-xs text-slate-500 mt-1">
                                  {userForm.linkedClientNames.length > 0 
                                    ? `Seleccionados: ${userForm.linkedClientNames.length}` 
                                    : "Ninguno seleccionado (Verá todo si es Operaciones, nada si es Cliente)"}
                              </p>
                          </div>
                      )}

                      {currentUser?.role === 'SUPER_ADMIN' && userForm.role !== 'SUPER_ADMIN' && (
                        <label className="flex items-start gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                          <input
                            type="checkbox"
                            className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                            checked={userForm.canDeleteAttendanceIncidents}
                            onChange={(e) =>
                              setUserForm({ ...userForm, canDeleteAttendanceIncidents: e.target.checked })
                            }
                          />
                          <span>
                            <span className="block text-sm font-medium text-slate-800">
                              Puede borrar expedientes /falta
                            </span>
                            <span className="block text-xs text-slate-500 mt-0.5">
                              Autonomía para eliminar registros de prueba o erróneos en OpsFlow. El mensaje en Mattermost no se borra.
                            </span>
                          </span>
                        </label>
                      )}

                      <button 
                        onClick={handleSaveUser} 
                        disabled={userOperationLoading.type === 'create' || userOperationLoading.type === 'update'}
                        className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                      >
                        {userOperationLoading.type === 'create' || userOperationLoading.type === 'update' ? (
                          <>
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                            {editingUser ? 'Guardando...' : 'Creando usuario...'}
                          </>
                        ) : (
                          editingUser ? 'Guardar Cambios' : 'Crear Usuario'
                        )}
                      </button>
                  </div>
                </div>
             </div>
           )}

           {/* Change Password Modal */}
           {showChangePasswordModal && (
             <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col animate-in fade-in zoom-in-95 duration-200">
                  <div className="bg-amber-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center">
                      <h3 className="font-bold text-lg flex items-center">
                          <Shield className="mr-2" size={20}/> Cambiar Contraseña
                      </h3>
                      <button onClick={() => setShowChangePasswordModal(false)} className="text-white/80 hover:text-white"><X size={20} /></button>
                  </div>
                  <div className="p-6 space-y-4">
                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Nueva Contraseña</label>
                          <input 
                            type="password" 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                            value={passwordForm.newPassword} 
                            onChange={e => setPasswordForm({...passwordForm, newPassword: e.target.value})} 
                            placeholder="Mínimo 6 caracteres"
                          />
                      </div>
                      <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Confirmar Contraseña</label>
                          <input 
                            type="password" 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                            value={passwordForm.confirmPassword} 
                            onChange={e => setPasswordForm({...passwordForm, confirmPassword: e.target.value})} 
                            placeholder="Repita la contraseña"
                          />
                      </div>
                      <button 
                        onClick={handleChangePassword} 
                        disabled={userOperationLoading.type === 'password'}
                        className="w-full bg-amber-600 text-white py-2.5 rounded-lg font-medium hover:bg-amber-700 transition-colors mt-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                      >
                        {userOperationLoading.type === 'password' ? (
                          <>
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                            Cambiando contraseña...
                          </>
                        ) : (
                          'Cambiar Contraseña'
                        )}
                      </button>
                  </div>
                </div>
             </div>
           )}

           {/* Add/Edit Staff Modal */}
           {showAddStaffModal && (
             <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="bg-indigo-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center shrink-0">
                      <h3 className="font-bold text-lg flex items-center">
                        <Briefcase className="mr-2" size={20}/> 
                        {editingStaff ? 'Editar Personal' : 'Nuevo Supervisor/Coord.'}
                      </h3>
                      <button onClick={() => { setShowAddStaffModal(false); setEditingStaff(null); setNewStaffForm({ name: '', role: 'COORDINATOR', email: '', status: 'activo', archived: false }); setNewStaffPhotoUrl(''); }} className="text-white/80 hover:text-white"><X size={20} /></button>
                  </div>
                  <div className="p-6 space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Nombre Completo *</label>
                        <input 
                          type="text" 
                          className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                          value={newStaffForm.name || ''} 
                          onChange={e => setNewStaffForm({...newStaffForm, name: e.target.value})} 
                          required
                        />
                      </div>
                      
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">DNI</label>
                        <input 
                          type="text" 
                          className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                          value={newStaffForm.dni || ''} 
                          onChange={e => setNewStaffForm({...newStaffForm, dni: e.target.value})} 
                          placeholder="Documento Nacional de Identidad"
                        />
                      </div>
                      
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Rol de Gestión *</label>
                        <select 
                          className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                          value={newStaffForm.role || 'COORDINATOR'} 
                          onChange={e => setNewStaffForm({...newStaffForm, role: e.target.value as ManagementRole})}
                        >
                          <option value="COORDINATOR">Coordinador</option>
                          <option value="RESIDENT_SUPERVISOR">Supervisor Residente</option>
                          <option value="ROVING_SUPERVISOR">Supervisor de Ronda</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                        <input 
                          type="email" 
                          className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                          value={newStaffForm.email || ''} 
                          onChange={e => setNewStaffForm({...newStaffForm, email: e.target.value})} 
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Teléfono</label>
                        <input 
                          type="tel" 
                          className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                          value={newStaffForm.phone || ''} 
                          onChange={e => setNewStaffForm({...newStaffForm, phone: e.target.value})} 
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Inicio</label>
                          <DateInput 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                            value={newStaffForm.startDate || ''} 
                            onChange={startDate => setNewStaffForm({...newStaffForm, startDate})} 
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Fecha de Fin</label>
                          <DateInput 
                            className="w-full border border-slate-300 rounded-lg p-2 outline-none" 
                            value={newStaffForm.endDate || ''} 
                            onChange={endDate => {
                              setNewStaffForm({
                                ...newStaffForm, 
                                endDate,
                                // El trigger de la BD cambiará automáticamente el status a 'cesado'
                              });
                            }} 
                          />
                          {newStaffForm.endDate && (
                            <p className="text-xs text-amber-600 mt-1">El trabajador pasará a estado "Cesado"</p>
                          )}
                        </div>
                      </div>
                      
                      {/* Staff Photo */}
                      <div>
                       <label className="block text-sm font-medium text-slate-700 mb-1">Foto (URL o Upload)</label>
                       <div className="flex gap-2">
                         <input 
                           type="text" 
                           className="flex-1 border border-slate-300 rounded-lg p-2 outline-none text-sm" 
                           placeholder="URL de imagen..." 
                           value={newStaffPhotoUrl} 
                           onChange={e => setNewStaffPhotoUrl(e.target.value)} 
                         />
                         <label className="bg-slate-100 p-2 rounded-lg cursor-pointer hover:bg-slate-200 border border-slate-200 flex items-center justify-center">
                            <Camera size={20} className="text-slate-600"/>
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                                if (e.target.files && e.target.files[0]) {
                                    setNewStaffPhotoUrl(URL.createObjectURL(e.target.files[0]));
                                }
                            }} />
                         </label>
                       </div>
                       {newStaffPhotoUrl && <img src={newStaffPhotoUrl} alt="prev" className="w-16 h-16 object-cover rounded mt-2 border border-slate-200" />}
                      </div>

                      <button 
                        onClick={handleSaveStaff} 
                        className="w-full bg-indigo-600 text-white py-2.5 rounded-lg font-medium hover:bg-indigo-700 transition-colors mt-2"
                      >
                        {editingStaff ? 'Guardar Cambios' : 'Agregar a Registro'}
                      </button>
                  </div>
                </div>
             </div>
           )}

          {/* Client Management Modal (solo admin) */}
          {showClientModal && (currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
                <div className="bg-blue-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center shrink-0">
                  <div className="flex items-center font-bold text-lg">
                    <Building className="mr-2" size={20}/>
                    {editingClient ? 'Editar Cliente' : 'Nuevo Cliente'}
                  </div>
                  <button onClick={() => setShowClientModal(false)} className="text-white/80 hover:text-white">
                    <X size={20} />
                  </button>
                </div>
                <div className="p-6 space-y-4 overflow-y-auto">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Cliente *</label>
                    <input
                      type="text"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Ej. Banco Global S.A."
                      value={clientForm.name}
                      onChange={e => setClientForm({...clientForm, name: e.target.value})}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">RUC *</label>
                    <input
                      type="text"
                      className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Ej. 20123456789"
                      value={clientForm.ruc}
                      onChange={e => setClientForm({...clientForm, ruc: e.target.value})}
                    />
                  </div>

                  <label className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    <input
                      type="checkbox"
                      className="mt-1 rounded border-emerald-300 text-emerald-700 focus:ring-emerald-500"
                      checked={clientForm.administeredEmployer}
                      onChange={(e) => setClientForm({
                        ...clientForm,
                        administeredEmployer: e.target.checked,
                        opalosisCompanyId: e.target.checked ? clientForm.opalosisCompanyId : '',
                      })}
                    />
                    <span>
                      <span className="block text-sm font-medium text-slate-800">Empresa administrada</span>
                      <span className="block text-xs text-slate-600 mt-1">
                        Sus trabajadores no entran a Opalo Peru, Intermediación ni Tercerización. Se registran en esta razón social y este RUC, y el mismo envío llega a Opalosis y a Know+. Úselo para Elaia, ITC y las demás empresas cliente cuya planilla administramos.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 rounded-lg border border-violet-200 bg-violet-50 p-3">
                    <input
                      type="checkbox"
                      className="mt-1 rounded border-violet-300 text-violet-700 focus:ring-violet-500"
                      checked={clientForm.showFullLogHistory}
                      onChange={(e) => setClientForm({
                        ...clientForm,
                        showFullLogHistory: e.target.checked,
                      })}
                    />
                    <span>
                      <span className="block text-sm font-medium text-slate-800">Mostrar historial completo en Supervisión</span>
                      <span className="block text-xs text-slate-600 mt-1">
                        En las unidades de este cliente, la pestaña Supervisión muestra todos los eventos registrados. Si está apagado, solo se ven los últimos 30 días.
                      </span>
                    </span>
                  </label>
                  {clientForm.administeredEmployer && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Código Opalosis (opcional)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="w-full border border-slate-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="Solo si Opalosis ya tiene un código propio"
                        value={clientForm.opalosisCompanyId}
                        onChange={e => setClientForm({
                          ...clientForm,
                          opalosisCompanyId: e.target.value.replace(/\D/g, ''),
                        })}
                      />
                      <p className="text-xs text-slate-500 mt-1">
                        Si no lo tiene, déjelo vacío. Viajan la razón social y el RUC. No use 103, 104 ni 153: esos son del grupo.
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-sm font-medium text-slate-700">Representantes *</label>
                      <button
                        type="button"
                        onClick={handleAddRepresentative}
                        className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded hover:bg-blue-100 flex items-center"
                      >
                        <Plus size={14} className="mr-1" /> Agregar Representante
                      </button>
                    </div>
                    <div className="space-y-3">
                      {clientForm.representatives.map((rep, index) => (
                        <div key={index} className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">Representante {index + 1}</span>
                            {clientForm.representatives.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveRepresentative(index)}
                                className="text-red-500 hover:text-red-700"
                              >
                                <X size={16} />
                              </button>
                            )}
                          </div>
                          <div className="space-y-2">
                            <input
                              type="text"
                              className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder="Nombre completo *"
                              value={rep.name}
                              onChange={e => handleUpdateRepresentative(index, 'name', e.target.value)}
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="tel"
                                className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                                placeholder="Teléfono"
                                value={rep.phone}
                                onChange={e => handleUpdateRepresentative(index, 'phone', e.target.value)}
                              />
                              <input
                                type="email"
                                className="w-full border border-slate-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                                placeholder="Email"
                                value={rep.email}
                                onChange={e => handleUpdateRepresentative(index, 'email', e.target.value)}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={handleSaveClient}
                    disabled={!clientForm.name || !clientForm.ruc}
                    className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors mt-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                  >
                    {editingClient ? 'Guardar Cambios' : 'Crear Cliente'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        </>
      );
    }

    return (
      <>
        {keepAliveViews}
      </>
    );
  };

  if (isPublicIncidentLanding) {
    return <PublicIncidentForm />;
  }

  if (isPublicHeadcountLanding) {
    return <PublicHeadcountView />;
  }

  if (isPublicFichaLanding) {
    return <ComplementaryFichaLanding />;
  }

  // Si no está autenticado, solo mostrar el login (ya manejado en renderContent)
  if (!isAuthenticated || !currentUser) {
    return renderContent();
  }

  // Modal de alertas de cumpleaños (solo cumpleaños de hoy)
  const BirthdayAlertsModal = () => {
    // Filtrar solo alertas de hoy (daysUntil === 0)
    const todayAlerts = birthdayAlerts.filter(alert => alert.daysUntil === 0);
    
    if (!showBirthdayAlerts || todayAlerts.length === 0) return null;
    
    return (
      <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
        <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
          <div className="bg-pink-600 text-white px-6 py-4 flex justify-between items-center">
            <h3 className="font-bold text-lg flex items-center">
              <Cake className="mr-2" size={20} />
              Cumpleaños de Hoy
            </h3>
            <button 
              onClick={dismissBirthdayAlerts}
              className="text-white/80 hover:text-white"
            >
              <X size={20} />
            </button>
          </div>
          <div className="p-6 overflow-y-auto flex-1">
            <div className="space-y-2">
              {todayAlerts.map((alert, idx) => (
                <div key={idx} className="bg-pink-50 border border-pink-200 rounded-lg p-3">
                  <p className="font-medium text-slate-800">
                    🎉 {alert.name} cumple {alert.age} año{alert.age !== 1 ? 's' : ''} hoy
                  </p>
                  <p className="text-sm text-slate-600 mt-1">Unidad: {alert.unitName}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50">
            <button
              onClick={dismissBirthdayAlerts}
              className="w-full bg-pink-600 text-white py-2.5 rounded-lg font-medium hover:bg-pink-700 transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    );
  };

  const navRole = currentUser.role;
  const isClientNav = navRole === 'CLIENT';
  const isOpsNav =
    navRole === 'SUPER_ADMIN' ||
    navRole === 'ADMIN' ||
    navRole === 'OPERATIONS' ||
    navRole === 'OPERATIONS_SUPERVISOR';
  const canViewNav = (feature: AppFeature) => checkPermission(navRole, feature, 'view');
  const showNavOperaciones = isClientNav
    ? true
    : canViewNav('DASHBOARD') ||
      canViewNav('CONTROL_CENTER') ||
      canViewNav('UNIT_OVERVIEW') ||
      canViewNav('REPORTS') ||
      isOpsNav ||
      canViewNav('MATTERMOST') ||
      canViewNav('HEADCOUNT') ||
      canViewNav('SUPERVISION_PLANNING') ||
      canViewNav('TRAININGS') ||
      canViewNav('VACATIONS') ||
      canViewNav('ATS_RECEPTION') ||
      canViewNav('HR_OPALOSIS');
  const showNavAdministracion =
    !isClientNav &&
    (canViewNav('LOGISTICS') ||
      canViewNav('INVENTORY') ||
      canViewNav('ARCHIVE') ||
      navRole === 'ADMIN' ||
      navRole === 'SUPER_ADMIN');
  const showNavComercial = !isClientNav && (canViewNav('BILLING') || canViewNav('QUOTES'));
  const showNavSistema = canViewNav('SETTINGS');

  const lockMainScroll =
    currentView === 'control-center' ||
    currentView === 'quotes' ||
    currentView === 'billing' ||
    currentUser.role === 'COMMERCIAL';

  return (
    <>
      <BirthdayAlertsModal />
      <HelpPanel
        open={showHelp}
        onClose={() => setShowHelp(false)}
        currentView={currentUser.role === 'COMMERCIAL' ? 'quotes' : currentView}
        selectedUnitId={selectedUnitId}
      />
      {!showHelp && (
        <HelpTriggerButton variant="floating" onClick={() => setShowHelp(true)} />
      )}
      <div className="flex h-screen bg-slate-50 overflow-hidden">
      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      
      {/* Sidebar */}
      <aside 
        className={`${sidebarOpen ? 'w-64 translate-x-0' : 'w-0 -translate-x-full'} fixed inset-y-0 left-0 z-50 bg-slate-900 text-white transition-all duration-300 ease-in-out md:relative flex flex-col shadow-xl overflow-hidden ${navCollapsed ? 'md:w-0 md:min-w-0 md:translate-x-0 md:shadow-none' : 'md:w-64 md:translate-x-0'}`}
      >
        <div className="p-4 md:p-6 flex items-center justify-between border-b border-slate-800 shrink-0 min-w-0">
          <div className="flex items-center space-x-2 font-bold text-lg md:text-xl tracking-tight min-w-0 flex-1">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="3">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
            </div>
            <span className="truncate min-w-0">OpsFlow</span>
          </div>
          <button type="button" onClick={toggleNavCollapsed} className="hidden md:inline-flex text-slate-400 hover:text-white shrink-0 ml-2 p-1 rounded-md hover:bg-slate-800" title="Ocultar secciones" aria-label="Ocultar secciones">
            <PanelLeftClose size={18} />
          </button>
          <button onClick={() => setSidebarOpen(false)} className="md:hidden text-slate-400 hover:text-white shrink-0 ml-2">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 p-2 md:p-4 space-y-1 md:space-y-2 overflow-y-auto overflow-x-hidden min-h-0">
          {/* Navegación para usuarios CLIENT */}
          {currentUser.role === 'CLIENT' ? (
            <>
              <SidebarGroupLabel>Operaciones</SidebarGroupLabel>
              <button 
                onClick={() => { setCurrentView('dashboard'); rememberUnitsPosition(); setSidebarOpen(false); }}
                className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'dashboard' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
              >
                <LayoutDashboard size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                <span className="truncate min-w-0">Dashboard</span>
              </button>
              
              {checkPermission(currentUser.role, 'UNIT_OVERVIEW', 'view') && (
                <button 
                  onClick={() => { setCurrentView('units'); rememberUnitsPosition(); setSidebarOpen(false); }}
                  className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'units' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                >
                  <Building size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                  <span className="truncate min-w-0">Unidades</span>
                </button>
              )}
              
              {checkPermission(currentUser.role, 'CONTROL_CENTER', 'view') && (
                <button 
                  onClick={() => { setCurrentView('control-center'); rememberUnitsPosition(); setSidebarOpen(false); }}
                  className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'control-center' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                >
                  <LayoutList size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                  <span className="truncate min-w-0">Centro de Control</span>
                </button>
              )}

              {/* Headcount - Visible for users with HEADCOUNT view permission */}
              {checkPermission(currentUser.role, 'HEADCOUNT', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('headcount'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'headcount' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Users size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Headcount</span>
                  </button>
              )}

              {checkPermission(currentUser.role, 'TRAININGS', 'view') && (
                  <button
                    onClick={() => { setTrainingsRefresh((n) => n + 1); setCurrentView('trainings'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'trainings' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Award size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Capacitaciones</span>
                  </button>
              )}
            </>
          ) : (
            <>
              {/* Navegación para otros roles (ADMIN, OPERATIONS, etc.) */}
              {showNavOperaciones && <SidebarGroupLabel>Operaciones</SidebarGroupLabel>}
              {checkPermission(currentUser.role, 'DASHBOARD', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('dashboard'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'dashboard' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <LayoutDashboard size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Dashboard</span>
                  </button>
              )}
              
              {checkPermission(currentUser.role, 'CONTROL_CENTER', 'view') && (
                 <button 
                    onClick={() => { setCurrentView('control-center'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'control-center' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <LayoutList size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Centro de Control</span>
                 </button>
              )}

              {checkPermission(currentUser.role, 'UNIT_OVERVIEW', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('units'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'units' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Building size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Unidades</span>
                  </button>
              )}

              {/* New Reports Link */}
              {checkPermission(currentUser.role, 'REPORTS', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('reports'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'reports' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <FileBarChart size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Informes</span>
                  </button>
              )}

              {/* Operations Dashboard - Visible for SUPER_ADMIN, ADMIN, OPERATIONS, OPERATIONS_SUPERVISOR */}
              {(currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN' || currentUser.role === 'OPERATIONS' || currentUser.role === 'OPERATIONS_SUPERVISOR') && (
                  <button 
                    onClick={() => { setCurrentView('operations-dashboard'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'operations-dashboard' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Activity size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Dashboard Operaciones</span>
                  </button>
              )}

              {/* Retenes - Visible for SUPER_ADMIN, ADMIN, OPERATIONS, OPERATIONS_SUPERVISOR */}
              {(currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN' || currentUser.role === 'OPERATIONS' || currentUser.role === 'OPERATIONS_SUPERVISOR') && (
                  <button 
                    onClick={() => { setCurrentView('retenes'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'retenes' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <UserCheck size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Retenes</span>
                  </button>
              )}

              {checkPermission(currentUser.role, 'MATTERMOST', 'view') && (
                  <button
                    onClick={() => { setCurrentView('mattermost'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'mattermost' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <MessageCircle size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Mattermost</span>
                  </button>
              )}

              {/* Headcount - Visible for users with HEADCOUNT view permission */}
              {checkPermission(currentUser.role, 'HEADCOUNT', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('headcount'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'headcount' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Users size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Headcount</span>
                  </button>
              )}

              {checkPermission(currentUser.role, 'SUPERVISION_PLANNING', 'view') && (
                  <button
                    onClick={() => { setCurrentView('supervision-planning'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'supervision-planning' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Route size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Supervisión</span>
                  </button>
              )}

              {/* Supervisión Nocturna - Visible for SUPER_ADMIN, ADMIN, OPERATIONS, OPERATIONS_SUPERVISOR */}
              {(currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN' || currentUser.role === 'OPERATIONS' || currentUser.role === 'OPERATIONS_SUPERVISOR') && (
                  <button 
                    onClick={() => { setCurrentView('night-supervision'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'night-supervision' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Moon size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Supervisión Nocturna</span>
                  </button>
              )}

              {checkPermission(currentUser.role, 'TRAININGS', 'view') && (
                  <button
                    onClick={() => { setTrainingsRefresh((n) => n + 1); setCurrentView('trainings'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'trainings' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Award size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Capacitaciones</span>
                  </button>
              )}

              {/* Vacaciones */}
              {checkPermission(currentUser.role, 'VACATIONS', 'view') && (
                  <button 
                    onClick={() => {
                      setVacationsNavTab(pendingVacationAuthCount > 0 ? 'approvals' : undefined);
                      rememberUnitsPosition();
                      setCurrentView('vacations');
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 relative ${currentView === 'vacations' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Palmtree size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0 flex-1 text-left">Vacaciones</span>
                    {pendingVacationAuthCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {pendingVacationAuthCount}
                      </span>
                    )}
                  </button>
              )}

              {/* Gestión de Trabajadores - Visible for SUPER_ADMIN, ADMIN, OPERATIONS, OPERATIONS_SUPERVISOR */}
              {(currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN' || currentUser.role === 'OPERATIONS' || currentUser.role === 'OPERATIONS_SUPERVISOR') && (
                  <button 
                    onClick={() => { setCurrentView('workers-management'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'workers-management' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <UserCheck size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Trabajadores</span>
                  </button>
              )}

              {/* Recepción ATS (archivo / solo consulta) */}
              {checkPermission(currentUser.role, 'ATS_RECEPTION', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('ats-reception'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'ats-reception' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Inbox size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0 flex-1 text-left">Recepción ATS</span>
                    <span className={`shrink-0 text-[10px] font-medium uppercase tracking-wide ${currentView === 'ats-reception' ? 'text-blue-100' : 'text-slate-500'}`}>
                      Archivo
                    </span>
                  </button>
              )}

              {/* Presentaciones ATS (entrevista / ficha) */}
              {checkPermission(currentUser.role, 'ATS_RECEPTION', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('ats-presentations'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'ats-presentations' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <ClipboardList size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0 flex-1 text-left">Presentaciones ATS</span>
                    {atsPresentationPending > 0 && (
                      <span className={`shrink-0 min-w-[1.25rem] h-5 px-1.5 rounded-full text-xs font-bold flex items-center justify-center ${currentView === 'ats-presentations' ? 'bg-white text-blue-700' : 'bg-amber-500 text-white'}`}>
                        {atsPresentationPending > 99 ? '99+' : atsPresentationPending}
                      </span>
                    )}
                  </button>
              )}

              {/* Envío Opalosis RRHH */}
              {checkPermission(currentUser.role, 'HR_OPALOSIS', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('hr-opalosis'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'hr-opalosis' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Send size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Envío Opalosis</span>
                  </button>
              )}

              {showNavAdministracion && <SidebarGroupLabel>Administración</SidebarGroupLabel>}

              {currentUser.role !== 'CLIENT' && checkPermission(currentUser.role, 'LOGISTICS', 'view') && (
                  <button
                    onClick={() => { setCurrentView('warehouse-orders'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'warehouse-orders' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <ClipboardList size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Pedidos al almacén</span>
                  </button>
              )}

              {checkPermission(currentUser.role, 'INVENTORY', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('inventory'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'inventory' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Boxes size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Inventario</span>
                  </button>
              )}

              {/* Archivo - Visible for users with ARCHIVE permission */}
              {checkPermission(currentUser.role, 'ARCHIVE', 'view') && (
                  <button 
                    onClick={() => { setCurrentView('archive'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'archive' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <ArchiveIcon size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Archivo</span>
                  </button>
              )}

              {/* Auditoría - Solo para administradores y super administradores */}
              {(currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') && (
                  <button 
                    onClick={() => { setCurrentView('audit-logs'); rememberUnitsPosition(); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'audit-logs' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <FileText size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Auditoría</span>
                  </button>
              )}

              {showNavComercial && (
                <>
                  <SidebarGroupLabel>Comercial</SidebarGroupLabel>
                  {checkPermission(currentUser.role, 'BILLING', 'view') && (
                      <button
                        onClick={() => { setCurrentView('billing'); rememberUnitsPosition(); setSidebarOpen(false); }}
                        className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'billing' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                      >
                        <Receipt size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                        <span className="truncate min-w-0">Facturación</span>
                      </button>
                  )}
                  {checkPermission(currentUser.role, 'QUOTES', 'view') && (
                      <button
                        onClick={() => { setCurrentView('quotes'); rememberUnitsPosition(); setSidebarOpen(false); }}
                        className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${(currentUser.role === 'COMMERCIAL' ? 'quotes' : currentView) === 'quotes' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                      >
                        <FileText size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                        <span className="truncate min-w-0">Cotizador</span>
                      </button>
                  )}
                </>
              )}

              {showNavSistema && (
                <>
                  <SidebarGroupLabel>Sistema</SidebarGroupLabel>
                  <button 
                    onClick={() => { setCurrentView('settings'); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'settings' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Settings size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Configuración</span>
                  </button>
                  <button 
                    onClick={() => { setCurrentView('assets-catalog'); setSidebarOpen(false); }}
                    className={`w-full flex items-center space-x-2 md:space-x-3 px-3 md:px-4 py-2.5 md:py-3 rounded-lg transition-colors text-sm md:text-base min-w-0 ${currentView === 'assets-catalog' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Package size={18} className="md:w-5 md:h-5 shrink-0 flex-shrink-0" />
                    <span className="truncate min-w-0">Catálogo</span>
                  </button>
                </>
              )}
            </>
          )}
          <div className="pt-2 md:pt-3 border-t border-slate-800 mt-2">
            <HelpTriggerButton
              variant="sidebar"
              onClick={() => {
                setShowHelp(true);
                setSidebarOpen(false);
              }}
            />
          </div>
        </nav>

        {/* User Switcher for Demo */}
        <div className="p-3 md:p-4 border-t border-slate-800 relative shrink-0 min-w-0">
          <button 
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="w-full flex items-center space-x-2 md:space-x-3 hover:bg-slate-800 p-2 rounded-lg transition-colors min-w-0"
          >
            <div className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-600 flex items-center justify-center text-xs md:text-sm font-bold shrink-0 flex-shrink-0">
              {currentUser.avatar}
            </div>
            <div className="flex-1 text-left min-w-0 overflow-hidden">
              <p className="text-xs md:text-sm font-medium truncate">{currentUser.name}</p>
              <p className="text-[10px] md:text-xs text-slate-400 truncate">{USER_ROLE_LABELS[currentUser.role] || currentUser.role}</p>
            </div>
            <ChevronDown size={14} className={`text-slate-500 transition-transform shrink-0 flex-shrink-0 md:w-4 md:h-4 ${showUserMenu ? 'rotate-180' : ''}`} />
          </button>

          {/* User Menu */}
          {showUserMenu && currentUser && (
            <div className="absolute bottom-full left-2 right-2 md:left-4 md:right-4 mb-2 bg-slate-800 rounded-xl border border-slate-700 shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 max-h-[60vh] overflow-y-auto">
               <div className="p-2 text-[10px] md:text-xs font-semibold text-slate-500 uppercase">Usuario</div>
               <div className="px-3 md:px-4 py-2 text-xs md:text-sm text-slate-300 border-b border-slate-700">
                 <p className="font-medium truncate">{currentUser.name}</p>
                 <p className="text-[10px] md:text-xs text-slate-400 truncate">{currentUser.email}</p>
                 <p className="text-[10px] md:text-xs text-slate-500 mt-1">Rol: {USER_ROLE_LABELS[currentUser.role] || currentUser.role}</p>
               </div>
               {users.length > 0 && users.length > 1 && (
                 <>
                   <div className="p-2 text-[10px] md:text-xs font-semibold text-slate-500 uppercase border-t border-slate-700 mt-2">Cambiar Usuario</div>
                   {users.map(user => (
                     <button
                       key={user.id}
                       onClick={() => { setCurrentUser(user); setShowUserMenu(false); }}
                       className={`w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-sm flex items-center hover:bg-slate-700 ${currentUser.id === user.id ? 'text-blue-400 bg-slate-700/50' : 'text-slate-300'}`}
                     >
                        <span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-current mr-2 shrink-0"></span>
                        <span className="truncate">{user.name} ({USER_ROLE_LABELS[user.role] || user.role})</span>
                     </button>
                   ))}
                 </>
               )}
               <button
                 onClick={handleLogout}
                 className="w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-sm flex items-center hover:bg-red-900/20 text-red-400 border-t border-slate-700 mt-2"
               >
                 <LogOut size={14} className="mr-2 shrink-0 md:w-4 md:h-4" />
                 Cerrar Sesión
               </button>
            </div>
          )}
        </div>

        {/* Powered By Logo Section - DYNAMIC */}
        <div className="px-4 md:px-6 pb-4 md:pb-6 pt-2 flex flex-col items-center justify-center shrink-0 min-w-0">
            <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1 md:mb-2">Powered By</span>
            {companyLogo && companyLogo.trim() !== '' ? (
              <img 
                src={companyLogo} 
                alt="Company Logo" 
                className="h-8 md:h-10 w-auto object-contain max-w-[calc(100%-2rem)] md:max-w-full"
                onError={(e) => {
                  console.error('Error al cargar logo');
                  // Si falla, usar el logo por defecto
                  e.currentTarget.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjUwIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0IHdpZHRoPSIxNTAiIGhlaWdodD0iNTAiIGZpbGw9IiNmM2Y0ZjYiLz48dGV4dCB4PSI1MCUiIHk9IjUwJSIgZm9udC1mYW1pbHk9IkFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmaWxsPSIjNjY2IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkeT0iLjNlbSI+TE9HTzwvdGV4dD48L3N2Zz4=';
                }}
              />
            ) : (
              <div className="h-8 md:h-10 w-20 md:w-24 bg-slate-700 rounded flex items-center justify-center text-white text-[10px] md:text-xs font-bold">
                LOGO
              </div>
            )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden bg-slate-50 md:ml-0">
        {/* Top Bar (Mobile only mostly) */}
        <header className={`bg-white h-11 border-b border-slate-200 flex items-center justify-between px-3 shrink-0 z-30 relative ${navCollapsed ? '' : 'md:hidden'}`}>
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth >= 768) toggleNavCollapsed();
              else setSidebarOpen(true);
            }}
            className="inline-flex items-center gap-2 text-slate-700 p-1 rounded-md hover:bg-slate-100"
            title="Mostrar secciones"
          >
            <Menu size={20} />
            <span className={`text-sm font-medium ${navCollapsed ? 'hidden md:inline' : 'hidden'}`}>Secciones</span>
          </button>
          <span className={`font-bold text-slate-800 text-base ${navCollapsed ? 'md:hidden' : ''}`}>OpsFlow</span>
          <HelpTriggerButton variant="header" onClick={() => setShowHelp(true)} />
        </header>

        {/* Scrollable Content Area - FIXED LAYOUT for Control Center */}
        <div ref={mainScrollRef} className={`flex-1 min-h-0 relative flex flex-col ${lockMainScroll ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {pendingVacationAuthCount > 0 &&
            currentView !== 'vacations' &&
            canActAsVacationAuthorizer(currentUser.role) && (
            <div className="bg-indigo-600 text-white px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-sm">
                <Bell size={16} className="shrink-0" />
                <span>
                  Tiene <strong>{pendingVacationAuthCount}</strong> solicitud
                  {pendingVacationAuthCount !== 1 ? 'es' : ''} de vacaciones por autorizar.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVacationsNavTab('approvals');
                  rememberUnitsPosition();
                  setCurrentView('vacations');
                }}
                className="self-start sm:self-auto px-3 py-1 rounded-lg bg-white text-indigo-700 text-sm font-medium hover:bg-indigo-50"
              >
                Ir a Autorizaciones
              </button>
            </div>
          )}
           {lockMainScroll ? (
             <div className="flex-1 min-h-0 overflow-hidden">{renderContent()}</div>
           ) : (
             renderContent()
           )}
        </div>
      </main>

      {/* Modal para gestionar unidades visibles por usuario CLIENT */}
      {showVisibleUnitsModal && selectedUserForUnits && (currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-blue-600 text-white px-6 py-4 rounded-t-xl flex justify-between items-center shrink-0">
              <h3 className="font-bold text-lg flex items-center">
                <Eye className="mr-2" size={20}/> Unidades Visibles para {selectedUserForUnits.name}
              </h3>
              <button onClick={() => setShowVisibleUnitsModal(false)} className="text-white/80 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto">
              {loadingVisibleUnits ? (
                <div className="text-center py-8 text-slate-500">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500 mx-auto mb-3"></div>
                  Cargando unidades...
                </div>
              ) : (
                <div className="space-y-2">
                  {(() => {
                    // Filtrar unidades solo de los clientes vinculados al usuario CLIENT
                    // Usar availableClientNames que ya incluye los nombres obtenidos de los IDs
                    const clientNamesToFilter = availableClientNames.length > 0 
                      ? availableClientNames 
                      : (selectedUserForUnits.linkedClientNames || []);
                    
                    const allowedClientNames = new Set<string>(clientNamesToFilter);
                    
                    // Filtrar unidades solo de los clientes asignados al usuario (excluye desactivadas)
                    const filteredUnits = units.filter(unit => {
                      if (!isUnitOperational(unit)) return false;
                      if (allowedClientNames.size === 0) {
                        // Si no hay clientes asignados, no mostrar ninguna unidad
                        return false;
                      }
                      // Solo mostrar unidades de los clientes asignados
                      return allowedClientNames.has(unit.clientName);
                    });
                    
                    return filteredUnits.length === 0 ? (
                      <div>
                        <p className="text-sm text-slate-500 mb-2">
                          {clientNamesToFilter.length === 0 
                            ? 'Este usuario no tiene clientes asignados. Asigna clientes al usuario primero.'
                            : 'No hay unidades disponibles para los clientes asignados a este usuario.'}
                        </p>
                        {clientNamesToFilter.length > 0 && (
                          <p className="text-xs text-slate-400">
                            Clientes asignados: {clientNamesToFilter.join(', ')}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div>
                        <p className="text-xs text-slate-500 mb-3">
                          Selecciona las unidades que {selectedUserForUnits.name} podrá ver. 
                          Solo se muestran unidades de los clientes asignados a este usuario.
                          {clientNamesToFilter.length > 0 && (
                            <span className="block mt-1 font-medium">Clientes: {clientNamesToFilter.join(', ')}</span>
                          )}
                          {!selectedVisibleUnitIds.length && (
                            <span className="block mt-2 text-amber-600">Si no seleccionas ninguna, verá todas las unidades de los clientes asignados.</span>
                          )}
                        </p>
                        {filteredUnits.map(unit => (
                          <label key={unit.id} className="flex items-center p-2 hover:bg-slate-100 rounded-lg cursor-pointer">
                            <input
                              type="checkbox"
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 mr-3"
                              checked={selectedVisibleUnitIds.includes(unit.id)}
                              onChange={() => handleToggleVisibleUnit(unit.id)}
                            />
                            <div className="flex-1">
                              <span className="text-sm text-slate-700 font-medium">{unit.name}</span>
                              <span className="text-xs text-slate-500 ml-2">({unit.clientName})</span>
                            </div>
                          </label>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
              <button
                onClick={handleSaveVisibleUnits}
                disabled={loadingVisibleUnits}
                className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loadingVisibleUnits ? (
                  <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div> Guardando...</>
                ) : (
                  <><Save size={16} className="mr-2"/> Guardar Cambios</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de recuperación de contraseña */}
      {passwordResetToken && (
        <PasswordReset
          accessToken={passwordResetToken}
          onSuccess={() => {
            setPasswordResetToken(null);
            // Recargar la página para que el usuario pueda iniciar sesión
            window.location.reload();
          }}
          onCancel={() => {
            setPasswordResetToken(null);
          }}
        />
      )}
    </div>
    </>
  );
};

export default App;

