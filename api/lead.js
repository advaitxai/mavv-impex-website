// Vercel serverless function for quote, callback, and chatbot lead submissions.
const nodemailer = require('nodemailer');
const { configured: supabaseConfigured, insertRows } = require('./_supabase');

const FIELD_LIMITS = {
  name: 120, email: 254, phone: 48, company: 180, buyer: 80,
  product: 120, qty: 80, dest: 180, grade: 500, msg: 3000, source: 60,
};
const FIELDS = [['name', 'Name'], ['company', 'Company'], ['buyer', 'Buyer type'], ['email', 'Email'],
  ['phone', 'Phone / WhatsApp'], ['product', 'Commodity'], ['qty', 'Quantity'], ['dest', 'Destination'],
  ['grade', 'Grade / specs'], ['msg', 'Details'], ['source', 'Source']];
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const emailOk = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const limited = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const recent = (limited.get(ip) || []).filter(time => now - time < 60_000);
  recent.push(now);
  limited.set(ip, recent);
  return recent.length > 8;
}

function cleanLead(input) {
  const lead = {};
  for (const [field, max] of Object.entries(FIELD_LIMITS)) {
    const value = input[field];
    lead[field] = typeof value === 'string' ? value.trim().slice(0, max) : '';
  }
  lead.source = lead.source || 'website';
  return lead;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many enquiries. Please try again shortly.' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  if (body.website) return res.status(200).json({ ok: true }); // honeypot

  const lead = cleanLead(body);
  if (lead.name.length < 2 || lead.phone.replace(/\D/g, '').length < 8) {
    return res.status(400).json({ error: 'Name and phone are required.' });
  }
  if (lead.email && !emailOk(lead.email)) return res.status(400).json({ error: 'Enter a valid email address.' });

  const result = { ok: true, stored: false, emailSent: false, acknowledgementSent: false, n8nForwarded: false };

  if (supabaseConfigured()) {
    try {
      await insertRows('leads', [lead]);
      result.stored = true;
    } catch (error) {
      console.error('Lead storage failed:', error.message); result.storeError = String(error.message).replace(/eyJ[\w.-]+/g, '[key]').slice(0, 300);
    }
    // Also keep the CRM table (mavv_leads) in step. Its source column only allows form / chat / callback.
    try {
      const src = /chat/i.test(lead.source) ? 'chat' : /call/i.test(lead.source) ? 'callback' : 'form';
      const saved = await insertRows('mavv_leads', [{ ...lead, source: src, proposal_status: 'pending' }], { returning: true });
      if (Array.isArray(saved) && saved[0]) result.leadId = saved[0].id;
      result.stored = true;
    } catch (error) {
      console.error('Lead storage failed:', error.message); result.storeError = String(error.message).replace(/eyJ[\w.-]+/g, '[key]').slice(0, 300);
    }
  }

  const mailReady = Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
  if (mailReady) {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
    const rows = FIELDS.filter(([key]) => lead[key]).map(([key, label]) =>
      '<tr><td style="padding:6px 12px;color:#4d5b6e">' + label + '</td><td style="padding:6px 12px;font-weight:600">' + esc(lead[key]) + '</td></tr>'
    ).join('');
    const plain = FIELDS.filter(([key]) => lead[key]).map(([key, label]) => label + ': ' + lead[key]).join('\n');
    const destination = process.env.LEAD_TO || process.env.GMAIL_USER;
    const safeSubject = (lead.product || 'commodity').replace(/[\r\n]/g, ' ');
    const safeName = lead.name.replace(/[\r\n]/g, ' ');

    try {
      await transporter.sendMail({
        from: '"MAVV Website" <' + process.env.GMAIL_USER + '>',
        to: destination,
        replyTo: emailOk(lead.email) ? lead.email : undefined,
        subject: 'New ' + lead.source + ' enquiry: ' + safeSubject + ' - ' + safeName,
        text: plain,
        html: '<h2 style="font-family:sans-serif">New enquiry - MAVV Impex</h2><table style="font-family:sans-serif;border-collapse:collapse">' + rows + '</table>',
      });
      result.emailSent = true;
    } catch (error) {
      console.error('Lead notification email failed:', error.message);
    }

    if (result.emailSent && emailOk(lead.email)) {
      try {
        await transporter.sendMail({
          from: '"MAVV Impex Trade Desk" <' + process.env.GMAIL_USER + '>',
          to: lead.email,
          replyTo: destination,
          subject: 'We received your enquiry' + (lead.product ? ' for ' + safeSubject : '') + ' - MAVV Impex',
          text: 'Dear ' + safeName + ',\n\nThank you for contacting MAVV Impex Global Trade. Our trade desk has received your enquiry' +
            (lead.product ? ' for ' + safeSubject : '') + ' and will get back to you with pricing and specifications.\n\n' +
            'For anything urgent, WhatsApp us at +91 73036 13057.\n\nMAVV Impex Global Trade',
        });
        result.acknowledgementSent = true;
      } catch (error) {
        console.error('Buyer acknowledgement email failed:', error.message);
      }
    }
  }

  if (process.env.N8N_WEBHOOK_URL) {
    try {
      const response = await fetch(process.env.N8N_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ type: 'lead', leadId: result.leadId || '' }, lead, { receivedAt: new Date().toISOString() })),
        signal: AbortSignal.timeout(5000),
      });
      result.n8nForwarded = response.ok;
    } catch (error) {
      console.error('Optional n8n lead forwarding failed:', error.message);
    }
  }

  if (!result.stored && !result.emailSent && !result.n8nForwarded) {
    const configured = supabaseConfigured() || mailReady || Boolean(process.env.N8N_WEBHOOK_URL);
    return res.status(configured ? 502 : 503).json({ error: 'The enquiry could not be delivered. Please use WhatsApp.' });
  }

  delete result.leadId; // the lead id is a private token for the quotation step; never send it to the browser
  return res.status(200).json(result);
};
