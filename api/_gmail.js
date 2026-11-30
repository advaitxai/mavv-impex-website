// Gmail access for the owner-only inbox agent.
//   read   -> IMAP (imap.gmail.com)
//   draft  -> IMAP APPEND to the Drafts mailbox
//   send   -> SMTP via nodemailer
// Env: GMAIL_USER, GMAIL_APP_PASSWORD (Google App Password; 2-Step Verification must be on).
//
// NOTE: nothing in this file is reachable from the public website agent. Only
// api/inbox.js imports it, and that endpoint requires AGENT_TOKEN.

const nodemailer = require('nodemailer');

const HOST = 'imap.gmail.com';
const PORT = 993;

function creds() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) throw new Error('Gmail not configured (GMAIL_USER / GMAIL_APP_PASSWORD)');
  return { user, pass };
}

async function withClient(fn) {
  const { ImapFlow } = require('imapflow');
  const { user, pass } = creds();
  const client = new ImapFlow({
    host: HOST, port: PORT, secure: true,
    auth: { user, pass },
    logger: false,
    emitLogs: false,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    try { await client.logout(); } catch { /* already closed */ }
  }
}

const addr = a => {
  if (!a || !a.value) return '';
  return a.value.map(v => (v.name ? `${v.name} <${v.address}>` : v.address)).join(', ');
};

const clip = (s, n) => {
  const t = String(s || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > n ? t.slice(0, n) + '\n…[truncated]' : t;
};

/** Most recent messages in a mailbox. Returns envelope data only — no bodies. */
async function listMessages({ mailbox = 'INBOX', limit = 12, unreadOnly = false } = {}) {
  limit = Math.max(1, Math.min(30, Number(limit) || 12));
  return withClient(async client => {
    const lock = await client.getMailboxLock(mailbox);
    try {
      const criteria = unreadOnly ? { seen: false } : { all: true };
      const uids = await client.search(criteria, { uid: true });
      if (!uids || !uids.length) return { mailbox, count: 0, messages: [] };
      const pick = uids.slice(-limit).reverse();
      const out = [];
      for await (const m of client.fetch(pick, { uid: true, envelope: true, flags: true, size: true }, { uid: true })) {
        out.push({
          uid: m.uid,
          date: m.envelope && m.envelope.date ? new Date(m.envelope.date).toISOString() : null,
          from: addr(m.envelope && m.envelope.from),
          to: addr(m.envelope && m.envelope.to),
          subject: (m.envelope && m.envelope.subject) || '(no subject)',
          unread: !(m.flags && m.flags.has('\\Seen')),
          messageId: (m.envelope && m.envelope.messageId) || null,
          bytes: m.size || 0,
        });
      }
      return { mailbox, count: out.length, messages: out };
    } finally { lock.release(); }
  });
}

/** Full body of one message by UID. Does NOT mark it read. */
async function readMessage({ uid, mailbox = 'INBOX', maxChars = 4000 } = {}) {
  if (!uid) throw new Error('uid is required');
  return withClient(async client => {
    const lock = await client.getMailboxLock(mailbox);
    try {
      const msg = await client.fetchOne(String(uid), { uid: true, envelope: true, source: true }, { uid: true });
      if (!msg) return { error: 'message not found', uid };
      let text = '';
      try {
        const { simpleParser } = require('mailparser');
        const parsed = await simpleParser(msg.source);
        text = parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ') : '');
      } catch {
        // mailparser is optional; fall back to the raw source minus headers
        const raw = msg.source.toString('utf8');
        text = raw.slice(raw.indexOf('\r\n\r\n') + 4);
      }
      const env = msg.envelope || {};
      return {
        uid: msg.uid,
        date: env.date ? new Date(env.date).toISOString() : null,
        from: addr(env.from),
        to: addr(env.to),
        subject: env.subject || '(no subject)',
        messageId: env.messageId || null,
        body: clip(text, maxChars),
      };
    } finally { lock.release(); }
  });
}

function buildMime({ to, subject, text, inReplyTo, references }) {
  const MailComposer = require('nodemailer/lib/mail-composer');
  const { user } = creds();
  const headers = {};
  if (inReplyTo) headers['In-Reply-To'] = inReplyTo;
  if (references) headers['References'] = references;
  return new MailComposer({
    from: `"MAVV Impex Trade Desk" <${user}>`,
    to, subject, text, headers,
  }).compile().build();
}

async function findDraftsBox(client) {
  for (const name of ['[Gmail]/Drafts', 'Drafts', '[Google Mail]/Drafts']) {
    try { if (await client.getMailboxLock(name).then(l => (l.release(), true))) return name; } catch { /* next */ }
  }
  const list = await client.list();
  const hit = list.find(b => (b.specialUse === '\\Drafts') || /drafts/i.test(b.path));
  if (!hit) throw new Error('Drafts mailbox not found');
  return hit.path;
}

/** Create a Gmail draft. Nothing is sent. */
async function createDraft({ to, subject, text, inReplyTo = null, references = null }) {
  if (!to || !subject || !text) throw new Error('to, subject and text are required');
  const mime = await buildMime({ to, subject, text, inReplyTo, references });
  return withClient(async client => {
    const box = await findDraftsBox(client);
    const res = await client.append(box, mime, ['\\Draft']);
    return { ok: true, drafted: true, mailbox: box, uid: (res && res.uid) || null, to, subject };
  });
}

/** Actually send. Callers must gate this behind an explicit human confirmation. */
async function sendMail({ to, subject, text, inReplyTo = null, references = null }) {
  if (!to || !subject || !text) throw new Error('to, subject and text are required');
  const { user, pass } = creds();
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  const headers = {};
  if (inReplyTo) headers['In-Reply-To'] = inReplyTo;
  if (references) headers['References'] = references;
  const info = await t.sendMail({
    from: `"MAVV Impex Trade Desk" <${user}>`,
    to, subject, text, headers,
  });
  return { ok: true, sent: true, messageId: info.messageId, to, subject };
}

module.exports = { listMessages, readMessage, createDraft, sendMail, clip };
