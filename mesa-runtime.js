(function () {
  "use strict";
  const C = window.MC_MESA_CORE;
  const S = window.MC_SALA;
  const $ = q => document.querySelector(q);
  const E = () => window.MC_GAME_ENGINE;
  const cinema = location.pathname.includes("filmes-e-series");
  const edicao = window.MC_EDITION || {id:cinema?'cinema':'nt',moeda:cinema?'ingressos':'denários',demo:cinema?'pipoca':'ovelha',oferta:cinema?'Em cartaz':'Consignar',ofertaVerbo:cinema?'pôr em cartaz':'consignar',ofertaLocal:cinema?'em cartaz':'no balaio'};
  const moeda = edicao.moeda;
  const chave = 'mc:sessao:v3:'+edicao.id;
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
  };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let aba = uuid(), ocupado = false, ligado = false, restaurando = false, revisao = "", heartbeat = 0, local = null;
  let aguardaConfirmacaoAba = false;
  let proximoBot = 0, acaoPendente = null, risco = null, ultimaAnimacao = "", aviso = "", canal;
  let pedidosUnsub = null, pulsosUnsub = null, filaPedidos = Promise.resolve(), pulsos = {};
  const processandoPedidos = new Set();
  const fila = new Map();
  let desvio = 0, amostra = null;
  const agoraSala = () => Date.now() + desvio;
  function presente(d, id) { return C.presente(d?.presencas?.[id], agoraSala()); }
  function marcarHora(visto) { amostra = { visto, inicio: Date.now() }; }
  function calibrar(p) {
    if (!amostra || !p || p.aba !== aba || p.visto !== amostra.visto || p.recebido == null) return;
    const fim = Date.now(), inicio = amostra.inicio;
    amostra = null;
    const servidor = milissegundos(p.recebido);
    if (!Number.isFinite(servidor) || fim < inicio || fim - inicio > 5000) return;
    // Só corrige diferenças maiores que a demora da rede, sem ajustar o relógio do aparelho.
    const estimativa = Math.round(servidor - (inicio + fim) / 2);
    if (Math.abs(estimativa - desvio) > Math.max(1000, fim - inicio)) desvio = estimativa;
  }
  function confirmarMestre(tx, ref, d) {
    const p = d.presencas[d.mestre];
    marcarHora(p.visto);
    const presencas = { ...d.presencas, [d.mestre]: { ...p, recebido: firebase.firestore.FieldValue.serverTimestamp() } };
    registrarAtividade(tx, ref, { ...d, presencas });
  }
  try { aba = sessionStorage.getItem(chave + ":aba") || aba; sessionStorage.setItem(chave + ":aba", aba); } catch (_) { /* memória da aba */ }
  // Uma aba duplicada pode herdar sessionStorage. A aba já aberta faz a nova gerar outro identificador.
  const instancia = uuid();
  if (window.BroadcastChannel) {
    canal = new BroadcastChannel(chave);
    canal.onmessage = event => {
      const m = event.data;
      if (m.aba !== aba || m.instancia === instancia) return;
      if (m.tipo === "ola") canal.postMessage({ tipo: "ocupada", aba, instancia, para: m.instancia });
      else if (m.tipo === "ocupada" && m.para === instancia) { aba = uuid(); try { sessionStorage.setItem(chave + ":aba", aba); } catch (_) {} ligado = false; conectar().catch(falha); }
    };
    canal.postMessage({ tipo: "ola", aba, instancia });
  }
  function guardar() {
    if (!S.codigo || S.telao || !S.online) return;
    try { localStorage.setItem(chave, JSON.stringify({ codigo: S.codigo, playerId: S.playerId || S.uid })); }
    catch (_) { aviso = "O navegador não permitiu salvar o acesso. Mantenha esta aba aberta e anote o código da sala."; }
  }
  function banner(texto, botao, handler) {
    aviso = texto || "";
    const el = $("#conexao-mesa"); if (!el) return;
    el.hidden = !texto;
    el.replaceChildren();
    if (!texto) return;
    const span = document.createElement("span"); span.textContent = texto; el.append(span);
    if (botao) { const b = document.createElement("button"); b.type = "button"; b.textContent = botao; b.onclick = handler; el.append(b); }
  }
  function falha(e) {
    const msg = e && e.message || "Não foi possível conectar.";
    banner(msg, "Tentar novamente", () => acaoPendente ? enviar(acaoPendente) : conectar().catch(falha));
  }
  function esquecer() {
    ocupado = false; tentarEm = demora = 0;
    if (pedidosUnsub) { pedidosUnsub(); pedidosUnsub = null; }
    if (pulsosUnsub) { pulsosUnsub(); pulsosUnsub = null; } pulsos = {};
    aguardaConfirmacaoAba = false; fila.clear(); amostra = null;
    ligado = false; local = null; revisao = ""; acaoPendente = null;
    S.demonstracao = false; if (S.codigoConvite === "DEMO") S.codigoConvite = null;
    try { localStorage.removeItem(chave); sessionStorage.removeItem(chave + ":pendente"); } catch (_) {}
    if (E()) E().stopTimer();
    banner("");
  }
  // Reaproveita as gravações normais da sala sem um temporizador ou escrita extra.
  function registrarAtividade(tx, ref, d) {
    tx.set(ref, { ...d, ultimaAtividade: firebase.firestore.FieldValue.serverTimestamp() });
  }
  async function conectar(forcar) {
    if (!S.codigo || !window.MC_FB.ready || S.telao) return;
    const ref = S.ref(S.codigo);
    const data = await window.MC_FB.db.runTransaction(async tx => {
      const doc = await tx.get(ref); if (!doc.exists) throw new Error("Sala não encontrada.");
      const d = doc.data(); if(S.validarEdicao) S.validarEdicao(d); if (d.ativa === false) throw new Error("Esta sala foi encerrada.");
      const j = C.participante(d, window.MC_FB.uid);
      if (!j) throw new Error("Seu acesso não foi encontrado. Peça ao mestre um código de recuperação.");
      const agora = agoraSala(), p = (d.presencas || {})[j.id];
      S.playerId = j.id; S.nome = j.nome;
      if (C.presente(p, agora) && p.aba !== aba && !forcar) return { bloqueada: true, documento: d };
      // Retomar depois de uma ausência longa preserva o tempo que restava; não redistribui cartas.
      if (d.mestre === window.MC_FB.uid) {
        juntarPulsos(d);
        verificarAusencias(d, agora);
      }
      d.presencas = d.presencas || {};
      d.presencas[j.id] = { aba, ate: agora + C.GRACA, visto: agora };
      // Jogadores renovam somente presenças; o mestre também pode atualizar o snapshot ao verificar ausências.
      if (d.mestre === window.MC_FB.uid) {
        retomarSeConectados(d, agora);
        confirmarMestre(tx, ref, d);
      } else {
        marcarHora(agora);
        tx.update(ref, new firebase.firestore.FieldPath("presencas", j.id),
          { ...d.presencas[j.id], recebido: firebase.firestore.FieldValue.serverTimestamp() });
      }
      return d;
    });
    aguardaConfirmacaoAba = false;
    if (data.bloqueada) {
      ligado = false; S.aplicarDoc(data.documento);
      banner("Sua partida está aberta em outra aba.", "Continuar nesta aba", () => conectar(true).catch(falha));
      return;
    }
    ligado = true; S.online = true; S.uid = window.MC_FB.uid; S.identidadePendente = false;
    S.aplicarDoc(data); S.ouvir(S.codigo); guardar();
    if (data.autoridade === "mestre" && data.mestre === S.uid) ouvirPedidos();
    banner("");
    if (window.MC_FB.persistenceWarning) banner("Este navegador não conseguiu guardar o acesso. Evite fechar a aba; o mestre pode recuperar seu lugar.");
    try {
      const p = JSON.parse(sessionStorage.getItem(chave + ":pendente") || "null");
      if (!ocupado && p && data.snap && p.partidaId === data.snap.partidaId && data.fase !== "judge") { acaoPendente = p; await enviar(p); }
      else if (!ocupado) sessionStorage.removeItem(chave + ":pendente");
    } catch (_) { /* a mensagem permanece para a próxima tentativa */ }
  }
  async function restaurar() {
    if (restaurando || S.codigo || !window.MC_FB.ready || S.telao) return;
    const q = new URLSearchParams(location.search);
    if (q.get("telao")) return;
    let salvo;
    try { salvo = JSON.parse(localStorage.getItem(chave) || "null"); } catch (_) {}
    if (!salvo || (q.get("sala") && q.get("sala").toUpperCase() !== salvo.codigo)) return;
    restaurando = true; S.codigo = salvo.codigo; S.uid = window.MC_FB.uid;
    banner("Reconectando à sua sala…");
    try { await conectar(); }
    catch (e) {
      S.codigo = null;
      if (/encerrada|não encontrada/.test(e.message)) { esquecer(); banner("Sua sala anterior foi encerrada. Você pode entrar em outra mesa."); }
      else { banner(e.message, "Recuperar meu lugar", abrirRecuperacao); }
    } finally { restaurando = false; }
  }
  // A mesma lista define a pausa e a retomada. Pessoas fora da vez não
  // bloqueiam a mesa. No fechamento, todos os participantes ativos respondem.
  function ausenteNaVez(d, agora) {
    const s = d.snap;
    const ativos = s.fase === "deal" ? C.grupo(s, d.ordem) : d.jogadores.map(j => j.id);
    return [d.mestre, ...ativos].find(id => !id.startsWith("treino-bot-") &&
      !s.suspensos[id] && !C.presente(d.presencas?.[id], agora));
  }
  function verificarAusencias(d, agora) {
    const s = d.snap;
    if (!s || s.protocolo !== 3 || s.pausado || !["deal", "fechamento"].includes(s.fase)) return;
    const ausente = ausenteNaVez(d, agora);
    if (!ausente) return;
    const p = d.presencas?.[ausente];
    // Uma ausência que começou antes desta vez não pode devolver tempo de uma vez anterior.
    const inicio = s.fase === "deal" ? s.inicioGrupo : s.fechamentoTerminaEm - (C.treinoLivre(s) ? 25000 : 60000);
    const quando = p ? Math.min(agora, Math.max(inicio || 0, C.instantePresenca(p) + 10000)) : agora;
    C.pausar(s, quando, "Pausa de conexão. A partida volta sozinha quando a conexão for restabelecida.", true);
  }
  function emPausaDeRede(d) {
    return d?.ativa && d.autoridade === "mestre" && d.snap?.protocolo === 3 &&
      ["deal", "fechamento"].includes(d.fase) && d.snap.fase === d.fase && C.pausaDeConexao(d.snap);
  }
  function retomarSeConectados(d, agora) {
    // Somente na transação que confirmou a aba do mestre e renovou a presença.
    if (emPausaDeRede(d) && !ausenteNaVez(d, agora) && C.retomar(d.snap, agora)) {
      d.snap.revisao++;
    }
  }
  let retomando = false;
  const avisoPulso = "Reconectando… Suas cartas e seu saldo continuam na sala.";
  async function aoReconectar(d) {
    if (retomando || !ligado || !S.online || S.telao || !navigator.onLine || !emPausaDeRede(d) ||
        d.mestre !== S.uid || d.presencas?.[S.uid]?.aba !== aba) return;
    // A prévia não altera o documento recebido. O pulso relê a sala dentro
    // da transação, inclusive se outro sinal ou comando chegar ao mesmo tempo.
    const previa = { ...d, presencas: { ...d.presencas } };
    juntarPulsos(previa);
    if (ausenteNaVez(previa, agoraSala())) return;
    retomando = true;
    try { await pulso(); } finally { retomando = false; }
  }
  async function pulso() {
    if (!S.online || !S.codigo || S.telao || !ligado || (ocupado && acaoPendente?.tipo !== "final") || !navigator.onLine) return;
    try {
      const ref = S.ref(S.codigo);
      if (S.ultimoDoc.autoridade === "mestre" && !S.souMestre()) {
        const p = (S.ultimoDoc.presencas || {})[meuId()];
        if (!p || p.aba !== aba) { ligado = false; return; }
        const visto = agoraSala();
        marcarHora(visto);
        await ref.collection("pulsos").doc(S.uid).set({ aba, visto, ate: visto + C.GRACA, recebido: firebase.firestore.FieldValue.serverTimestamp() });
        if (aviso === avisoPulso) banner("");
        return;
      }
      const ativo = await window.MC_FB.db.runTransaction(async tx => {
        const doc = await tx.get(ref); if (!doc.exists) return false;
        const d = doc.data(), j = C.participante(d, S.uid), agora = agoraSala();
        if (!j || d.ativa === false || ((d.presencas || {})[j.id] || {}).aba !== aba) return false;
        if (d.mestre === S.uid) { juntarPulsos(d); verificarAusencias(d, agora); }
        d.presencas[j.id] = { aba, ate: agora + C.GRACA, visto: agora };
        if (d.mestre === S.uid) retomarSeConectados(d, agora);
        confirmarMestre(tx, ref, d); return true;
      });
      if (!ativo) { ligado = false; banner("Seu lugar está em outra aba ou precisa ser reconectado.", "Continuar nesta aba", () => conectar(true).catch(falha)); }
      else if (aviso === avisoPulso) banner("");
    } catch (_) { banner(avisoPulso); }
  }
  // O mestre observa apenas a própria aba. Nenhuma chamada adicional ao banco.
  const instanteSala = d => Math.floor(milissegundos(d?.criado));
  const jogadaMedida = tipo => ["comprar", "capturar", "arriscar", "consignar", "final", "passar"].includes(tipo);
  function observarSala(d) {
    if (S.online && !S.telao) guardar();
    const j = C.participante(d, S.uid);
    if (j) S.playerId = j.id;
    else if (ligado) { ligado = false; banner("Seu acesso foi recuperado em outro aparelho."); }
    // Uma atualização atrasada pode chegar antes da confirmação da nossa própria
    // presença. Não tome a vez de outra aba nem exija um clique se esta já voltou.
    const p = j && d.presencas?.[j.id];
    calibrar(p);
    if (!S.telao && S.online && d.mestre === S.uid && d.autoridade === "mestre" &&
        S.codigo === d.codigo && (p?.aba === aba || !p && d.fase === "lobby")) {
      window.MCDiag?.observar(d, edicao.id, instanteSala(d), pulsos, C, agoraSala());
    }
    if (ligado && j && p?.aba !== aba) {
      aguardaConfirmacaoAba = true;
      ligado = false; banner("A partida foi aberta em outra aba.", "Continuar nesta aba", () => conectar(true).catch(falha));
    } else if (aguardaConfirmacaoAba && d.ativa && d.codigo === S.codigo && S.online && !S.telao &&
               p?.aba === aba && C.presente(p, agoraSala())) {
      aguardaConfirmacaoAba = false;
      ligado = true;
      banner("");
    }
    aoReconectar(d);
  }
  function dadosSala() { return local || S.ultimoDoc; }
  function juntarPulsos(d) {
    for (const j of d.jogadores) {
      const novo = pulsos[C.dono(j)], atual = (d.presencas || {})[j.id];
      if (novo && atual && !atual.saiu && novo.aba === atual.aba && C.instantePresenca(novo) > C.instantePresenca(atual) && C.presente(novo, agoraSala())) d.presencas[j.id] = novo;
    }
  }
  // Os jogadores enviam intenções. Só a aba ativa do mestre publica o estado canônico.
  // As regras Firestore impedem que outro cliente escreva snap, fase, configuração ou vínculos.
  async function pedir(codigo, tipo, payload, id, repetir = false) {
    const uid = window.MC_FB.uid, ref = S.ref(codigo).collection("pedidos").doc(uid);
    id = id || uuid();
    // Uma escolha nova vai direto ao documento da pessoa, com horário do servidor.
    // No reenvio, preserve o instante de recebimento original e o recibo já gravado.
    const anterior = repetir ? await ref.get() : null;
    if (!(anterior?.exists && anterior.data().id === id)) {
      await ref.set({ uid, id, tipo, aba, payload: JSON.stringify(payload), criado: firebase.firestore.FieldValue.serverTimestamp() });
    }
    if (payload.tipo === "final" && acaoPendente?.id !== id) return;
    await new Promise((resolve, reject) => {
      let unsub = () => {}, terminado = false;
      const encerrar = (erro) => { if (terminado) return; terminado = true; clearTimeout(limite); unsub(); erro ? reject(erro) : resolve(); };
      const limite = setTimeout(() => { const e = new Error("Aguardando o mestre reconectar. Sua escolha está guardada; tente novamente."); e.code = "unavailable"; encerrar(e); }, tipo === "entrar" || payload.tipo === "final" ? 90000 : 30000);
      unsub = ref.onSnapshot(doc => {
        const p = doc.exists && doc.data();
        if (payload.tipo === "final" && acaoPendente?.id !== id) return encerrar();
        if (!p || p.id !== id || !p.resultado) return;
        encerrar(p.resultado.ok ? null : new Error(p.resultado.erro || "A ação não foi aceita."));
      }, encerrar);
      if (terminado) unsub();
    });
    if (payload.tipo === "final" && acaoPendente?.id !== id) return;
    const sala = await S.ref(codigo).get();
    if (!sala.exists) throw new Error("Sala não encontrada.");
    return sala.data();
  }
  function ouvirPedidos() {
    if (pedidosUnsub) pedidosUnsub();
    if (pulsosUnsub) pulsosUnsub();
    const codigo = S.codigo, ref = S.ref(codigo);
    pulsosUnsub = ref.collection("pulsos").onSnapshot(query => {
      if (S.codigo !== codigo) return;
      pulsos = {}; query.forEach(doc => { pulsos[doc.id] = doc.data(); });
      aoReconectar(S.ultimoDoc);
    }, falha);
    pedidosUnsub = ref.collection("pedidos").onSnapshot(query => {
      if (S.codigo !== codigo || !ligado) return;
      query.forEach(doc => {
        const p = doc.data();
        if (!p.resultado && !processandoPedidos.has(doc.id + ":" + p.id)) fila.set(doc.id, p.id);
      });
      agendarLote(codigo, ref);
    }, falha);
  }
  const temporario = e => !navigator.onLine ||
    ["unavailable", "deadline-exceeded", "aborted", "resource-exhausted"].includes(e?.code) || /Sem conexão|stored version|base version|ABORTED/i.test(e?.message);
  function agendarLote(codigo, ref) {
    if (!fila.size || S.codigo !== codigo || !ligado) return;
    filaPedidos = filaPedidos.then(async () => {
      if (!fila.size || codigo !== S.codigo || !ligado) return;
      const lote = [...fila].slice(0, 12);
      for (const [uid, id] of lote) { fila.delete(uid); processandoPedidos.add(uid + ":" + id); }
      try {
        const amostras = [];
        const inicio = await window.MC_FB.db.runTransaction(async tx => {
          amostras.length = 0; // O Firestore pode reexecutar a transação.
          const sala = await tx.get(ref);
          if (!sala.exists || codigo !== S.codigo) return;
          const d = sala.data();
          if (!d.ativa || !ligado || d.mestre !== S.uid || d.presencas?.[d.mestre]?.aba !== aba) return;
          const pronto = await aplicarPedidos(tx, ref, d, lote, false, amostras);
          if (pronto !== null) registrarAtividade(tx, ref, pronto);
          return instanteSala(d);
        });
        if (amostras.length) window.MCDiag?.confirmar(edicao.id, inicio, amostras.map(t => agoraSala() - t));
      } catch (e) {
        if (!temporario(e)) { if (S.codigo === codigo && S.ultimoDoc?.ativa) falha(e); }
        else setTimeout(() => {
          if (codigo !== S.codigo || !ligado) return;
          for (const [uid, id] of lote) if (!fila.has(uid)) fila.set(uid, id);
          agendarLote(codigo, ref);
        }, 1200);
      } finally {
        for (const [uid, id] of lote) processandoPedidos.delete(uid + ":" + id);
        if (fila.size) agendarLote(codigo, ref);
      }
    }).catch(falha);
  }
  // Um lote lê todos os pedidos antes de gravar. A sala é publicada uma vez,
  // e cada resposta individual recebe seu próprio recibo na mesma transação.
  async function aplicarPedidos(tx, ref, d, lote, soFinais, amostras) {
    const docs = await Promise.all(lote.map(([uid]) => tx.get(ref.collection("pedidos").doc(uid))));
    let mudou = false;
    for (const [i, pedidoDoc] of docs.entries()) {
      if (!pedidoDoc.exists) continue;
      const [uid, esperado] = lote[i], p = pedidoDoc.data(), id = p.id;
      if (p.resultado || (!soFinais && esperado !== id)) continue;
      const pedidoRef = ref.collection("pedidos").doc(uid), agora = agoraSala();
      if (soFinais) {
        if (p.tipo !== "acao") continue;
        try { if (JSON.parse(p.payload).tipo !== "final") continue; } catch (_) { continue; }
      }
      let erro = "";
      try {
        if (!d.ativa || p.uid !== uid) throw new Error("Sala ou identidade indisponível.");
        const payload = JSON.parse(p.payload);
        const j = C.participante(d, uid);
        if (p.tipo === "entrar") {
          if (!j) {
            if (d.fase !== "lobby") throw new Error("Partida em andamento. Peça ao mestre um código de recuperação se você já participava.");
            if (d.jogadores.length >= 12) throw new Error("Esta sala já tem 12 participantes.");
            if (typeof payload.nome !== "string" || !payload.nome.trim() || payload.nome.length > 40) throw new Error("Use um nome de até 40 caracteres.");
            d.jogadores.push({ id: uid, nome: payload.nome.trim(), forma: ["n", "m", "f"].includes(payload.forma) ? payload.forma : "n", pronto: true });
            d.ordem.push(uid); d.vinculos[uid] = uid;
          }
        } else if (p.tipo === "acao") {
          if (payload.id !== id) throw new Error("Identificador de ação inválido.");
          juntarPulsos(d);
          verificarAusencias(d, agora);
          const recebido = milissegundos(p.criado);
          const medir = !d.snap?.treino && !d.snap?.recibos?.[id] && jogadaMedida(payload.tipo);
          d = C.executar(d, payload, { uid, aba: p.aba, agora, recebido }, window.MC_RULES);
          if (medir) amostras.push(recebido);
        } else if (p.tipo === "recuperar") {
          if (j) throw new Error("Esta conta já ocupa um lugar. Retome sua sessão existente.");
          if (typeof payload.token !== "string" || !/^[a-f0-9]{32}$/.test(payload.token)) throw new Error("Código inválido.");
          const resumo = await hash(payload.token);
          const entrada = Object.entries(d.recuperacoes || {}).find(([, r]) => r.hash === resumo && r.ate > agora);
          if (!entrada) throw new Error("Código inválido, usado ou expirado. Peça um novo ao mestre.");
          const lugar = entrada[0], antigo = d.jogadores.find(x => x.id === lugar);
          if (!antigo || lugar === d.mestre) throw new Error("O mestre deve entrar com sua conta Google.");
          delete d.vinculos[C.dono(antigo)]; d.vinculos[uid] = lugar;
          antigo.authUid = uid; delete d.recuperacoes[lugar];
          d.presencas[lugar] = { aba: p.aba, visto: agora, ate: agora + C.GRACA };
        } else if (p.tipo === "sair") {
          if (!j || j.id === d.mestre || (d.presencas[j.id] || {}).aba !== p.aba) throw new Error("Use a aba ativa do participante.");
          if (d.fase === "lobby") {
            d.jogadores = d.jogadores.filter(x => x.id !== j.id); d.ordem = d.ordem.filter(x => x !== j.id); delete d.vinculos[uid]; delete d.presencas[j.id];
          }
          if (d.presencas[j.id]) d.presencas[j.id].saiu = true;
          verificarAusencias(d, agora);
        } else throw new Error("Pedido desconhecido.");
        mudou = true;
      } catch (e) { erro = e.message || "Pedido inválido."; }
      tx.set(pedidoRef, { ...p, payload: "{}", resultado: { ok: !erro, erro: erro.slice(0, 300) } });
    }
    return mudou ? d : null;
  }
  async function entrar(codigo, nome, forma) {
    const doc=await S.ref(codigo).get();if(!doc.exists)throw new Error('Sala não encontrada.');
    if(S.validarEdicao)S.validarEdicao(doc.data());
    return pedir(codigo, 'entrar', { nome, forma });
  }
  function aguardaMestre() { const d = dadosSala(); return !!(!local && S.online && d && d.autoridade === "mestre" && !C.presente((d.presencas || {})[d.mestre], agoraSala())); }
  function souMestre() { return !!local || S.souMestre(); }
  function meuId() { return local ? "voce" : S.playerId || S.uid; }
  function suaVez() {
    const s = E().state, d = dadosSala(), id = meuId();
    return !!(d && (local || ligado && navigator.onLine && C.presente((d.presencas || {})[d.mestre], agoraSala())) && !ocupado && s.fase === "deal" && !s.pausado && !s.suspensos[id] && !s.escolhas[id] && C.grupo(s, d.ordem).includes(id));
  }
  let tentarEm = 0, demora = 0;
  function limparPendente() {
    acaoPendente = null; tentarEm = demora = 0;
    try { sessionStorage.removeItem(chave + ":pendente"); } catch (_) {}
  }
  async function enviar(cmd) {
    const anterior = acaoPendente;
    const repetir = anterior?.id === cmd.id;
    // Um novo toque carrega todas as escolhas ainda não confirmadas. O documento
    // por jogador é sobrescrito na ordem dos toques, sem aguardar a fila do mestre.
    if (ocupado && !(cmd.tipo === "final" && anterior?.tipo === "final" && !repetir)) return;
    if (!repetir) tentarEm = demora = 0;
    ocupado = true; acaoPendente = cmd;
    if (!local) try { sessionStorage.setItem(chave + ":pendente", JSON.stringify(cmd)); } catch (_) {}
    pintar();
    try {
      let data;
      if (local) {
        local.presencas.voce.ate = agoraSala() + C.GRACA;
        data = C.executar(local, cmd, { uid: "voce", aba, agora: agoraSala() }, window.MC_RULES); local = data;
      } else if (S.ultimoDoc && S.ultimoDoc.autoridade === "mestre" && (!S.souMestre() || cmd.tipo === "final")) {
        if (!ligado || !navigator.onLine) throw new Error("Sem conexão. Sua escolha será reenviada ao reconectar.");
        data = await pedir(S.codigo, "acao", cmd, cmd.id, repetir);
      } else {
        if (!ligado || !navigator.onLine) throw new Error("Sem conexão. Sua escolha será reenviada ao reconectar.");
        const ref = S.ref(S.codigo);
        const inicioEnvio = Date.now(), amostras = [];
        let medirDireta = false;
        data = await window.MC_FB.db.runTransaction(async tx => {
          amostras.length = 0; medirDireta = false;
          const doc = await tx.get(ref); if (!doc.exists) throw new Error("Sala não encontrada.");
          let atual = doc.data();
          const agora = agoraSala();
          // Depois de uma queda, o relógio não pode encerrar a vez antes de verificar a presença.
          if (cmd.tipo === "relogio" && atual.ativa && atual.mestre === S.uid &&
              atual.presencas?.[S.uid]?.aba === aba && atual.snap?.partidaId === cmd.partidaId &&
              atual.snap.turnoId === cmd.turnoId && !atual.snap.pausado) {
            juntarPulsos(atual);
            verificarAusencias(atual, agora);
            if (atual.snap.pausado) {
              atual.presencas[S.uid] = { aba, visto: agora, ate: agora + C.GRACA };
              retomarSeConectados(atual, agora);
              registrarAtividade(tx, ref, atual);
              return atual;
            }
          }
          // A apuração precisa observar até os envios cujo evento ainda não chegou à aba do mestre.
          if (["relogio", "encerrar"].includes(cmd.tipo) && atual.fase === "fechamento" &&
              atual.ativa && atual.mestre === S.uid && atual.presencas?.[S.uid]?.aba === aba &&
              atual.snap?.partidaId === cmd.partidaId && !atual.snap.pausado) {
            juntarPulsos(atual);
            const lote = atual.jogadores.map(j => [C.dono(j)]);
            atual = await aplicarPedidos(tx, ref, atual, lote, true, amostras) || atual;
          }
          medirDireta = !atual.snap?.treino && !atual.snap?.recibos?.[cmd.id] && jogadaMedida(cmd.tipo);
          const next = C.executar(atual, cmd, { uid: S.uid, aba, agora }, window.MC_RULES);
          registrarAtividade(tx, ref, next); return next;
        });
        const tempos = amostras.map(t => agoraSala() - t);
        if (medirDireta) tempos.push(Date.now() - inicioEnvio);
        if (tempos.length) window.MCDiag?.confirmar(edicao.id, instanteSala(data), tempos);
      }
      if (acaoPendente?.id !== cmd.id) return;
      limparPendente();
      banner("");
      if (data.fase === "lobby") { revisao = ""; E().stopTimer(); }
      if (local) receber(data); else S.aplicarDoc(data);
      return true;
    } catch (e) {
      if (acaoPendente?.id !== cmd.id) return;
      if (temporario(e)) {
        demora = Math.min(8000, demora ? demora * 2 : 1000);
        tentarEm = agoraSala() + demora;
      } else limparPendente();
      falha(e); return false;
    } finally {
      if (!acaoPendente || acaoPendente.id === cmd.id) { ocupado = false; pintar(); }
    }
  }
  function comando(tipo, extras) {
    const s = E().state;
    return Object.assign({ tipo, id: uuid(), partidaId: s.partidaId, turnoId: s.turnoId }, extras || {});
  }
  function acao(cmd) {
    if (!suaVez()) return;
    const s = E().state;
    if (s.treino && !C.treinoLivre(s) && cmd.tipo === "comprar") cmd.carta = C.acaoTreino(s, dadosSala().ordem, meuId()).carta;
    return enviar(comando(cmd.tipo, cmd));
  }
  function confirmarRisco(campoId, valor) {
    if (!suaVez()) return;
    const s = E().state, c = s.campos.find(c => c.id === campoId), op = c.opcoes.find(o => o.id === valor);
    risco = { campo: campoId, valor, turnoId: s.turnoId, partidaId: s.partidaId };
    $("#risco-resposta").textContent = c.rotulo + ": “" + op.txt + "”.";
    $("#risco-tempo").textContent = s.treino ? "Na demonstração, você pode escolher sem pressa." : "O tempo da vez continua enquanto você escolhe.";
    $("#risco-dialog").showModal();
    $("#risco-cancelar").focus();
  }
  function controle(acao) {
    const tipo = { "adicionar-tempo": "tempo", "passar-vez": "pular", "encerrar-fase": "encerrar" }[acao] || acao;
    return enviar(comando(tipo, tipo === "pausar" ? { pausarAgora: !E().state.pausado } : {}));
  }
  function finalPendente(s) {
    return acaoPendente?.tipo === "final" && acaoPendente.partidaId === s.partidaId ? acaoPendente : null;
  }
  function respostaFinal(campo, valor) {
    const s = E().state, id = meuId(), anterior = finalPendente(s);
    if (s.fase !== "fechamento" || s.pausado || s.finaisProntos?.[id] || (ocupado && !anterior)) return;
    const respostas = { ...s.respostasFinais[id], ...anterior?.respostas, [campo]: valor };
    const cmd = comando("final", { respostas });
    enviar(cmd).then(ok => {
      if (ok === false && !acaoPendente && E().state.fase === "fechamento") {
        const nomes = s.campos.filter(c => respostas[c.id] && s.respostasFinais[id]?.[c.id] !== respostas[c.id]).map(c => c.rotulo);
        $("#fechamento-status").textContent = "Confira as opções que não foram salvas em " + nomes.join(", ") + ".";
      }
    });
  }
  function validarPresentes(d) {
    juntarPulsos(d);
    const ausentes = d.jogadores.filter(j => !j.pronto || !presente(d, j.id));
    if (ausentes.length) throw new Error("Aguardando confirmação de presença de " + ausentes.map(j => j.nome).join(", ") + ".");
  }
  async function publicarInicio(payload) {
    if (!S.souMestre()) return false;
    try {
      await conectar(); if (!ligado) return false;
      const ref = S.ref(S.codigo), dados = E().dados();
      const novo = C.preparar(payload.snap, Object.assign({}, dados, { partidaId: uuid() }), agoraSala());
      const data = await window.MC_FB.db.runTransaction(async tx => {
        const doc = await tx.get(ref), d = doc.data();
        if (d.mestre !== S.uid || d.fase !== "lobby") throw new Error("A partida já começou. Aguarde a sala sincronizar.");
        if (d.autoridade !== "mestre") throw new Error("Para usar a nova mesa, encerre esta sala antiga e crie outra.");
        if ((d.presencas[S.playerId] || {}).aba !== aba) throw new Error("Use a aba ativa do mestre.");
        validarPresentes(d);
        if (payload.ordem.length !== d.jogadores.length || d.jogadores.some(j => !payload.ordem.includes(j.id))) throw new Error("A lista de participantes mudou. Inicie novamente com a sala atualizada.");
        Object.assign(d, { pautaId: payload.pautaId, fase: payload.fase, ordem: payload.ordem, bankIdentity: payload.bankIdentity, snap: novo, schemaVersion: 3 }); registrarAtividade(tx, ref, d); return d;
      });
      revisao = ""; S.aplicarDoc(data); return true;
    } catch (e) { E().state.iniciando = false; if (S.ultimoDoc) { revisao = ""; S.aplicarDoc(S.ultimoDoc); } falha(e); return false; }
  }
  async function iniciarTreino() {
    if (!S.souMestre()) return;
    try {
      await conectar(); if (!ligado) return;
      const ref = S.ref(S.codigo), modelo = window.MC_CASOS[edicao.demo], partidaId = uuid();
      const data = await window.MC_FB.db.runTransaction(async tx => {
        const doc = await tx.get(ref), d = doc.data();
        if (d.fase !== "lobby" || d.mestre !== S.uid) throw new Error("Volte à sala para iniciar a demonstração.");
        if (d.autoridade !== "mestre") throw new Error("Para usar a demonstração, encerre esta sala antiga e crie outra.");
        if (d.presencas?.[d.mestre]?.aba !== aba) throw new Error("Use a aba ativa do mestre.");
        validarPresentes(d);
        const treino = C.treino(modelo, d.jogadores, d.config, agoraSala(), partidaId);
        Object.assign(d, treino, { fase: "deal", pautaId: null, bankIdentity: null, schemaVersion: 3 }); registrarAtividade(tx, ref, d); return d;
      });
      S.aplicarDoc(data);
    } catch (e) { falha(e); }
  }
  function iniciarTreinoLocal() {
    ligado = false; S.online = false;
    const jogadores = [{ id: "voce", nome: S.nome || "Você" }];
    const treino = C.treino(window.MC_CASOS[edicao.demo], jogadores, { modalidade: "classica", tempoPorJogada: 45, duracao: "padrao" }, agoraSala(), uuid());
    local = Object.assign({ jogadores, mestre: "voce", presencas: { voce: { aba, ate: agoraSala() + C.GRACA } }, fase: "deal" }, treino);
    receber(local);
  }
  function receber(d, opcoes) {
    if (!d.snap || d.snap.protocolo !== 3) return;
    if (E().state.partidaId === d.snap.partidaId && E().state.revisao > d.snap.revisao) return;
    const s = d.snap, chaveRev = s.partidaId + ":" + s.revisao;
    if (chaveRev === revisao) { pintar(); return; }
    const mudouFase = E().state.partidaId !== s.partidaId || E().state.fase !== s.fase;
    if (mudouFase) requestAnimationFrame(() => window.scrollTo(0, 0));
    const mudouVez = E().state.partidaId !== s.partidaId || E().state.turnoId !== s.turnoId;
    if (mudouVez && s.treino) proximoBot = agoraSala() + (C.treinoLivre(s) ? 1400 : 8000);
    revisao = chaveRev;
    const e = E(), jogadores = s.treino ? s.treinoJogadores : d.jogadores;
    const verbo = e.state.partidaId === s.partidaId && e.state.turnoId === s.turnoId ? e.state.verbo : null;
    e.configurarJogadores(jogadores, d.ordem); e.carregarCaso(s.caso); e.usarCatalogo(s.catalogo);
    Object.assign(e.state, { finaisProntos: {} }, C.clone(s), { verbo, iniciando: false });
    e.state.ranking.forEach(r => { r.nome = (jogadores.find(j => j.id === r.jogadorId) || {}).nome || "Jogador"; });
    if (opcoes && opcoes.telao) { e.renderTelao(d); return; }
    if (s.fase === "treino-fim") { e.stopTimer(); S.show("treino-fim"); pintarSala(); return; }
    S.show(s.fase);
    if (s.fase === "deal") e.render();
    if (s.fase === "fechamento") e.renderFechamento();
    if (s.fase === "judge") e.renderApuracao();
    if (s.fase !== "judge") e.startTimer(); else e.stopTimer();
    if (risco && (risco.turnoId !== s.turnoId || risco.partidaId !== s.partidaId || s.pausado)) { $("#risco-dialog").close(); risco = null; }
    const ganhas = Object.keys(s.pagas).filter(id => s.pagas[id] === meuId());
    const ultima = ganhas[ganhas.length - 1], animacao = s.partidaId + ":" + ultima;
    if (ultima && ultimaAnimacao !== animacao) {
      ultimaAnimacao = animacao;
      let vista = false; try { vista = sessionStorage.getItem(animacao); sessionStorage.setItem(animacao, "1"); } catch (_) {}
      if (!vista) e.animarBonus(ultima, meuId());
    }
    pintar();
  }
  function tick() {
    if (ocupado || (!local && (!ligado || !navigator.onLine))) return;
    const s = E().state, agora = agoraSala();
    if (acaoPendente) {
      const cmd = acaoPendente;
      const expirou = cmd.partidaId !== s.partidaId || s.fase === "judge" ||
        (cmd.tipo === "relogio" && cmd.turnoId !== s.turnoId) ||
        (cmd.tipo === "final" && s.fase !== "fechamento");
      if (expirou) limparPendente();
      else if (!s.pausado && agora >= tentarEm && ["relogio", "final"].includes(cmd.tipo)) enviar(cmd);
      return;
    }
    if (!souMestre()) return;
    if (!s || s.pausado) return;
    if (s.fase === "deal" && C.grupo(s, dadosSala().ordem).every(id => s.suspensos[id])) { enviar(comando("pular")); return; }
    if (s.treino && s.fase === "deal") {
      if (agora < proximoBot) return;
      const bot = C.grupo(s, dadosSala().ordem).find(id => id.startsWith("treino-bot-") && !s.escolhas[id]);
      if (bot) { proximoBot = agora + (C.treinoLivre(s) ? 1400 : 8000); enviar(comando("bot", { jogador: bot })); }
    } else if (s.fase === "deal" && agora >= s.turnoTerminaEm || s.fase === "fechamento" && agora >= s.fechamentoTerminaEm) {
      enviar(comando("relogio"));
    }
  }
  function textoTreino(s, id) {
    const p = C.passoTreino(s, dadosSala().ordem, id), rodada = Math.floor(s.vez / dadosSala().ordem.length) + 1;
    let texto = "";
    if (p.tipo === "comprar") texto = p.especial ? "Toque em Comprar e em uma carta. Esta é a única carta especial do treino: +6, sem pagar pela compra." : "Veja suas pistas e seu saldo de 12. Toque em Comprar e escolha uma carta do monte. Custa 4.";
    if (p.tipo === "consignar") texto = "Escolha “" + edicao.oferta + "” e uma pista sua. É grátis. Você recebe 2 se alguém a levar.";
    if (p.tipo === "capturar") texto = p.cartaz ? "Toque em Capturar e escolha a pista " + edicao.ofertaLocal + ". Você paga 2 e quem ofereceu recebe 2." : "Toque em Capturar e escolha uma pista de outro jogador. Custa 2. Cartas protegidas não podem ser levadas.";
    if (p.tipo === "arriscar") {
      const campo = s.campos.find(c => c.id === p.campo), op = campo.opcoes.find(o => o.id === p.valor);
      texto = "Experimente Arriscar: em “" + campo.rotulo + "”, escolha “" + op.txt + "” e confirme. " + (p.valor === campo.resposta ? "O acerto vale pontos e fecha a questão para todos; não desconta saldo." : "Vamos simular um erro: perde 3 e fecha a questão só para você. É preciso ter pelo menos 3.");
    }
    return "Rodada " + rodada + " de 2 · " + texto;
  }
  function pintar() {
    const e = E(); if (!e || e.state.protocolo !== 3) return;
    const s = e.state, d = dadosSala(); if (!d) return;
    const id = meuId(), ativos = C.grupo(s, d.ordem), jogadores = s.treino ? s.treinoJogadores : d.jogadores;
    const nome = pid => pid === id ? "Você" : (jogadores.find(j => j.id === pid) || {}).nome || "Jogador";
    const textoVez = ativos.map(nome).join(" + ");
    if ($("#vez")) $("#vez").textContent = textoVez;
    if ($("#jogador-da-vez")) $("#jogador-da-vez").textContent = "Vez: " + (s.pausado ? "pausada" : textoVez || "—");
    const comNomes = t => String(t || "").replace(/\{j:([^}]+)\}/g, (_, pid) => { const n = nome(pid); return n === "Você" ? "Você" : n; });
    if ($("#log")) $("#log").textContent = s.pausado ? s.log : comNomes(s.resultados[id]) || s.log;
    const vezLocal = suaVez();
    const livre = C.treinoLivre(s);
    const passoLocal = s.treino && !livre && vezLocal ? C.passoTreino(s, d.ordem, id) : null;
    $("#deal")?.classList.toggle("vez-do-jogador", vezLocal);
    const painel = $("#painel");
    const area = $(s.verbo === "capturar" ? "#mesa-outros" : s.verbo === "comprar" ? "#mesa-publica" : "#pistas-box");
    if (painel && area && painel.parentElement !== area) area.appendChild(painel);
    const jogadaBot = $("#jogada-bot");
    if (livre && s.treinoUltimaJogada) {
      const { jogador, tipo } = s.treinoUltimaJogada;
      const resumo = { comprar: "comprou uma pista", capturar: "capturou uma pista", consignar: "ofereceu uma pista", arriscar: "arriscou uma resposta" };
      jogadaBot.textContent = nome(jogador) + " " + resumo[tipo] + ".";
    }
    jogadaBot.hidden = !livre || !s.treinoUltimaJogada;
    const status = $("#estado-acoes");
    const acoes = { arriscar: "Arriscar", capturar: "Capturar", comprar: "Comprar", consignar: edicao.oferta };
    const pausa = C.pausaDeConexao(s) ? "Reconectando… Retomada automática" : "Pausa do mestre";
    const aviso = aguardaMestre() ? "Aguardando o mestre reconectar" : s.pausado ? pausa : ocupado ? "Confirmando sua escolha…" : s.escolhas[id] ? "Escolha confirmada · aguarde a outra escolha" : vezLocal ? "Sua vez · " + (passoLocal ? "experimente " + acoes[passoLocal.tipo] : "escolha uma ação") : "Aguarde sua vez";
    if (status && status.textContent !== aviso) status.textContent = aviso;
    document.querySelectorAll("#verbos button, #leque button, #painel button").forEach(btn => {
      const tipo = btn.dataset.verbo, saldo = s.saldosPorJogador[id] || 0;
      const semSaldo = tipo === "arriscar" && saldo < 3 || tipo === "capturar" && saldo < 2 || tipo === "comprar" && saldo < 4 && (!s.treino || livre && !s.monte.includes("TBONUS"));
      const foraDaEtapa = passoLocal && tipo && tipo !== passoLocal.tipo;
      btn.disabled = !vezLocal || !!semSaldo || !!foraDaEtapa || (btn.hasAttribute("data-monte-index") && s.verbo !== "comprar");
      btn.classList.toggle("acao-guiada", !!(passoLocal && tipo === passoLocal.tipo));
      if (tipo) { btn.setAttribute("aria-pressed", s.verbo === tipo ? "true" : "false"); btn.title = semSaldo ? "Saldo insuficiente para esta ação" : ""; }
    });
    if ($("#mesa-sessao")) $("#mesa-sessao").hidden = !souMestre();
    const card = $("#treino-dica");
    if (card) {
      card.hidden = !s.treino || s.fase !== "deal";
      if (s.treino && s.fase === "deal") {
        const passar = $("#treino-passar");
        passar.hidden = !livre;
        passar.disabled = !vezLocal;
        if (livre) {
          const rodada = Math.floor(s.vez / d.ordem.length) + 1;
          const oferta = edicao.ofertaVerbo;
          const dica = vezLocal
            ? "Sua vez. Você pode arriscar, capturar, comprar ou " + oferta + "."
            : "Acompanhe a mesa e revise suas pistas enquanto espera.";
          $("#treino-texto").textContent = "Rodada " + rodada + " de 2 · " + dica;
        } else {
          const mostrandoSeuPasso = ativos.includes(id) && !s.escolhas[id];
          const observando = ativos.find(pid => !s.escolhas[pid]) || ativos[0];
          const passo = C.passoTreino(s, d.ordem, observando);
          const dicas = {
            comprar: passo.especial ? "A carta especial dá 6 e a compra é gratuita. Depois, ela sai do jogo." : "Comprar uma pista custa 4. As pistas que você reúne ficam na sua mão.",
            consignar: "Oferecer uma pista é grátis. Quem a ofereceu recebe 2 quando alguém a leva.",
            capturar: "Capturar custa 2. Se a pista estiver oferecida, os 2 vão para quem a colocou ali.",
            arriscar: passo.valor === s.campos.find(campo => campo.id === passo.campo)?.resposta ? "O acerto vale pontos e fecha a questão para todos, sem descontar saldo." : "Só o erro desconta 3. A questão fecha apenas para quem errou. Os outros ainda podem responder."
          };
          $("#treino-texto").textContent = mostrandoSeuPasso ? textoTreino(s, id) : "Vez de " + textoVez + ". " + dicas[passo.tipo] + " Seus botões liberam na sua vez; Ajuda está sempre disponível.";
        }
        const k = s.partidaId + ":dica:" + (livre ? "livre" : s.turnoId) + ":" + id;
        let lido = false; try { lido = sessionStorage.getItem(k) === "1"; } catch (_) {}
        $("#treino-texto").hidden = lido;
        $("#treino-entendi").textContent = lido ? "Rever dica" : "Entendi";
        $("#treino-entendi").onclick = () => { try { sessionStorage.setItem(k, lido ? "0" : "1"); } catch (_) {} $("#treino-texto").hidden = !lido; pintar(); };
      }
    }
    if (s.treino && $("#tempo")) $("#tempo").textContent = "treino";
    if (s.treino && !livre && $("#mesa-question")) $("#mesa-question").hidden = true;
    if (s.fase === "fechamento") {
      const pronto = !!s.finaisProntos?.[id];
      $("#fechamento-titulo").textContent = livre ? "Fechamento da demonstração" : "Um minuto para sustentar os campos abertos";
      $("#fechamento-concluir").hidden = !livre;
      const pendente = finalPendente(s);
      $("#fechamento-concluir").disabled = ocupado || pronto || s.pausado || !!pendente;
      if (!s.pausado && !pronto) {
        const escolhas = pendente?.respostas || s.respostasFinais[id] || {};
        document.querySelectorAll("#fechamento-campos button").forEach(btn => {
          btn.disabled = ocupado && !pendente;
          btn.classList.toggle("ligado", escolhas[btn.dataset.finalCampo] === btn.dataset.finalValor);
        });
        const faltam = s.campos.filter(c => escolhas[c.id] && escolhas[c.id] !== s.respostasFinais[id]?.[c.id]);
        $("#fechamento-status").textContent = pendente && faltam.length
          ? (ocupado ? "Salvando " : "Aguardando conexão para salvar ") + faltam.map(c => c.rotulo).join(", ") + "…"
          : Object.keys(s.respostasFinais[id] || {}).length + " resposta(s) registrada(s). Você pode alterá-las até o tempo acabar.";
      }
      if (s.pausado) {
        document.querySelectorAll("#fechamento-campos button").forEach(btn => { btn.disabled = true; });
        $("#fechamento-status").textContent = pausa;
      } else if (livre && pronto) {
        document.querySelectorAll("#fechamento-campos button").forEach(btn => { btn.disabled = true; });
        $("#fechamento-status").textContent = "Respostas concluídas. Aguardando os outros jogadores.";
      }
    }
    if (s.fase === "judge") {
      $("#encerrar-placar").hidden = livre || !S.online || !S.souMestre();
      $("#again").hidden = livre || S.online && !souMestre();
      $("#voltar-demonstracao").hidden = !livre || !souMestre();
      $("#voltar-demonstracao").textContent = local ? "Voltar ao início" : "Voltar à sala";
      $("#placar-treino-espera").hidden = !livre || souMestre();
    }
    document.querySelectorAll("#ordem [data-jogador]").forEach(li => {
      const naVez = ativos.includes(li.dataset.jogador);
      li.classList.toggle("agora", naVez);
      li.querySelector(".ordem-vez").hidden = !naVez;
    });
    if ($("#telao-vez")) $("#telao-vez").textContent = textoVez;
  }
  function pintarSala() {
    const mestre = S.souMestre();
    if ($("#lobby-sessao")) $("#lobby-sessao").hidden = !mestre;
    if ($("#lobby-formato")) $("#lobby-formato").hidden = !mestre;
    if ($("#lobby-modalidade")) $("#lobby-modalidade").value = S.config.modalidade || "classica";
    if ($("#lobby-modalidade-texto")) $("#lobby-modalidade-texto").textContent = S.config.modalidade === "maratonar" ? "Dois jogadores ao mesmo tempo. Cada um por si." : "Um jogador por vez.";
    if ($("#btn-treino")) $("#btn-treino").hidden = !mestre;
    if ($("#encerrar-placar")) $("#encerrar-placar").hidden = !mestre || !S.online || C.treinoLivre(E().state);
    if ($("#btn-encerrar-sala")) $("#btn-encerrar-sala").closest("details").hidden = !mestre;
    if ($("#again")) { $("#again").hidden = C.treinoLivre(E().state) || S.online && !mestre; if (S.online) $("#again").textContent = "Voltar à sala"; }
    if ($("#treino-voltar")) $("#treino-voltar").hidden = !souMestre();
    if ($("#treino-espera")) $("#treino-espera").hidden = souMestre();
    if ($("#btn-sala")) $("#btn-sala").hidden = !S.online;
    const d = S.ultimoDoc;
    if (!d) return;
    const box = $("#presenca-lista");
    if (box) {
      box.innerHTML = d.jogadores.map(j => {
        const p = (d.presencas || {})[j.id], suspenso = d.snap && d.snap.suspensos && d.snap.suspensos[j.id];
        const estado = suspenso ? "Suspenso · lugar guardado" : C.presente(p, agoraSala()) ? "Conectado" : "Reconectando · lugar guardado";
        return "<li><span>" + esc(j.nome) + " · " + estado + "</span>" + (mestre && j.id !== d.mestre ? "<button type='button' data-recuperar='" + esc(j.id) + "'>Recuperar acesso</button>" + (d.snap && d.snap.protocolo === 3 ? "<button type='button' data-suspender='" + esc(j.id) + "'>" + (suspenso ? "Reativar" : "Suspender vez") + "</button>" : "") : "") + "</li>";
      }).join("");
      box.querySelectorAll("[data-suspender]").forEach(b => b.onclick = () => enviar(comando("suspender", { jogador: b.dataset.suspender })));
      box.querySelectorAll("[data-recuperar]").forEach(b => b.onclick = () => gerarRecuperacao(b.dataset.recuperar).catch(falha));
    }
    if ($("#btn-pausar")) $("#btn-pausar").textContent = d.snap && d.snap.pausado ? "Retomar partida" : "Pausar partida";
  }
  async function hash(texto) { if (!crypto.subtle) throw new Error("A recuperação de acesso exige o endereço seguro do jogo (HTTPS)."); const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)); return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join(""); }
  async function gerarRecuperacao(id) {
    const token = uuid().replace(/-/g, ""), resumo = await hash(token), ref = S.ref(S.codigo);
    await window.MC_FB.db.runTransaction(async tx => {
      const doc = await tx.get(ref), d = doc.data();
      if (d.mestre !== S.uid || id === d.mestre || !d.jogadores.some(j => j.id === id)) throw new Error("Somente o mestre pode recuperar um participante.");
      d.recuperacoes = d.recuperacoes || {}; d.recuperacoes[id] = { hash: resumo, ate: agoraSala() + 300000 };
      registrarAtividade(tx, ref, d);
    });
    const el = $("#recuperacao-codigo"); el.hidden = false;
    el.textContent = "Entregue apenas a esse participante. Vale por 5 minutos, uma vez: " + S.codigo + ":" + token;
  }
  function abrirRecuperacao() { $("#recuperar-dialog").showModal(); $("#recuperar-token").focus(); }
  async function recuperar() {
    const partes = $("#recuperar-token").value.trim().split(":"), codigo = (partes[0] || "").toUpperCase(), token = partes[1];
    if (!/^[A-Z0-9]{6}$/.test(codigo) || !/^[a-f0-9]{32}$/.test(token || "")) { $("#recuperar-erro").textContent = "Cole o código completo entregue pelo mestre."; return; }
    try {
      const doc = await S.ref(codigo).get();
      if (!doc.exists || doc.data().autoridade !== "mestre") throw new Error("A recuperação está disponível nas salas novas. Peça ao mestre para abrir outra sala.");
      await pedir(codigo, "recuperar", { token });
      S.codigo = codigo; S.uid = window.MC_FB.uid; $("#recuperar-dialog").close(); await conectar();
    } catch (e) { $("#recuperar-erro").textContent = e.message; }
  }
  async function sair() {
    try {
      if (S.codigo && ligado) {
        const ref = S.ref(S.codigo);
        if (S.ultimoDoc.autoridade === "mestre" && !S.souMestre()) await pedir(S.codigo, "sair", {});
        else await window.MC_FB.db.runTransaction(async tx => {
          const doc = await tx.get(ref); if (!doc.exists) return;
          const d = doc.data(), j = C.participante(d, S.uid); if (!j || d.mestre === S.uid) return;
          if (d.fase === "lobby") { d.jogadores = d.jogadores.filter(p => p.id !== j.id); d.ordem = d.ordem.filter(id => id !== j.id); }
          if (d.presencas && d.presencas[j.id]) d.presencas[j.id].saiu = true;
          tx.set(ref, d);
        });
      }
      S.resetar();
    } catch (e) { falha(e); }
  }
  // Um acesso autenticado verifica todas as edições do mesmo mestre antes da restauração.
  const HORA = 60 * 60 * 1000, PAGINA = 25;
  const edicoes = ["nt", "cinema", "lugares"];
  const chaveLimpeza = (versao, uid) => "mc:sessao:v3:" + versao + ":limpar:" + uid + ":";
  const limpando = new Set();
  let acessoAtual;
  function milissegundos(t) {
    if (typeof t === "number") return t;
    if (t && typeof t.toMillis === "function") return t.toMillis();
    if (t && Number.isFinite(t.seconds)) return t.seconds * 1000 + (t.nanoseconds || 0) / 1e6;
    return NaN;
  }
  function sinal(p) {
    return Math.max(p?.visto ?? 0, p?.recebido == null ? 0 : milissegundos(p.recebido));
  }
  function ultimoSinal(d) {
    return Math.max(milissegundos(d.criado), milissegundos(d.ultimaAtividade ?? d.criado),
      ...Object.values(d.presencas || {}).map(sinal));
  }
  function fecharDocumento(d) {
    d.ativa = false; d.fase = "encerrada";
    if (d.snap) { d.snap.fase = "encerrada"; d.snap.revisao += 1; }
  }
  async function verificarInativa(versao, uid, doc, limite) {
    const d = doc.data(), codigo = doc.id;
    if (d.mestre !== uid || d.codigo !== codigo || d.config?.edicao !== versao ||
        d.autoridade !== "mestre" || !/^[A-Z0-9]{6}$/.test(codigo)) return;
    const item = { codigo, uid, criada: criacao(d), versao };
    // Uma limpeza interrompida no aparelho anterior continua sem reabrir a partida.
    if (d.inatividade && !d.ativa && d.fase === "encerrada") return programarLimpeza(item);
    if (!d.ativa || !(ultimoSinal(d) < limite)) return;
    const db = window.MC_FB.db, ref = db.collection("salas-" + versao).doc(codigo);
    const fechada = await db.runTransaction(async tx => {
      const atual = await tx.get(ref);
      if (!atual.exists || window.MC_FB.uid !== uid) return false;
      const sala = atual.data();
      if (sala.mestre !== uid || !sala.ativa || sala.config?.edicao !== versao || criacao(sala) !== item.criada) return false;
      let visto = ultimoSinal(sala);
      if (!(visto < limite)) return false;
      // O último pulso de um jogador pode ainda não ter sido consolidado pelo mestre.
      // A transação é refeita se surgir um pulso ou uma reconexão durante a verificação.
      for (const [pessoa, lugar] of Object.entries(sala.vinculos || {})) {
        if (pessoa === uid) continue;
        const pulso = await tx.get(ref.collection("pulsos").doc(pessoa));
        if (!pulso.exists) continue;
        const p = pulso.data(), presenca = sala.presencas?.[lugar];
        if (!presenca || p.aba === presenca.aba) visto = Math.max(visto, sinal(p));
        if (!(visto < limite)) return false;
      }
      fecharDocumento(sala);
      tx.set(ref, { ...sala, inatividade: true, ultimoSinal: Math.ceil(visto) });
      return true;
    });
    if (!fechada) return;
    // Não tentar restaurar um código que acabou de expirar.
    const sessao = "mc:sessao:v3:" + versao;
    try {
      const anterior = JSON.parse(localStorage.getItem(sessao) || "null");
      if (anterior?.codigo === codigo && anterior.playerId === uid) {
        localStorage.removeItem(sessao);
        sessionStorage.removeItem(sessao + ":pendente");
        if (versao === edicao.id && !S.codigo) banner("Sua sala anterior foi encerrada após mais de uma hora sem atividade.");
      }
    } catch (_) {}
    await programarLimpeza(item);
  }
  async function verificarEdicao(versao, uid, limite) {
    const consulta = window.MC_FB.db.collection("salas-" + versao).where("mestre", "==", uid).limit(PAGINA);
    let cursor = null;
    do {
      const pagina = await (cursor ? consulta.startAfter(cursor) : consulta).get({ source: "server" });
      for (const doc of pagina.docs) {
        if (window.MC_FB.uid !== uid) return;
        try { await verificarInativa(versao, uid, doc, limite); }
        catch (e) { console.warn("Não foi possível verificar uma sala inativa.", e.code || e.message); }
      }
      cursor = pagina.size === PAGINA ? pagina.docs[pagina.size - 1] : null;
    } while (cursor);
  }
  async function iniciarAcesso() {
    const fb = window.MC_FB, user = fb.auth?.currentUser;
    if (!fb.ready || !user || !navigator.onLine || S.telao || new URLSearchParams(location.search).get("telao")) return;
    const uid = user.uid, identidade = uid + ":" + user.isAnonymous;
    if (acessoAtual === identidade) return;
    acessoAtual = identidade;
    if (!user.isAnonymous && user.email && user.emailVerified !== false && await fb.verificarMestre()) {
      if (fb.uid !== uid) return;
      const limite = Date.now() - HORA;
      await retomarLimpezas();
      await Promise.all(edicoes.map(versao => verificarEdicao(versao, uid, limite).catch(e => {
        console.warn("Verificação de salas indisponível.", versao, e.code || e.message);
      })));
    }
    if (fb.uid === uid) await restaurar();
  }
  function programarLimpeza(item) {
    const id = chaveLimpeza(item.versao, item.uid) + item.codigo;
    try { localStorage.setItem(id, JSON.stringify(item)); } catch (_) {}
    return limparSala(item);
  }
  function criacao(d) {
    const t = d.criado;
    return t && typeof t.seconds === "number" ? t.seconds + "." + t.nanoseconds : String(t);
  }
  async function limparSala(item) {
    const { codigo, uid, criada } = item;
    const versao = item.versao || edicao.id;
    if (!edicoes.includes(versao)) return;
    const id = chaveLimpeza(versao, uid) + codigo;
    if (!/^[A-Z0-9]{6}$/.test(codigo) || uid !== window.MC_FB.uid || limpando.has(id)) return;
    limpando.add(id);
    const ref = window.MC_FB.db.collection("salas-" + versao).doc(codigo);
    try {
      const doc = await ref.get({ source: "server" });
      const dados = doc.exists && doc.data();
      // Um código reutilizado, mesmo pelo mesmo mestre, identifica outra sessão.
      if (dados && dados.mestre === uid && criacao(dados) === criada && dados.ativa === false && dados.fase === "encerrada") {
        // Subcoleções não são apagadas com o documento. A sala fechada já rejeita novas jogadas.
        for (const nome of ["pedidos", "pulsos", "respostasFinais"]) {
          const consulta = ref.collection(nome).limit(100);
          for (;;) {
            const pagina = await consulta.get({ source: "server" });
            if (pagina.empty) break;
            const lote = window.MC_FB.db.batch();
            pagina.forEach(filho => lote.delete(filho.ref));
            await lote.commit();
            if (pagina.size < 100) break;
          }
        }
        await ref.delete();
      }
      try { localStorage.removeItem(id); } catch (_) {}
      if (!S.codigo && aviso === "A limpeza da sala está pendente.") banner("");
    } catch (_) {
      if (!S.codigo) banner("A limpeza da sala está pendente.", "Tentar novamente", () => limparSala(item));
    } finally { limpando.delete(id); }
  }
  async function retomarLimpezas() {
    if (!window.MC_FB.ready || !navigator.onLine || S.telao) return;
    const prefixos = edicoes.map(v => chaveLimpeza(v, window.MC_FB.uid));
    let ids;
    try { ids = Object.keys(localStorage).filter(id => prefixos.some(p => id.startsWith(p))); } catch (_) { return; }
    for (const id of ids) {
      let item;
      try { item = JSON.parse(localStorage.getItem(id)); } catch (_) { continue; }
      if (item && id === chaveLimpeza(item.versao || edicao.id, window.MC_FB.uid) + item.codigo) await limparSala(item);
    }
  }
  async function encerrarSala() {
    if (!S.souMestre() || (!ligado && !S.identidadePendente)) throw new Error("Use a aba ativa do mestre para encerrar a sala.");
    const codigo = S.codigo, uid = S.uid, ref = S.ref(codigo);
    const inicio = instanteSala(S.ultimoDoc);
    const item = await window.MC_FB.db.runTransaction(async tx => {
      const doc = await tx.get(ref);
      if (!doc.exists) throw new Error("Sala não encontrada.");
      const d = doc.data(), presenca = (d.presencas || {})[uid];
      const antesDaEntrada = S.identidadePendente && !presenca && d.fase === "lobby";
      if (d.mestre !== uid || !d.ativa || (!antesDaEntrada && (!presenca || presenca.aba !== aba))) throw new Error("Use a aba ativa do mestre para encerrar a sala.");
      fecharDocumento(d);
      tx.set(ref, d);
      return { codigo, uid, criada: criacao(d), versao: edicao.id };
    });
    window.MCDiag?.encerrar(edicao.id, inicio);
    if (S.codigo === codigo) S.resetar("A mesa foi encerrada pelo Mestre.");
    await programarLimpeza(item);
  }
  window.MC_MESA = { presente, agoraSala, entrar, aguardaMestre, sair, encerrarSala, conectar, esquecer, observarSala, suaVez, acao, confirmarRisco, controle, respostaFinal,
    publicarInicio, iniciarTreinoLocal, receber, tick, pintar, pintarSala };
  document.addEventListener("DOMContentLoaded", () => {
    window.MC_GAME.controleMestre = acao => E().controleMestre(acao);
    $("#btn-treino").onclick = iniciarTreino;
    const voltarDoTreino = () => { if (local) { esquecer(); S.show("open"); } else controle("retornar"); };
    $("#treino-voltar").onclick = voltarDoTreino;
    $("#voltar-demonstracao").onclick = voltarDoTreino;
    $("#treino-passar").onclick = () => acao({ tipo: "passar" });
    $("#fechamento-concluir").onclick = () => enviar(comando("final-pronto"));
    $("#risco-cancelar").onclick = () => { $("#risco-dialog").close(); risco = null; };
    $("#risco-confirmar").onclick = () => {
      const r = risco; $("#risco-dialog").close(); risco = null;
      if (r && r.turnoId === E().state.turnoId && r.partidaId === E().state.partidaId) acao({ tipo: "arriscar", campo: r.campo, valor: r.valor });
    };
    $("#lobby-modalidade").onchange = async event => {
      const modalidade = event.target.value;
      try {
        const ref = S.ref(S.codigo);
        await window.MC_FB.db.runTransaction(async tx => {
          const doc = await tx.get(ref), d = doc.data();
          if (d.mestre !== S.uid || d.fase !== "lobby") throw new Error("Somente o mestre pode configurar a sala antes do início.");
          d.config.modalidade = modalidade; registrarAtividade(tx, ref, d);
        });
      } catch (e) { falha(e); }
    };
    $("#btn-recuperar").onclick = abrirRecuperacao;
    $("#recuperar-enviar").onclick = recuperar;
    $("#recuperar-fechar").onclick = () => $("#recuperar-dialog").close();
    iniciarAcesso();
    heartbeat = setInterval(() => { pulso(); pintarSala(); }, 10000);
  });
  document.addEventListener("mc-fb-ready", () => { if (document.readyState !== "loading") iniciarAcesso(); });
  window.addEventListener("beforeunload", event => {
    if (S.online && ligado && ["deal", "fechamento"].includes(S.fase)) { event.preventDefault(); event.returnValue = ""; }
  });
  window.addEventListener("offline", () => { if (S.online) { banner("Sem conexão. Seu lugar e suas cartas estão guardados. Reconectando…"); pintar(); } });
  window.addEventListener("online", () => {
    if (S.codigo && S.online) { retomarLimpezas(); conectar().catch(falha); }
    else { acessoAtual = null; iniciarAcesso(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.online) { pulso(); pintar(); } });
})();
