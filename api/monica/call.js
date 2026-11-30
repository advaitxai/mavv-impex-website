// Bolna outbound call endpoint for Monica. Bolna credentials stay server-side.
const crypto = require('crypto');
// Best-effort per warm Vercel function instance; instances do not share this memory.
const memory = globalThis.__monicaCallMemory || (globalThis.__monicaCallMemory = { rate: new Map(), statusRate: new Map(), duplicate: new Map(), requestIds: new Map() });
const idPattern = /^[\w-]{16,100}$/;
const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const send = (res, code, body) => res.status(code).json(body);
const statusFor = value => {
  const status = String(value || '').toLowerCase();
  if (status === 'completed') return 'completed';
  if (['failed', 'busy', 'no-answer', 'balance-low', 'error', 'canceled', 'cancelled'].includes(status)) return 'failed';
  return 'calling';
};
const rateCheck = (map, key, max, windowMs) => {
  const now = Date.now(), recent = (map.get(key) || []).filter(t => now - t < windowMs);
  if (recent.length >= max) return false;
  recent.push(now); map.set(key, recent); return true;
};

module.exports = async (req, res) => {
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (req.method === 'GET') {
    const executionId = String(req.query && (req.query.executionId || req.query.id) || '');
    if (!executionId) return send(res, 200, { ready: !!(process.env.BOLNA_API_KEY && process.env.BOLNA_AGENT_ID) });
    if (!idPattern.test(executionId)) return send(res, 400, { error: 'Invalid call reference.' });
    if (!process.env.BOLNA_API_KEY) return send(res, 503, { error: 'Call status is unavailable.' });
    if (!rateCheck(memory.statusRate, hash(ip), 90, 60_000)) return send(res, 429, { error: 'Please wait before checking call status again.' });
    try {
      const r = await fetch('https://api.bolna.ai/executions/' + encodeURIComponent(executionId), { headers: { Authorization: 'Bearer ' + process.env.BOLNA_API_KEY }, signal: AbortSignal.timeout(7000) });
      if (!r.ok) return send(res, 502, { error: 'Call status is temporarily unavailable.' });
      const result = await r.json(); return send(res, 200, { status: statusFor(result.status || result.execution_status) });
    } catch (e) { return send(res, 502, { error: 'Call status is temporarily unavailable.' }); }
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } } body = body || {};
  if (body.website) return send(res, 200, { ok: true, status: 'calling' });

  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().slice(0, 254);
  const company = String(body.company || '').trim().slice(0, 160);
  const phone = String(body.phone || '').replace(/[\s()-]/g, '');
  const requestId = String(body.requestId || '');
  if (!name || name.length > 120) return send(res, 400, { error: 'Enter your name.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Enter a valid email address.' });
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return send(res, 400, { error: 'Enter a valid phone number with country code, such as +919876543210.' });
  if (body.consent !== true) return send(res, 400, { error: 'Please agree to receive a call before requesting one.' });
  if (!idPattern.test(requestId)) return send(res, 400, { error: 'Invalid request. Please try again.' });
  if (!process.env.BOLNA_API_KEY || !process.env.BOLNA_AGENT_ID) return send(res, 503, { error: 'Monica calling is not configured yet.' });

  const now = Date.now(), ipKey = hash(ip), phoneKey = hash(phone);
  if (!rateCheck(memory.rate, ipKey, 5, 3_600_000)) return send(res, 429, { error: 'Too many call requests. Please try again later.' });
  for (const [key, expires] of memory.requestIds) if (expires <= now) memory.requestIds.delete(key);
  if (memory.requestIds.has(requestId)) return send(res, 409, { error: 'This call request was already submitted.' });
  if ((memory.duplicate.get(phoneKey) || 0) > now) return send(res, 409, { error: 'A call to this number was requested recently. Please wait a few minutes.' });
  memory.requestIds.set(requestId, now + 86_400_000);
  memory.duplicate.set(phoneKey, now + 300_000);

  try {
    const r = await fetch('https://api.bolna.ai/call', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.BOLNA_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ agent_id: process.env.BOLNA_AGENT_ID, recipient_phone_number: phone, user_data: { contact_name: name, contact_email: email, company_name: company } }), signal: AbortSignal.timeout(12_000) });
    const result = await r.json().catch(() => ({}));
    if (!r.ok || !result.execution_id) {
      if (r.status >= 400 && r.status < 500) { memory.duplicate.delete(phoneKey); memory.requestIds.delete(requestId); }
      if (r.status === 401 || r.status === 403) return send(res, 502, { error: 'Monica calling is temporarily unavailable.' });
      return send(res, r.status === 429 ? 503 : 502, { error: 'We could not start the call. Please try again shortly.' });
    }
    return send(res, 200, { ok: true, status: statusFor(result.status), executionId: String(result.execution_id) });
  } catch (e) {
    // Keep the short duplicate lock after an ambiguous timeout, so a retry cannot ring twice.
    return send(res, 502, { error: 'We could not confirm the call request. Please wait a few minutes before retrying.' });
  }
};
