// Sends a branded quotation to a website lead after Ashish confirms the price on Telegram (via n8n).
// Called by n8n with { leadId, price, unit, currency, incoterm, port, validity, payment, notes, intro }.
// The lead id is the access token: it is a random UUID that never leaves the server/n8n, and a quote
// can only be sent once per lead (proposal_status must be 'pending').
const nodemailer = require('nodemailer');
const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const { configured, getById, updateById } = require('./_supabase');

const SITE = 'https://mavv-impex-website.vercel.app';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, max) => (typeof v === 'string' || typeof v === 'number') ? String(v).trim().slice(0, max || 300) : '';
const CONTACT = { phone: '+91 73036 13057', wa: '917303613057', email: 'v.sabharwal0908@gmail.com' };

// one fixed brand photo per commodity (no image generation)
const PHOTOS = [[/gold/i, 'gold.jpg'], [/cathode/i, 'copper-cathode.jpg'], [/scrap|millberry/i, 'copper-scrap-coils.jpg'],
  [/alumin/i, 'aluminium.jpg'], [/coal/i, 'coal-pile.jpg'], [/sulph|sulf/i, 'sulphur.jpg'], [/urea/i, 'urea.jpg']];
const photoFor = p => (PHOTOS.find(x => x[0].test(p || '')) || [null, null])[1];
const asset = f => path.join(process.cwd(), 'assets', 'email', f);

function quoteNo(id) { const d = new Date(); return 'MAVV-Q-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + '-' + id.slice(0, 6).toUpperCase(); }

function buildPdf(q) {
  return new Promise(resolve => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 });
    const chunks = []; doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks)));
    const W = 595.28, gold = '#b7863f', navy = '#0f1a29', mut = '#5b6778';
    doc.rect(0, 0, W, 110).fill(navy);
    try { doc.image(asset('logo.png'), 40, 30, { height: 50 }); } catch (e) {}
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('QUOTATION', 0, 38, { width: W - 40, align: 'right' });
    doc.fillColor('#d9b66a').font('Helvetica').fontSize(9).text(q.no + '   ·   ' + q.date, 0, 66, { width: W - 40, align: 'right' });
    doc.rect(0, 110, W, 3).fill(gold);
    let y = 140;
    doc.fillColor(mut).font('Helvetica').fontSize(8).text('PREPARED FOR', 40, y);
    doc.fillColor(navy).font('Helvetica-Bold').fontSize(13).text(q.name || 'Valued buyer', 40, y + 12);
    doc.fillColor(mut).font('Helvetica').fontSize(9.5).text([q.company, q.email, q.phone].filter(Boolean).join('  ·  '), 40, y + 30, { width: 330 });
    doc.fillColor(mut).fontSize(8).text('VALID UNTIL', 400, y, { width: 155, align: 'right' });
    doc.fillColor(navy).font('Helvetica-Bold').fontSize(12).text(q.validUntil, 400, y + 12, { width: 155, align: 'right' });
    y = 205;
    const photo = photoFor(q.product);
    if (photo) { try { doc.save(); doc.roundedRect(40, y, W - 80, 150, 8).clip(); doc.image(asset(photo), 40, y, { width: W - 80, height: 150, cover: [W - 80, 150], align: 'center', valign: 'center' }); doc.restore(); y += 168; } catch (e) {} }
    // table
    const rows = [['Commodity', q.product], ['Grade / specification', q.grade || 'As per standard specification'], ['Quantity', q.qty],
      ['Price', q.priceLine], ['Delivery terms', [q.incoterm, q.port].filter(Boolean).join(' ') || 'To be agreed'], ['Payment terms', q.payment || 'To be agreed'], ['Offer validity', q.validity + ' days']];
    doc.rect(40, y, W - 80, 24).fill(navy);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9).text('DETAIL', 52, y + 8).text('OFFER', 230, y + 8);
    y += 24;
    rows.forEach((r, i) => {
      const h = Math.max(24, doc.heightOfString(String(r[1] || '-'), { width: W - 80 - 200, fontSize: 10 }) + 12);
      if (i % 2 === 0) doc.rect(40, y, W - 80, h).fill('#f4f1ea');
      doc.fillColor(mut).font('Helvetica').fontSize(9).text(r[0], 52, y + 7, { width: 170 });
      doc.fillColor(r[0] === 'Price' ? gold : navy).font(r[0] === 'Price' ? 'Helvetica-Bold' : 'Helvetica').fontSize(r[0] === 'Price' ? 12 : 10).text(String(r[1] || '-'), 230, y + 6, { width: W - 80 - 200 });
      y += h;
    });
    if (q.notes) { y += 14; doc.fillColor(navy).font('Helvetica-Bold').fontSize(9).text('NOTES', 40, y); doc.fillColor(mut).font('Helvetica').fontSize(9.5).text(q.notes, 40, y + 13, { width: W - 80 }); y = doc.y; }
    y = Math.max(y + 18, 700);
    doc.fillColor(mut).font('Helvetica').fontSize(7.8).text('Prices are subject to final contract, availability, inspection results and market movement until the contract is signed. ' +
      'Quantities, specifications and documents (commercial invoice, packing list, certificate of origin, quality and weight certificates, bill of lading) are confirmed in the sales contract.', 40, y, { width: W - 80 });
    doc.rect(0, 792, W, 50).fill(navy);
    doc.fillColor('#d9b66a').font('Helvetica-Bold').fontSize(9).text('MAVV Impex Global Trade', 40, 806);
    doc.fillColor('#c9d1db').font('Helvetica').fontSize(8.5).text(CONTACT.phone + '   ·   ' + CONTACT.email + '   ·   ' + SITE.replace('https://', ''), 40, 820);
    doc.end();
  });
}

function buildHtml(q) {
  const photo = photoFor(q.product);
  const row = (k, v, hi) => `<tr><td style="padding:11px 16px;border-bottom:1px solid #ece6da;color:#5b6778;font-size:13px;width:42%">${esc(k)}</td><td style="padding:11px 16px;border-bottom:1px solid #ece6da;color:${hi ? '#a8772f' : '#0f1a29'};font-size:${hi ? '17px;font-weight:700' : '14px'}">${esc(v || '-')}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#efece6;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efece6;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0f1a29;padding:24px 28px"><table width="100%"><tr><td><img src="${SITE}/assets/email/logo.png" width="190" alt="MAVV Impex Global Trade" style="display:block;border:0"></td>
<td align="right" style="color:#d9b66a;font-size:11px;letter-spacing:2px">QUOTATION<br><span style="color:#ffffff;font-size:13px;letter-spacing:0">${esc(q.no)}</span></td></tr></table></td></tr>
<tr><td style="height:3px;background:#b7863f;font-size:0;line-height:0">&nbsp;</td></tr>
${photo ? `<tr><td><img src="${SITE}/assets/email/${photo}" width="600" alt="${esc(q.product)}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>` : ''}
<tr><td style="padding:28px 28px 8px;color:#0f1a29">
<p style="margin:0 0 14px;font-size:15px">Dear ${esc(q.name || 'Sir / Madam')},</p>
<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#3b4656">${esc(q.intro)}</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#3b4656">Please find our offer below. The full quotation is attached as a PDF.</p></td></tr>
<tr><td style="padding:0 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #ece6da;border-radius:10px;overflow:hidden">
${row('Commodity', q.product)}${row('Grade / specification', q.grade || 'As per standard specification')}${row('Quantity', q.qty)}${row('Price', q.priceLine, true)}${row('Delivery terms', [q.incoterm, q.port].filter(Boolean).join(' ') || 'To be agreed')}${row('Payment terms', q.payment || 'To be agreed')}${row('Offer valid until', q.validUntil)}
</table>${q.notes ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#5b6778"><b style="color:#0f1a29">Notes:</b> ${esc(q.notes)}</p>` : ''}</td></tr>
<tr><td style="padding:24px 28px 8px"><a href="https://wa.me/${CONTACT.wa}?text=${encodeURIComponent('Hello MAVV Impex, regarding quotation ' + q.no)}" style="display:inline-block;background:#b7863f;color:#ffffff;text-decoration:none;padding:13px 22px;border-radius:9px;font-weight:700;font-size:14px">Confirm on WhatsApp →</a>
<span style="display:inline-block;width:8px"></span><a href="mailto:${CONTACT.email}?subject=${encodeURIComponent('Re: Quotation ' + q.no)}" style="display:inline-block;border:1px solid #d9cdb4;color:#0f1a29;text-decoration:none;padding:12px 20px;border-radius:9px;font-size:14px">Reply by email</a></td></tr>
<tr><td style="padding:18px 28px 26px;font-size:11.5px;line-height:1.6;color:#8a94a3">Prices are subject to final contract, availability, inspection and market movement until the contract is signed.</td></tr>
<tr><td style="background:#0f1a29;padding:18px 28px;color:#c9d1db;font-size:12px;line-height:1.7"><b style="color:#d9b66a">MAVV Impex Global Trade</b><br>${CONTACT.phone} · ${CONTACT.email}<br><a href="${SITE}" style="color:#c9d1db">${SITE.replace('https://', '')}</a></td></tr>
</table></td></tr></table></body></html>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!configured()) return res.status(503).json({ error: 'Storage not configured' });
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return res.status(503).json({ error: 'Email not configured' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};
  const id = str(b.leadId, 40);
  if (!UUID.test(id)) return res.status(400).json({ error: 'Invalid lead.' });
  const lead = await getById('mavv_leads', id).catch(() => null);
  if (!lead) return res.status(404).json({ error: 'Lead not found.' });
  if (lead.proposal_status !== 'pending') return res.status(409).json({ error: 'A quotation was already handled for this lead (' + lead.proposal_status + ').' });

  const price = str(b.price, 80); if (!price) return res.status(400).json({ error: 'Price is required.' });
  const currency = str(b.currency, 8) || 'USD';
  const unit = str(b.unit, 20) || (/gold/i.test(lead.product || '') ? 'troy oz' : 'MT');
  const validity = Math.max(1, Math.min(60, parseInt(b.validity, 10) || 7));
  const vu = new Date(Date.now() + validity * 864e5);
  const q = {
    no: quoteNo(id), date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    validUntil: vu.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }), validity,
    name: lead.name, company: lead.company, email: lead.email, phone: lead.phone, product: lead.product || 'Commodity', grade: str(b.grade, 200) || lead.grade, qty: str(b.qty, 80) || lead.qty,
    priceLine: (/^[\d.,\s]+$/.test(price) ? currency + ' ' + price : price) + ' per ' + unit,
    incoterm: str(b.incoterm, 10), port: str(b.port, 120) || lead.dest, payment: str(b.payment, 200), notes: str(b.notes, 800),
    intro: str(b.intro, 900) || ('Thank you for your enquiry for ' + (lead.product || 'our commodities') + '. Our trade desk has prepared the following offer for your requirement.'),
  };
  const pdfUrl = SITE + '/api/quote-pdf?id=' + id;
  const subject = 'Quotation ' + q.no + ' – ' + q.product + ' | MAVV Impex';
  let emailed = false;
  try {
    if (lead.email) {
      const pdf = await buildPdf(q);
      const t = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
      await t.sendMail({
        from: { name: 'MAVV Impex Global Trade', address: process.env.GMAIL_USER }, to: lead.email, bcc: process.env.LEAD_TO || process.env.GMAIL_USER,
        replyTo: process.env.LEAD_TO || process.env.GMAIL_USER, subject, html: buildHtml(q),
        text: `Dear ${q.name || 'Sir / Madam'},\n\n${q.intro}\n\nCommodity: ${q.product}\nGrade: ${q.grade || '-'}\nQuantity: ${q.qty || '-'}\nPrice: ${q.priceLine}\nTerms: ${[q.incoterm, q.port].filter(Boolean).join(' ')}\nPayment: ${q.payment || 'To be agreed'}\nValid until: ${q.validUntil}\n\nMAVV Impex Global Trade\n${CONTACT.phone}`,
        attachments: [{ filename: q.no + '.pdf', content: pdf, contentType: 'application/pdf' }],
      });
      emailed = true;
    }
    // proposal_body keeps the quote data so /api/quote-pdf can rebuild the same PDF for WhatsApp
    await updateById('mavv_leads', id, { proposal_status: 'sent', proposal_subject: subject, proposal_body: JSON.stringify(q), proposal_sent_at: new Date().toISOString() }).catch(e => console.error(e.message));
    const phone = String(lead.phone || '').replace(/[^\d]/g, '');
    const waText = `Dear ${q.name || 'Sir / Madam'},\n\nThank you for your enquiry. Please find our quotation ${q.no}:\n\n• Commodity: ${q.product}\n• Grade: ${q.grade || 'Standard'}\n• Quantity: ${q.qty || '-'}\n• Price: ${q.priceLine}\n• Terms: ${[q.incoterm, q.port].filter(Boolean).join(' ') || 'To be agreed'}\n• Payment: ${q.payment || 'To be agreed'}\n• Valid until: ${q.validUntil}\n\nThe PDF quotation is attached. Reply here to confirm or ask any question.\n\nMAVV Impex Global Trade\n${CONTACT.phone}`;
    return res.status(200).json({ ok: true, sent: true, emailed, quoteNo: q.no, to: lead.email || '', phone, priceLine: q.priceLine, pdfUrl, waText, firstName: String(lead.name || '').split(' ')[0] });
  } catch (e) {
    console.error('Quote send failed:', e.message);
    await updateById('mavv_leads', id, { proposal_status: 'failed' }).catch(() => {});
    return res.status(502).json({ error: 'Quotation could not be sent: ' + String(e.message).slice(0, 200) });
  }
};
module.exports.buildPdf = buildPdf;
