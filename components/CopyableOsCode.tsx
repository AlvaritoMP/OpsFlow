import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** Código copiable: OS de OpaloSis o código interno de OpsFlow. */
export function CopyableOsCode(props: {
  value: string;
  className?: string;
  /** Texto del tooltip. Por defecto habla de la orden. */
  label?: string;
  tone?: 'os' | 'code';
}) {
  const [copied, setCopied] = useState(false);
  const label = props.label || 'orden';
  const tone = props.tone || 'os';

  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    const value = props.value.trim();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const colors =
    tone === 'code'
      ? 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
      : 'border-indigo-200 bg-indigo-50 text-indigo-950 hover:bg-indigo-100';
  const icon = tone === 'code' ? 'text-slate-400' : 'text-indigo-500';

  return (
    <button
      type="button"
      onClick={(event) => void copy(event)}
      title={`Copiar ${label} ${props.value}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs font-medium ${colors} ${props.className || ''}`}
    >
      <span className="select-all">{props.value}</span>
      {copied ? <Check size={12} className="shrink-0 text-emerald-700" /> : <Copy size={12} className={`shrink-0 ${icon}`} />}
      {copied ? <span className="font-sans text-[10px] font-medium text-emerald-700">Copiado</span> : null}
    </button>
  );
}
