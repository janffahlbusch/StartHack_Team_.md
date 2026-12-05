import { describe, expect, it } from 'vitest';
import { fetchQuestionReasons, toReasons } from './questionReasons';

describe('question reasons', () => {
  it('groups rows by language and field and drops malformed rows', () => {
    const reasons = toReasons([
      { field: 'birth_date', lang: 'de', reason: 'Alter' },
      { field: 'birth_date', lang: 'xx', reason: 'ignored' },
      { field: 'risk_groups', lang: 'en' },
    ]);
    expect(reasons.de).toEqual({ birth_date: 'Alter' });
    expect(reasons.en).toEqual({});
  });

  it('reads the public table with the anon key', async () => {
    let url = '';
    const fake = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify([{ field: 'conditions.tbe_exposure', lang: 'en', reason: 'Ticks' }]));
    }) as unknown as typeof fetch;
    const reasons = await fetchQuestionReasons({ url: 'https://x.supabase.co', anonKey: 'k' }, fake);
    expect(url).toBe('https://x.supabase.co/rest/v1/question_reasons?select=field,lang,reason');
    expect(reasons.en['conditions.tbe_exposure']).toBe('Ticks');
  });

  it('returns no reasons without keys or when the request fails', async () => {
    expect((await fetchQuestionReasons({})).en).toEqual({});
    const failing = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    expect((await fetchQuestionReasons({ url: 'https://x', anonKey: 'k' }, failing)).fr).toEqual({});
  });
});
