// Stores chatbot messages through the server-side Supabase service role only.
const { configured, insertRows } = require('./_supabase');
const limited = new Map();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function rateLimited(ip) {
  const now = Date.now();
  const recent = (limited.get(ip) || []).filter(time => now - time < 60_000);
  recent.push(now);
  limited.set(ip, recent);
  return recent.length > 90;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!configured()) return res.status(200).json({ ok: true, stored: false });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many chat messages.' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  if (!UUID.test(String(body.conversationId || ''))) {
    return res.status(400).json({ error: 'Invalid conversation.' });
  }

  const rows = (Array.isArray(body.messages) ? body.messages : []).slice(0, 20)
    .filter(message => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string')
    .map(message => ({
      conversation_id: body.conversationId,
      role: message.role,
      content: message.content.trim().slice(0, 2000),
    }))
    .filter(message => message.content);

  if (!rows.length) return res.status(400).json({ error: 'No messages to store.' });
  try {
    await insertRows('chat_messages', rows);
    return res.status(200).json({ ok: true, stored: true, count: rows.length });
  } catch (error) {
    console.error('Chat message storage failed:', error.message);
    return res.status(502).json({ error: 'Chat logging is temporarily unavailable.' });
  }
};
