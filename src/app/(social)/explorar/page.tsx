import { DiscoveryPanels } from '@/modules/social/ui/discovery-panels';
import { LookGrid } from '@/modules/social/ui/discovery-results';
import type { SocialQuery } from '@/modules/social/server/social-reader';

export default async function Explore({searchParams}:{searchParams:Promise<SocialQuery>}) {
  const query=await searchParams;
  return <section className="pd-discovery"><h1>Explorar</h1><DiscoveryPanels path="/explorar" query={query}/><LookGrid path="/explorar" query={query} params={{}}/></section>;
}
