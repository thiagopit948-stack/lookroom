import {notFound} from 'next/navigation';
import {z} from 'zod';
import { DiscoveryUnavailable } from '@/modules/social/domain/discovery';
import {readLooks,socialViewer} from '@/modules/social/server/social-reader';
import {SocialLooks} from '@/modules/social/ui/social-looks';

export default async function Look({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  if (!z.uuid().safeParse(id).success) notFound();
  let page;
  try { page=await readLooks({},undefined,false,{lookId:id}); }
  catch(error){if(error instanceof DiscoveryUnavailable) return <p role="status">A publicação aguarda a atualização do banco.</p>; throw error;}
  if (!page.items.length) notFound();
  const {session}=await socialViewer();
  return <SocialLooks page={page} viewerId={session.userId} path={'/explorar/look/'+id}/>;
}
