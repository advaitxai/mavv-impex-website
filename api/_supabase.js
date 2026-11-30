const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

async function insertRows(table, rows, opts = {}) {
  if (!configured()) return false;
  if (!/^[a-z_]+$/.test(table)) throw new Error('Invalid Supabase table name');

  const base = process.env.SUPABASE_URL.replace(/\/+$/, '');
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

  if (!response.ok) throw new Error('Supabase insert failed with status ' + response.status);
  return true;
}

module.exports = { configured, insertRows };
