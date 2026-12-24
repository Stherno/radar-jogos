import { writeFile } from 'node:fs/promises';

const espera = ms => new Promise(r => setTimeout(r, ms));
const loja = 'https://store.steampowered.com';

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Steam respondeu ${r.status}`);
  return r.json();
}

// Lê uma lista da própria loja e devolve os códigos dos jogos
async function lista(filtro, total) {
  const ids = [];
  for (let inicio = 0; inicio < total; inicio += 50) {
    const r = await json(`${loja}/search/results/?filter=${filtro}&category1=998&start=${inicio}&count=50&infinite=1&cc=us&l=english`);
    ids.push(...[...r.results_html.matchAll(/data-ds-appid="(\d+)"/g)].map(m => m[1]));
    await espera(1500);
  }
  return ids;
}

const chegando = await lista('popularcomingsoon', 100);
const novos = await lista('popularnew', 50);
const desejados = await lista('popularwishlist', 100);

const jogos = [];
for (const id of new Set([...chegando, ...novos, ...desejados])) {
  await espera(1600); // a Steam bloqueia quem pede rápido demais
  try {
    const d = (await json(`${loja}/api/appdetails?appids=${id}&cc=us&l=english`))[id]?.data;
    if (!d || d.type !== 'game' || d.content_descriptors?.ids?.some(n => n === 3 || n === 4)) continue;
    const t = Date.parse(`${(d.release_date?.date || '').replace(',', '')} UTC`);
    const completa = /\d{1,2},? /.test(d.release_date?.date || '');
    jogos.push({
      id,
      nome: d.name,
      data: completa && !Number.isNaN(t) ? new Date(t).toISOString().slice(0, 10) : '',
      capa: d.header_image,
      generos: (d.genres || []).map(g => g.description),
      estudio: (d.developers || []).join(', '),
      sinopse: d.short_description || '',
      links: [`${loja}/app/${id}/`, ...(d.website ? [d.website] : [])]
    });
  } catch (e) { console.warn(id, e.message); }
}
if (!jogos.length) throw new Error('A Steam não devolveu jogos.');

const hoje = new Date().toISOString().slice(0, 10);
const limite = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10);
const perto = j => j.data >= hoje && j.data <= limite;
const agenda = jogos.filter(perto).sort((a, b) => a.data.localeCompare(b.data));
const descubra = jogos.filter(j => desejados.includes(j.id) && !perto(j) && (!j.data || j.data > hoje));

await writeFile('dados.json', JSON.stringify({ quando: new Date().toISOString(), agenda, descubra }));
console.log(`Agenda: ${agenda.length}. Descubra: ${descubra.length}.`);
