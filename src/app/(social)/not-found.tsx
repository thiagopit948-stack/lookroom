import Link from 'next/link';
export default function Unavailable() { return <section className="pd-card pd-empty"><h1>Página indisponível</h1><Link href="/feed">Voltar ao feed</Link></section>; }
