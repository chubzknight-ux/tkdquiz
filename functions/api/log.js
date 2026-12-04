const json = (d, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (!env.LOG) return json({ error: 'KV belum dipasang' }, 500);
  const b = await request.json().catch(() => null);
  const n = String(b?.n ?? '').trim().slice(0, 15);
  const g = Number(b?.g), s = Number(b?.s), t = Date.now();
  if (!n || !Number.isInteger(g) || g < 1 || g > 10 || !Number.isInteger(s) || s < 0 || s > 150)
    return json({ error: 'data salah' }, 400);
  // kunci dibalik supaya yang terbaru muncul paling atas
  await env.LOG.put(`log:${1e13 - t}-${crypto.randomUUID().slice(0, 8)}`, '', {
    metadata: { n, g, s, t },
    expirationTtl: 60 * 60 * 24 * 180,
  });
  // peringkat bersama: skor terbaik tiap nama, 10 besar per geup
  const top = (await env.LOG.get(`top:${g}`, 'json')) || [];
  const old = top.find(r => r.n.toLowerCase() === n.toLowerCase());
  if (!old) top.push({ n, s });
  else if (s > old.s) old.s = s;
  await env.LOG.put(`top:${g}`, JSON.stringify(top.sort((a, b) => b.s - a.s).slice(0, 10)));
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const g = Number(new URL(request.url).searchParams.get('top'));
  if (g) {
    if (!env.LOG) return json({ error: 'KV belum dipasang' }, 500);
    return json((await env.LOG.get(`top:${g}`, 'json')) || []);
  }
  if (!env.LOG || !env.LOG_PIN) return json({ error: 'KV atau LOG_PIN belum dipasang' }, 500);
  if (request.headers.get('x-pin') !== env.LOG_PIN) return json({ error: 'PIN salah' }, 401);
  const r = await env.LOG.list({ prefix: 'log:', limit: 1000 });
  return json(r.keys.map(k => k.metadata));
}

// kosongkan peringkat bersama (?g=1..10 atau semua). Log pemain tidak ikut dihapus.
export async function onRequestDelete({ request, env }) {
  if (!env.LOG || !env.LOG_PIN) return json({ error: 'KV atau LOG_PIN belum dipasang' }, 500);
  if (request.headers.get('x-pin') !== env.LOG_PIN) return json({ error: 'PIN salah' }, 401);
  const q = new URL(request.url).searchParams.get('g');
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const list = q === 'all' ? all : all.filter(g => String(g) === q);
  if (!list.length) return json({ error: 'geup tidak dikenal' }, 400);
  await Promise.all(list.map(g => env.LOG.delete(`top:${g}`)));
  return json({ ok: true });
}
