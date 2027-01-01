import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../novo-testamento/index.html", import.meta.url), "utf8");
const game = readFileSync(new URL("../game.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

assert.match(html, /class="control-dock"/);
assert.match(html, /class="monte-box"/);
assert.match(html, /class="pistas-box mesa-area-pessoal"/);
assert.match(html, /<small>Tempo:<\/small><strong id="tempo">/);
assert.match(html, /Vez: <b id="vez">/);
assert.match(html, /<footer class="credit">M&amp;O<\/footer>/);
assert.match(html, /© Studio Dragon Games<\/strong><br>Universo MOSAICO<br>Criação e Desenvolvimento<br>Prof\. Mário César Nascimento, PhD e Osana Melo Nascimento/);
assert.match(html, /case-ovelha\.js/);
assert.match(html, /cases-nt\.js/);
assert.match(html, /bank-runtime\.js/);
assert.doesNotMatch(html, /cases-mais\.js|cases-emaus\.js|cases\.js\?v=/);
assert.match(html, /id="fechamento"/);
assert.match(html, /id="podio"/);
assert.match(html, /id="revelacao-canonica"/);
assert.match(html, /id="revelacao-campos"/);
assert.match(html, /id="revelacao-dente"/);
assert.match(html, /id="telao-pergunta"/);

assert.match(game, /function idJogadorLocal/);
assert.match(game, /function autoridadeRelogio/);
assert.match(game, /saldosPorJogador/);
assert.match(game, /resolvidosGlobais/);
assert.match(game, /errosPorJogador/);
assert.match(game, /turnoTerminaEm/);
assert.match(game, /fechamentoTerminaEm/);
assert.match(game, /function renderApuracao/);
assert.match(game, /function renderRevelacaoCanonica/);
assert.match(game, /respostaCanonica/);
assert.match(game, /enderecoNAA/);
assert.match(game, /editorial\.hinge/);
assert.match(game, /function renderPodio/);
assert.match(game, /calcularTempoTotal/);
assert.match(game, /width: "24px", height: "24px"/);
assert.doesNotMatch(game, /vale 4 den/);

// 1/jan/2027: a folha principal passou a ser local; nenhuma folha de estilo do jogo pode depender de endereço externo.
assert.match(css, /@import url\("styles-base\.css/);
assert.doesNotMatch(css, /@import url\("https?:/);
assert.match(css, /@import url\("hud-fix\.css/);

console.log("ok estrutura");
