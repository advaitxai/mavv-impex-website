// Stores ONE summary row per chatbot conversation (not every message):
// a short summary plus the visitor's important questions. Upserts on the conversation id,
// so a later send for the same conversation replaces the earlier summary.
const { configured, insertRows } = require('./_supabase');
const limited = new Map();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MODELS = [process.env.GROQ_MODEL, 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'].filter(Boolean);

function rateLimited(ip) {
  const now = Date.now();
  const recent = (limited.get(ip) || []).filter(time => now - time < 60_000);
  recent.push(now);
  limited.set(ip, recent);
  return recent.length > 20;
}

// Fallback when AI is unavailable: keep the visitor's questions and key requirement messages.
function plainSummary(msgs) {
  const user = msgs.filter(m => m.role === 'user').map(m => m.content);
  const important = user.filter(t => /\?|price|rate|quote|grade|spec|mt\b|ton|kg|quantity|ship|port|deliver|payment|sample|document|certif|cif|fob/i.test(t) || t.length > 25);
  const picks = (important.length ? important : user).slice(0, 8);
  return 'Summary: Visitor chatted with the trade desk bot (' + user.length + ' messages).\nImportant questions / requirements:\n' + picks.map(t => '- ' + t.slice(0, 200)).join('\n');
}

const FIELDS = ['name', 'company', 'phone', 'email', 'buyer', 'product', 'grade', 'qty', 'dest', 'request', 'meeting', 'questions', 'summary'];

async function aiExtract(msgs) {
  if (!process.env.GROQ_API_KEY) return null;
  const transcript = msgs.map(m => (m.role === 'user' ? 'Visitor: ' : 'Bot: ') + m.content).join('\n').slice(0, 9000);
  const prompt = 'Extract details from this commodity-trading website chat. Return ONLY a JSON object with these string keys ' +
    '(use "" when not mentioned, never invent):\n' +
    'name, company, phone, email, buyer (Manufacturer/Distributor/Importer/Trader/Other), product (commodity), grade (grade/specification), ' +
    'qty (quantity with unit), dest (destination country/port), request (one of: Quote, Meeting, Callback, Information, Other), ' +
    'meeting (requested meeting date/time if any), questions (the visitor\'s real questions, separated by " | "), ' +
    'summary (1-2 sentence English summary of what the visitor wants).\n\nChat:\n' + transcript;
  for (const model of MODELS) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.GROQ_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, temperature: 0, max_tokens: 1500, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
      });
      if (!r.ok) continue;
      const j = await r.json();
      const o = JSON.parse(j.choices[0].message.content);
      const out = {};
      FIELDS.forEach(k => { out[k] = typeof o[k] === 'string' ? o[k].slice(0, 1000) : (o[k] == null ? '' : String(o[k]).slice(0, 1000)); });
      return out;
    } catch (e) { /* try next model */ }
  }
  return null;
}

// Without AI: take the structured answers from the chat's quote flow and pick out the visitor's questions.
function plainExtract(msgs, lead) {
  const user = msgs.filter(m => m.role === 'user').map(m => m.content);
  const qs = user.filter(t => /\?|price|rate|quote|meeting|call|book|ship|port|payment|sample|document|cif|fob/i.test(t)).slice(0, 8);
  const all = user.join(' ');
  const request = /meeting|book|appointment/i.test(all) ? 'Meeting' : (lead && lead.product) || /quote|price|rate/i.test(all) ? 'Quote' : /call/i.test(all) ? 'Callback' : 'Information';
  return { name: '', company: '', phone: '', email: '', buyer: '', product: '', grade: '', qty: '', dest: '', request, meeting: '', questions: qs.join(' | '), summary: 'Visitor chatted with the trade desk bot (' + user.length + ' messages).' };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!configured()) return res.status(200).json({ ok: true, stored: false });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many requests.' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const id = String(body.conversationId || '');
  if (!UUID.test(id)) return res.status(400).json({ error: 'Invalid conversation.' });

  const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-150)
    .filter(m => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, 2000) }))
    .filter(m => m.content);
  // Nothing worth saving unless the visitor actually typed something.
  if (!msgs.some(m => m.role === 'user')) return res.status(200).json({ ok: true, stored: false });

  // Structured answers the visitor gave in the chat's quote flow are the most reliable source.
  const flow = body.lead && typeof body.lead === 'object' ? body.lead : {};
  const ai = (await aiExtract(msgs)) || plainExtract(msgs, flow);
  const d = {};
  FIELDS.forEach(k => { const v = flow[k]; d[k] = (typeof v === 'string' && v && !/^skip$/i.test(v)) ? v.slice(0, 500) : (ai[k] || ''); });
  const summary = 'Summary: ' + (d.summary || '') + (d.questions ? '\nImportant questions:\n- ' + d.questions.split(' | ').join('\n- ') : '');
  // Full conversation (visitor + bot), so nothing typed in the chat is lost.
  const transcript = msgs.map(m => (m.role === 'user' ? 'Visitor: ' : 'Bot: ') + m.content).join('\n').slice(0, 30000);
  const content = summary + '\n\n--- Full chat ---\n' + transcript;
  // Also send the summary to n8n (Google Sheets) when configured. Never blocks the response for long.
  if (process.env.N8N_WEBHOOK_URL) {
    try {
      await fetch(process.env.N8N_WEBHOOK_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ type: 'chat', conversationId: id, summaryText: summary, transcript }, d, { messages: msgs.filter(m => m.role === 'user').length, receivedAt: new Date().toISOString() })),
        signal: AbortSignal.timeout(4000),
      });
    } catch (e) { console.error('n8n chat forward failed:', e.message); }
  }
  try {
    await insertRows('chat_messages', [{ id, conversation_id: id, role: 'assistant', content }], { upsert: true });
    return res.status(200).json({ ok: true, stored: true });
  } catch (error) {
    console.error('Chat summary storage failed:', error.message);
    return res.status(502).json({ error: 'Chat logging is temporarily unavailable.', detail: String(error.message).replace(/eyJ[\w.-]+/g, '[key]').slice(0, 300) });
  }
};
