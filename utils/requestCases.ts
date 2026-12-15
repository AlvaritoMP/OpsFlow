export type RequestCaseKind = 'REQUERIMIENTO' | 'RECLAMO' | 'INCIDENCIA' | 'OTRO';
export type RequestCaseSource = 'INTERNAL' | 'PUBLIC_FORM';

export function requestCaseKindLabel(kind?: string | null): string {
  if (kind === 'RECLAMO') return 'Reclamo';
  if (kind === 'INCIDENCIA') return 'Incidencia';
  if (kind === 'OTRO') return 'Otro';
  return 'Requerimiento';
}

export function requestCaseSourceLabel(source?: string | null): string {
  return source === 'PUBLIC_FORM' ? 'Formulario público' : 'OpsFlow';
}

export function isVideoAttachment(url: string): boolean {
  const path = url.split('?')[0].split('#')[0];
  return /\.(mp4|webm|mov|m4v)$/i.test(path);
}

export function formatRequestMoment(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function limaDateTimeLocal(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`;
}
