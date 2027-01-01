/* Mosaico Card · acesso do mestre. A escolha da conta não dá permissão para criar salas.
   O Firebase valida a credencial e o Firestore exige a lista config/mestres nas três edições. */
(function () {
  'use strict';
  var autorizado = null, verificando = null;
  var biblioteca, dialogo, sequencia = 0;
  // ID público do cliente Web do projeto mosaico-card.
  var clienteGoogle = '611680777777-fer2qc8ep2s34o0jb02lv7uvu6cq1upl.apps.googleusercontent.com';

  function fb() { return window.MC_FB || {}; }
  function css() {
    if (document.getElementById('mcMestreCss')) return;
    var s = document.createElement('style'); s.id = 'mcMestreCss';
    s.textContent = '#mcMestre{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,4,3,.86);backdrop-filter:blur(6px);color:#f4ead7;font:16px/1.45 Inter,system-ui,sans-serif}'
      + '#mcMestre .cx{box-sizing:border-box;width:min(410px,100%);max-height:100%;overflow:auto;overscroll-behavior:contain;padding:22px 16px;border:1px solid rgba(232,187,85,.4);border-radius:16px;background:linear-gradient(170deg,#21170f,#0e0b08);box-shadow:inset 0 1px 1px #ffedb222,0 18px 50px #000c;text-align:center}'
      + '#mcMestre small{display:block;font:700 11px/1.3 ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#e8bb55}'
      + '#mcMestre h2{margin:12px 0 8px;font:700 24px Georgia,serif}#mcMestre p{margin:0 0 16px;color:#dfd1bd}'
      + '#mcMestre button{width:100%;min-height:46px;border:0;border-radius:10px;font:800 14px/1.2 Inter,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;cursor:pointer;background:linear-gradient(180deg,#ffd979,#dba22f);color:#201503;margin-top:10px}'
      + '#mcMestre button.sec{background:linear-gradient(#332718,#17110a);color:#ffda81;border:1px solid rgba(232,187,85,.4)}#mcMestre button[disabled]{opacity:.6;cursor:wait}'
      + '#mcMestreGoogle{display:flex;align-items:center;justify-content:center;min-height:44px;color:#ffe5a5;font-size:14px}#mcMestreGoogle[hidden]{display:none}'
      + '#mcMestreInfo:not(:empty){margin-top:12px;color:#ffe5a5;font-size:14px}'
      + '#mcMestre .erro{margin-top:12px;padding:10px;border-left:3px solid #e56b52;background:#28110e;color:#ffd4ca;text-align:left;font-size:14px}#mcMestre .erro:empty{display:none}';
    document.head.appendChild(s);
  }
  async function naLista(user) {
    if (!user || user.isAnonymous || !user.email || user.emailVerified === false) return false;
    var s = await fb().db.collection('config').doc('mestres').get({source:'server'});
    var lista = s.exists && Array.isArray(s.data().emails) ? s.data().emails.map(function (e) { return String(e).toLowerCase(); }) : [];
    return lista.indexOf(user.email.toLowerCase()) >= 0;
  }
  function avisarUid(user) {
    window.MC_FB.uid = user.uid;
    document.dispatchEvent(new CustomEvent('mc-fb-ready'));
  }

  // Carregar só na área do mestre. O botão oficial permite que o próprio Chrome
  // apresente as contas (FedCM), sem depender da aba de login do Firebase.
  function carregarGoogle() {
    if (biblioteca) return biblioteca;
    biblioteca = new Promise(function (resolve, reject) {
      var script, limite = setTimeout(falhou, 9000);
      function falhou() {
        clearTimeout(limite);
        if (script) { script.onload = script.onerror = null; script.remove(); }
        reject(new Error('Google indisponível'));
      }
      function pronto() {
        clearTimeout(limite);
        try {
          var id = window.google.accounts.id;
          id.initialize({
            client_id: clienteGoogle, use_fedcm_for_button: true,
            button_auto_select: false, auto_select: false,
            callback: function (resposta) {
              var d = dialogo;
              if (!d || !resposta || (resposta.state && resposta.state !== d.estado)) return;
              if (!resposta.state && !d.escolhendo) return;
              d.escolhendo = false;
              if (resposta.credential) entrar(d, resposta.credential);
              else d.erro.textContent = 'Escolha uma conta Google para continuar.';
            }
          });
          resolve(id);
        } catch (_) { falhou(); }
      }
      if (window.google?.accounts?.id) { pronto(); return; }
      script = document.createElement('script');
      script.async = true;
      script.src = 'https://accounts.google.com/gsi/client?hl=pt-BR';
      script.onload = pronto;
      script.onerror = falhou;
      document.head.appendChild(script);
    }).catch(function (e) { biblioteca = null; throw e; });
    return biblioteca;
  }

  async function mostrarGoogle(d) {
    try {
      var id = await carregarGoogle();
      if (dialogo !== d) return;
      d.google.textContent = '';
      id.renderButton(d.google, {
        type: 'standard', size: 'large', theme: 'outline', text: 'signin_with',
        locale: 'pt-BR', width: Math.min(374, d.google.clientWidth || 260), state: d.estado,
        click_listener: function () {
          if (dialogo !== d || d.ocupado) return;
          ++d.tentativa;
          d.escolhendo = true;
          d.erro.textContent = '';
          d.info.textContent = 'Escolha a conta autorizada. Se a lista não aparecer, tente a outra opção.';
        }
      });
    } catch (_) {
      if (dialogo !== d) return;
      d.google.hidden = true;
      d.botao.className = '';
      d.botao.textContent = 'Entrar com Google';
      d.aviso.textContent = 'O seletor não carregou. Use a janela do Google ou volte e tente em outra rede.';
    }
  }

  function mensagem(c) {
    switch (c) {
      case 'auth/popup-blocked': return 'O navegador bloqueou a janela. Use o primeiro botão do Google ou permita pop-ups para este site.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request': return 'O login não terminou. Se apareceu uma aba em branco, feche só essa aba e use o primeiro botão do Google.';
      case 'auth/unauthorized-domain': return 'Este endereço não está autorizado para entrar com Google. Abra o site oficial do Mosaico Card.';
      case 'auth/network-request-failed':
      case 'unavailable':
      case 'deadline-exceeded': return 'Não foi possível conectar. Confira a internet ou troque de rede e tente de novo.';
      case 'permission-denied': return 'Não foi possível confirmar o acesso de mestre. Confira se escolheu a conta autorizada.';
      case 'auth/web-storage-unsupported': return 'Abra o jogo em uma aba normal do navegador, com os dados do site permitidos.';
      default: return 'O login não foi concluído. Tente a outra opção do Google ou recarregue a página.';
    }
  }

  // A alternativa por janela continua disponível caso o seletor não funcione.
  // Em ambos os caminhos, preserve o UID anônimo quando o vínculo for possível.
  async function autenticar(auth, token, vigente) {
    var atual = auth.currentUser, Google = window.firebase.auth.GoogleAuthProvider;
    var credencial = token ? Google.credential(token) : null;
    var provedor;
    if (!token) {
      provedor = new Google();
      provedor.setCustomParameters?.({prompt:'select_account'});
    }
    if (atual && atual.isAnonymous) {
      try {
        return await (token ? atual.linkWithCredential(credencial) : atual.linkWithPopup(provedor));
      } catch (e) {
        if (!vigente() || !['auth/credential-already-in-use','auth/email-already-in-use'].includes(e.code)) throw e;
        credencial = e.credential || credencial;
        if (!credencial) throw e;
      }
    }
    return credencial ? auth.signInWithCredential(credencial) : auth.signInWithPopup(provedor);
  }

  function liberar(d) {
    clearTimeout(d.timer);
    d.botao.disabled = d.ocupado = d.google.inert = false;
    d.info.textContent = '';
  }
  async function entrar(d, token) {
    if (d !== dialogo || d.ocupado) return;
    var auth = fb().auth, tentativa = ++d.tentativa;
    function vigente() { return d === dialogo && tentativa === d.tentativa; }
    d.erro.textContent = '';
    if (!auth || !fb().db || !window.firebase?.auth?.GoogleAuthProvider) {
      d.erro.textContent = 'O serviço de login não carregou. Confira a conexão e recarregue a página.';
      return;
    }
    d.escolhendo = false;
    d.botao.disabled = d.ocupado = d.google.inert = true;
    d.info.textContent = token ? 'Validando a conta…' : 'Abrindo o Google… Se a aba ficar em branco, feche-a e volte aqui.';
    // Libere os controles se o navegador não informar o fechamento da janela.
    // Um retorno lento ainda vale até a pessoa cancelar ou iniciar outra tentativa.
    d.timer = setTimeout(function () {
      if (!vigente()) return;
      liberar(d);
      d.erro.textContent = token || d.google.hidden
        ? 'O login está demorando. Confira a conexão e tente novamente.'
        : 'Se a outra aba ficou em branco, feche-a e tente o primeiro botão do Google.';
    }, 15000);
    try {
      var user = (await autenticar(auth, token, vigente)).user;
      if (!vigente() || user.uid !== auth.currentUser?.uid) return;
      d.erro.textContent = '';
      d.info.textContent = 'Conferindo o acesso de mestre…';
      var permitido;
      try { permitido = await naLista(user); }
      catch (e) {
        if (e.code !== 'permission-denied') throw e;
        permitido = false;
      }
      if (!vigente() || user.uid !== auth.currentUser?.uid) return;
      if (!permitido) {
        autorizado = null;
        d.erro.textContent = mensagem('permission-denied');
        // Não deixe uma conta recusada conectada em um celular compartilhado.
        await auth.signOut();
        if (!auth.currentUser) {
          var anon = (await auth.signInAnonymously()).user;
          if (auth.currentUser?.uid === anon.uid) avisarUid(anon);
        }
        return;
      }
      autorizado = user.uid;
      avisarUid(user);
      fechar();
      d.continuar();
    } catch (e) {
      if (vigente()) {
        d.erro.textContent = d.google.hidden && e?.code?.includes('popup')
          ? 'A janela do Google não concluiu o login. Volte e tente de novo em outra rede.'
          : mensagem(e?.code);
      }
    } finally {
      if (vigente()) liberar(d);
    }
  }

  function fechar() {
    if (!dialogo) return;
    clearTimeout(dialogo.timer);
    dialogo.raiz.remove();
    dialogo = null;
  }
  function pedir(continuar) {
    css(); fechar();
    var g = document.createElement('div'); g.id = 'mcMestre';
    g.setAttribute('role','dialog'); g.setAttribute('aria-modal','true'); g.setAttribute('aria-labelledby','mcMestreTitulo');
    g.innerHTML = '<div class="cx"><small>Mosaico Card · área do mestre</small><h2 id="mcMestreTitulo">Abrir uma sala</h2>'
      + '<p>Escolha a conta Google autorizada para abrir salas. Quem vai jogar entra pelo código ou QR da sala.</p>'
      + '<div id="mcMestreGoogle">Carregando o seletor do Google…</div>'
      + '<div id="mcMestreAviso" role="status"></div>'
      + '<button type="button" id="mcMestreBtn" class="sec">Abrir Google em outra janela</button>'
      + '<div id="mcMestreInfo" role="status"></div><div class="erro" id="mcMestreErro" role="alert"></div>'
      + '<button type="button" class="sec" id="mcMestreVoltar">Voltar</button></div>';
    document.body.appendChild(g);
    var d = dialogo = {
      raiz:g, estado:'mestre-' + (++sequencia), tentativa:0, continuar:continuar,
      google:g.querySelector('#mcMestreGoogle'), botao:g.querySelector('#mcMestreBtn'),
      info:g.querySelector('#mcMestreInfo'), aviso:g.querySelector('#mcMestreAviso'), erro:g.querySelector('#mcMestreErro')
    };
    d.botao.onclick = function () { entrar(d); };
    g.querySelector('#mcMestreVoltar').onclick = fechar;
    mostrarGoogle(d);
  }
  // O acesso às mesas e a manutenção usam a mesma conferência da lista de mestres.
  function conferirSessao() {
    var a = fb().auth, u = a && a.currentUser;
    if (!u || u.isAnonymous || !u.email) { autorizado = null; verificando = null; return Promise.resolve(false); }
    if (verificando && verificando.uid === u.uid) return verificando.resultado;
    if (autorizado !== u.uid) autorizado = null;
    var consulta = { uid: u.uid };
    verificando = consulta;
    consulta.resultado = naLista(u).then(function (ok) {
      if (a.currentUser?.uid !== u.uid || verificando !== consulta) return false;
      autorizado = ok ? u.uid : null;
      return ok;
    }).catch(function () { return false; }).finally(function () {
      if (verificando === consulta) verificando = null;
    });
    return consulta.resultado;
  }
  fb().verificarMestre = conferirSessao;
  document.addEventListener('mc-fb-ready', conferirSessao);
  /* Fase de captura: corre antes do clique do jogo e o barra quando a conta não é de mestre. */
  document.addEventListener('click', function (ev) {
    var alvo = ev.target && ev.target.closest && ev.target.closest('#btn-abrir-mesa, #btn-abrir-com-mesa');
    if (!alvo || (autorizado && autorizado === fb().auth?.currentUser?.uid)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    pedir(function () { alvo.click(); });
  }, true);
})();
