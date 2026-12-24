import { writeFile } from 'node:fs/promises';

const espera = ms => new Promise(r => setTimeout(r, ms));
const loja = 'https://store.steampowered.com';

async function json(url) {
  let r = await fetch(url);
  if (r.status === 429) { await espera(120000); r = await fetch(url); }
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

// Joias: sorteia páginas de "em breve" e tira o que já é popular
const famosos = new Set([...chegando, ...novos, ...desejados]);
const { total_count } = await json(`${loja}/search/results/?filter=comingsoon&category1=998&start=0&count=50&infinite=1&cc=us&l=english`);
const sorteio = [];
for (let i = 0; i < 5; i++) {
  await espera(1500);
  const inicio = Math.floor(Math.random() * Math.max(1, total_count - 50));
  const r = await json(`${loja}/search/results/?filter=comingsoon&category1=998&start=${inicio}&count=50&infinite=1&cc=us&l=english`);
  sorteio.push(...[...r.results_html.matchAll(/data-ds-appid="(\d+)"/g)].map(m => m[1]));
}

const jogos = [];
for (const id of new Set([...famosos, ...sorteio])) {
  await espera(1600); // a Steam bloqueia quem pede rápido demais
  try {
    const d = (await json(`${loja}/api/appdetails?appids=${id}&cc=us&l=english`))[id]?.data;
    if (!d || d.type !== 'game' || d.content_descriptors?.ids?.some(n => n === 3 || n === 4)) continue;
    const joia = !famosos.has(id);
    if (joia && (!d.release_date?.coming_soon || !d.movies?.length || (d.screenshots?.length || 0) < 5)) continue;
    const demo = Boolean(d.demos?.length);
    const t = Date.parse(`${(d.release_date?.date || '').replace(',', '')} UTC`);
    const completa = /\d{1,2},? /.test(d.release_date?.date || '');
    jogos.push({
      id, joia, demo,
      nome: demo && joia ? `${d.name} (tem demo)` : d.name,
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
const agenda = jogos.filter(j => !j.joia && perto(j)).sort((a, b) => a.data.localeCompare(b.data));
// Descubra: só jogos ainda não lançados e fora das listas populares, com demo primeiro
const descubra = jogos.filter(j => j.joia).sort((a, b) => b.demo - a.demo);
await writeFile('dados.json', JSON.stringify({ quando: new Date().toISOString(), agenda, descubra }));
console.log(`Agenda: ${agenda.length}. Descubra: ${descubra.length}.`);
