import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/looks/publish/route';
import { AppError } from '@/lib/errors';
import { composeLookCaption, validateManualLookDraft } from '@/modules/social/domain/look-editor';
import { MAX_CAPTION_LENGTH } from '@/modules/social/domain/schemas';

const mocks = vi.hoisted(() => ({
  configured: vi.fn(),
  getClaims: vi.fn(),
  serverClient: vi.fn(),
  publish: vi.fn(),
}));
vi.mock('@/lib/env', () => ({ isSupabaseRuntimeConfigured: mocks.configured }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.serverClient }));
vi.mock('@/modules/social/server/post-service', () => ({ executeCreateLookPost: mocks.publish }));

const origin = 'http://lookroom.test';
const metadata = { caption: 'Meu visual', tags: ['rpg'] };

function multipart(images = [new File([new Uint8Array([5, 9])], 'look.png', { type: 'image/png' })]) {
  const body = new FormData();
  body.set('metadata', JSON.stringify(metadata));
  images.forEach((image) => body.append('images', image));
  return body;
}

function request(body: FormData, headers: HeadersInit = { origin }) {
  return new Request(origin + '/api/looks/publish', { method: 'POST', body, headers });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.configured.mockReturnValue(true);
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: 'author' } }, error: null });
  mocks.serverClient.mockResolvedValue({ auth: { getClaims: mocks.getClaims } });
});

describe('manual look draft', () => {
  it('combines editable text and normalizes hashtag input with the existing metadata schema', () => {
    expect(validateManualLookDraft({
      caption: ' Look de hoje ', description: ' Botas e capa ', hashtags: '#RPG, streetwear   #look',
    })).toEqual({
      success: true,
      data: { caption: 'Look de hoje\n\nBotas e capa', tags: ['rpg', 'streetwear', 'look'], altTexts: [] },
    });
    expect(composeLookCaption('', ' Botas e capa ')).toBe('Botas e capa');
  });

  it('applies the existing caption limit to both text fields combined', () => {
    const result = validateManualLookDraft({
      caption: 'a'.repeat(MAX_CAPTION_LENGTH - 2), description: 'b', hashtags: '',
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['caption']);
  });
});

describe('publication route', () => {
  it.each(['https://other.test', 'https://lookroom.test', 'null', ''])('rejects a different or unusable origin (%s)', async (untrustedOrigin) => {
    const response = await POST(request(multipart(), { origin: untrustedOrigin }));
    expect(response.status).toBe(403);
    expect(mocks.serverClient).not.toHaveBeenCalled();
  });

  it('does not read the body when the session is missing', async () => {
    mocks.getClaims.mockResolvedValue({ data: null, error: null });
    const submission = request(multipart());
    expect((await POST(submission)).status).toBe(401);
    expect(submission.bodyUsed).toBe(false);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('bounds a streamed request even without a content length', async () => {
    const submission = new Request(origin + '/api/looks/publish', {
      method: 'POST',
      headers: { origin, 'content-type': 'multipart/form-data; boundary=fixture' },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(21 * 1024 ** 2));
          controller.close();
        },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });

    expect((await POST(submission)).status).toBe(413);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('rejects more than four images without calling the publication service', async () => {
    const image = new File(['sample'], 'look.png');
    const response = await POST(request(multipart(Array<File>(5).fill(image))));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ fieldErrors: { images: expect.any(String) } });
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('passes bytes and metadata to the existing service without trusting the declared MIME', async () => {
    mocks.publish.mockResolvedValue({ ok: true, postId: 'fictional-post' });
    const image = new File([new Uint8Array([5, 9])], 'fake-name.webp', { type: 'text/plain' });
    const response = await POST(request(multipart([image])));

    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({
      rawMetadata: metadata,
      rawImages: [{ bytes: new Uint8Array([5, 9]) }],
    }));
  });

  it('returns image validation errors without leaking unexpected server exceptions', async () => {
    mocks.publish.mockRejectedValueOnce(new AppError('VALIDATION_ERROR', 'Imagem inválida.', 400));
    const invalid = await POST(request(multipart()));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ fieldErrors: { images: 'Imagem inválida.' } });

    mocks.publish.mockRejectedValueOnce(new Error('internal-detail'));
    const unexpected = await POST(request(multipart()));
    expect(unexpected.status).toBe(500);
    expect(await unexpected.text()).not.toContain('internal-detail');
  });
});
