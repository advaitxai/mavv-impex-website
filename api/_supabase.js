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
      Prefer: opts.upsert ? 'return=minimal,resolution=merge-duplicates' : 'return=minimal',
    },
    body: JSON.stringify(rows),
  });

  if (!response.ok) {
    let detail = '';
    try { detail = (await response.text()).slice(0, 300); } catch (e) {}
    throw new Error('Supabase ' + table + ' insert failed (' + response.status + '): ' + detail);
  }
  return true;
}

module.exports = { configured, insertRows };
