'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Users } from 'lucide-react';
import { FollowControls } from './interactions';
import { Monogram } from './monogram';

type Person = { username: string; display_name: string; avatar?: string | undefined };

export function SuggestedPeople({ rows }: { rows: Person[] }) {
  const [message, announce] = useState('');
  return <>
    {rows.length ? <ul className="pd-people">{rows.map(person => <li key={person.username}>
      <Link href={'/perfil/' + encodeURIComponent(person.username)}>
        <Monogram name={person.display_name} src={person.avatar}/>
        <span><strong>{person.display_name}</strong><small>@{person.username}</small></span>
      </Link>
      <FollowControls handle={person.username} status="none" onFollow={announce}/>
    </li>)}</ul> : <p className="pd-panel-state"><Users size={21} aria-hidden="true"/>Nenhuma sugestão disponível nesta página.</p>}
    <small className="pd-follow-feedback" role="status">{message}</small>
  </>;
}
