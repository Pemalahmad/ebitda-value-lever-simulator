import { CASE_BACKEND_KEY, CASE_BACKEND_ORIGIN } from '../config/caseBackend.js';

const MESSAGES = {
  denied: 'This feed requires the editor link for the licensed committee workspace.',
  unconfigured: 'Private market data is awaiting a licensed provider connection.',
  rate_limit: 'The provider rate limit was reached. Try again in a few minutes.',
  upstream: 'The provider did not return usable daily history for this request.',
};

export async function privateMarketRequest(session, venue, symbol, signal) {
  if (!session) throw new Error('Connect your committee workspace editor link under Saved cases first.');
  const response = await fetch(`${CASE_BACKEND_ORIGIN}/functions/v1/quant-history`, {
    method: 'POST', headers: { apikey: CASE_BACKEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace: session.workspace, token: session.token, venue, symbol }),
    signal, cache: 'no-store',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(MESSAGES[result.code] ?? 'The private market feed is unavailable. Try again later.');
  return result;
}
