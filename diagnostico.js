// Diagnóstico local, com envio agregado pelo mestre apenas para salas de 02/01/2027 em Brasília.
(function () {
  "use strict";
  const prefixo = "mc:diagnostico:v1:", prazo = 48 * 3600000;
  const base = new URL("diagnostico.html?compacto=1", document.currentScript?.src || new URL("/diagnostico.js", location.href));
  const memoria = new Map(), sinais = new Map();
  const contadores = "pico confirmacoes totalMs maxMs lentas quedas voltas pausasRede retomadas pausasManuais pausaMs".split(" ");
  const edicoes = ["cinema", "nt", "lugares"];
  let atual, partida, pausa, anterior, expirar, caixa, ignorar, persistiu;
  let semObservacaoAte = 0;
  addEventListener("online", () => {
    if (atual && !atual.encerrada && ms() - atual.atualizado >= 30000) semObservacaoAte = ms();
  });
  const ms = () => Date.now();
  function validar(v) {
    if (!v || !/^[a-f0-9]{32}$/.test(v.id) || !edicoes.includes(v.edicao) ||
      !Number.isSafeInteger(v.inicio) || v.inicio <= 0 || v.expira !== v.inicio + prazo ||
      !Number.isSafeInteger(v.atualizado) || v.atualizado < v.inicio || v.atualizado >= v.expira) return null;
    const r = { id:v.id, edicao:v.edicao, inicio:v.inicio, atualizado:v.atualizado, expira:v.expira,
      encerrada:v.encerrada === true, placar:v.placar === true };
    for (const k of contadores) {
      if (!Number.isSafeInteger(v[k]) || v[k] < 0) return null;
      r[k] = v[k];
    }
    return r;
  }
  function apagar(id) {
    if (!/^[a-f0-9]{32}$/.test(id)) return;
    if (atual?.id === id) { ignorar = id; sinais.clear(); }
    memoria.delete(id);
    try { localStorage.removeItem(prefixo + id); } catch (_) {}
  }
  function listar() {
    const vistos = new Map();
    try {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(prefixo)) continue;
        let v;
        try { v = validar(JSON.parse(localStorage.getItem(k))); } catch (_) {}
        if (!v || k !== prefixo + v.id || v.expira <= ms()) localStorage.removeItem(k);
        else vistos.set(v.id, v);
      }
    } catch (_) {}
    for (const [id, r] of memoria) {
      if (r.expira <= ms()) memoria.delete(id);
      else vistos.set(id, { ...r });
    }
    return [...vistos.values()].sort((a,b) => b.inicio - a.inicio);
  }
  function agendar() {
    clearTimeout(expirar);
    const tempos = listar().map(x => x.expira);
    if (tempos.length) expirar = setTimeout(agendar, Math.max(1, Math.min(...tempos) - ms()));
  }
  function salvar() {
    const r = atual;
    if (!r || ignorar === r.id) return;
    if (r.expira <= ms()) return apagar(r.id);
    r.atualizado = Math.max(ms(), r.inicio, r.atualizado);
    try {
      if (persistiu && !localStorage.getItem(prefixo + r.id)) { apagar(r.id); return; }
      // Marcador efêmero para não contar duas vezes ao recarregar durante uma pausa.
      // Não contém identidade, código da sala ou identificador da partida.
      const aberta = !r.encerrada && pausa?.ativa ? { quando:pausa.quando, rede:!!pausa.rede, total:pausa.total } : undefined;
      localStorage.setItem(prefixo + r.id, JSON.stringify({...r, aberta}));
      persistiu = true;
      memoria.delete(r.id);
    } catch (_) { memoria.set(r.id, {...r}); }
  }
  function abrir(edicao, inicio) {
    if (!edicoes.includes(edicao) || !Number.isSafeInteger(inicio) || inicio < 1 || inicio + prazo <= ms()) return false;
    if (atual?.edicao === edicao && atual.inicio === inicio) return !atual.encerrada && ignorar !== atual.id;
    const previa = listar().find(x => x.edicao === edicao && x.inicio === inicio);
    if (previa?.encerrada) return false;
    sinais.clear(); partida = pausa = undefined; semObservacaoAte = 0;
    persistiu = !!previa && !memoria.has(previa.id);
    anterior = undefined;
    if (persistiu) try {
      const a = JSON.parse(localStorage.getItem(prefixo + previa.id))?.aberta;
      if (Number.isFinite(a?.quando) && Number.isFinite(a.total) && a.total >= 0 && typeof a.rede === "boolean") anterior = a;
    } catch (_) {}
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    atual = previa || {id, edicao, inicio, atualizado:inicio, expira:inicio + prazo, encerrada:false, placar:false};
    if (!previa) for (const k of contadores) atual[k] = 0;
    if (!previa) salvar();
    agendar();
    return true;
  }
  function presencas(d, pulsos, C, agora) {
    const participantes = new Set();
    let presentes = 0;
    const sinalMestre = C.instantePresenca(d.presencas?.[d.mestre]);
    // A ausência do próprio mestre pode interromper a observação de todos os demais.
    const semObservacao = !navigator.onLine || agora - sinalMestre >= C.GRACA ||
      (sinais.has(d.mestre) && sinalMestre - sinais.get(d.mestre).ts >= C.GRACA);
    if (semObservacao) semObservacaoAte = agora;
    for (const j of d.jogadores) {
      const p = d.presencas?.[j.id], pulso = pulsos[C.dono(j)];
      if (!p || p.saiu || j.id.startsWith("treino-bot-")) continue;
      const dado = pulso && pulso.aba === p.aba && C.instantePresenca(pulso) > C.instantePresenca(p) ? pulso : p;
      const ts = C.instantePresenca(dado);
      if (!Number.isFinite(ts)) continue;
      participantes.add(j.id);
      // As chaves de participante só vivem na memória da partida, nunca no resumo.
      const ultimo = sinais.get(j.id);
      if (ultimo && ts < ultimo.ts) continue;
      const expirou = agora - ts >= C.GRACA;
      if (!expirou) presentes++;
      // Ao voltar, a sala pode chegar antes de pulsos/{uid}. Não atribuir a lacuna
      // do observador a convidados ainda sem amostra nova. Se o sinal continuar
      // ausente por outra janela completa, então a ausência pode ser confirmada.
      const semBase = j.id !== d.mestre && semObservacaoAte &&
        (!ultimo || ultimo.ts <= semObservacaoAte);
      if (semBase && expirou && agora - semObservacaoAte < C.GRACA) continue;
      const salto = ultimo && !semBase && ts - ultimo.ts >= C.GRACA;
      if (ultimo && !ultimo.ausente && (expirou || salto)) atual.quedas++;
      if ((ultimo?.ausente || salto) && !expirou) atual.voltas++;
      sinais.set(j.id, { ts, ausente:expirou });
    }
    for (const j of sinais.keys()) if (!participantes.has(j)) sinais.delete(j);
    atual.pico = Math.max(atual.pico, presentes);
  }
  function estado(s, C) {
    if (!s || s.treino) { partida = pausa = anterior = undefined; return; }
    if (s.fase === "judge") atual.placar = true;
    const total = s.pausasMs || 0, rev = s.revisao || 0;
    const mudou = partida !== s.partidaId;
    if (mudou) {
      partida = s.partidaId;
      pausa = anterior && anterior.quando === s.pausaEm
        ? { rev:-1, ativa:true, rede:anterior.rede, total:anterior.total }
        : { rev:-1, total };
      anterior = undefined;
    }
    if (!pausa || rev <= pausa.rev) return;
    const rede = C.pausaDeConexao(s);
    if (s.pausado && !pausa.ativa) {
      if (rede) atual.pausasRede++;
      else atual.pausasManuais++;
    }
    if (!s.pausado && (pausa.rede || !pausa.ativa && total > pausa.total)) {
      // Na queda do mestre, o mesmo pulso pode pausar e retomar em uma única transação.
      if (!pausa.ativa) atual.pausasRede++;
      atual.retomadas++;
      atual.pausaMs += Math.max(0, Math.round(total - pausa.total));
    }
    pausa = { rev, total, rede, ativa:!!s.pausado, quando:s.pausaEm };
  }
  // A janela usa a criação da sala no servidor. Aceita atualizações até 06h do dia 3.
  const dia = Date.UTC(2027, 0, 2, 3), fim = Date.UTC(2027, 0, 3, 3), limite = Date.UTC(2027, 0, 3, 9);
  const intervalo = 60000;
  let envio;
  function autorizado(uid) {
    const user = window.MC_FB?.auth?.currentUser;
    return !!uid && user?.uid === uid && user.isAnonymous === false && ms() < limite;
  }
  async function referencia(id, uid) {
    const chave = new TextEncoder().encode(id + ":" + uid);
    const soma = new Uint8Array(await crypto.subtle.digest("SHA-256", chave));
    const doc = Array.from(soma, b => b.toString(16).padStart(2, "0")).join("");
    return window.MC_FB.db.collection("diagnosticos_20270102").doc(doc);
  }
  // A promessa da referência é compartilhada. As gravações entram na fila do próprio SDK
  // na ordem de chamada, sem esperar pela resposta de rede para enfileirar o encerramento.
  async function gravar(e, dados) {
    try {
      const ref = await (e.ref ||= referencia(dados.id, e.uid));
      if (ignorar === dados.id || !autorizado(e.uid)) return;
      await ref.set({ ...dados, recebido: window.firebase.firestore.FieldValue.serverTimestamp() });
    } catch (_) {
      if (e.ultimo !== dados || e !== envio || e.tentativas >= 3 || !autorizado(e.uid)) return;
      e.tentativas++;
      e.ref = null;
      e.ultimo = null;
      e.aguardar = setTimeout(proteger(() => publicar(true)), intervalo);
    }
  }
  function publicar(forcar = false) {
    const e = envio, r = atual;
    if (!r || !e || e.id !== r.id || ignorar === r.id || !autorizado(e.uid)) return;
    // Lista explícita. O SDK não recebe o documento da sala, participantes nem respostas.
    const dados = { id:r.id, edicao:r.edicao, inicio:r.inicio, fase:r.encerrada ? "encerrada" : e.fase,
      placar:r.placar, encerrada:r.encerrada };
    for (const k of contadores) dados[k] = r[k];
    const a = e.ultimo;
    if (a && Object.keys(dados).every(k => dados[k] === a[k])) return;
    const urgente = !a || a.fase !== dados.fase || a.pausasRede !== dados.pausasRede ||
      a.retomadas !== dados.retomadas || a.pausasManuais !== dados.pausasManuais;
    const falta = e.proximo - ms();
    if (!forcar && !urgente && falta > 0) {
      if (!e.aguardar) e.aguardar = setTimeout(proteger(() => {
        e.aguardar = null;
        if (e === envio) publicar();
      }), falta);
      return;
    }
    clearTimeout(e.aguardar); e.aguardar = null;
    if (a) e.tentativas = 0;
    e.ultimo = dados;
    e.proximo = ms() + intervalo;
    gravar(e, dados);
  }
  function acompanhar(d) {
    if (!atual || atual.inicio < dia || atual.inicio >= fim || d.autoridade !== "mestre" || !autorizado(d.mestre)) return;
    if (envio?.id !== atual.id) {
      clearTimeout(envio?.aguardar);
      envio = { id:atual.id, uid:d.mestre, proximo:0, tentativas:0 };
    }
    if (envio.uid !== d.mestre) return;
    envio.fase = d.snap?.treino || d.fase === "treino-fim" ? "treino" : d.fase;
    publicar();
  }
  addEventListener("pagehide", proteger(() => publicar(true)));
  function observar(d, edicao, inicio, pulsos, C, agora) {
    if (!abrir(edicao, inicio)) return;
    if (d.ativa === false || d.fase === "encerrada") return encerrar(edicao, inicio);
    presencas(d, pulsos, C, agora);
    estado(d.snap, C);
    salvar(); acompanhar(d);
  }
  function confirmar(edicao, inicio, tempos) {
    if (atual?.edicao !== edicao || atual.inicio !== inicio || atual.encerrada || ignorar === atual.id) return;
    for (const t of tempos) {
      if (!Number.isFinite(t) || t < 0 || t > prazo) continue;
      const dt = Math.round(t);
      atual.confirmacoes++; atual.totalMs += dt;
      atual.maxMs = Math.max(atual.maxMs, dt);
      if (dt > 3000) atual.lentas++;
    }
    salvar(); publicar();
  }
  function encerrar(edicao, inicio) {
    if (atual?.edicao !== edicao || atual.inicio !== inicio) return;
    atual.encerrada = true;
    salvar(); publicar(true); sinais.clear(); partida = pausa = undefined; semObservacaoAte = 0;
  }
  function exibir() {
    if (!caixa) {
      caixa = document.createElement("dialog");
      caixa.setAttribute("aria-label", "Diagnóstico da sala");
      caixa.style.cssText = "width:min(96vw,720px);height:90dvh;padding:0;border:1px solid #d7ad60;border-radius:16px;background:#103f38;margin:auto;";
      const painel = document.createElement("iframe");
      painel.title = "Diagnóstico da sala";
      painel.style.cssText = "display:block;width:100%;height:100%;border:none";
      caixa.append(painel); document.body.append(caixa);
      addEventListener("message", ev => {
        if (ev.origin === location.origin && ev.source === painel.contentWindow && ev.data === "mc:fechar-diagnostico") caixa.close();
      });
      caixa.addEventListener("close", () => { painel.src = "about:blank"; });
      const fechar = document.createElement("button");
      fechar.type = "button"; fechar.textContent = "Fechar painel";
      fechar.style.cssText = "position:absolute;top:10px;right:12px";
      fechar.onclick = () => caixa.close(); caixa.append(fechar);
      painel.onload = () => { try { fechar.hidden = !!painel.contentDocument?.querySelector("#fechar:not([hidden])"); } catch (_) {} };
    }
    caixa.firstChild.src = base.href;
    caixa.showModal();
  }
  function botoes() {
    const ativo = atual && ignorar !== atual.id && atual.expira > ms();
    for (const [seletor, mostrar] of [["#sala-status",ativo && !atual.encerrada],["#go-rule", listar().length > 0],["#encerrar-placar",ativo && !atual.encerrada]]) {
      const alvo = document.querySelector(seletor);
      if (!alvo) continue;
      const id = "diag-" + alvo.id;
      let el = document.getElementById(id);
      if (!el && mostrar) {
        el = document.createElement("button"); el.id = id;
        el.type = "button"; el.textContent = "Diagnóstico da sala"; el.className = "ghost slim";
        el.onclick = exibir;
        alvo.after(el);
      }
      if (el) el.hidden = !mostrar;
    }
  }
  // Uma falha no diagnóstico não pode lançar erro no fluxo de jogadas ou na limpeza.
  function proteger(fn) { return (...args) => { try { fn(...args); } catch (_) {} }; }
  window.MCDiag = Object.freeze({listar, apagar, temMemoriaVolatil:()=>memoria.size>0,
    observar:proteger((...args)=>{ const id = atual?.id; observar(...args); if (atual?.id !== id || atual?.encerrada) botoes(); }),
    confirmar:proteger(confirmar), encerrar:proteger((...args)=>{encerrar(...args);botoes();})});
  addEventListener("storage", proteger(e => {
    if (atual && (e.key === null || e.key === prefixo + atual.id) && !e.newValue) ignorar = atual.id;
    botoes();
  }));
  agendar();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", proteger(botoes));
  else proteger(botoes)();
})();
