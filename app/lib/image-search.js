const https = require('https');
const http  = require('http');
const zlib  = require('zlib');
const { getDb, DB_SCHEMA } = require('../db/schema');
const _s = `"${DB_SCHEMA}".`;

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// ── HTTP helper ──────────────────────────────────────────────────────────────
function httpGet(url, extraHeaders = {}, redirects = 0) {
  return new Promise((resolve) => {
    if (redirects > 5) return resolve('');
    const opts = {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        ...extraHeaders,
      },
    };
    const req = https.get(url, opts, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        const loc = res.headers.location.startsWith('http')
          ? res.headers.location
          : new URL(res.headers.location, url).href;
        return resolve(httpGet(loc, extraHeaders, redirects + 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const enc = res.headers['content-encoding'] || '';
        const decode = (b) => resolve(b.toString('utf8'));
        if (enc === 'br')      zlib.brotliDecompress(buf, (e, d) => e ? resolve('') : decode(d));
        else if (enc === 'gzip')    zlib.gunzip(buf,  (e, d) => e ? resolve('') : decode(d));
        else if (enc === 'deflate') zlib.inflate(buf, (e, d) => e ? resolve('') : decode(d));
        else decode(buf);
      });
    });
    req.setTimeout(18000, () => { req.destroy(); resolve(''); });
    req.on('error', () => resolve(''));
  });
}

// ── Google Custom Search API (opcional — requer chaves no .env) ──────────────
async function googleApiSearch(query) {
  const key = process.env.GOOGLE_SEARCH_API_KEY;
  const cx  = process.env.GOOGLE_SEARCH_CX;
  if (!key || !cx) return null;
  const url =
    `https://www.googleapis.com/customsearch/v1` +
    `?key=${encodeURIComponent(key)}` +
    `&cx=${encodeURIComponent(cx)}` +
    `&searchType=image&num=8&safe=off` +
    `&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    return (data.items || []).map(item => item.link);
  } catch { return null; }
}

// ── Bing Images (gratuito, sem chave) ────────────────────────────────────────
async function bingSearch(query) {
  try {
    const q   = encodeURIComponent(query);
    const url = `https://www.bing.com/images/async?q=${q}&first=0&count=8&relp=8&mmasync=1&adlt=off`;
    const html = await httpGet(url, {
      'Referer': `https://www.bing.com/images/search?q=${q}`,
      'X-Requested-With': 'XMLHttpRequest',
    });
    const found = [];
    // Tenta JSON puro (formato atual) e HTML-encoded (formato legado) em sequência
    const patterns = [
      /"murl":"(https?:\/\/[^"\\]+)"/g,
      /&quot;murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(html)) !== null && found.length < 8) found.push(m[1]);
      if (found.length >= 3) break;
    }
    return found;
  } catch { return []; }
}

// ── Lojas permitidas na busca automática ─────────────────────────────────────
// A busca automática grava sem ninguém olhar, e o Bing às vezes devolve lixo
// (wallpaper de anime, capa de TCC, meme) — ex.: produto 8091 em 06/11/2026.
// Por isso ela só aceita imagem hospedada em loja/marketplace. Se nenhuma
// passar, o produto fica sem foto (mostra o ícone da categoria) e a busca
// tenta de novo na próxima visita. O picker manual do admin (?fresh=1) usa
// searchImages() direto, sem este filtro: lá uma pessoa escolhe.
// Casa o domínio exato ou qualquer subdomínio (http2.mlstatic.com → mlstatic.com).
// Lista montada em 10/12/2026 a partir dos domínios das fotos automáticas já salvas.
const DOMINIOS_PERMITIDOS = [
  // Marketplaces e plataformas de loja (cobrem muitas lojas pequenas)
  'mlstatic.com', 'mlcdn.com.br', 'magazineluiza.com.br',     // Mercado Livre, Magalu
  'susercontent.com', 'shopee.com.br',                         // Shopee
  'tcdn.com.br', 'awsli.com.br', 'irroba.com.br', 'wslojas.com.br',
  'vteximg.com.br', 'vtexassets.com', 'magazord.com.br', 'mitiendanube.com',
  'simplo7.net', 'sistemawbuy.com.br', 'iset.io',
  'b2w.io', 'casasbahia.com.br', 'pontofrio.com.br', 'extra.com.br',
  'media-amazon.com', 'olx.com.br', 'zst.com.br',
  // Lojas de autopeças / acessórios
  'casteloautopecas.com.br', 'reidascapotas.com.br', 'casadascapotas.com',
  'capotascabral.net', 'lojadomecanico.com.br', 'engatesbrucke.com.br',
  'machadoautoparts.com.br', 'audioparts.com.br', 'silvaramosacessorios.com.br',
  'millenniun.com.br', 'elecar.com.br', 'montecarlonet.com.br', 'selvano.com.br',
  'diskpecas.com.br', 'flashcover.com.br', 'gridcalotas.ind.br', 'fullpneus.com.br',
  'brproracing.com', 'trevaopecas.com.br', 'milettopecasautomotivas.com.br',
  'detroitautopecas.com.br', 'saopauloautopecas.com.br', 'continentalautopecas.com.br',
  'shocklight.com.br', 'venezaautoparts.com.br', 'paranabor.com.br',
];

function urlDeLoja(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return DOMINIOS_PERMITIDOS.some(d => host === d || host.endsWith('.' + d));
}

// ── A URL ainda é uma foto? ──────────────────────────────────────────────────
// Link de loja pode apontar para foto que já saiu do ar. O Mercado Livre não
// devolve erro nesse caso: redireciona (302) para um GIF "imagem não disponível"
// (.../img-not-available/.../O.gif, 500x500) — foi o que apareceu no 10572 em
// 10/12/2026. Por isso a busca automática pede cada candidata e olha só os
// cabeçalhos (o corpo não é baixado). Nenhuma foto do catálogo é GIF (conferido
// em 10/12/2026), então GIF é recusado de modo geral.
//
// avaliarResposta decide só pelos cabeçalhos: 'foto' | 'seguir' | 'recusar'.
function avaliarResposta({ status, contentType, location }) {
  if ([301, 302, 303, 307, 308].includes(status)) {
    if (!location || /img-not-available/i.test(location)) return 'recusar';
    return 'seguir';
  }
  if (status < 200 || status >= 300) return 'recusar';
  const tipo = String(contentType || '').toLowerCase();
  if (!tipo.startsWith('image/') || tipo.startsWith('image/gif')) return 'recusar';
  return 'foto';
}

// Segue no máximo 3 redirecionamentos, e só para domínio de loja permitido
// (o servidor nunca é levado a pedir endereço fora da lista). Timeout de 8 s;
// qualquer falha conta como "não é foto".
function imagemResponde(url, saltos = 0) {
  return new Promise((resolve) => {
    if (saltos > 3 || !urlDeLoja(url)) return resolve(false);
    const mod = url.startsWith('http:') ? http : https;
    let req;
    try {
      req = mod.get(url, { headers: { 'User-Agent': USER_AGENT, 'Accept': 'image/*' } }, (res) => {
        const decisao = avaliarResposta({
          status: res.statusCode,
          contentType: res.headers['content-type'],
          location: res.headers.location,
        });
        const destino = res.headers.location;
        res.destroy();
        if (decisao !== 'seguir') return resolve(decisao === 'foto');
        let prox;
        try { prox = new URL(destino, url).href; } catch { return resolve(false); }
        resolve(imagemResponde(prox, saltos + 1));
      });
    } catch { return resolve(false); }
    req.setTimeout(8000, () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

// ── Busca combinada ──────────────────────────────────────────────────────────
// Prioridade: Google API (se configurada) → Bing
async function searchImages(query) {
  const apiResults = await googleApiSearch(query);
  if (apiResults && apiResults.length >= 3) return apiResults;

  return bingSearch(query);
}

// ── Monta query de busca para um produto ─────────────────────────────────────
// Remove prefixos internos do nome antes de buscar (ex: "D50 ", "50 ")
function _cleanProductName(name) {
  return name
    .replace(/^D?\d+\s+/i, '')        // Remove "D50 ", "50 ", "D10 " do início
    .replace(/[*().]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);
}

// Sempre busca por nome limpo + "autopeça" — EAN não funciona em buscadores de imagem
function buildQuery(product) {
  return _cleanProductName(product.name) + ' autopeça';
}

// ── Busca e salva automaticamente no banco ───────────────────────────────────
// product: { id, name }
// Retorna rows salvas em product_images.
async function searchAndSaveImages(product) {
  // Só loja permitida e só link que ainda responde como foto (em paralelo).
  // Se sobrarem menos de 4, grava as que sobraram.
  const candidatas = (await searchImages(buildQuery(product))).filter(urlDeLoja);
  const respondem  = await Promise.all(candidatas.map(u => imagemResponde(u)));
  const urls = candidatas.filter((_, i) => respondem[i]);

  if (!urls.length) return [];

  const pool = getDb();
  await pool.query(`DELETE FROM ${_s}product_images WHERE product_id=$1 AND is_manual=0`, [product.id]);

  const { rows: remaining } = await pool.query(
    `SELECT COUNT(*) FROM ${_s}product_images WHERE product_id=$1`, [product.id]
  );
  const slots = 4 - parseInt(remaining[0].count);
  if (slots <= 0) return [];

  const limited = urls.slice(0, slots);
  await pool.query(`UPDATE ${_s}product_images SET is_pinned=0 WHERE product_id=$1`, [product.id]);

  // Batch INSERT — uma query para todas as imagens
  const placeholders = limited.map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3}, 0)`).join(', ');
  const params = [product.id, ...limited.flatMap((url, i) => [url, i === 0 ? 1 : 0])];
  try {
    const r = await pool.query(
      `INSERT INTO ${_s}product_images (product_id, url, is_pinned, is_manual)
       VALUES ${placeholders} ON CONFLICT DO NOTHING
       RETURNING id, product_id, url, is_pinned, is_manual, created_at`,
      params
    );
    return r.rows;
  } catch { return []; }
}

module.exports = { searchImages, searchAndSaveImages, buildQuery, urlDeLoja, avaliarResposta, imagemResponde };
