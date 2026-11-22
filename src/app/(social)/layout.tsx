import { socialViewer } from '@/modules/social/server/social-reader';
import { SocialShell } from '@/modules/social/ui/social-shell';
import { profileMediaUrl } from '@/modules/profiles/domain/media-url';
import './pink-dream.css';

export default async function SocialLayout({children}: {children: React.ReactNode}) {
  const {session} = await socialViewer();
  const path = 'avatar_path' in session.profile ? session.profile.avatar_path : null;
  const avatar = profileMediaUrl(session.userId,'avatar',typeof path === 'string' ? path : null);
  return <SocialShell username={session.profile.username} displayName={session.profile.display_name} avatar={avatar}>
    {children}
  </SocialShell>;
}
