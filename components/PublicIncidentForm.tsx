import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import {
  publicIncidentService,
  readPublicIncidentToken,
  type PublicIncidentSession,
} from '../services/publicIncidentService';
import { isValidPublicFichaDocument } from '../utils/documentNumber';
import { isVideoAttachment, limaDateTimeLocal } from '../utils/requestCases';

const MAX_FILES = 6;

type CaseKind = 'RECLAMO' | 'INCIDENCIA' | 'OTRO';
type Priority = 'LOW' | 'MEDIUM' | 'HIGH';

function requiresEvidence(kind: CaseKind): boolean {
  return kind === 'RECLAMO' || kind === 'INCIDENCIA';
}

interface LocalFile {
  id: string;
  file: File;
  preview: string;
}

export const PublicIncidentForm: React.FC = () => {
  const token = readPublicIncidentToken();
  const [dni, setDni] = useState('');
  const [session, setSession] = useState<PublicIncidentSession | null>(null);
  const [opening, setOpening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [caseKind, setCaseKind] = useState<CaseKind>('RECLAMO');
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [zoneChoice, setZoneChoice] = useState('');
  const [customZone, setCustomZone] = useState('');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [occurredAt, setOccurredAt] = useState(limaDateTimeLocal);
  const [files, setFiles] = useState<LocalFile[]>([]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Registro de reclamos';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  const zoneName = useMemo(() => {
    const freeText = !session || session.zones.length === 0 || zoneChoice === '__otra__';
    return (freeText ? customZone : zoneChoice).trim();
  }, [session, zoneChoice, customZone]);

  const resetCase = () => {
    setReference(null);
    setCaseKind('RECLAMO');
    setPriority('MEDIUM');
    setZoneChoice('');
    setCustomZone('');
    setDescription('');
    setOccurredAt(limaDateTimeLocal());
    setFiles((current) => {
      current.forEach((item) => URL.revokeObjectURL(item.preview));
      return [];
    });
    setError(null);
  };

  const openForm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) {
      setError('Este enlace no es válido.');
      return;
    }
    if (!isValidPublicFichaDocument(dni)) {
      setError('Ingresa el DNI autorizado para este enlace.');
      return;
    }
    setOpening(true);
    setError(null);
    try {
      const next = await publicIncidentService.open(token, dni);
      setSession(next);
      setReporterName(next.holderName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir el formulario');
    } finally {
      setOpening(false);
    }
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const room = MAX_FILES - files.length;
    const next = Array.from(list).slice(0, Math.max(room, 0)).map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
      preview: URL.createObjectURL(file),
    }));
    setFiles((current) => [...current, ...next]);
  };

  const submitCase = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!session || !token) return;
    if (zoneName.length < 2) {
      setError('Indica la zona donde ocurrió el caso.');
      return;
    }
    if (description.trim().length < 8) {
      setError('Describe el reclamo o la incidencia.');
      return;
    }
    if (reporterName.trim().length < 2) {
      setError('Indica el nombre de quien reclama.');
      return;
    }
    if (requiresEvidence(caseKind) && files.length === 0) {
      setError('Adjunta al menos una foto o un video como sustento del reclamo o la incidencia.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const attachments: string[] = [];
      for (const item of files) {
        attachments.push(await publicIncidentService.upload(token, session.sessionToken, item.file));
      }
      const result = await publicIncidentService.submit(token, session.sessionToken, {
        caseKind,
        priority,
        zoneName,
        description: description.trim(),
        reporterName: reporterName.trim(),
        occurredAt,
        attachments,
      });
      setReference(result.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el caso');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      <header className="bg-[#1e3a5f] text-white px-4 py-5">
        <div className="max-w-xl mx-auto">
          <p className="text-[11px] uppercase tracking-wider text-blue-100">Registro externo de servicio</p>
          <h1 className="text-xl font-bold mt-1">Reclamos e incidencias</h1>
          <p className="text-sm text-blue-100 mt-1">
            {session ? `${session.clientName ? `${session.clientName} · ` : ''}${session.unitName}` : 'Este formulario no da acceso a OpsFlow.'}
          </p>
        </div>
      </header>

      <main className="max-w-xl mx-auto p-4">
        {!token && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-sm text-slate-600">
            Este enlace no es válido. Pide a la coordinación el enlace de tu unidad.
          </div>
        )}

        {token && !session && (
          <form onSubmit={openForm} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex items-start gap-3">
              <ShieldCheck className="text-[#1e3a5f] shrink-0 mt-0.5" size={22} />
              <div>
                <h2 className="font-semibold text-slate-800">Ingresa con tu DNI</h2>
                <p className="text-sm text-slate-500 mt-1">Solo las personas autorizadas para esta unidad pueden registrar un caso.</p>
              </div>
            </div>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">DNI</span>
              <input
                value={dni}
                onChange={(event) => setDni(event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none focus:ring-2 focus:ring-[#1e3a5f]"
                placeholder="Documento autorizado"
              />
            </label>
            {error && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}
            <button
              type="submit"
              disabled={opening}
              className="w-full bg-[#1e3a5f] text-white rounded-xl py-3 font-medium disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {opening && <Loader2 size={16} className="animate-spin" />}
              Continuar
            </button>
          </form>
        )}

        {session && reference && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-sm">
            <CheckCircle2 className="mx-auto text-green-600" size={36} />
            <h2 className="font-bold text-lg mt-3">Caso registrado</h2>
            <p className="text-sm text-slate-500 mt-2">La coordinación de la unidad ya puede verlo y darle seguimiento.</p>
            <p className="mt-4 text-xs uppercase tracking-wide text-slate-400">Referencia</p>
            <p className="font-mono text-2xl font-bold text-slate-800">{reference}</p>
            <button type="button" onClick={resetCase} className="mt-6 w-full border border-slate-300 rounded-xl py-3 font-medium">
              Registrar otro caso
            </button>
          </div>
        )}

        {session && !reference && (
          <form onSubmit={submitCase} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <fieldset>
              <legend className="text-sm font-medium text-slate-700 mb-2">Tipo de caso</legend>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['RECLAMO', 'Reclamo'],
                  ['INCIDENCIA', 'Incidencia'],
                  ['OTRO', 'Otro'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setCaseKind(value);
                      setError(null);
                    }}
                    className={`rounded-xl border px-2 py-2 text-sm font-medium ${caseKind === value ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'border-slate-300 text-slate-600'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">Zona</span>
              {session.zones.length > 0 ? (
                <select
                  value={zoneChoice}
                  onChange={(event) => setZoneChoice(event.target.value)}
                  className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base bg-white"
                >
                  <option value="">Selecciona una zona</option>
                  {session.zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
                  <option value="__otra__">Otra zona</option>
                </select>
              ) : (
                <input
                  value={customZone}
                  onChange={(event) => setCustomZone(event.target.value)}
                  className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base"
                  placeholder="Ej. Piso 3, pasillo norte"
                />
              )}
            </label>
            {session.zones.length > 0 && zoneChoice === '__otra__' && (
              <input
                value={customZone}
                onChange={(event) => setCustomZone(event.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-3 text-base"
                placeholder="Escribe la zona"
              />
            )}

            <label className="block">
              <span className="text-sm font-medium text-slate-700">Qué ocurrió</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={5}
                className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base"
                placeholder="Ej. En esta zona no se realizó la limpieza del turno de la mañana."
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">Fecha y hora del hecho (Perú)</span>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(event) => setOccurredAt(event.target.value)}
                className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">Nombre de quien reclama</span>
              <input
                value={reporterName}
                onChange={(event) => setReporterName(event.target.value)}
                className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base"
              />
            </label>

            <fieldset>
              <legend className="text-sm font-medium text-slate-700 mb-2">Prioridad</legend>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['LOW', 'Baja'],
                  ['MEDIUM', 'Media'],
                  ['HIGH', 'Alta'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPriority(value)}
                    className={`rounded-xl border px-2 py-2 text-sm font-medium ${priority === value ? 'bg-slate-800 text-white border-slate-800' : 'border-slate-300 text-slate-600'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <label className={`flex items-center justify-center gap-2 border border-dashed rounded-xl px-3 py-4 text-sm cursor-pointer hover:bg-slate-50 ${requiresEvidence(caseKind) && files.length === 0 ? 'border-amber-400 text-slate-700 bg-amber-50/60' : 'border-slate-300 text-slate-600'}`}>
                <ImagePlus size={18} />
                {requiresEvidence(caseKind)
                  ? `Fotos o videos, obligatorio (${files.length}/${MAX_FILES})`
                  : `Fotos o videos (${files.length}/${MAX_FILES})`}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/webm,video/quicktime"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    addFiles(event.target.files);
                    event.target.value = '';
                  }}
                />
              </label>
              <p className="text-[11px] text-slate-400 mt-1">
                {requiresEvidence(caseKind)
                  ? 'El reclamo o la incidencia necesita al menos una foto o un video. Fotos hasta 8 MB y videos hasta 40 MB.'
                  : 'Fotos hasta 8 MB y videos hasta 40 MB.'}
              </p>
              {files.length > 0 && (
                <div className="flex gap-2 overflow-x-auto mt-3">
                  {files.map((item) => (
                    <div key={item.id} className="relative w-20 h-20 shrink-0">
                      {isVideoAttachment(item.file.name) || item.file.type.startsWith('video/') ? (
                        <div className="w-full h-full rounded-lg bg-slate-800 text-white text-[10px] flex items-center justify-center">Video</div>
                      ) : (
                        <img src={item.preview} alt="" className="w-full h-full object-cover rounded-lg" />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(item.preview);
                          setFiles((current) => current.filter((file) => file.id !== item.id));
                        }}
                        className="absolute -top-2 -right-2 bg-white border border-slate-200 rounded-full p-1"
                        aria-label="Quitar archivo"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#1e3a5f] text-white rounded-xl py-3 font-medium disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 size={16} className="animate-spin" />}
              {submitting ? 'Enviando caso…' : 'Enviar caso'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};
