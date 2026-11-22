import Image from 'next/image';

export function Monogram({ name, src }: { name: string; src?:string|undefined }) {
  if(src) return <Image className="pd-monogram pd-avatar" unoptimized src={src} alt="" width={80} height={80}/>;
  return <span aria-hidden="true" className="pd-monogram">{Array.from(name)[0]?.toUpperCase()}</span>;
}
