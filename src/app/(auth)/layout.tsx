import Image from 'next/image';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import styles from './dressing-room.module.css';

const portraits = [
  '/auth/90c42f1f-d907-4765-8cf1-72c6070822ee.jpg',
  '/auth/download.jpg',
  '/auth/fec4bb20-aaf6-4ac0-83b8-b010c278a12a.jpg',
];

export default async function AuthLayout({ children }: { readonly children: ReactNode }) {
  const dict = await getDictionary(DEFAULT_LOCALE);

  return (
    <div className={styles.room}>
      <div className={styles.theme}><ThemeToggle switchToDarkLabel={dict.theme.switchToDark} switchToLightLabel={dict.theme.switchToLight} lightShortLabel={dict.theme.lightShort} darkShortLabel={dict.theme.darkShort} /></div>
      <main id="main-content" className={styles.stage}>
        <div className={styles.mirror} aria-hidden="true">

          <svg className={styles.hearts} viewBox="0 0 45 40" aria-hidden="true" focusable="false">
            <path d="M18 31C14 26 2 22 3 14c1-7 9-8 13-1 2-9 13-9 15-2 2 7-7 15-13 20Z" fill="#e97fa5" stroke="#fff1ed" strokeWidth="2.5" />
            <path d="M36 11c-4-2-9-5-7-8 2-3 5-1 6 1 1-4 6-4 7-1 1 3-3 6-6 8Z" fill="#ffe4ed" />
          </svg>
          <div className={styles.gallery}>
            {portraits.map((src) => (
              <div className={styles.print} key={src}>
                <Image src={src} alt="" fill sizes="(max-width: 740px) 32vw, (max-width: 1150px) 30vw, 385px" />
              </div>
            ))}
          </div>
        </div>
        <div className={styles.card}>
          <Link href="/" className={styles.brand}>{dict.brand.name}<svg viewBox="0 0 170 20" aria-hidden="true"><path d="M1 10C37 38 110-14 169 13C126-14 56 20 1 10Z" fill="currentColor" /></svg></Link>
          {children}
        </div>
      </main>
    </div>
  );
}
