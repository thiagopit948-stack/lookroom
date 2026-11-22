'use client';

import Image from 'next/image';
import { Camera, Layers, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

export function GalleryTile({ cover, alt, label, count, children }: {
  cover: string | undefined; alt: string; label: string; count: number; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <div>
    <button type="button" className="pd-tile" aria-label={`Abrir publicação: ${label}`}
      aria-haspopup="dialog" onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
      {cover ? <Image unoptimized src={cover} alt={alt} width={320} height={400}/> : <Camera/>}
      {count > 1 && <span className="pd-tile-count"><Layers size={16}/> {count}</span>}
      <span className="pd-tile-label">{label}</span>
    </button>
    <dialog ref={dialog} className="pd-detail" aria-label="Publicação completa" onClose={event => {
      if (event.target === event.currentTarget) setOpen(false);
    }}>
      <form method="dialog"><button aria-label="Fechar publicação"><X/></button></form>
      {open && children}
    </dialog>
  </div>;
}
