export function isSameOriginRequest(request: Request): boolean {
  const target = new URL(request.url);
  const origin = URL.parse(request.headers.get('origin') ?? '');
  const host = request.headers.get('host') ?? target.host;
  return origin !== null && origin.protocol === target.protocol && origin.host === host.toLowerCase();
}
