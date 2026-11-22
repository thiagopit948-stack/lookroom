export function profileMediaUrl(owner:string, kind:'avatar'|'banner', path?:string|null) {
  if (!path || !path.startsWith(owner + '/')) return undefined;
  return `/api/perfil/${encodeURIComponent(owner)}/${kind}?v=${encodeURIComponent(path.slice(owner.length+1))}`;
}
