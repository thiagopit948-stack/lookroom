'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, House, Plus, UserRound } from 'lucide-react';

export function SocialNavigation({ profile }: { profile: string }) {
  const pathname = usePathname();
  const links = [
    { href: '/feed', label: 'Feed', icon: House },
    { href: '/explorar', label: 'Explorar', icon: Compass },
    { href: '/looks/novo', label: 'Criar look', icon: Plus },
    { href: profile, label: 'Meu perfil', icon: UserRound },
  ];
  return <nav aria-label="Navegação social">{links.map(({ href, label, icon: Icon }) =>
    <Link key={href} href={href} aria-current={pathname === href ? 'page' : pathname?.startsWith(href + '/') ? 'location' : undefined}>
      <Icon aria-hidden="true"/>{label}
    </Link>
  )}</nav>;
}
