interface RateLimitKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface Env {
  GEMINI_API_KEY: string;
  RATE_LIMIT?: RateLimitKV;
}

const SYSTEM_PROMPT =
  'You are a loan repayment schedule column classifier. Given ONLY column headers and scrambled sample rows, map each column index (0-based) to one of: ignore, instl_no, due_date, amount, principal, interest, balance, opening_principal, rate, instl_type, total_amt_due. Also infer date_format as DMY, MDY, or YMD. Output valid JSON only.';

const MAX_REQUESTS_PER_DAY = 20;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const installId = request.headers.get('X-Install-Id') || request.headers.get('CF-Connecting-IP') || 'anon';
    const dayKey = `rl:${installId}:${new Date().toISOString().slice(0, 10)}`;

    if (env.RATE_LIMIT) {
      const current = Number.parseInt((await env.RATE_LIMIT.get(dayKey)) || '0', 10);
      if (current >= MAX_REQUESTS_PER_DAY) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      await env.RATE_LIMIT.put(dayKey, String(current + 1), { expirationTtl: 86400 });
    }

    // Do not log request bodies to preserve privacy
    let body: { headers?: unknown; sample_rows?: unknown };
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!Array.isArray(body.headers) || !Array.isArray(body.sample_rows) || body.sample_rows.length > 5) {
      return new Response(JSON.stringify({ error: 'Invalid payload shape' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      env.GEMINI_API_KEY
    )}`;

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify({ headers: body.headers, sample_rows: body.sample_rows }) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              columns: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    index: { type: 'INTEGER' },
                    field: { type: 'STRING' },
                    confidence: { type: 'NUMBER' },
                  },
                  required: ['index', 'field', 'confidence'],
                },
              },
              date_format: { type: 'STRING' },
            },
            required: ['columns', 'date_format'],
          },
        },
      }),
    });

    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: 'Upstream model error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const data = (await upstream.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return new Response(JSON.stringify({ error: 'Empty model response' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(text, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
