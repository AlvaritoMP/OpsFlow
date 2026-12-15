import React from 'react';
import { Film } from 'lucide-react';
import { SafeImage } from './SafeImage';
import { isVideoAttachment } from '../utils/requestCases';

export const RequestAttachmentThumb: React.FC<{
  url: string;
  alt: string;
  onOpen: (url: string) => void;
  frameClassName?: string;
}> = ({ url, alt, onOpen, frameClassName = 'border-slate-200 hover:border-blue-400' }) => {
  if (isVideoAttachment(url)) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={`w-24 h-24 shrink-0 rounded-lg border-2 ${frameClassName} bg-slate-800 text-white flex flex-col items-center justify-center gap-1 text-[10px] font-semibold`}
        title="Abrir video"
      >
        <Film size={16} />
        Video
      </a>
    );
  }

  return (
    <button
      type="button"
      className={`w-24 h-24 shrink-0 rounded-lg border-2 overflow-hidden bg-slate-100 transition-colors cursor-pointer group relative p-0 block ${frameClassName}`}
      onClick={() => onOpen(url)}
      title="Ver evidencia en grande"
    >
      <SafeImage
        src={url}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform pointer-events-none"
        alt={alt}
        bucket="unit-images"
      />
    </button>
  );
};
