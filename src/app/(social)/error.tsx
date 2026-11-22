'use client';
export default function SocialError({reset}: {reset: () => void}) {
  return <section className="pd-card pd-empty" role="alert"><h2>Não foi possível carregar esta página.</h2>
    <button className="pd-more" onClick={reset}>Tentar novamente</button></section>;
}
