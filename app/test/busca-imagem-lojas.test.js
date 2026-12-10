// Busca automática de imagem só grava foto hospedada em loja/marketplace
// (lib/image-search.js → urlDeLoja). Motivo: o Bing devolveu wallpaper de anime
// para a capota 8091 em 06/11/2026, e a busca automática grava sem ninguém olhar.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { urlDeLoja, avaliarResposta, imagemResponde } = require('../lib/image-search');

test('aceita foto de marketplace e loja de autopeças, inclusive por subdomínio', () => {
  assert.equal(urlDeLoja('https://http2.mlstatic.com/D_NQ_NP_123-O.webp'), true);
  assert.equal(urlDeLoja('https://down-br.img.susercontent.com/file/abc'), true);
  assert.equal(urlDeLoja('https://images.tcdn.com.br/img/x.jpg'), true);
  assert.equal(urlDeLoja('http://reidascapotas.com.br/foto.jpg'), true);
  assert.equal(urlDeLoja('https://universalautomotive.vtexassets.com/arquivos/x.jpg'), true);
});

test('recusa o lixo que já entrou no catálogo (8091, capas de TCC, memes)', () => {
  assert.equal(urlDeLoja('https://server.wallpaperalchemy.com/storage/wallpapers/1220/jujutsu-kaisen-sukuna-dark-power-4k-wallpaper.jpg'), false);
  assert.equal(urlDeLoja('https://wallpaperaccess.com/full/6294174.jpg'), false);
  assert.equal(urlDeLoja('https://image.slidesharecdn.com/capa/tcc.jpg'), false);
  assert.equal(urlDeLoja('https://i.pinimg.com/736x/aa/bb.jpg'), false);
  assert.equal(urlDeLoja('https://i.ytimg.com/vi/x/hqdefault.jpg'), false);
  assert.equal(urlDeLoja('https://media.makeameme.org/created/x.jpg'), false);
});

test('não se engana com domínio disfarçado nem com URL inválida', () => {
  assert.equal(urlDeLoja('https://mlstatic.com.golpe.com/x.jpg'), false);
  assert.equal(urlDeLoja('https://fakemlstatic.com/x.jpg'), false);
  assert.equal(urlDeLoja('nao é url'), false);
  assert.equal(urlDeLoja(''), false);
});

// Foto que saiu do ar: o Mercado Livre responde 302 para um GIF "imagem não
// disponível" em vez de erro (produto 10572, 10/12/2026).
test('avaliarResposta: foto de verdade passa', () => {
  assert.equal(avaliarResposta({ status: 200, contentType: 'image/webp' }), 'foto');
  assert.equal(avaliarResposta({ status: 200, contentType: 'image/jpeg; charset=binary' }), 'foto');
  assert.equal(avaliarResposta({ status: 200, contentType: 'IMAGE/PNG' }), 'foto');
});

test('avaliarResposta: recusa o aviso de imagem indisponível do Mercado Livre', () => {
  assert.equal(avaliarResposta({ status: 302,
    location: 'https://http2.mlstatic.com/resources/frontend/statics/img-not-available/1.1.0/O.gif' }), 'recusar');
  assert.equal(avaliarResposta({ status: 200, contentType: 'image/gif' }), 'recusar');
});

test('avaliarResposta: recusa erro, página HTML e resposta sem tipo; segue redirecionamento comum', () => {
  assert.equal(avaliarResposta({ status: 404, contentType: 'application/json' }), 'recusar');
  assert.equal(avaliarResposta({ status: 403, contentType: 'text/html' }), 'recusar');
  assert.equal(avaliarResposta({ status: 200, contentType: 'text/html' }), 'recusar');
  assert.equal(avaliarResposta({ status: 200 }), 'recusar');
  assert.equal(avaliarResposta({ status: 302 }), 'recusar');
  assert.equal(avaliarResposta({ status: 301, location: 'https://http2.mlstatic.com/D_NQ_NP_1-O.webp' }), 'seguir');
});

test('imagemResponde: nem chega a pedir endereço fora da lista de lojas', async () => {
  assert.equal(await imagemResponde('http://127.0.0.1:1/x.jpg'), false);
  assert.equal(await imagemResponde('http://localhost/x.jpg'), false);
  assert.equal(await imagemResponde('https://wallpaperaccess.com/full/6294174.jpg'), false);
});
