import 'server-only';

export async function readBoundedJson(message: Request | Response, maxBytes: number): Promise<unknown> {
  if (Number(message.headers.get('content-length')) > maxBytes) {
    await message.body?.cancel().catch(() => {});
    throw new RangeError('JSON body too large');
  }

  let bytes = 0;
  const body = message.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw new RangeError('JSON body too large');
      controller.enqueue(chunk);
    },
  }));
  return new Response(body).json();
}
