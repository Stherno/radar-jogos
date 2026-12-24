import { writeFile } from 'node:fs/promises';

const { TWITCH_ID: id, TWITCH_SECRET: secret } = process.env;
if (!id || !secret) throw new Error('Faltam os segredos TWITCH_ID e TWITCH_SECRET.');

const login = await fetch(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: 'POST' });
if (!login.ok) throw new Error(`Login na Twitch falhou (${login.status}). Confira os dois segredos.`);
const { access_token } = await login.json();

const campos = 'fields name,url,summary,hypes,first_release_date,cover.image_id,themes,genres.name,platforms.name,websites.url,involved_companies.developer,involved_companies.company.name;';

async function buscar(filtro) {
  const r = await fetch('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'Client-ID': id, Authorization: `Bearer ${access_token}` },
    body: `${campos} ${filtro}`
  });
  if (!r.ok) throw new Error(`IGDB ${r.status}: ${await r.text()}`);
  return (await r.json())
    .filter(g => g.cover && !g.themes?.includes(42)) // só com capa, sem conteúdo erótico
    .map(g => ({
      nome: g.name,
      data: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : '',
      capa: `https://images.igdb.com/igdb/image/upload/t_720p/${g.cover.image_id}.jpg`,
      generos: (g.genres || []).map(x => x.name),
      plataformas: (g.platforms || []).map(x => x.name),
      estudio: (g.involved_companies || []).filter(c => c.developer).map(c => c.company.name).join(', '),
      sinopse: g.summary || '',
      expectativa: g.hypes || 0,
      links: [g.url, ...(g.websites || []).map(w => w.url)]
    }));
}

const agora = Math.floor(Date.now() / 1000), dia = 86400;
const hoje = agora - (agora % dia);

// Agenda: lançamentos para PC de hoje até 45 dias
const agenda = await buscar(`where platforms = (6) & first_release_date >= ${hoje} & first_release_date <= ${hoje + 45 * dia}; sort first_release_date asc; limit 500;`);
// Descubra: jogos mais distantes ou sem data que tiveram atualização recente
const futuros = await buscar(`where platforms = (6) & first_release_date > ${hoje + 45 * dia} & updated_at > ${agora - 7 * dia}; sort updated_at desc; limit 150;`);
const semData = await buscar(`where platforms = (6) & first_release_date = null & hypes > 0 & updated_at > ${agora - 7 * dia}; sort updated_at desc; limit 150;`);

await writeFile('dados.json', JSON.stringify({ quando: new Date().toISOString(), agenda, descubra: [...futuros, ...semData] }));
console.log(`Agenda: ${agenda.length} jogos. Descubra: ${futuros.length + semData.length} jogos.`);
