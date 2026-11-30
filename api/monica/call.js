// Secure Bolna outbound call endpoint for Monica. Bolna credentials stay server-side.
const crypto = require('crypto');
const memory = globalThis.__monicaCallMemory || (globalThis.__monicaCallMemory = { rate: new Map(), statusRate: new Map(), duplicate: new Map(), requestIds: new Set(), executions: new Set() });
const uuidLike = /^[\w-]{16,100}$/;
const redisConfigured = () => !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
const redis = async (...command) => {
  const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error('Rate limiter unavailable');
  const data = await r.json(); if (data.error) throw new Error('Rate limiter unavailable'); return data.result;
};
const hashed = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const send = (res, status, body) => res.status(status).json(body);
const callState = value => {
  const state = String(value || '').toLowerCase();
  if (state === 'completed') return 'completed';
  if (['failed', 'busy', 'no-answer', 'balance-low', 'error', 'canceled', 'cancelled'].includes(state)) return 'failed';
  return 'calling';
};
async function verifyCaptcha(token, ip) {
  const form = new URLSearchParams({ secret: process.env.MONICA_TURNSTILE_SECRET_KEY, response: token });
  if (ip) form.set('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form, signal: AbortSignal.timeout(5000) });
  if (!r.ok) return false; const result = await r.json();
  return result.success === true && result.action === 'monica_call';
}

module.exports = async (req, res) => {
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (req.method === 'GET') {
    const executionId = String(req.query && (req.query.executionId || req.query.id) || '');
    if (!executionId) return send(res, 200, { siteKey: process.env.MONICA_TURNSTILE_SITE_KEY || '', ready: !!(process.env.BOLNA_API_KEY && process.env.BOLNA_AGENT_ID && process.env.MONICA_TURNSTILE_SITE_KEY && process.env.MONICA_TURNSTILE_SECRET_KEY && (redisConfigured() || !process.env.VERCEL)) });
    if (!uuidLike.test(executionId)) return send(res, 400, { error: 'Invalid call reference.' });
    if (!process.env.BOLNA_API_KEY || (!redisConfigured() && process.env.VERCEL)) return send(res, 503, { error: 'Call status is unavailable.' });
    try {
      const seen = redisConfigured() ? await redis('GET', `monica:execution:${hashed(executionId)}`) : memory.executions.has(executionId);
      if (!seen) return send(res, 404, { error: 'Call reference not found.' });
      let count;
      if (redisConfigured()) { count = Number(await redis('INCR', `monica:status:${hashed(ip)}`)); if (count === 1) await redis('EXPIRE', `monica:status:${hashed(ip)}`, 60); }
      else { const now=Date.now(), key=hashed(ip), recent=(memory.statusRate.get(key)||[]).filter(t=>now-t<60000); recent.push(now); memory.statusRate.set(key,recent); count=recent.length; }
      if (count > 90) return send(res, 429, { error: 'Please wait before checking call status again.' });
      const r = await fetch(`https://api.bolna.ai/executions/${encodeURIComponent(executionId)}`, { headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}` }, signal: AbortSignal.timeout(7000) });
      if (!r.ok) return send(res, 502, { error: 'Call status is temporarily unavailable.' });
      const detail = await r.json(); return send(res, 200, { status: callState(detail.status || detail.execution_status) });
    } catch (e) { return send(res, 503, { error: 'Call status is temporarily unavailable.' }); }
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  let d = req.body; if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = {}; } } d = d || {};
  if (d.website) return send(res, 200, { ok: true, status: 'calling' });

  const name = String(d.name || '').trim(), phone = String(d.phone || '').replace(/[\s()-]/g, ''), captcha = String(d.captchaToken || ''), requestId = String(d.requestId || '');
  if (!name || name.length > 120) return send(res, 400, { error: 'Enter your name.' });
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return send(res, 400, { error: 'Enter a valid phone number with country code, such as +919876543210.' });
  if (d.consent !== true) return send(res, 400, { error: 'Please agree to receive a call before requesting one.' });
  if (!uuidLike.test(requestId)) return send(res, 400, { error: 'Invalid request. Please try again.' });
  if (!process.env.BOLNA_API_KEY || !process.env.BOLNA_AGENT_ID || !process.env.MONICA_TURNSTILE_SITE_KEY || !process.env.MONICA_TURNSTILE_SECRET_KEY) return send(res, 503, { error: 'Monica calling is not fully configured yet.' });

  if (!redisConfigured()) {
    if (process.env.VERCEL) return send(res, 503, { error: 'Secure call protection is not configured yet.' });
    const now = Date.now(), key = hashed(ip), recent = (memory.rate.get(key) || []).filter(t => now - t < 3600000);
    if (recent.length >= 5) return send(res, 429, { error: 'Too many call requests. Please try again later.' });
    recent.push(now); memory.rate.set(key, recent);
    if (memory.requestIds.has(requestId)) return send(res, 409, { error: 'This call request was already submitted.' });
    memory.requestIds.add(requestId); setTimeout(() => memory.requestIds.delete(requestId), 86400000).unref?.();
    const phoneKey = hashed(phone); if ((memory.duplicate.get(phoneKey) || 0) > now) return send(res, 409, { error: 'A call to this number was requested recently. Please wait a few minutes.' });
    memory.duplicate.set(phoneKey, now + 300000);
  } else {
    try {
      const rateKey = `monica:rate:${hashed(ip)}`; const count = Number(await redis('INCR', rateKey));
      if (count === 1) await redis('EXPIRE', rateKey, 3600);
      if (count > 5) return send(res, 429, { error: 'Too many call requests. Please try again later.' });
      const idLock = await redis('SET', `monica:request:${hashed(requestId)}`, '1', 'NX', 'EX', 86400);
      if (idLock !== 'OK') return send(res, 409, { error: 'This call request was already submitted.' });
      const result = await redis('SET', `monica:phone:${hashed(phone)}`, requestId, 'NX', 'EX', 300);
      if (result !== 'OK') { await redis('DEL', `monica:request:${hashed(requestId)}`).catch(() => {}); return send(res, 409, { error: 'A call to this number was requested recently. Please wait a few minutes.' }); }
    } catch (e) { return send(res, 503, { error: 'Secure call protection is temporarily unavailable.' }); }
  }

  try {
    if (!captcha || !await verifyCaptcha(captcha, ip)) {
      if (redisConfigured()) await redis('DEL', `monica:phone:${hashed(phone)}`).catch(() => {});
      else { memory.duplicate.delete(hashed(phone)); memory.requestIds.delete(requestId); }
      return send(res, 400, { error: 'Please complete the CAPTCHA and try again.' });
    }
    const r = await fetch('https://api.bolna.ai/call', { method: 'POST', headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ agent_id: process.env.BOLNA_AGENT_ID, recipient_phone_number: phone }), signal: AbortSignal.timeout(12000) });
    const result = await r.json().catch(() => ({}));
    if (!r.ok || !result.execution_id) {
      if (r.status >= 400 && r.status < 500 && redisConfigured()) await redis('DEL', `monica:phone:${hashed(phone)}`).catch(() => {});
      if (r.status >= 400 && r.status < 500 && !redisConfigured()) { memory.duplicate.delete(hashed(phone)); memory.requestIds.delete(requestId); }
      if (r.status === 401 || r.status === 403) return send(res, 502, { error: 'Monica calling is temporarily unavailable.' });
      return send(res, r.status === 429 ? 503 : 502, { error: 'We could not start the call. Please try again shortly.' });
    }
    const executionId = String(result.execution_id);let statusCheckAvailable = true;
    if (redisConfigured()) { try { await redis('SET', `monica:execution:${hashed(executionId)}`, '1', 'EX', 86400); } catch (e) { statusCheckAvailable = false; } }
    else memory.executions.add(executionId);
    return send(res, 200, { ok: true, status: callState(result.status), executionId, statusCheckAvailable });
  } catch (e) {
    // Keep the duplicate lock after an ambiguous network failure so a retry cannot ring twice.
    return send(res, 502, { error: 'We could not confirm the call request. Please wait a few minutes before retrying.' });
  }
};
