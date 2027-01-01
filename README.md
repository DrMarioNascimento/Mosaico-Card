# Mosaico Card — Mercado de Pistas

## Identidade — 14/12/2026

**Studio Dragon Games · Universo MOSAICO** — identidade criativa da família MOSAICO. **Criação e Desenvolvimento:** Prof. Mário César Nascimento, PhD e Osana Melo Nascimento.

## Salas por edição — 01/01/2027

| Edição | Coleção do Firestore |
|---|---|
| Novo Testamento | `salas-nt` |
| Filmes e Séries | `salas-cinema` |
| Lugares | `salas-lugares` |

O mestre abre a sala com a conta Google verificada da lista única `config/mestres.emails`. Os jogadores entram pelo código na edição escolhida ou pelo QR Code do mestre. O mesmo código em outra edição corresponde a outra sala.

No placar, **Voltar à sala** permite jogar novamente com a turma. **Encerrar sala** pede confirmação e apaga a sala, o placar, os pedidos, os registros de presença e as respostas. Ao abrir qualquer edição, o mestre remove automaticamente as próprias salas das três edições com **mais de uma hora sem atividade**. Um sinal recente do mestre ou de um jogador vinculado preserva a mesa. A limpeza pode ser retomada depois de uma interrupção. [Detalhes e testes](docs/mesa-v3.md#salas-por-edição-e-encerramento).

## Regras do Firestore

O arquivo [firestore.rules](firestore.rules) pertence ao projeto `mosaico-card`. Para publicar apenas essas regras pelo Firebase CLI, use `firebase deploy --only firestore:rules --project mosaico-card` a partir deste repositório. Pelo console, confirme o mesmo ID na [página de regras](https://console.firebase.google.com/project/mosaico-card/firestore/databases/-default-/security/rules).

## Lugares — 14 de novembro de 2026

Nova versão em [Lugares](lugares/), também disponível na página de escolha. O mestre combina Brasil, regiões brasileiras e continentes e escolhe **Viajante** ou **Geógrafo** para a sala. Os dois perfis usam os mesmos 331 lugares e gabaritos, com 25 pistas por lugar em cada perfil: **16.550 pistas** no catálogo atual. Rios, clima, relevo e paisagens conhecidos também fazem parte do Viajante.

A seleção informa a quantidade disponível, avisa quando há pouca variedade e bloqueia recortes vazios. O banco mantém a identidade do perfil ao reconectar e evita repetir o lugar ao alternar os perfis. Demonstração da bússola, créditos, Sessão Clássica e Maratonar preservam os custos e a pontuação da mesa. O acesso continua por mestres autorizados e participantes convidados.

Consulte [o banco e a manutenção de Lugares](lugares/README.md). A expansão tem meta de 30 lugares em cada grande recorte geográfico; veja [as metas e a contagem](lugares/docs/METAS-POR-RECORTE.md). A dificuldade precisa de calibração com jogadores.

## Atualização da mesa — 3 de novembro de 2026

Demonstração de duas rodadas iniciada pelo mestre, Sessão Clássica e Maratonar (dois jogadores ao mesmo tempo, cada um por si), ajuda permanente e recuperação após recarregar. Configurações de conteúdo ficam com o mestre. Consulte [o funcionamento e a validação](docs/mesa-v3.md) e [a revisão visual](design-qa.md). As novidades valem para salas novas; o acesso continua restrito aos testes conduzidos por mestres autorizados.

Prévia local: `npm run dev`. Testes: `npm test`; com Java 21, `npm run test:firebase` também valida as regras e quatro clientes no emulador oficial.

## Disponibilidade e novidades — 24 de outubro de 2026

**Testes fechados com condução autorizada**. As versões [Novo Testamento](https://mosaico-card.dragongames.dev.br/novo-testamento/) e [Filmes e Séries](https://mosaico-card.dragongames.dev.br/filmes-e-series/) exigem Google e inclusão na lista de mestres para criar uma sala. Participantes convidados entram por código. A página de escolha das versões pode ser visitada, mas não representa abertura geral dos testes.

O endereço vigente de cinema e séries é `filmes-e-series/`; o catálogo do autor foi corrigido. A autoria conjunta de **Mário César Nascimento e Osana Melo Nascimento** permanece preservada.

[Ver todos os recursos públicos](https://www.drmarionascimento.com.br/#acesso-publico). O acesso respeita [LICENSE.md](LICENSE.md).

## Contexto técnico — registro de 19 de outubro de 2026

A entrada oferece [Novo Testamento](novo-testamento/) e [Filmes e Séries](filmes-e-series/). O banco NT é mantido em `data/nt-bank.json` e gerado em `cases-nt.js`; consulte os relatórios de capacidade para a elegibilidade por número de jogadores. As duas linhas têm regras e documentação próprias. O acesso continua em desenvolvimento e testes internos.

## Desenvolvimento e acesso

Os jogos estão em diferentes etapas de desenvolvimento, teste e aperfeiçoamento e ainda não foram lançados ao público. Nesta fase, os testes são realizados internamente, sem participação externa.

Enquanto os jogos estiverem em desenvolvimento, regras, interfaces e funcionalidades poderão mudar. Algumas páginas poderão apresentar demonstrações do projeto, mas isso não significa que os jogos estejam disponíveis para participação do público.

Mário César Nascimento estuda **Game Design e desenvolvimento de jogos**. Estes projetos acompanham esse percurso de formação e experimentação. As autorias e condições de uso de cada projeto estão identificadas em [LICENSE.md](LICENSE.md).

**Development status:** internal testing only; external participation is not open. Demonstration pages do not constitute a public game launch. Rules, interfaces and features may change.


## Registro anterior de manutenção — 10 de outubro de 2026

O catálogo vigente é NT/NAA v2, com fonte editorial em `data/nt-bank.json` e saída gerada em `cases-nt.js`. O número de pautas elegíveis depende da quantidade de jogadores; consulte [o relatório de capacidade](docs/RELATORIO-PARCIAL-CAPACIDADE-NT.md). Não edite a saída gerada manualmente.

O fluxo de manutenção é validar o banco, gerar a saída, executar `npm test` e conferir uma partida completa, incluindo fechamento e reconexão. A suíte automatizada verifica estrutura e regras; a revisão bíblica, editorial e de ambiguidade continua separada. As referências à tradução NAA identificam a fonte dos recortes e não transferem direitos de terceiros aos autores do jogo.


Jogo digital multiplayer de fragmentos, pistas, economia e inferência. O MOSAICO explora a distância entre aquilo que parece ter acontecido e aquilo que os fatos permitem concluir.

> O fato cabe na carta; a interpretação, não.

**Página do projeto (testes internos):** [mosaico-card.dragongames.dev.br](https://mosaico-card.dragongames.dev.br/)

Catálogo vigente: **NT/NAA v2**, checkpoint `checkpoint-107-marcos-14-16-8-integral`. Fonte: Nova Almeida Atualizada. Âmbito: Novo Testamento (27 livros).

## Dragon Games

O Mosaico Card faz parte do [catálogo Dragon Games](https://dragongames.dev.br/).
O projeto reúne três versões: **Novo Testamento (NAA)**, **Filmes e Séries** e **Lugares**. A raiz do domínio apresenta a escolha da versão.

| Versão | Página |
|---|---|
| Novo Testamento | https://mosaico-card.dragongames.dev.br/novo-testamento/ |
| Filmes e Séries | https://mosaico-card.dragongames.dev.br/filmes-e-series/ |
| Lugares | https://mosaico-card.dragongames.dev.br/lugares/ |

A documentação e os números do banco NT abaixo se referem somente à versão Novo Testamento. As outras versões têm documentação própria: [Filmes e Séries](filmes-e-series/README.md) e [Lugares](lugares/README.md).
Seu código, banco e publicação continuam neste repositório, com autoria conjunta
e condições de uso descritas em [LICENSE.md](LICENSE.md).

## Estado atual — versão Novo Testamento

A implementação está disponível para testes internos; o jogo ainda não foi lançado ao público. `cases-nt.js` é a saída reproduzível de `data/nt-bank.json`. Toda pauta do saco tem quatro campos, duas pistas por jogador no início e ao menos uma carta no poço.

| | |
| --- | ---: |
| Pautas jogáveis | **350** |
| Cartas de pista | **6.525** |
| Strings de pista exatamente distintas | 6.485 |
| Campos de resposta | **1.400** |
| Recortes com referência NAA | 363 |
| Jogadores por mesa | **2 a 12** |
| Pautas que comportam 2 jogadores | 350 |
| Pautas que comportam 12 jogadores | 99 |

350 IDs não são 350 histórias independentes: há recortes distintos do mesmo episódio.

A revisão de `nt2-mateus-ais-juramentos` (“Ai de vocês”, Mt 23.1 + 23.13) está publicada via `case-mt23.js`. Não há fila de publicação aberta.

Fila textual isolada de Marcos encerrada em 15/09/2026: Mc 7.16, 9.44, 9.46, 11.26, 15.28 e 16.9-20 fora do jogo. Ver [`docs/FILAS-ENCERRADAS.md`](docs/FILAS-ENCERRADAS.md) e [`data/nt-editorial-exclusions.json`](data/nt-editorial-exclusions.json).

Playtest registrado em 14/09/2026: `nt2-1joao-confianca-oracao-pecado-conhecimento` (1 João 5.13-21), `approved-playtested`.

### Pautas por bloco

| Bloco | Pautas |
| --- | ---: |
| Mateus | 91 |
| Marcos | 78 |
| Apocalipse | 34 |
| Atos | 26 |
| João | 20 |
| Lucas | 16 |
| Cartas paulinas | 55 |
| Cartas gerais | 27 |
| Paralelos sinóticos (mais de um Evangelho) | 3 |

Capacidade da pauta: `min(12, floor((pistas - 1) / 2))`.

A demonstração **A ovelha perdida** permanece em `case-ovelha.js`. Não entra no sorteio. Nas partidas NT as ovelhas são bônus inseridos no monte na hora do deal.

A resposta canônica é o que a NAA daquele recorte afirma. Tradição externa não é gabarito. Perspectivas distintas sobre o mesmo texto podem coexistir em pautas diferentes; uma não anula a outra.

Documentos de acompanhamento: [`docs/BANCO-NT-MESTRE.md`](docs/BANCO-NT-MESTRE.md), [`docs/COBERTURA-NT-NAA.md`](docs/COBERTURA-NT-NAA.md), [`docs/RELATORIO-PARCIAL-CAPACIDADE-NT.md`](docs/RELATORIO-PARCIAL-CAPACIDADE-NT.md), [`docs/FILAS-ENCERRADAS.md`](docs/FILAS-ENCERRADAS.md).

## Fluxo da sala

1. Abertura com Bíblia e peça dourada.
2. Tela de explicação da partida — mestre e convidado passam por ela.
3. O Mestre configura a sala: **30, 45, 60, 90 ou 120 segundos**, duração curta/padrão/longa e telão opcional.
4. A sala é aberta e o QR Code fica disponível imediatamente.
5. O Mestre informa sua identidade e escolhe sua camada de assistência, pois também participa como jogador.
6. Cada participante entra e escolhe individualmente **Livre, Assistida ou Guiada**.
7. O início só é liberado com 2 a 12 participantes e todos marcados como prontos.
8. A pauta é sorteada apenas no início da partida.

Tempo sugerido: 60 s para 2–5 jogadores, 45 s para 6–8 e 30 s para 9–12. O Mestre escolhe um dos cinco valores.

A assistência é pessoal e não muda fatos, alternativas, custos, tempo ou pontuação. Os códigos internos C, P e H organizam o banco; a mesa mostra rótulos, texto da pista e síntese — não os ids.

Na mesa, o título da pauta fica no bloco da citação/pergunta, não na faixa do logo.

## Regras consolidadas

- Um acerto fecha o campo para toda a mesa e registra sua pontuação.
- Um erro fecha o campo somente para quem arriscou; os demais ainda podem tentar.
- O turno passa automaticamente quando o cronômetro chega a zero.
- A duração normal é `2 + teto(campos / jogadores)`, limitada entre 3 e 5 ciclos.
- Encerrado o tempo normal, começa um fechamento gratuito de 60 segundos para os campos ainda elegíveis.
- No fechamento, mais de um jogador pode acertar o mesmo campo aberto; uma cicatriz anterior continua bloqueando aquele jogador.
- Somente campos fechados e denários restantes entram no resultado.
- A pontuação é revelada em parcelas e termina com ranking e pódio.

Valores-base dos quatro campos: `8 / 5 / 3 / 2`. Multiplicador do momento: `1,3` no primeiro terço, `1,1` no segundo, `1,0` no terceiro e no fechamento. Residual: `denários × 0,35`.

Desempate, nesta ordem: maior total, menos campos queimados, mais denários, fechamento mais cedo do campo focal.

## Economia e ovelhas

| Ação | Custo |
| --- | ---: |
| Comprar | 4 denários |
| Capturar | 2 denários |
| Arriscar | 3 denários |
| Consignar | 0 denário |

A ovelha vale 6 denários, anima e sai do jogo. Não fica na mão, não vai ao balaio, não pode ser capturada e não entra no residual.

| Jogadores | Padrão | Curta | Longa |
| --- | ---: | ---: | ---: |
| 2–5 | 1 | 1 | 2 |
| 6–8 | 2 | 1 | 3 |
| 9–12 | 3 | 2 | 4 |

## Banco NT e sorteio

Fonte editável: `data/nt-bank.json`. Validação: `tools/validate-nt-bank.mjs`. Geração: `tools/generate-nt-bank.mjs`. Só entram pautas aprovadas estrutural, bíblica e editorialmente, sem ambiguidades abertas. A chave do saco junta namespace, versão do catálogo, esquema e número de jogadores.

## Arquitetura

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Cenas de entrada, configuração, assistência, lobby, partida, telão, fechamento e pódio. |
| `abertura.js` | Abertura, explicação da partida e título da pauta junto da citação. |
| `sala.js` | Fluxo Mestre/jogadores, prontidão, QR Code, configuração e transações da sala. |
| `game-core.js` | Regras de tempo, ovelhas, respostas, pontuação, fase final e ranking. |
| `game.js` | Estado da partida, ações, cronômetros, animações, renderização e apuração. |
| `game-sala.js` | Sincronização do motor com a sala compartilhada. |
| `cases-nt.js` | Catálogo NT gerado; não editar à mão. |
| `case-mt23.js` | Publicação vigente de `nt2-mateus-ais-juramentos`. |
| `bank-runtime.js` | Elegibilidade, saco de sorteio e carga do override de Mt 23. |
| `hud-fix.css` | Ajustes de HUD (saldo, cronômetro, destaque de resposta). |
| `case-ovelha.js` | Demonstração isolada da carta da ovelha. |
| `data/nt-bank.json` | Fonte editorial do banco. |
| `tools/validate-nt-bank.mjs` | Validador estrutural e de elegibilidade. |
| `tools/generate-nt-bank.mjs` | Gerador de `cases-nt.js`. |

O Mestre é a autoridade dos relógios e das mudanças de fase. As publicações usam transação no Firestore e `turnoId` crescente.

## Geração do banco

```bash
npm run validate:bank
npm run generate:bank
npm test
```

O importador da planilha antiga falha de propósito. Validação estrutural não declara fidelidade bíblica.

## Desenvolvimento e testes

HTML, CSS e JavaScript, sem etapa de compilação. Sirva a pasta por HTTP.

```bash
npm test
```

A suíte cobre sintaxe, identidade, QR/sala, estrutura, fechamento, cronômetros, ovelhas, ciclos, fase final, pontuação, ranking, catálogo NT e saco. O GitHub Actions valida pushes e pull requests.

## Documentação

- [`docs/CONSOLIDACAO-OPERACIONAL.md`](docs/CONSOLIDACAO-OPERACIONAL.md): contrato Mestre–jogador–telão.
- [`docs/BANCO-NT-MESTRE.md`](docs/BANCO-NT-MESTRE.md): mandato, contrato, fontes e checkpoints.
- [`docs/COBERTURA-NT-NAA.md`](docs/COBERTURA-NT-NAA.md): matriz dos 27 livros.
- [`docs/AUDITORIA.md`](docs/AUDITORIA.md): estado técnico e riscos.
- [`docs/RELATORIO-PARCIAL-CAPACIDADE-NT.md`](docs/RELATORIO-PARCIAL-CAPACIDADE-NT.md): capacidade por número de jogadores.
- [`docs/FILAS-ENCERRADAS.md`](docs/FILAS-ENCERRADAS.md): filas de decisão encerradas.

## About sugerido para o GitHub

**Descrição:** Jogo multiplayer de pistas e inferência do MOSAICO, com 350 pautas do Novo Testamento (NAA).

**Website:** https://mosaico-card.dragongames.dev.br/

**Topics:** `mosaico`, `card-game`, `multiplayer`, `firebase`, `firestore`, `javascript`, `mobile-first`, `serious-game`, `educational-game`, `nova-almeida-atualizada`

Criação: **M&O**.

## Licença e uso

O Mosaico Card é um projeto autoral proprietário. A execução nesta fase limita-se aos testes internos autorizados; a publicação do repositório não autoriza copiar, adaptar, redistribuir, republicar ou explorar o projeto. Consulte [LICENSE.md](LICENSE.md).

**Criação:** Mário César Nascimento e Osana Melo Nascimento.
