const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

async function insertRows(table, rows, opts = {}) {
  if (!configured()) return false;
  if (!/^[a-z_]+$/.test(table)) throw new Error('Invalid Supabase table name');

  // accept the project URL with or without a trailing /rest/v1
  const base = process.env.SUPABASE_URL.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const response = await fetch(base + '/rest/v1/' + table, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_ROLE_KEY,
      'Content-Type': 'application/json',
      Prefer: (opts.returning ? 'return=representation' : 'return=minimal') + (opts.upsert ? ',resolution=merge-duplicates' : ''),
    },
    body: JSON.stringify(rows),
  });

  if (!response.ok) {
    let detail = '';
    try { detail = (await response.text()).slice(0, 300); } catch (e) {}
    throw new Error('Supabase ' + table + ' insert failed (' + response.status + '): ' + detail);
  }
  return opts.returning ? response.json() : true;
}

function base() { return process.env.SUPABASE_URL.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, ''); }
function headers(extra) {
  return Object.assign({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' }, extra || {});
}
async function getById(table, id) {
  const r = await fetch(base() + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id) + '&limit=1', { headers: headers() });
  if (!r.ok) throw new Error('Supabase read failed (' + r.status + ')');
  const rows = await r.json();
  return rows[0] || null;
}
async function updateById(table, id, patch) {
  const r = await fetch(base() + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: headers({ Prefer: 'return=minimal' }), body: JSON.stringify(patch) });
  if (!r.ok) throw new Error('Supabase update failed (' + r.status + ')');
}

module.exports = { configured, insertRows, getById, updateById };
