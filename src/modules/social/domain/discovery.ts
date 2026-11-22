import { z } from 'zod';

export class DiscoveryUnavailable extends Error {}
export const searchTerm = z.string().trim().max(80).refine(value=>Array.from(value).every(char=>char.charCodeAt(0)>=32 && char.charCodeAt(0)!==127));
export const category = z.enum(['todos','looks','pessoas','hashtags']);
export function discoveryHref(path:string, params: Record<string,string>) {
  const query = new URLSearchParams(params).toString();
  return query ? path+'?'+query : path;
}
