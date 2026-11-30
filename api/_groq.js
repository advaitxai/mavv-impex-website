// Shared Groq client (OpenAI-compatible) with a bounded tool-calling loop.
// Env: GROQ_API_KEY (required), GROQ_MODEL (optional)

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

// Tried in order; a retired or unsupported model falls through to the next.
const MODELS = [
  process.env.GROQ_MODEL,
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'llama-3.1-8b-instant',
].filter(Boolean);

async function callGroq(body) {
  let lastErr = null;
  for (const model of MODELS) {
    try {
      const r = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({ ...body, model }),
      });
      if (r.status === 404 || r.status === 400) { lastErr = new Error('model ' + model + ' unavailable'); continue; }
      if (!r.ok) { lastErr = new Error('groq ' + r.status); continue; }
      const j = await r.json();
      if (j && j.choices && j.choices[0]) return { json: j, model };
      lastErr = new Error('empty choice');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('groq unavailable');
}

/**
 * Run a chat completion, executing tool calls until the model answers in prose.
 * @param {object}   opts
 * @param {string}   opts.system      system prompt
 * @param {Array}    opts.messages    prior turns ({role, content})
 * @param {Array}    opts.tools       OpenAI-style tool definitions
 * @param {object}   opts.handlers    { toolName: async (args) => result }
 * @param {number}   opts.maxRounds   tool-call rounds before giving up (default 4)
 * @param {number}   opts.temperature
 * @returns {Promise<{reply:string, model:string, calls:Array}>}
 */
async function runAgent({ system, messages, tools, handlers = {}, maxRounds = 4, temperature = 0.3, maxTokens = 600 }) {
  const convo = [{ role: 'system', content: system }, ...messages];
  const calls = [];
  let model = null;

  for (let round = 0; round <= maxRounds; round++) {
    const body = { messages: convo, temperature, max_tokens: maxTokens };
    // On the final round stop offering tools so the model must answer in prose.
    if (tools && tools.length && round < maxRounds) { body.tools = tools; body.tool_choice = 'auto'; }

    const { json, model: usedModel } = await callGroq(body);
    model = usedModel;
    const msg = json.choices[0].message || {};
    const toolCalls = msg.tool_calls || [];

    if (!toolCalls.length) {
      return { reply: (msg.content || '').trim(), model, calls };
    }

    convo.push({ role: 'assistant', content: msg.content || null, tool_calls: toolCalls });

    for (const tc of toolCalls) {
      const name = tc.function && tc.function.name;
      let args = {};
      try { args = JSON.parse((tc.function && tc.function.arguments) || '{}'); } catch { args = {}; }
      let result;
      try {
        result = handlers[name]
          ? await handlers[name](args)
          : { error: 'unknown tool: ' + name };
      } catch (e) {
        result = { error: String((e && e.message) || e).slice(0, 300) };
      }
      calls.push({ name, args, result });
      convo.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(result).slice(0, 6000),
      });
    }
  }

  return { reply: '', model, calls };
}

// Simple per-instance rate limit. On serverless this resets per cold start and is
// not shared between concurrent instances, so treat it as a speed bump, not a control.
function makeLimiter({ windowMs = 60000, max = 12 } = {}) {
  const hits = new Map();
  return function limited(key) {
    const now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 500) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
    return arr.length > max;
  };
}

const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

module.exports = { runAgent, callGroq, makeLimiter, clientIp, MODELS };
