/**
 * Conversión de fechas entre OpsFlow (dd/mm/yyyy en UI) y Opalosis (yyyy-MM-dd en JSON API).
 * Acepta también el histórico dd-MM-yyyy.
 */

import { formatDateDisplay, parseDateInput } from './dateFormat';

/** Convierte dd/mm/yyyy | dd-MM-yyyy | yyyy-MM-dd → yyyy-MM-dd para la API de Opalosis. */
export function toOpalosisDate(value: string): string | null {
  const parsed = parseDateInput(value);
  if (!parsed) return null;
  return parsed;
}

/** Convierte yyyy-MM-dd → dd/mm/yyyy para mostrar en OpsFlow. */
export function toOpsflowDate(value: string): string {
  return formatDateDisplay(value) || value?.trim() || '';
}

/** Fecha de hoy en formato dd/mm/yyyy (OpsFlow UI). */
export function todayOpsflowDate(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/** Valida que una fecha OpsFlow (dd/mm/yyyy o dd-MM-yyyy) sea válida. */
export function isValidOpsflowDate(value: string): boolean {
  const iso = toOpalosisDate(value);
  if (!iso) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Genera ref_operaciones: OPS-DDMMYYYY-NN */
export function generateRefOperaciones(sequence: number): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const seq = String(sequence).padStart(2, '0');
  return `OPS-${dd}${mm}${yyyy}-${seq}`;
}

/** Ref única para encolados en lote (evita 409 por carrera en secuencia). */
export function generateUniqueRefOperaciones(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const uniq = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
  return `OPS-${dd}${mm}${yyyy}-${uniq}`;
}

/** Separa nombre completo en apellidos y nombres (heurística peruana). */
export function splitFullName(fullName: string): {
  apellido_paterno: string;
  apellido_materno: string;
  nombres: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { apellido_paterno: '', apellido_materno: '', nombres: '' };
  }
  if (parts.length === 1) {
    return { apellido_paterno: parts[0], apellido_materno: '', nombres: parts[0] };
  }
  if (parts.length === 2) {
    return { apellido_paterno: parts[0], apellido_materno: '', nombres: parts[1] };
  }
  if (parts.length === 3) {
    return { apellido_paterno: parts[0], apellido_materno: parts[1], nombres: parts[2] };
  }
  return {
    apellido_paterno: parts[0],
    apellido_materno: parts[1],
    nombres: parts.slice(2).join(' '),
  };
}

/** Empresas del grupo. El código es el OpaloId del catálogo GET /opalos. */
export const HR_EMPRESA_OPTIONS = [
  { code: 103, label: 'Opalo Peru S.A.C.', alias: 'Opalo Peru', ruc: '20511627061' },
  { code: 104, label: 'Opalo Intermediación S.A.C.', alias: 'Opalo Intermediación', ruc: '20548978395' },
  { code: 153, label: 'Opalo Tercerización S.A.C.', alias: 'Opalo Tercerización', ruc: '20557482416' },
] as const;

/** PaisId por defecto = Perú (catálogo Opalosis). */
export const HR_DEFAULT_PAIS_ID = 173;

/** OpaloId por defecto = Opalo Peru SAC. */
export const HR_DEFAULT_OPALO_ID = 103;

export function employerCompanyOption(code?: number | null) {
  if (code === null || code === undefined || Number.isNaN(Number(code))) return undefined;
  return HR_EMPRESA_OPTIONS.find((option) => option.code === Number(code));
}

export function employerCompanyLabel(code?: number | null): string {
  return employerCompanyOption(code)?.label ?? '';
}

export function employerCompanyRuc(code?: number | null): string {
  return employerCompanyOption(code)?.ruc ?? '';
}

/** Razón social y RUC, tal como deben viajar a Opalo SIS. */
export function employerCompanyDisplay(code?: number | null): string {
  const option = employerCompanyOption(code);
  if (!option) return '';
  return `${option.label} (RUC ${option.ruc})`;
}

/**
 * grupo: Opalo Peru, Intermediación o Tercerización.
 * administrada: empresa cliente cuya planilla registramos (Elaia, ITC, …).
 */
export type EmployerCompanyKind = 'grupo' | 'administrada';

export interface EmployerDestination {
  kind: EmployerCompanyKind;
  /** OpaloId. Vacío si la empresa administrada todavía no tiene código en el catálogo. */
  opaloId: number | null;
  label: string;
  ruc: string;
  clientId?: string | null;
}

/** Compara razones sociales ignorando tildes, puntuación y el sufijo societario. */
export function compactEmployerName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(s a c|sac|s a|sa|e i r l|eirl)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Empresa donde debe registrarse el trabajador.
 * Una empresa administrada no se convierte en Opalo Peru / Intermediación / Tercerización
 * aunque el código de grupo aparezca como respaldo.
 */
export function resolveEmployerDestination(input: {
  kind?: string | null;
  opaloId?: number | null;
  name?: string | null;
  ruc?: string | null;
  clientId?: string | null;
  fallbackCode?: number | null;
}): EmployerDestination | null {
  const name = input.name?.trim() ?? '';
  const ruc = input.ruc?.trim() ?? '';
  if (input.kind === 'administrada' && name && ruc) {
    const raw = input.opaloId;
    const opaloId =
      typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && !employerCompanyOption(raw)
        ? raw
        : null;
    return {
      kind: 'administrada',
      opaloId,
      label: name,
      ruc,
      clientId: input.clientId ?? null,
    };
  }

  const group = employerCompanyOption(
    input.kind === 'administrada' ? null : (input.opaloId ?? input.fallbackCode),
  );
  if (group) {
    return {
      kind: 'grupo',
      opaloId: group.code,
      label: group.label,
      ruc: group.ruc,
      clientId: null,
    };
  }

  if (name && ruc) {
    return {
      kind: 'administrada',
      opaloId: null,
      label: name,
      ruc,
      clientId: input.clientId ?? null,
    };
  }
  return null;
}

/** «Razón social (RUC …)», o vacío si no hay empresa destino. */
export function describeEmployer(
  input: Parameters<typeof resolveEmployerDestination>[0],
): string {
  const dest = resolveEmployerDestination(input);
  if (!dest) return '';
  return `${dest.label} (RUC ${dest.ruc})`;
}

/** Biblioteca SharePoint RRHH para UrlDocumentoAdjunto. */
export const HR_SHAREPOINT_DOCS_LIBRARY_URL =
  'https://opaloperu1.sharepoint.com/:f:/s/INDICADORESRRHH/IgB1TkyjRpcpSLPf-jZj9HUIAZY7gf2sdub0qIvk6ZqyVkU?e=253bjH';

/** TipoDocumentoId según catálogo Opalosis GET /tipo-documento. */
export const HR_TIPO_DOCUMENTO_ID_BY_CODE: Record<string, number> = {
  DNI: 1,
  PASAPORTE: 2,
  CE: 4,
  PTP: 5,
};

export const HR_TIPO_DOCUMENTO_OPTIONS = ['DNI', 'PASAPORTE', 'CE', 'PTP'] as const;
export const HR_SEXO_OPTIONS = ['M', 'F'] as const;
export const HR_ESTADO_CIVIL_OPTIONS = [
  'SOLTERO',
  'CASADO',
  'CONVIVIENTE',
  'VIUDO',
  'DIVORCIADO',
] as const;

export type HrTipoDocumento = (typeof HR_TIPO_DOCUMENTO_OPTIONS)[number];
export type HrSexo = (typeof HR_SEXO_OPTIONS)[number];
export type HrEstadoCivil = (typeof HR_ESTADO_CIVIL_OPTIONS)[number];

/** Compat: alias anterior. */
export const HR_TIPO_DOCUMENTO_ID = HR_TIPO_DOCUMENTO_ID_BY_CODE;
