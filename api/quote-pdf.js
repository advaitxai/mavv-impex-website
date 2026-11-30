// Serves the PDF of a quotation that was already sent (used as the WhatsApp attachment URL).
// ?id=<mavv_leads id>; the id is a private random UUID and the PDF only exists after the quote was sent.
const { configured, getById } = require('./_supabase');
const { buildPdf } = require('./send-quote');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!configured() || !UUID.test(id)) return res.status(404).end('Not found');
  const lead = await getById('mavv_leads', id).catch(() => null);
  if (!lead || lead.proposal_status !== 'sent' || !lead.proposal_body) return res.status(404).end('Not found');
  let q; try { q = JSON.parse(lead.proposal_body); } catch (e) { return res.status(404).end('Not found'); }
  const pdf = await buildPdf(q);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="' + String(q.no || 'quotation').replace(/[^\w.-]/g, '') + '.pdf"');
  res.setHeader('Cache-Control', 'private, max-age=0');
  return res.status(200).send(pdf);
};
