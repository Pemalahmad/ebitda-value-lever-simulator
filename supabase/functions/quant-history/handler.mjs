// Argaam MarketID values: https://developer.argaam.com/knowledgebase/markets
const MARKETS = {
  XDFM: [1, 'AE'], XADS: [2, 'AE'], XSAU: [3, 'SA'], DSMD: [4, 'QA'],
  XKUW: [5, 'KW'], MSX: [6, 'OM'], XBAH: [7, 'BH'],
};
const SYMBOL = /^[A-Z0-9][A-Z0-9.-]{0,19}$/;
const WORKSPACE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TOKEN = /^[0-9a-f]{64}$/;
const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const number = (value) => typeof value === 'number' ? value
  : typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;

function readRows(data) {
  if (!Array.isArray(data)) throw new Error('Invalid response rows');
  return data;
}

function listings(records, venue, country) {
  const bySymbol = new Map();
  for (const record of records) {
    const symbol = String(record.Ticker ?? record.ticker ?? record.stockSymbol ?? '').trim().toUpperCase();
    const name = String(record.CompanyNameEn ?? record.companyNameEn ?? record.nameEn ?? symbol).trim().slice(0, 180);
    if (SYMBOL.test(symbol) && !bySymbol.has(symbol)) bySymbol.set(symbol, { id: symbol, symbol, name, country, venue });
  }
  return [...bySymbol.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

function prices(records, from, to) {
  const bars = new Map();
  for (const record of records) {
    const date = String(record.date ?? record.Date ?? record.tradingDate ?? record.TradingDate ?? '').slice(0, 10);
    const close = number(record.close ?? record.Close);
    const adjusted = number(record.adjustedClose ?? record.AdjustedClose);
    const volume = number(record.volume ?? record.Volume);
    if (!isDay(date) || date < from || date > to || !Number.isFinite(close) || close <= 0 || bars.has(date)) {
      throw new Error('Invalid or repeated trading observation');
    }
    bars.set(date, { close, adjusted, volume: Number.isFinite(volume) && volume >= 0 ? volume : null });
  }
  if (bars.size > 2500) throw new Error('Invalid history length');
  const adjusted = [...bars.values()].every((bar) => Number.isFinite(bar.adjusted) && bar.adjusted > 0);
  return {
    adjustment: adjusted ? 'adjusted' : 'reported',
    rows: [...bars.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([date, bar]) => [date, adjusted ? bar.adjusted : bar.close, bar.volume]),
  };
}

export function quantHistoryHandler({ env, fetcher = fetch, now = () => new Date() }) {
  const origin = 'https://pemalahmad.github.io';
  return async (request) => {
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'apikey, content-type', 'Vary': 'Origin', 'Cache-Control': 'private, no-store' };
    const reply = (status, payload) => Response.json(payload, { status, headers: cors });
    const requestOrigin = request.headers.get('origin');
    if (requestOrigin && requestOrigin !== origin) return reply(403, { code: 'denied' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply(405, { code: 'method' });
    let input;
    try {
      const body = await request.text();
      if (body.length > 1000) return reply(413, { code: 'bad_request' });
      input = JSON.parse(body);
    } catch { return reply(400, { code: 'bad_request' }); }
    const { workspace, token, venue, symbol } = input ?? {};
    if (typeof workspace !== 'string' || typeof token !== 'string' || !WORKSPACE.test(workspace) || !TOKEN.test(token)) {
      return reply(403, { code: 'denied' });
    }
    const allowedWorkspace = env('QUANT_WORKSPACE_ID');
    if (allowedWorkspace && workspace !== allowedWorkspace) return reply(403, { code: 'denied' });

    try {
      // The database owns role validation. Never treat the workspace ID alone as proof of access.
      const role = await fetcher(`${env('SUPABASE_URL')}/rest/v1/rpc/portfolio_case_workspace`, {
        method: 'POST', headers: { apikey: env('SUPABASE_ANON_KEY'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_action: 'list', p_workspace: workspace, p_token: token, p_value: null }),
        signal: AbortSignal.timeout(5_000),
      });
      if (role.status === 401 || role.status === 403) return reply(403, { code: 'denied' });
      if (!role.ok) return reply(503, { code: 'unavailable' });
      if ((await role.json()).role !== 'editor') return reply(403, { code: 'denied' });
    } catch { return reply(503, { code: 'unavailable' }); }

    const key = env('QUANT_ARGAAM_API_KEY');
    if (!allowedWorkspace || !key) return reply(503, { code: 'unconfigured' });
    if (typeof venue !== 'string' || !Object.hasOwn(MARKETS, venue)
      || (symbol != null && (typeof symbol !== 'string' || !SYMBOL.test(symbol)))) return reply(400, { code: 'bad_request' });
    const [marketId, country] = MARKETS[venue];
    async function get(path, params) {
      const url = new URL(`https://api.argaam.com/api/v1.1/${path}`);
      url.search = new URLSearchParams(params).toString();
      const response = await fetcher(url, { headers: { apikey: key, Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(8_000) });
      if (response.status === 429) throw new Error('limit');
      if (!response.ok) throw new Error('provider');
      const result = await response.json();
      if (result.success !== true) throw new Error('provider');
      return result;
    }

    try {
      if (symbol == null) {
        const records = [];
        for (let page = 1; page <= 10; page++) {
          const result = await get('companies', { marketIds: marketId, lang: 1, page, pageSize: 100 });
          records.push(...readRows(result.data));
          if (result.meta?.hasNextPage !== true) return reply(200, { instruments: listings(records, venue, country) });
        }
        return reply(502, { code: 'upstream' });
      }
      const today = now();
      const to = today.toISOString().slice(0, 10);
      const from = `${today.getUTCFullYear() - 4}-01-01`;
      const result = await get(`companies/${encodeURIComponent(symbol)}/price/history`, { marketId, from, to });
      if (result.meta?.hasNextPage === true) return reply(502, { code: 'upstream' });
      const history = prices(readRows(result.data), from, to);
      return reply(200, history);
    } catch (error) {
      return error.message === 'limit' ? reply(429, { code: 'rate_limit' }) : reply(502, { code: 'upstream' });
    }
  };
}
