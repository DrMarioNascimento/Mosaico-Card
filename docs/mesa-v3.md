# Mesa v3: demonstração, Maratonar e recuperação

As edições compartilham `mesa-core.js` (regras determinísticas), `mesa-runtime.js` (sessão, coordenação e interface) e `mesa.css`. Catálogos, artes e autenticação Google dos mestres continuam nos módulos existentes.

## Experiência

- O mestre escolhe conteúdo e formato. Filmes/Séries/Top 50 não aparecem aos jogadores.
- Sessão Clássica: um jogador por vez. Maratonar: dois jogadores ao mesmo tempo, cada um por si. Com número ímpar, alterna quem joga sozinho a cada rodada.
- No Maratonar, as escolhas se resolvem juntas. Dois acertos na mesma questão pontuam igualmente. Capturas disputadas têm prioridade alternada, sem cobrança de quem ficou sem a pista e com nova escolha por até 15 segundos. Dois cliques no mesmo verso retiram cartas distintas.
- O mestre inicia a demonstração: duas rodadas livres, carta especial, fechamento e placar. Bots identificados completam mesas com menos de quatro pessoas. Quem espera recebe texto de observação; Entendi recolhe apenas a dica local. O botão Voltar à sala permite iniciar uma partida limpa.
- Arriscar exige saldo 3, seleção de alternativa e confirmação. Só o erro desconta 3. Ajuda permanece disponível; na partida real o relógio continua durante a consulta.

## Autoridade e transações

As regras publicadas em 16/10/2026 foram lidas no console e preservadas em `docs/firestore-2026-10-16.rules`. Elas impediam a alteração de `schemaVersion` mesmo pelo mestre e a mudança de fase por jogadores, mas permitiam que qualquer conta autenticada alterasse `snap`, participantes e vínculos de salas ativas. Portanto, publicar a primeira implementação apenas no frontend não seria suficiente.

Salas novas nascem com `schemaVersion: 3`, `autoridade: "mestre"`, `vinculos` e `presencas`. Somente o mestre grava o estado canônico, a configuração e os vínculos. Participantes enviam intenções privadas em `pedidos/{authUid}`. A aba ativa do mestre lê o pedido, verifica identidade, aba, turno, custos e regras com `MC_MESA_CORE`, e confirma estado e resposta na mesma transação. Não se aceita saldo enviado pelo jogador. O pedido leva idempotência; os 200 recibos mais recentes impedem débito duplicado na perda de confirmação. O token de recuperação é retirado do pedido respondido.

Os pedidos têm limite de 4096 caracteres e origem vinculada ao UID autenticado. Só autor e mestre os leem; só o mestre lista a coleção e escreve resultados. Configuração, dono, versão, criação e autoridade não podem ser alterados por jogadores. `config/mestres` só é legível para mestre autorizado, com e-mail verificado. Não houve alteração da lista de pessoas autorizadas.

O mestre é o coordenador confiável da sala. Isso não equivale a um serviço autônomo de jogo nem a um sistema antitrapaça contra inspeção do catálogo carregado no navegador. Salas antigas mantêm seu contrato anterior para não interromper partidas em curso; o formato novo exige uma sala nova. A compatibilidade legada não estende suas permissões às salas v3.

## Reconexão e presença

Firebase Auth restaura a identidade antes de tentar login anônimo. A referência local retoma a sala, as cartas, o saldo e o papel de mestre. O vínculo usa um identificador estável do participante; nome não autoriza recuperação.

Uma aba mantém o controle. Abrir outra pede “Continuar nesta aba” e desativa a anterior. BroadcastChannel trata abas duplicadas que herdaram sessionStorage. A proteção beforeunload avisa sobre saída quando suportada; a recuperação continua necessária, especialmente no celular.

O navegador renova a presença a cada 10 segundos. Cada sinal vale por 30 segundos. A aba do mestre consolida os sinais dos participantes. A falta de sinal do mestre ou de quem está na vez pausa os relógios. No fechamento, a verificação inclui todos os participantes ativos. Jogadores suspensos e adversários automáticos ficam fora da verificação.

Quando a conexão volta, a aba ativa do mestre confirma as presenças e retoma a partida automaticamente. A sala conserva a vez, as cartas, o saldo, as escolhas e o tempo restante. O tempo parado não muda o bônus por terço da partida. Uma pausa acionada pelo mestre exige que ele selecione **Retomar partida**. Se alguém sair de vez, o mestre pode suspender a vez dessa pessoa e manter o lugar reservado.

Em outro aparelho, o mestre gera token aleatório de 128 bits, válido por 5 minutos e um uso. Guarda-se SHA-256; o mestre valida o token recebido em pedido privado e troca apenas o UID vinculado ao lugar original. O vínculo antigo perde as permissões de presença. O mestre recupera sua própria sessão pela conta Google. A recuperação com hash exige HTTPS.

## Entrada e fechamento com conexão limitada

A abertura guarda o primeiro toque enquanto os scripts carregam. Se o banco de casos da edição falhar, a interface informa o problema e oferece nova tentativa. O cadastro de um nome reserva o lugar. A demonstração e a partida exigem a confirmação da presença de todos. Cada aparelho repete apenas a etapa pendente em caso de falha temporária. O painel informa quais participantes ainda estão confirmando o acesso.

Os sinais usam o instante confirmado pelo Firestore em `recebido` para calcular a validade da presença. Na ausência desse campo, salas anteriores ainda usam `ate`. Cada cliente estima a diferença entre seu relógio e o do servidor a partir de sua própria gravação. A alteração de turno ou fase durante uma pausa recalcula o tempo que pertence ao novo turno ou fechamento.

Cada toque no fechamento agrega as escolhas anteriores do jogador ao pedido privado. O cliente mostra as escolhas pendentes durante o envio. O mestre lê em conjunto os pedidos disponíveis, confere o participante, a aba e o identificador e publica o estado da sala com os recibos individuais na mesma transação. Para decidir se uma resposta está no prazo, considera o campo `criado` atribuído pelo servidor. Uma resposta que só alcançar o servidor depois do limite poderá ficar fora da apuração.

Antes de apurar, a transação verifica também os pedidos individuais dos participantes, mesmo que a notificação ainda esteja a caminho. Falhas transitórias do comando do relógio provocam nova tentativa automática com o mesmo identificador. A transição entre demonstração e partida limpa as confirmações de fechamento da fase anterior.

## Verificação

A integração de mesa testa dois toques separados por 950 ms, o segundo a 250 ms do prazo, com o evento de entrega atrasado até a apuração. Também injeta falha transitória na transação do relógio, repete a entrega e confere que os dois jogadores veem o mesmo placar sem pontuação duplicada.

- `npm test`: bancos e regras anteriores; ambos os formatos, edições e 2–12 pessoas; duas rodadas e uma especial; acertos simultâneos, captura disputada, recibos, identidades/abas incorretas, rodízio ímpar, pausa e pontuação.
- Integração DOM com transporte em memória: botões, ocultação de configurações, refresh de jogador/mestre, duas abas, confirmação perdida, ausência longa e token usado uma vez.
- `npm run test:firebase` (Java 21): SDK Firestore e emulador oficial com as regras reais, quatro clientes independentes em Novo Testamento, Filmes e Séries e Lugares, demonstração terminada por jogador, reinício limpo, refresh, recuperação, fechamento e apuração. Inclui permanência ociosa por mais de 30 segundos sem falsa desconexão e rejeição de acesso cruzado, escrita de saldo/configuração/vínculo, resultados falsos, pedidos grandes, timestamps falsos e documentos órfãos. CI executa ambas as suítes.
- QA visual e limites em `design-qa.md`. Capturas em `docs/qa/`.

## Publicação e limites

Publicar primeiro `firestore.rules` e depois o frontend. Não mudar o plano Spark nem as identidades autorizadas. As regras são um protótipo validado para este fluxo conduzido por mestre; revisar novamente antes de uma abertura ampla ao público, principalmente a retirada do contrato legado e limites de uso por sala. Testes no emulador não substituem latência, suspensão de aplicativo e conectividade de celulares físicos.

## Lugares — 14 de novembro de 2026

A edição Lugares utiliza a identidade própria `mc:sessao:v3:lugares`, catálogo com perfil incorporado ao ID da pauta e seleção territorial por união. Até a separação de janeiro de 2027, as salas usavam a infraestrutura já autorizada em `salas-cinema`, discriminadas por `config.edicao`. A entrada pela edição errada é recusada antes do pedido. A lista de mestres e as regras Firestore permanecem as mesmas.

## Salas por edição e encerramento

A partir de 01/01/2027, cada edição usa uma coleção própria. O nome combina `salas-` com o valor de `config.edicao` (`nt`, `cinema` ou `lugares`). As regras exigem a correspondência na criação e impedem mudar a edição. A lista de e-mails verificados em `config/mestres` é única. O código da sala é local à edição. O QR Code inclui o caminho e o código.

- O placar permanece disponível para consulta. Voltar à sala, encerrar uma fase, sair como participante ou perder a conexão mantém a sala.
- Ao confirmar **Encerrar sala** pelo placar, painel ou lobby, a aba do mestre fecha a mesa em uma transação e desativa novas jogadas. A sala encerrada fica imutável. Os jogadores voltam à abertura.
- O navegador do mestre remove `pedidos`, `pulsos` e `respostasFinais` em lotes de até 100 documentos. Apaga a sala por último. A exclusão requer o criador autorizado e uma sala inativa na fase `encerrada`.
- Se a rede cair durante a limpeza, o navegador guarda uma referência local por conta, edição, código e instante de criação. Tenta novamente ao reconectar ou reabrir a edição. Essa rotina depende do navegador e da disponibilidade do armazenamento local. Na limpeza por inatividade, a marca de encerramento também permite ao mestre terminar a remoção em outro aparelho.
- `npm test` verifica código, QR, cancelamento e isolamento de salas. `npm run test:firebase` executa a integração com contas simuladas das três edições no emulador local do Firestore. A versão do CLI está fixada para compatibilidade com Java 21.

### Limpeza por inatividade no plano Spark

Ao abrir qualquer uma das três edições com uma conta de mestre autorizada, o jogo verifica as salas desse mestre nas três coleções antes de restaurar a sessão. Convidados e telões não iniciam a limpeza. A página de escolha de edição não faz login.

A consulta filtra pelo UID do mestre, paginada em grupos de até 25 salas. Cada gravação normal do mestre registra a atividade no horário do servidor. A conferência leva em conta a criação da sala, a última atividade, as presenças e os pulsos dos jogadores vinculados. Uma aba que continua enviando sinais de presença conserva a sala. Recarregar a página antes do limite permite retomar o jogo.

Uma sala só expira quando o último sinal tem **mais de 60 minutos**. Com 60 minutos exatos, ela permanece. A transação verifica o dono, a edição, a identidade da sala e os pulsos atuais. O Firestore confere o prazo com o relógio do servidor. A limpeza segue a mesma ordem do encerramento manual. O processo usa as cotas normais do Firestore, sem agendador, funções de servidor ou política de TTL. Enquanto o mestre não acessar uma edição, as salas permanecem no banco.

## Correções depois da partida simulada — 01/01/2027

Partidas completas nas três edições, com quatro aparelhos de celular simulados, mostraram problemas de uso. Corrigidos:

- **Formulário de criar sala**: era mais alto que a tela do celular e não rolava; o começo (formato da partida, perfil de Lugares, modo do Novo Testamento) ficava acima da tela. Agora cabe na tela e rola por dentro (`sala.css`).
- **Oferecer / Consignar / Em cartaz**: cada botão mostra o texto da pista, não só a categoria (`game.js` das três edições).
- **Pista levada**: quem teve uma pista capturada da mão ou levada da oferta recebe o aviso com o nome de quem levou (`mesa-core.js` grava `{j:id}`; `mesa-runtime.js` troca pelo nome).
- **"Outros jogadores · Vez"**: passou a mostrar de quem é a vez (`mesa-runtime.js`).
- **Folha de estilo do Novo Testamento**: `styles.css` importava a base do jsDelivr; agora importa a cópia local `styles-base.css` (mesmo arquivo do commit 07b1a0c). `tests/estrutura.mjs` passou a exigir que nenhuma folha dependa de endereço externo.
- Menores: "partida padrão" com acento no painel do mestre; pontos do placar sempre com duas casas; o botão Ajuda sobe quando o botão Mestre está na tela.

Não alterado (decisão de regra): com tema muito conhecido os campos fecham no primeiro ciclo e quem joga primeiro leva os campos de maior valor.

## Padrão de volume nas caixas — 01/01/2027

Revisão visual das três edições (abertura, formulário de criar sala, entrada, lobby, mesa, fechamento e apuração). Estavam planas e passaram ao padrão de volume (borda inferior grossa, brilho no topo, sombra, afunda ao toque, contorno dourado quando marcada), tudo em `mesa.css`: Sessão Clássica / Maratonar e modo do Novo Testamento; Filmes / Séries / Top 50; Usar telão; seletor de formato do lobby (era uma caixa creme); alternativas de Arriscar e do fechamento; fichas de Oferecer e Capturar; campos em acordeão de Lugares; lista dos outros jogadores; botão flutuante Mestre. Lista de participantes ganhou relevo; avisos só de leitura ficaram como caixa rebaixada.

## Diagnóstico da sala • três edições

O painel **Diagnóstico da sala** é aberto pelo mestre em Sala, no placar ou no menu da edição. Também é possível abrir [o painel no navegador que criou a sala](../diagnostico.html). Um seletor separa por edição e horário de criação. O horário exibido segue Brasília. O painel pode copiar ou compartilhar o texto após ação do mestre.

A coleta é automática enquanto o mestre usa o jogo. Reaproveita os eventos da sala, os pulsos e as confirmações de transações do Firestore. O cálculo local não faz teste de banda nem leituras extras. Durante a coleta de 02/01/2027, há gravações agregadas conforme descrito abaixo. Não exige que alguém informe o horário antes de jogar.

- **Confirmações** contam os pedidos de jogada aceitos no lote confirmado pelo mestre, inclusive escolhas finais, e as jogadas gravadas diretamente pelo mestre. O processamento dos pedidos usa o horário de recebimento do Firestore e o relógio ajustado do mestre. Para as jogadas diretas, mede-se a duração da gravação no mestre. Um pedido com várias escolhas conta uma vez. Lentas são as confirmações acima de três segundos. A contagem exclui a demonstração, controles da sala, envios recusados e amostras com tempo negativo.
- **Interrupções** indicam intervalos de 30 segundos ou mais sem sinal de presença observados pelo mestre. Uma aba suspensa também pode produzir esse efeito. Interrupções curtas e períodos sem observação podem passar despercebidos. **Retornos** contam a volta do sinal. Uma ausência fora da vez pode não pausar a partida.
- **Pausas e retomadas** separam interrupções de conexão das pausas manuais. A duração soma as pausas de conexão concluídas observadas na sala. **Placar** indica se houve apuração de uma partida.
- **Limites** incluem eventos anteriores à criação, como login, e o período até o convite chegar ao jogador. As métricas não indicam a banda contratada, a espera de cada celular ou a origem exata de um problema de rede.

O resumo agregado usa uma chave aleatória no armazenamento local do navegador do mestre, com expiração em 48 horas a partir da criação. Contém edição, horários, contadores, durações e indicadores de encerramento e de placar. O diagnóstico não persiste identidades, código, nomes, e-mails ou respostas. A limpeza da sala continua independente. A página remove resumos vencidos ao abrir, ao consultar e por temporizador enquanto estiver aberta. Se o armazenamento ficar indisponível, usa memória temporária e alerta o mestre para copiar o texto antes de sair. Qualquer pessoa com acesso ao mesmo perfil do navegador pode ver os resumos locais. A opção de apagar no painel se aplica à cópia local.

Execute `npm test` para validar a integração com as edições, a separação de convidados, o encerramento e a expiração. Execute `npm run test:firebase` com Java 21 para testar o SDK contra o emulador do Firestore.


### Monitoramento técnico de 02/01/2027

O navegador do mestre grava um resumo cumulativo por sala na coleção `diagnosticos_20270102` do Firestore padrão. A abertura é definida pelo horário de criação da sala no servidor, das 00h de 02/01 às 00h de 03/01, horário de Brasília, excluído o limite final. As atualizações das salas desse intervalo são admitidas até as 06h de 03/01, quando a permissão de escrita expira automaticamente. Não há mudança na autorização para jogar ou nas permissões das coleções de sala.

O jogo registra a abertura, a fase, o pico de presença, as estatísticas de confirmações, as pausas, as interrupções, as retomadas, a chegada ao placar e o encerramento. A data de recebimento de cada substituição é do servidor. O documento acumula os contadores de uma sala, inclusive se ela for usada para várias partidas. Uma nova sessão em outro navegador pode produzir outro resumo. A cópia da sala fechada pode estar incompleta se a aba for encerrada antes da última sincronização.

A chave do documento vincula um identificador aleatório por sala à conta que grava. A regra confere a conta de mestre autorizada e a chave, restringe campos e tipos, impede regressões dos contadores e recusa leituras e exclusões por clientes do jogo. Somente o acesso administrativo do projeto permite consultar o relatório remoto. Os documentos ficam separados da limpeza da sala e do prazo de 48 horas das cópias locais. O limite de gravação não apaga os dados administrativos. Não há mudança de plano ou serviço de expiração contratado.

Teste o período de gravação em um emulador local isolado com `tests/diagnostico-firestore.mjs`. O teste exige FIRESTORE_EMULATOR_HOST em 127.0.0.1 e utiliza somente o projeto de demonstração. Valida a regra publicada e desloca a origem do período no emulador para verificar janelas abertas e fechadas. Não rode esse teste em paralelo com outros testes no mesmo emulador.
