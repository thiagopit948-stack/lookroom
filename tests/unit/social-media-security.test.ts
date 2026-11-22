import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { POST as publishLook } from '@/app/api/looks/publish/route';
import { MAX_LOOK_REQUEST_BYTES, MAX_LOOK_UPLOAD_BYTES } from '@/modules/social/domain/look-editor';
import { GET } from '@/app/api/looks/media/[imageId]/route';
import { resetRateLimitBucketsForTesting } from '@/lib/security/rate-limit';
import { uploadSanitizedProfileAsset } from '@/modules/profiles/server/profile-service';
import { validateAndSanitizeImageBuffer } from '@/modules/social/domain/media-security';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { executeCreateLookPost, executeDeleteOwnLookPost } from '@/modules/social/server/post-service';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  viewer: vi.fn(),
}));
vi.mock('@/lib/env', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/env')>(),
  isSupabaseRuntimeConfigured: () => true,
}));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseRestrictedAdminClient: mocks.admin }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.viewer }));

const authorId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const imageId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const imagePath = `${authorId}/${imageId}.png`;

function sourceImage(width = 96, height = 64) {
  return sharp({ create: { width, height, channels: 3, background: '#e87b2a' } });
}

function viewerClient() {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: authorId }, error: null }),
  };
  const viewer = {
    from: vi.fn().mockReturnValue(query),
    auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: authorId } }, error: null }), getUser: vi.fn().mockResolvedValue({
      data: { user: { id: authorId, email_confirmed_at: '2026-01-01', is_anonymous: false } },
      error: null,
    }) },
  };
  return { query, viewer, client: viewer as unknown as SupabaseClient<Phase3Database> };
}

function adminClient() {
  const storage = {
    upload: vi.fn().mockResolvedValue({ error: null }),
    remove: vi.fn().mockResolvedValue({ error: null }),
    download: vi.fn(),
  };
  const admin = { storage: { from: vi.fn().mockReturnValue(storage) }, rpc: vi.fn() };
  mocks.admin.mockReturnValue(admin);
  return { admin, storage };
}

beforeEach(() => {
  vi.resetAllMocks();
  resetRateLimitBucketsForTesting();
});

describe('server image sanitization', () => {
  it.each(['jpeg', 'png', 'webp'] as const)('reencodes %s and checks dimensions', async (format) => {
    const input = await sourceImage().toFormat(format).toBuffer();
    const sanitized = await validateAndSanitizeImageBuffer(input);
    const metadata = await sharp(sanitized.sanitizedBytes).metadata();
    expect(metadata).toMatchObject({ format, width: 96, height: 64 });
    expect(sanitized.byteSize).toBe(sanitized.sanitizedBytes.byteLength);
  });

  it('applies EXIF orientation and removes metadata and trailing bytes', async () => {
    const input = await sourceImage().jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const extra = Buffer.from('lookroom-trailing-marker');
    const sanitized = await validateAndSanitizeImageBuffer(Buffer.concat([input, extra]));
    const output = Buffer.from(sanitized.sanitizedBytes);
    expect(output.includes(extra)).toBe(false);
    expect(await sharp(output).metadata()).toMatchObject({ width: 64, height: 96 });
    expect((await sharp(output).metadata()).exif).toBeUndefined();
  });

  it('rejects a truncated file, an oversized input and an undersized image', async () => {
    const input = await sourceImage().jpeg().toBuffer();
    const undersized = await sourceImage(63).png().toBuffer();
    await expect(validateAndSanitizeImageBuffer(input.subarray(0, 55))).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(validateAndSanitizeImageBuffer(input, input.length - 1)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(validateAndSanitizeImageBuffer(undersized)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('look media delivery', () => {
  const request = new Request(`https://lookroom.test/api/looks/media/${imageId}`);
  const context = { params: Promise.resolve({ imageId }) };

  it('does not use privileged Storage when the viewer query denies access', async () => {
    const { query, viewer } = viewerClient();
    query.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.viewer.mockResolvedValue(viewer);

    const response = await GET(request, context);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(query.eq.mock.calls).toEqual([
      ['id', imageId], ['is_server_validated', true], ['posts.is_hidden_by_moderation', false],
    ]);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('rechecks access on each request and never returns a signed redirect', async () => {
    const { query, viewer } = viewerClient();
    const { admin, storage } = adminClient();
    const bytes = await sourceImage().png().toBuffer();
    query.maybeSingle.mockResolvedValueOnce({
      data: {
        storage_path: imagePath, mime_type: 'image/png', byte_size: bytes.length,
        posts: { author_id: authorId },
      },
      error: null,
    }).mockResolvedValueOnce({ data: null, error: null });
    storage.download.mockResolvedValue({ data: new Blob([new Uint8Array(bytes)]), error: null });
    mocks.viewer.mockResolvedValue(viewer);

    const response = await GET(request, context);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('location')).toBeNull();
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    expect(admin.storage.from).toHaveBeenCalledWith('look-media-validated');
    expect(storage.download).toHaveBeenCalledWith(imagePath);
    expect((await GET(request, context)).status).toBe(404);
    expect(storage.download).toHaveBeenCalledTimes(1);
  });

  it('denies a mismatched author path even if a row was returned', async () => {
    const { query, viewer } = viewerClient();
    query.maybeSingle.mockResolvedValue({
      data: { storage_path: imagePath, mime_type: 'image/png', posts: { author_id: otherId } },
      error: null,
    });
    mocks.viewer.mockResolvedValue(viewer);
    expect((await GET(request, context)).status).toBe(404);
    expect(mocks.admin).not.toHaveBeenCalled();
  });
});

describe('privileged media writes', () => {
  it('rejects a profile upload requested for another user before accessing Storage', async () => {
    const { client } = viewerClient();
    await expect(uploadSanitizedProfileAsset({
      supabase: client, userId: otherId, rawBytes: new Uint8Array(),
    })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('validates all look images before starting a privileged upload', async () => {
    const { client } = viewerClient();
    const bytes = await sourceImage().png().toBuffer();
    await expect(executeCreateLookPost({
      supabase: client, clientIpKey: 'local', rawMetadata: {},
      rawImages: [{ bytes }, { bytes: new Uint8Array([1, 2, 3]) }],
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('rejects invalid alternative text from the upload fallback', async () => {
    const { client } = viewerClient();
    const bytes = await sourceImage().png().toBuffer();
    const result = await executeCreateLookPost({
      supabase: client, clientIpKey: 'local', rawMetadata: {},
      rawImages: [{ bytes, altText: 'a'.repeat(201) }],
    });
    expect(result).toMatchObject({ ok: false, fieldErrors: { altTexts: expect.any(String) } });
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('cleans attempted uploads when the second upload fails before publication', async () => {
    const { client } = viewerClient();
    const { admin, storage } = adminClient();
    const bytes = await sourceImage().png().toBuffer();
    storage.upload.mockResolvedValueOnce({ error: null }).mockRejectedValueOnce(new Error('offline'));

    const result = await executeCreateLookPost({
      supabase: client, clientIpKey: 'local', rawMetadata: {},
      rawImages: [{ bytes }, { bytes }],
    });
    expect(result.ok).toBe(false);
    expect(admin.rpc).not.toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith(storage.upload.mock.calls.map(([path]) => path));
  });

  it.each([true, false])('only removes an uploaded image after a known database rejection (%s)', async (knownRejection) => {
    const { client } = viewerClient();
    const { admin, storage } = adminClient();
    const bytes = await sourceImage().webp().toBuffer();
    admin.rpc.mockResolvedValue(knownRejection
      ? { data: null, error: { code: '23514' }, status: 400 }
      : { data: null, error: { code: '' }, status: 0 });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await executeCreateLookPost({
        supabase: client, clientIpKey: 'local', rawMetadata: {},
        rawImages: [{ bytes }],
      });
      expect(result.ok).toBe(false);
      const path = storage.upload.mock.calls[0]?.[0];
      expect(path).toMatch(new RegExp(`^${authorId}/`));
      expect(admin.rpc).toHaveBeenCalledWith('create_validated_look_post', expect.objectContaining({
        p_actor_id: authorId,
        p_images: [expect.objectContaining({ storagePath: path, mimeType: 'image/webp', width: 96, height: 64 })],
      }));
      if (knownRejection) {
        expect(storage.remove).toHaveBeenCalledWith([path]);
      } else {
        expect(storage.remove).not.toHaveBeenCalled();
      }
    } finally {
      log.mockRestore();
    }
  });

  it('only removes owned paths returned by the deletion RPC', async () => {
    const { client } = viewerClient();
    const { admin, storage } = adminClient();
    admin.rpc.mockResolvedValue({ data: [imagePath, `${otherId}/${imageId}.png`], error: null });
    const result = await executeDeleteOwnLookPost({
      supabase: client, clientIpKey: 'local', postId: imageId,
    });
    expect(result.ok).toBe(true);
    expect(admin.rpc).toHaveBeenCalledWith('delete_owned_look_post', { p_actor_id: authorId, p_post_id: imageId });
    expect(storage.remove.mock.calls).toEqual([[[imagePath]], [[imagePath]]]);
  });
});

describe('look upload through the publish route', () => {
  function request(files: readonly File[]) {
    const body = new FormData();
    body.set('metadata', JSON.stringify({ caption: 'Look', altTexts: ['Primeira', 'Segunda'] }));
    files.forEach((file) => body.append('images', file));
    return new Request('https://lookroom.test/api/looks/publish', {
      method: 'POST',
      headers: { origin: 'https://lookroom.test' },
      body,
    });
  }

  function signIn() {
    const { viewer } = viewerClient();
    mocks.viewer.mockResolvedValue(viewer);
    return viewer;
  }

  const png = (bytes: ArrayBuffer, filename = 'look.png') => new File([bytes], filename, { type: 'image/png' });

  it('publishes four valid images in selection order and assigns authenticated paths', async () => {
    signIn();
    const { admin, storage } = adminClient();
    admin.rpc.mockResolvedValue({ data: imageId, error: null });
    const widths = [96, 64, 128, 72];
    const files = await Promise.all(widths.map(async (width) =>
      png(Uint8Array.from(await sourceImage(width, 96).png().toBuffer()).buffer)));
    const response = await publishLook(request(files));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ ok: true, postId: imageId });
    expect(admin.rpc).toHaveBeenCalledWith('create_validated_look_post', expect.objectContaining({
      p_actor_id: authorId,
      p_images: widths.map((width, index) => expect.objectContaining({
        width,
        height: 96,
        storagePath: storage.upload.mock.calls[index]?.[0],
        altText: ['Primeira', 'Segunda'][index] ?? null,
      })),
    }));
    for (const [path] of storage.upload.mock.calls) expect(path).toMatch(new RegExp('^' + authorId + '/'));
  });

  it('rejects totals over 4 MiB and caps multipart even without Content-Length', async () => {
    signIn();
    for (const size of [MAX_LOOK_UPLOAD_BYTES + 1, MAX_LOOK_REQUEST_BYTES]) {
      const multipart = request([png(new ArrayBuffer(size))]);
      const req = new Request(multipart.url, {
        method: 'POST',
        headers: multipart.headers,
        body: await multipart.arrayBuffer(),
      });
      expect(req.headers.has('content-length')).toBe(false);
      const response = await publishLook(req);
      expect(response.status).toBe(413);
    }
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('rejects GIF content, invalid image bytes and a fifth attachment', async () => {
    signIn();
    const data = new ArrayBuffer(24);
    const gif = Uint8Array.from(await sourceImage().gif().toBuffer()).buffer;
    for (const files of [
      [png(gif)],
      [png(data)],
      Array.from({ length: 5 }, () => png(data)),
    ]) {
      expect((await publishLook(request(files))).status).toBe(400);
    }
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated requests before reading or saving images', async () => {
    const viewer = signIn();
    viewer.auth.getClaims.mockResolvedValueOnce({ data: { claims: { sub: '' } }, error: null });
    const req = request([png(new ArrayBuffer(1))]);
    expect((await publishLook(req)).status).toBe(401);
    expect(req.bodyUsed).toBe(false);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('returns a failure and rolls back attempted objects when the second storage call loses the connection', async () => {
    signIn();
    const { admin, storage } = adminClient();
    storage.upload.mockResolvedValueOnce({ error: null }).mockRejectedValueOnce(new Error('network offline'));
    const file = png(Uint8Array.from(await sourceImage().png().toBuffer()).buffer);
    const response = await publishLook(request([file, file]));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ ok: false });
    expect(admin.rpc).not.toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith(storage.upload.mock.calls.map(([path]) => path));
  });
});
