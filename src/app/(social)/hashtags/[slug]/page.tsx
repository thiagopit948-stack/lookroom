import { notFound } from 'next/navigation';
import { tagSlugSchema } from '@/modules/social/domain/schemas';
import { LookGrid } from '@/modules/social/ui/discovery-results';
import type { SocialQuery } from '@/modules/social/server/social-reader';

export default async function Hashtag({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<SocialQuery>}) {
  const tag=tagSlugSchema.safeParse((await params).slug);
  if (!tag.success) notFound();
  return <section className="pd-discovery"><h1>#{tag.data}</h1><LookGrid path={'/hashtags/'+tag.data} params={{}} query={await searchParams} tag={tag.data}/></section>;
}
