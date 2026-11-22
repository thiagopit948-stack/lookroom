'use client';
import { useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function LookPhotos({ urls, descriptions, sizes, author }: {
  sizes: readonly { width: number; height: number }[];
  urls: readonly string[]; descriptions: readonly (string | null)[]; author: string;
}) {
  const [index, select] = useState(0);
  if (!urls.length) return <p className="pd-no-photo">Imagem indisponível</p>;
  const size = sizes[index]!;
  return <div className="pd-photos" data-portrait={size.height > size.width}>
    <Image unoptimized src={urls[index]!} width={size.width} height={size.height}
      alt={descriptions[index] || `Look de ${author}, foto ${index + 1}`} />
    {urls.length > 1 && <>
      <span className="pd-counter" aria-live="polite">{index + 1} / {urls.length}</span>
      <button type="button" aria-label="Foto anterior" onClick={() => select((index + urls.length - 1) % urls.length)}><ChevronLeft /></button>
      <button type="button" aria-label="Próxima foto" onClick={() => select((index + 1) % urls.length)}><ChevronRight /></button>
    </>}
  </div>;
}
