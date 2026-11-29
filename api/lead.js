// Vercel serverless function: email agent. Sends every lead to MAVV instantly and an acknowledgement to the buyer.
// Env: GMAIL_USER, GMAIL_APP_PASSWORD (Google App Password), LEAD_TO (optional, defaults to GMAIL_USER),
//      N8N_WEBHOOK_URL (optional: also forward the lead to n8n / Google Sheets)
const nodemailer = require('nodemailer');

const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FIELDS = [['name', 'Name'], ['company', 'Company'], ['buyer', 'Buyer type'], ['email', 'Email'], ['phone', 'Phone / WhatsApp'],
  ['product', 'Commodity'], ['qty', 'Quantity'], ['dest', 'Destination'], ['grade', 'Grade / specs'], ['msg', 'Details'], ['source', 'Source']];

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let d = req.body;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = {}; } }
  d = d || {};
  if (d.website) return res.status(200).json({ ok: true }); // honeypot
  const phoneOk = String(d.phone || '').replace(/\D/g, '').length >= 8;
  if (!d.name || !phoneOk) return res.status(400).json({ error: 'Name and phone are required' });
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return res.status(503).json({ error: 'Email not configured' });

  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
  const rows = FIELDS.filter(([k]) => d[k]).map(([k, l]) => `<tr><td style="padding:6px 12px;color:#4d5b6e">${l}</td><td style="padding:6px 12px;font-weight:600">${esc(d[k])}</td></tr>`).join('');
  const text = FIELDS.filter(([k]) => d[k]).map(([k, l]) => `${l}: ${d[k]}`).join('\n');
  const to = process.env.LEAD_TO || process.env.GMAIL_USER;

  try {
    await t.sendMail({
      from: `"MAVV Website" <${process.env.GMAIL_USER}>`, to, replyTo: d.email || undefined,
      subject: `New ${d.source || 'website'} enquiry: ${d.product || 'commodity'} – ${d.name}`,
      text, html: `<h2 style="font-family:sans-serif">New enquiry – MAVV Impex</h2><table style="font-family:sans-serif;border-collapse:collapse">${rows}</table>`,
    });
    if (d.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) {
      await t.sendMail({
        from: `"MAVV Impex Trade Desk" <${process.env.GMAIL_USER}>`, to: d.email, replyTo: to,
        subject: `We received your enquiry${d.product ? ' for ' + d.product : ''} – MAVV Impex`,
        text: `Dear ${d.name},\n\nThank you for contacting MAVV Impex Global Trade. Our trade desk has received your enquiry${d.product ? ' for ' + d.product : ''} and will get back to you with pricing and specifications.\n\nFor anything urgent, WhatsApp us at +91 73036 13057.\n\nMAVV Impex Global Trade`,
      });
    }
    if (process.env.N8N_WEBHOOK_URL) {
      fetch(process.env.N8N_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, receivedAt: new Date().toISOString() }) }).catch(() => {});
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ error: 'Could not send email' });
  }
};
