import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/looks/caption-suggestion/route';
import { resetRateLimitBucketsForTesting } from '@/lib/security/rate-limit';
import { wouldReplaceCaptionFields } from '@/modules/social/domain/look-editor';

const session = vi.hoisted(() => vi.fn());
vi.mock('@/modules/auth/server/session', () => ({ getAuthenticatedSessionContext: session }));

const endpoint = 'https://lookroom.test/api/looks/caption-suggestion';
const origin = 'https://lookroom.test';
const fixtureKey = 'test-fixture-key';
const providerFetch = vi.fn<typeof fetch>();

function request(data: unknown, requestOrigin = origin) {
  return new Request(endpoint, {
    method: 'POST',
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

function completion(suggestion: unknown, finishReason = 'stop') {
  return Response.json({
    choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(suggestion) } }],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('GROQ_API_KEY', fixtureKey);
  vi.stubEnv('GROQ_MODEL', '');
  vi.stubGlobal('fetch', providerFetch);
  resetRateLimitBucketsForTesting();
  session.mockResolvedValue({ status: 'active', userId: 'fictional-user' });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('caption assistant API', () => {
  it('sends only the validated description and returns normalized structured content', async () => {
    providerFetch.mockResolvedValueOnce(completion({
      caption: ' Capa e botas para a próxima missão. ',
      hashtags: ['#RPG', 'avatar', 'rpg'],
    }));

    const response = await POST(request({ description: '  Capa e botas  ' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ caption: 'Capa e botas para a próxima missão.', hashtags: ['rpg', 'avatar'] });
    const [url, init] = providerFetch.mock.calls[0]!;
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: `Bearer ${fixtureKey}` });
    const payload = JSON.parse(String(init?.body));
    expect(payload.model).toBe('openai/gpt-oss-120b');
    expect(payload.messages).toHaveLength(2);
    expect(payload.messages[1]).toEqual({ role: 'user', content: 'Capa e botas' });
    expect(payload.response_format).toMatchObject({ type: 'json_schema', json_schema: { strict: true } });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('honors the configured model', async () => {
    vi.stubEnv('GROQ_MODEL', 'openai/gpt-oss-20b');
    providerFetch.mockResolvedValueOnce(completion({ caption: 'Noite de neon.', hashtags: ['neon'] }));
    expect((await POST(request({ description: 'Avatar com neon' }))).status).toBe(200);
    expect(JSON.parse(String(providerFetch.mock.calls[0]?.[1]?.body)).model).toBe('openai/gpt-oss-20b');
  });

  it.each([['unauthenticated', 401], ['suspended', 403], ['unconfirmed_email', 403], ['needs_onboarding', 403]])(
    'blocks the %s account before calling GroqCloud', async (status, expected) => {
      session.mockResolvedValueOnce({ status });
      expect((await POST(request({ description: 'Capa' }))).status).toBe(expected);
      expect(providerFetch).not.toHaveBeenCalled();
    },
  );

  it('rejects other origins and stays unavailable without a configured key', async () => {
    expect((await POST(request({ description: 'Capa' }, 'https://other.test'))).status).toBe(403);
    expect(session).not.toHaveBeenCalled();
    vi.stubEnv('GROQ_API_KEY', '');
    expect((await POST(request({ description: 'Capa' }))).status).toBe(503);
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it.each([
    { description: ' ' },
    { description: 'a'.repeat(751) },
    { description: 'Capa', images: ['extra-data'] },
  ])('rejects invalid inputs without sending them to the provider', async (data) => {
    expect((await POST(request(data))).status).toBe(400);
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it('bounds the body including requests without a content length header', async () => {
    expect((await POST(request({ description: 'a'.repeat(8192) }))).status).toBe(413);
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it('limits repeated calls per authenticated user', async () => {
    providerFetch.mockImplementation(async () => completion({ caption: 'Capa em movimento.', hashtags: ['avatar'] }));
    for (let count = 0; count < 4; count++) {
      expect((await POST(request({ description: 'Capa' }))).status).toBe(200);
    }
    expect((await POST(request({ description: 'Capa' }))).status).toBe(429);
    expect(providerFetch).toHaveBeenCalledTimes(4);
  });

  it.each([[401, 503], [429, 429], [500, 502]])(
    'maps provider status %s to %s without returning provider details', async (upstream, expected) => {
      providerFetch.mockResolvedValueOnce(Response.json({ error: { message: 'private detail' } }, { status: upstream }));
      const response = await POST(request({ description: 'Capa' }));
      expect(response.status).toBe(expected);
      expect(await response.text()).not.toContain('private detail');
    },
  );

  it('maps a timeout and a network failure', async () => {
    providerFetch.mockRejectedValueOnce(new Error('private transport detail'));
    expect((await POST(request({ description: 'Capa' }))).status).toBe(502);
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(AbortSignal.abort());
    providerFetch.mockRejectedValueOnce(new Error('timeout'));
    expect((await POST(request({ description: 'Capa' }))).status).toBe(504);
  });

  it('rejects invalid, truncated or oversized provider output', async () => {
    providerFetch.mockResolvedValueOnce(completion({ caption: 'x', hashtags: ['https://other.test'] }));
    providerFetch.mockResolvedValueOnce(completion({ caption: 'x', hashtags: ['rpg'] }, 'length'));
    providerFetch.mockResolvedValueOnce(completion({ caption: 'x'.repeat(33 * 1024), hashtags: ['rpg'] }));
    for (let count = 0; count < 3; count++) {
      expect((await POST(request({ description: 'Capa' }))).status).toBe(502);
    }
  });
});

describe('applying a reviewed suggestion', () => {
  it('asks for confirmation only if the suggestion would replace existing values', () => {
    const suggestion = { caption: 'Look novo', hashtags: '#rpg' };
    expect(wouldReplaceCaptionFields({ caption: ' ', hashtags: '' }, suggestion)).toBe(false);
    expect(wouldReplaceCaptionFields({ caption: ' Look novo ', hashtags: '#rpg' }, suggestion)).toBe(false);
    expect(wouldReplaceCaptionFields({ caption: 'Meu texto', hashtags: '#rpg' }, suggestion)).toBe(true);
    expect(wouldReplaceCaptionFields({ caption: '', hashtags: '#look' }, suggestion)).toBe(true);
  });
});
