import assert from 'node:assert/strict';
import { abrir, click, fill, jogar, flush, ate } from './mesa-dom.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
class Servidor {
 consultasSalas=[];
 constructor(){this.docs=new Map([['config/mestres',{emails:['mestre@example.test']}]]);this.listeners=new Map();this.collectionListeners=new Map();this.fila=Promise.resolve();this.agora=Date.now();}
 ref(path){const server=this;return {path,id:path.split('/').pop(),collection:n=>server.collection(path+'/'+n),
 get:async()=>server.snap(path),set:async data=>server.gravar(path,data),update:async data=>server.gravar(path,{...server.docs.get(path),...data}),delete:async()=>server.apagar(path),
 onSnapshot(fn){const conjunto=server.listeners.get(path)||new Set();conjunto.add(fn);server.listeners.set(path,conjunto);queueMicrotask(()=>fn(server.snap(path)));return()=>conjunto.delete(fn);}};}
 collection(path,opcoes={}){const server=this;return {
   doc:id=>server.ref(path+'/'+id),
   where(campo,op,valor){assert.equal(op,'==');return server.collection(path,{...opcoes,campo,valor});},
   startAfter:doc=>server.collection(path,{...opcoes,depois:doc.id}),
   limit:n=>server.collection(path,{...opcoes,limite:n}),
   get:async origem=>{
     if(!path.includes('/'))server.consultasSalas.push({path,...opcoes,source:origem?.source});
     return server.query(path,opcoes);
   },
   onSnapshot(fn){const set=server.collectionListeners.get(path)||new Set();set.add(fn);server.collectionListeners.set(path,set);queueMicrotask(()=>fn(server.query(path)));return()=>set.delete(fn);}
 };}
 query(path,{limite=Infinity,campo,valor,depois=''}={}){
   const docs=[];
   // O cursor ordena por ID mesmo quando o último documento da página já foi apagado.
   for(const p of [...this.docs.keys()].sort()){
     if(!p.startsWith(path+'/')||p.slice(path.length+1).includes('/')||p<=path+'/'+depois)continue;
     if(campo&&this.docs.get(p)[campo]!==valor)continue;
     docs.push(this.snap(p));
     if(docs.length>=limite)break;
   }
   return {docs,empty:!docs.length,size:docs.length,forEach:fn=>docs.forEach(fn)};
 }
 snap(path){const ref=this.ref(path),value=this.docs.get(path);return {id:ref.id,ref,exists:value!==undefined,data:()=>value===undefined?undefined:clone(value)};}
 notificar(path){for(const fn of this.listeners.get(path)||[])queueMicrotask(()=>fn(this.snap(path)));const col=path.slice(0,path.lastIndexOf('/'));for(const fn of this.collectionListeners.get(col)||[])queueMicrotask(()=>fn(this.query(col)));}
 gravar(path,data){this.docs.set(path,clone(data));this.notificar(path);}
 apagar(path){this.docs.delete(path);this.notificar(path);}
 batch(){
   const apagar=[];
   return {delete(ref){apagar.push(ref.path);return this;},commit:async()=>{for(const path of apagar)this.apagar(path);}};
 }
 db(){return {collection:n=>this.collection(n),batch:()=>this.batch(),runTransaction:fn=>{const p=this.fila.then(async()=>{const writes=[];const out=await fn({get:async ref=>this.snap(ref.path),set:(ref,d)=>writes.push([ref.path,d]),delete:ref=>writes.push([ref.path,undefined]),update:(ref,d,value)=>{const original=this.docs.get(ref.path);if(d?.segments){const [a,b]=d.segments;writes.push([ref.path,{...original,[a]:{...original[a],[b]:value}}]);}else writes.push([ref.path,{...original,...d}]);}});for(const [p,d]of writes)d===undefined?this.apagar(p):this.gravar(p,d);if(this.falharDepois){this.falharDepois=false;const e=new Error('Resposta de rede perdida');e.code='unavailable';throw e;}return out;});this.fila=p.catch(()=>{});return p;}};}
}
// O retorno do mestre verifica suas três edições antes de restaurar a sessão local.
{
 const server=new Servidor();
 server.agora=Date.UTC(2027,0,1,14,0,0);
 const limite=server.agora-3600000, antiga=limite-60000, recente=server.agora-10000;
 const timestamp=ms=>({seconds:Math.floor(ms/1000),nanoseconds:(ms%1000)*1000000});
 const presenca=visto=>({aba:'aba-do-jogador',visto,ate:visto+30000});
 function sala(edicao,codigo,campos={}){
   const path='salas-'+edicao+'/'+codigo, mestre=campos.mestre||'mestre';
   server.docs.set(path,{
     codigo,mestre,criado:antiga,ativa:true,fase:'lobby',schemaVersion:3,autoridade:'mestre',
     jogadores:[{id:mestre,nome:'Mestre',pronto:true},{id:'assento',authUid:'jogador',nome:'Ana',pronto:true}],
     ordem:[mestre,'assento'],vinculos:{[mestre]:mestre,jogador:'assento'},presencas:{},
     config:{edicao,modalidade:'classica',duracao:'padrao',tempoPorJogada:45},pautaId:null,snap:null,...campos
   });
   return path;
 }
 // As duas páginas de NT se encontram justo no ID de uma sala que será removida.
 for(let i=0;i<24;i++)sala('nt','A'+String(i).padStart(5,'0'),{criado:recente});
 const expiradas=[
   sala('nt','B00025',{criado:limite-1}),
   sala('nt','B00026',{ultimaAtividade:timestamp(limite-1)}),
   sala('cinema','VELHA1',{criado:timestamp(antiga)}),
   sala('lugares','VELHA1',{presencas:{assento:presenca(antiga)}})
 ];
 for(const path of expiradas){
   server.docs.set(path+'/pedidos/jogador',{resultado:{ok:true}});
   server.docs.set(path+'/pulsos/jogador',presenca(antiga));
   server.docs.set(path+'/respostasFinais/jogador',{respostas:{}});
 }
 sala('cinema','LIMITE',{criado:limite});
 sala('cinema','UMAHOR',{ultimaAtividade:timestamp(limite)});
 sala('cinema','ATIVAS',{ultimaAtividade:timestamp(recente)});
 sala('lugares','VISTOS',{presencas:{assento:presenca(recente)}});
 const pulsante=sala('lugares','PULSOS',{presencas:{assento:presenca(antiga)}});
 server.docs.set(pulsante+'/pulsos/jogador',presenca(recente));
 const outra=sala('cinema','OUTROS',{mestre:'outro-mestre'});
 server.docs.set(outra+'/pedidos/jogador',{resultado:{ok:true}});
 const preservados=[...server.docs].filter(([p])=>!expiradas.some(s=>p===s||p.startsWith(s+'/')));
 const visitante=await abrir(server,'cinema','visitante');
 assert.deepEqual(server.consultasSalas,[],'O jogador convidado não consulta listas de salas');
 visitante.close();
 const chave='mc:sessao:v3:cinema';
 const mestre=await abrir(server,'cinema','mestre',{google:true,storage:{[chave]:JSON.stringify({codigo:'VELHA1',playerId:'mestre'})}});
 await flush();
 assert.equal(mestre.w.MC_SALA.codigo,null,'A restauração não deve reativar uma sala expirada');
 assert.equal(mestre.w.localStorage.getItem(chave),null);
 for(const q of server.consultasSalas){
   assert.equal(q.campo,'mestre');assert.equal(q.valor,'mestre');
   assert.equal(q.source,'server');assert.equal(q.limite,25);
 }
 assert.ok(server.consultasSalas.some(q=>q.path==='salas-nt'&&q.depois==='B00025'),'Segue o cursor para a próxima página');
 for(const path of expiradas){
   assert.ok(![...server.docs.keys()].some(p=>p===path||p.startsWith(path+'/')),'Remove a sala expirada e suas subcoleções em '+path);
 }
 for(const [path,dados] of preservados)assert.deepEqual(server.docs.get(path),dados,'Preserva '+path);
 assert.deepEqual(mestre.erros,[]);mestre.close();
 console.log('ok inatividade superior a 1h, limite exato, presenças, pulsos, paginação e outros mestres');
}
// Ao associar uma conta autorizada ao convidado, a autenticação deve prosseguir no primeiro clique.
{
 const server=new Servidor(), app=await abrir(server,'cinema','convidado');
 const {w,auth}=app;
 w.firebase.auth.GoogleAuthProvider=class {};
 auth.currentUser.linkWithPopup=async()=>{
  auth.currentUser={uid:'convidado',isAnonymous:false,emailVerified:true,email:'mestre@example.test'};
  return {user:auth.currentUser};
 };
 click(app,'#btn-abrir-mesa');click(app,'#mcMestreBtn');await flush();
 assert.equal(w.document.querySelector('#mcMestre'),null);
 assert.equal(w.document.querySelector('#modal-mestre').hidden,false);
 assert.equal(server.consultasSalas.length,3);
 assert.ok(server.consultasSalas.every(q=>q.valor==='convidado'));
 app.close();console.log('ok acesso do mestre após login pelo Google com o mesmo UID');
}
// Login direto com o botão Google. O provedor e a rede são simulados.
{
 async function testarLogin(edicao,cenario){
  const server=new Servidor(), app=await abrir(server,edicao,'visitante');
  const {w,auth}=app, q=sel=>w.document.querySelector(sel);
  const chamadas=[], cred={providerId:'google.com'}, anonimo=auth.currentUser;
  let config,botao,alvo;
  const falha=code=>Object.assign(new Error(code),{code});
  function autenticar(uid){
   const email=cenario==='recusada'?'outra@example.test':'mestre@example.test';
   auth.currentUser={uid,isAnonymous:false,emailVerified:true,email,getIdToken:async()=> 'simulado'};
   return {user:auth.currentUser};
  }
  w.google={accounts:{id:{
   initialize(opcoes){config=opcoes;},
   renderButton(elemento,opcoes){alvo=elemento;botao=opcoes;},
   cancel(){},disableAutoSelect(){}
  }}};
  w.firebase.auth.GoogleAuthProvider=class {
   static credential(token){chamadas.push(['token',token]);return cred;}
  };
  anonimo.linkWithCredential=async c=>{
   chamadas.push(['vincular',c]);
   if(cenario==='existente')throw falha('auth/credential-already-in-use');
   if(cenario==='rede')throw falha('auth/network-request-failed');
   return autenticar('visitante');
  };
  auth.signInWithCredential=async c=>{chamadas.push(['entrar',c]);return autenticar('mestre');};
  auth.signOut=async()=>{auth.currentUser=null;};
  auth.signInAnonymously=async()=>{auth.currentUser=anonimo;return {user:anonimo};};
  if(cenario==='negada'){
   const ref=server.ref.bind(server);
   server.ref=path=>path==='config/mestres'?{...ref(path),get:async()=>{throw falha('permission-denied');}}:ref(path);
  }
  try{
   click(app,'#btn-abrir-mesa');await flush();
   assert.ok(config?.client_id && typeof config.callback==='function','Login Google inicializado');
   assert.equal(config.use_fedcm_for_button,true);
   assert.equal(config.button_auto_select,false);
   assert.ok(alvo?.isConnected && botao?.state,'Botão associado à tentativa atual');
   assert.equal(q('#modal-mestre').hidden,true);
   assert.deepEqual(chamadas,[],'A abertura do diálogo não escolhe conta');
   const resposta={credential:'teste',state:botao.state};
   if(cenario==='cancelada')click(app,'#mcMestreVoltar');
   config.callback(resposta);await flush();
   const sucesso=cenario==='novo'||cenario==='existente';
   if(cenario==='cancelada'){
    assert.deepEqual(chamadas,[],'Um retorno tardio após Voltar deve ser ignorado');
    assert.equal(q('#mcMestre'),null);
   }else{
    assert.deepEqual(chamadas,[['token','teste'],['vincular',cred],...(cenario==='existente'?[['entrar',cred]]:[])]);
    if(sucesso){
     const uid=cenario==='existente'?'mestre':'visitante';
     assert.equal(w.MC_FB.uid,uid);
     assert.equal(q('#mcMestre'),null);
     assert.equal(server.consultasSalas.length,3);
     assert.ok(server.consultasSalas.every(x=>x.valor===uid));
    }else{
     assert.ok(q('#mcMestreErro')?.textContent.trim(),'Falha visível para '+cenario);
     assert.equal(q('#mcMestreBtn').disabled,false,'A alternativa de acesso deve continuar disponível');
    }
   }
   assert.equal(q('#modal-mestre').hidden,!sucesso,'Configuração protegida em '+cenario);
   if(!sucesso)assert.deepEqual(server.consultasSalas,[],'Sem limpeza de salas quando o acesso falha');
   if(cenario==='negada'||cenario==='recusada')assert.equal(auth.currentUser.isAnonymous,true);
   assert.deepEqual([...server.docs.keys()],['config/mestres'],'O login nunca cria uma sala automaticamente');
   assert.deepEqual(app.erros,[]);
  }finally{app.close();}
 }
 for(const edicao of ['nt','cinema','lugares'])await testarLogin(edicao,'novo');
 for(const cenario of ['existente','recusada','negada','cancelada','rede'])await testarLogin('lugares',cenario);
 console.log('ok login direto nas três edições, conta existente, recusa, permissão, cancelamento e falha de rede');
}

// Uma aba vazia pode fechar ou permanecer sem resposta. Em ambos os casos deve ser possível tentar de novo.
{
 const server=new Servidor(), app=await abrir(server,'lugares','visitante');
 const {w,auth}=app, q=sel=>w.document.querySelector(sel);
 try {
  click(app,'#btn-abrir-mesa');click(app,'#mcMestreBtn');
  assert.match(q('#mcMestreErro').textContent,/não carregou/);
  w.firebase.auth.GoogleAuthProvider=class {setCustomParameters(o){assert.equal(o.prompt,'select_account');}};
  auth.currentUser.linkWithPopup=async()=>{throw {code:'auth/popup-closed-by-user'};};
  click(app,'#mcMestreBtn');await flush();
  assert.match(q('#mcMestreErro').textContent,/aba em branco/);
  assert.equal(q('#mcMestreBtn').disabled,false);
  let expirar,concluir;
  const temporizador=w.setTimeout.bind(w);
  w.setTimeout=(fn,ms,...args)=>ms===15000?(expirar=fn,0):temporizador(fn,ms,...args);
  auth.currentUser.linkWithPopup=()=>new Promise(resolve=>{concluir=resolve;});
  click(app,'#mcMestreBtn');
  assert.equal(q('#mcMestreBtn').disabled,true);
  expirar();
  assert.equal(q('#mcMestreBtn').disabled,false);
  click(app,'#mcMestreVoltar');
  click(app,'#btn-abrir-mesa');
  auth.currentUser={uid:'visitante',isAnonymous:false,emailVerified:true,email:'mestre@example.test'};
  concluir({user:auth.currentUser});await flush();
  assert.ok(q('#mcMestre'),'O login cancelado não afeta o novo diálogo');
  assert.equal(q('#modal-mestre').hidden,true);
  assert.deepEqual(server.consultasSalas,[]);
  assert.deepEqual(app.erros,[]);
 }finally{app.close();}
 console.log('ok SDK ausente, aba fechada, espera sem resposta e cancelamento antes do retorno');
}

// Alternativas de Lugares: uma nova semente por partida, sem mutar o banco.
// UUIDs controlados tornam a regressão determinística (o relógio permanece parado).
{
 const server=new Servidor(), app=await abrir(server,'lugares','teste-offline');
 const w=app.w, e=w.MC_GAME_ENGINE, banco=w.MC_LUGARES_BANK;
 const caso=banco.byId[banco.order[0]], original=JSON.stringify(caso);
 const jogadores=[{id:'teste-offline',nome:'Um'},{id:'dois',nome:'Dois'}];
 let numero=0;
 Object.defineProperty(w.crypto,'randomUUID',{configurable:true,value:()=>`partida-teste-${++numero}`});
 const ordens=new Set();
 for(let i=0;i<8;i++){
   e.iniciarPartida(caso,{tempoPorJogada:45,duracao:'padrao'},jogadores);
   const dados=clone(e.dados()), snap=clone(w.MC_GAME.snapshotEstado());
   assert.equal(snap.sementeAlternativas,`partida-teste-${i+1}`);
   assert.equal(dados.caso.sementeAlternativas,snap.sementeAlternativas);
   ordens.add(JSON.stringify(dados.campos.map(c=>c.opcoes.map(o=>o.id))));
   for(const campo of dados.campos){
     const fonte=caso.fields.find(f=>f.id===campo.id);
     assert.equal(campo.resposta,fonte.respostaId);
     assert.deepEqual(campo.opcoes.map(o=>o.id).sort(),clone(fonte.opcoes.map(o=>o.id)).sort());
   }
   // Protocolo 3 restaura o caso já normalizado, sem embaralhar novamente.
   e.carregarCaso(dados.caso);
   assert.deepEqual(clone(e.dados().campos),dados.campos);
   // Salas legadas reconstroem a mesma ordem usando a semente do snapshot.
   e.carregarCaso(caso,'outra-semente');
   w.MC_GAME.receberSala({pautaId:caso.id,fase:'deal',snap,jogadores,ordem:jogadores.map(j=>j.id),
     bankIdentity:{namespace:banco.namespace,catalogVersion:banco.catalogVersion,schemaVersion:banco.schemaVersion}});
   assert.deepEqual(clone(e.dados().campos),dados.campos);
 }
 assert.ok(ordens.size>1,'Repetir o mesmo lugar em partidas novas varia as alternativas');
 // Sem randomUUID, nem relógio parado e PRNG repetido reutilizam a semente local.
 Object.defineProperty(w.crypto,'randomUUID',{configurable:true,value:undefined});
 w.Math.random=()=>0.25;
 e.iniciarPartida(caso,{tempoPorJogada:45,duracao:'padrao'},jogadores);
 const primeiraSemente=e.state.sementeAlternativas;
 e.iniciarPartida(caso,{tempoPorJogada:45,duracao:'padrao'},jogadores);
 assert.notEqual(e.state.sementeAlternativas,primeiraSemente);
 // Snapshots anteriores à semente conservam o embaralhamento antigo.
 e.carregarCaso(caso);const ordemLegada=clone(e.dados().campos);
 const antigo=clone(w.MC_GAME.snapshotEstado());delete antigo.sementeAlternativas;
 e.carregarCaso(caso,'outro-jogo');
 w.MC_GAME.receberSala({pautaId:caso.id,fase:'deal',snap:antigo,jogadores,ordem:jogadores.map(j=>j.id),
   bankIdentity:{namespace:banco.namespace,catalogVersion:banco.catalogVersion,schemaVersion:banco.schemaVersion}});
 assert.deepEqual(clone(e.dados().campos),ordemLegada);
 assert.equal(w.MC_GAME.snapshotEstado().sementeAlternativas,null,'Restaurar snapshot antigo não republica a semente de outra partida');
 assert.equal(JSON.stringify(caso),original,'O catálogo editorial não é embaralhado nem alterado');
 e.carregarCaso('bussola');
 assert.deepEqual(clone(e.dados().campos),clone(w.MC_CASOS.bussola.campos),'A demonstração mantém seu roteiro');
 await flush();assert.deepEqual(app.erros,[]);app.close();
 console.log('ok alternativas Lugares: novas partidas, snapshot, legado, demonstração e banco imutável');
}
for(const [edicao, modo] of [['cinema'], ['nt', 'devocional'], ['nt', 'pastor'], ['lugares','viajante'], ['lugares','geografo']]){
 const server=new Servidor();let master=await abrir(server,edicao,'mestre',{google:true}),player=await abrir(server,edicao,'pessoa');
 assert.equal(master.auth.anonimos,0,'Refresh não substitui a identidade Google');
 click(master,'#btn-abrir-mesa');await flush();assert.equal(master.w.document.querySelector('#modal-mestre').hidden,false);
 fill(master,'[name=modalidade][value=maratonar]','maratonar');master.w.document.querySelector('[name=modalidade][value=maratonar]').checked=true;
 if(edicao==='nt'&&modo) click(master,'[name=modo-nt][value='+modo+']');
 if(edicao==='lugares') {const input=master.w.document.querySelector('[name=sessao-perfil][value='+modo+']');input.checked=true;input.dispatchEvent(new master.w.Event('change',{bubbles:true}));}
 if(edicao==='lugares') {
   const q=sel=>master.w.document.querySelector(sel);
   q('#sessao-lugares [data-territorio=todos]').click();
   assert.equal(q('#btn-abrir-com-mesa').disabled,true,'Sem seleção não cria sala');
   assert.equal(q('#sessao-lugares [data-territorio=norte]').disabled,false,'A região Norte possui destino jogável');
   q('#sessao-lugares [data-territorio=centro-oeste]').click();
   assert.match(q('#sessao-lugares .lugares-disponiveis').textContent,/30 lugares/);
   q('#sessao-lugares [data-territorio=brasil]').click();
   assert.match(q('#sessao-lugares .lugares-disponiveis').textContent,/144 lugares/);
   q('#sessao-lugares [data-territorio=america]').click();
   assert.match(q('#sessao-lugares .lugares-disponiveis').textContent,/174 lugares/);
   q('#sessao-lugares [data-territorio=todos]').click();
 }
 click(master,'#btn-abrir-com-mesa');await flush();fill(master,'#nome','Mestre de teste');click(master,'#btn-entrar-mesa');await flush();
 const codigo=master.w.MC_SALA.codigo;assert.ok(codigo);assert.equal(master.w.MC_SALA.fase,'lobby');
 const caminho='salas-'+edicao+'/'+codigo;
 assert.equal(server.docs.get(caminho)?.config.edicao,edicao,'Cada edição cria a sala na própria coleção');
 assert.equal(player.w.MC_SALA.ref(codigo).path,caminho);
 assert.ok(master.w.document.querySelector('#lobby-qr svg'),'O convite mostra o QR Code');
 const qr=master.w.MosaicoQR;
 let convite;
 master.w.MosaicoQR={svg(url,opcoes){convite=new URL(url);return qr.svg(url,opcoes);}};
 master.w.MC_SALA.pintar();
 master.w.MosaicoQR=qr;
 assert.equal(convite.pathname,player.w.location.pathname,'O QR abre a edição correta');
 assert.equal(convite.searchParams.get('sala'),codigo);
 if(edicao==='lugares') {
   const wrong=await abrir(server,'cinema','outra-edicao');click(wrong,'#btn-ir-entrar');fill(wrong,'#nome','Outra versão');fill(wrong,'#cod',codigo);click(wrong,'#btn-entrar-mesa');await flush();
   assert.match(wrong.w.document.querySelector('#entrar-status').textContent,/não encontrada|Esta sala é de Lugares/i);
   assert.equal(wrong.w.MC_SALA.codigo,null);
   assert.equal(master.w.MC_SALA.jogadores.length,1);wrong.close();
 }

 click(player,'#btn-ir-entrar');fill(player,'#nome','Pessoa de teste');fill(player,'#cod',codigo);click(player,'#btn-entrar-mesa');await flush();
 assert.equal(player.w.document.querySelector('.scene.active').id,'lobby');
 assert.equal(player.w.document.querySelector('#lobby-formato').hidden,true);
 if(edicao==='nt'&&modo) assert.equal(player.w.MC_SALA.config.modoNT,modo);
 if(edicao==='lugares') {
   assert.equal(player.w.MC_SALA.config.sessao.perfil,modo);
   const outro=modo==='viajante'?'geografo':'viajante';
   for(const perfil of [outro,modo]) {
     const input=master.w.document.querySelector('[name=lobby-perfil][value='+perfil+']');input.checked=true;input.dispatchEvent(new master.w.Event('change',{bubbles:true}));await flush();
     assert.equal(player.w.MC_SALA.config.sessao.perfil,perfil,'Troca no lobby sincroniza para os participantes');
   }
   master.w.document.querySelector('#lobby-lugares [data-territorio=brasil]').click();await flush();
   assert.deepEqual(clone(player.w.MC_SALA.config.sessao.territorios),['brasil']);
   master.w.document.querySelector('#lobby-lugares [data-territorio=todos]').click();await flush();
 }

 if(edicao==='cinema'||edicao==='lugares')assert.equal(player.w.document.querySelector('#lobby-sessao').hidden,true);
 assert.equal(player.w.document.querySelector('#assistencia'),null);
 click(master,'#btn-treino');await flush();
 assert.equal(master.w.MC_GAME_ENGINE.state.treino,true);assert.equal(player.w.MC_GAME_ENGINE.state.treino,true);
 assert.equal(master.w.MC_MESA.suaVez(),true);assert.equal(player.w.MC_MESA.suaVez(),true);
 const turn=player.w.MC_GAME_ENGINE.state.turnoId;
 click(player,'#treino-entendi');assert.equal(player.w.MC_GAME_ENGINE.state.turnoId,turn,'Entendi não passa a vez');
 assert.ok(master.w.document.querySelector('#deal.vez-do-jogador #pistas-box'));
 assert.ok(master.w.document.querySelector('#mesa-publica #monte-box'));
 assert.equal(master.w.document.querySelectorAll('#mesa-outros [data-jogador]').length,3);
 const primeira=master.w.MC_GAME_ENGINE.state.campos[0];
 await jogar(master,{tipo:'arriscar',campo:primeira.id,valor:primeira.resposta});assert.equal(master.w.MC_MESA.suaVez(),false);
 assert.equal(master.w.document.querySelector('#deal').classList.contains('vez-do-jogador'),false);
 // Recarrega a pessoa que ainda não escolheu: conserva identidade, pistas e vez.
 const salvo=player.save(),mao=clone(player.w.MC_GAME_ENGINE.state.maosPorJogador.pessoa);player.close();player=await abrir(server,edicao,'pessoa',salvo);
 assert.equal(player.w.MC_SALA.codigo,codigo);assert.deepEqual(clone(player.w.MC_GAME_ENGINE.state.maosPorJogador.pessoa),mao);assert.equal(player.w.MC_MESA.suaVez(),true);
 await jogar(player);
 // Automatizados fazem suas ações nas mesmas regras. Avanço de tempo abaixo da tolerância de desconexão.
 server.agora+=8100;await master.w.MC_MESA.conectar();await player.w.MC_MESA.conectar();master.w.MC_MESA.tick();await flush();server.agora+=8100;await master.w.MC_MESA.conectar();await player.w.MC_MESA.conectar();master.w.MC_MESA.tick();await flush();
 assert.equal(master.w.MC_GAME_ENGINE.state.vez,4);
 await jogar(master,{tipo:'passar'});await jogar(player);
 server.agora+=8100;await master.w.MC_MESA.conectar();await player.w.MC_MESA.conectar();master.w.MC_MESA.tick();await flush();server.agora+=8100;await master.w.MC_MESA.conectar();await player.w.MC_MESA.conectar();master.w.MC_MESA.tick();await flush();
 assert.equal(master.w.document.querySelector('.scene.active').id,'fechamento');
 assert.equal(player.w.document.querySelector('.scene.active').id,'fechamento');
 // No fechamento, a pausa automática aguarda a volta da pessoa que faltava.
 {
  const copia=clone(server.docs.get(caminho)), antes=copia.snap.fechamentoTerminaEm;
  // O servidor confirmou a última presença há mais de 30 segundos.
  Object.assign(copia.presencas.pessoa,{recebido:server.agora-30001,visto:server.agora-30001,ate:server.agora-1});
  server.gravar(caminho,copia);await flush();await master.w.MC_MESA.conectar();await flush();
  const pausa=server.docs.get(caminho).snap;
  assert.ok(pausa.pausado && pausa.pausaConexao);
  assert.equal(player.w.document.querySelector('#fechamento-concluir').disabled,true);
  server.agora+=4000;
  await player.w.MC_MESA.conectar();await flush();
  const voltou=server.docs.get(caminho).snap;
  assert.equal(voltou.pausado,false);
  assert.equal(voltou.fechamentoTerminaEm,antes+4000);
  assert.equal(player.w.document.querySelector('#fechamento-concluir').disabled,false);
 }
 click(player,'[data-final-campo]');await flush();
 click(player,'#fechamento-concluir');await flush();
 assert.equal(player.w.document.querySelector('#fechamento-concluir').disabled,true);
 click(master,'#fechamento-concluir');await flush();
 assert.equal(master.w.document.querySelector('.scene.active').id,'judge');
 assert.equal(player.w.document.querySelector('.scene.active').id,'judge');
 assert.equal(master.w.MC_GAME_ENGINE.state.ranking.length,4);
 click(master,'#voltar-demonstracao');await flush();assert.equal(player.w.MC_SALA.fase,'lobby');
 // Sala real inicia limpa: duas pessoas, sem os exemplos, saldo 12, sem treinamento.
 await master.w.MC_MESA.conectar();await player.w.MC_MESA.conectar();
 click(master,'#btn-iniciar-partida');await flush();
 assert.equal(master.w.MC_GAME_ENGINE.state.protocolo,3);assert.equal(master.w.MC_GAME_ENGINE.state.treino,false);assert.equal(player.w.MC_GAME_ENGINE.state.treino,false);
 assert.equal(master.w.MC_GAME_ENGINE.state.saldosPorJogador.pessoa,12);assert.equal(master.w.MC_SALA.ultimoDoc.ordem.length,2);
 for(const a of [master,player])assert.deepEqual(clone(a.w.MC_GAME_ENGINE.state.finaisProntos),{},'O treino não bloqueia a próxima resposta');
 if(modo){
   const id=master.w.MC_SALA.ultimoDoc.pautaId;
   if(edicao==='nt')assert.equal(id.endsWith('-devocional'),modo==='devocional');
   if(edicao==='lugares')assert.ok(id.endsWith('-'+modo));
   assert.equal(player.w.MC_GAME_ENGINE.dados().caso.id,id);
   if(edicao==='lugares') {
     const a=master.w.MC_GAME_ENGINE.dados().campos[0], b=player.w.MC_GAME_ENGINE.dados().campos[0];
     assert.ok(a.opcoes.length >= 8 && a.opcoes.length <= 24);
     assert.deepEqual(clone(a.opcoes),clone(b.opcoes),'A ordem das alternativas é igual para os jogadores');
     assert.equal(a.opcoes.filter(o=>o.id===a.resposta).length,1);
     click(master,'[data-verbo="arriscar"]');
     const acordeao=master.w.document.querySelector('#painel details[data-campo-acordeao]');
     assert.ok(acordeao);assert.equal(acordeao.open,false);
     assert.match(acordeao.querySelector('summary').textContent,/Campo/);
     acordeao.open=true;master.w.MC_GAME_ENGINE.render();
     assert.equal(master.w.document.querySelector('#painel details[data-campo-acordeao]').open,true,'O campo aberto permanece aberto após atualizar a mesa');
   }
 }
 // Resposta perdida após commit: o refresh reenvia a mesma operação sem duplicar o débito.
 click(master,'[data-verbo="comprar"]');click(master,'[data-monte-index="0"]');await flush();
 click(player,'[data-verbo="comprar"]');server.falharDepois=true;click(player,'[data-monte-index="0"]');await flush();
 const camposAntesRefresh=clone(player.w.MC_GAME_ENGINE.dados().campos);
 const saldoDepois=master.w.MC_GAME_ENGINE.state.saldosPorJogador.pessoa,antesRefresh=player.save();player.close();player=await abrir(server,edicao,'pessoa',antesRefresh);
 assert.equal(player.w.MC_GAME_ENGINE.state.saldosPorJogador.pessoa,saldoDepois);
 if(modo) assert.equal(player.w.MC_GAME_ENGINE.dados().caso.id,master.w.MC_SALA.ultimoDoc.pautaId);
 if(edicao==='lugares') assert.deepEqual(clone(player.w.MC_GAME_ENGINE.dados().campos),camposAntesRefresh,'Reconectar participante conserva a ordem das alternativas');
 assert.equal(player.w.sessionStorage.getItem('mc:sessao:v3:'+edicao+':pendente'),null);
 // Uma segunda aba não toma o lugar silenciosamente.
 let duplicada=await abrir(server,edicao,'pessoa',{storage:player.save().storage});
 assert.equal(duplicada.w.MC_MESA.suaVez(),false);assert.match(duplicada.w.document.querySelector('#conexao-mesa').textContent,/outra aba/);
 click(duplicada,'#conexao-mesa button');await flush();assert.equal(player.w.MC_MESA.suaVez(),false);assert.equal(duplicada.w.MC_MESA.suaVez(),true);
 player.close();player=duplicada;
 // Um estado antigo não desliga a aba que volta a ser confirmada pelo servidor.
 const corrente=clone(server.docs.get(caminho)), defasada=clone(corrente);
 delete defasada.presencas.pessoa;
 player.w.MC_SALA.aplicarDoc(defasada);assert.equal(player.w.MC_MESA.suaVez(),false);
 player.w.MC_SALA.aplicarDoc(corrente);assert.equal(player.w.MC_MESA.suaVez(),true);
 // Refresh do mestre preserva o papel e o snapshot; não inicia outra partida.
 const partida=master.w.MC_GAME_ENGINE.state.partidaId,masterSave=master.save();master.close();master=await abrir(server,edicao,'mestre',masterSave);
 assert.equal(master.w.MC_SALA.souMestre(),true);assert.equal(master.w.MC_GAME_ENGINE.state.partidaId,partida);assert.equal(master.auth.anonimos,0);
 if(edicao==='lugares') assert.deepEqual(clone(master.w.MC_GAME_ENGINE.dados().campos),camposAntesRefresh,'Reconectar mestre conserva a ordem das alternativas');
 click(master,'#btn-pausar');await flush();assert.equal(player.w.MC_GAME_ENGINE.state.pausado,true);
 await player.w.MC_MESA.conectar();await master.w.MC_MESA.conectar();await flush();
 assert.equal(server.docs.get(caminho).snap.pausado,true,'Pausa do mestre não volta sozinha');
 assert.equal(server.docs.get(caminho).snap.pausaConexao,false);
 click(master,'#btn-adicionar-tempo');await flush();click(master,'#btn-pausar');await flush();assert.equal(player.w.MC_GAME_ENGINE.state.pausado,false);
 // Ausência longa do mestre. Quem ficou na mesa aguarda. Ao voltar, conserva a vez e os relógios.
 const antesDaQueda=clone(server.docs.get(caminho).snap);
 const saveM=master.save();master.close();server.agora+=40000;await player.w.MC_MESA.conectar();assert.equal(player.w.MC_MESA.suaVez(),false);assert.equal(player.w.MC_MESA.aguardaMestre(),true);master=await abrir(server,edicao,'mestre',saveM);
 assert.equal(master.w.MC_GAME_ENGINE.state.pausado,false);
 assert.equal(master.w.MC_GAME_ENGINE.state.partidaId,partida);
 const depoisDaQueda=server.docs.get(caminho).snap;
 for (const key of ['turnoId','maosPorJogador','saldosPorJogador','ledger','escolhas'])assert.deepEqual(depoisDaQueda[key],antesDaQueda[key]);
 assert.equal(depoisDaQueda.turnoTerminaEm,antesDaQueda.turnoTerminaEm+30000);
 // As duas pessoas perdem conexão. A volta do mestre sozinha e os pulsos da aba antiga não bastam.
 server.agora+=40000;await master.w.MC_MESA.conectar();await flush();
 const parada=clone(server.docs.get(caminho));
 assert.equal(parada.snap.pausado,true);assert.equal(parada.snap.pausaConexao,true);
 assert.match(player.w.document.querySelector('#estado-acoes').textContent,/automática/);
 server.agora+=6000;
 const pulsoValido={aba:parada.presencas.pessoa.aba,visto:server.agora,ate:server.agora+30000};
 server.gravar(caminho+'/pulsos/pessoa',{...pulsoValido,aba:'anterior'});await flush();
 assert.equal(server.docs.get(caminho).snap.pausado,true);
 server.gravar(caminho+'/pulsos/pessoa',{...pulsoValido,ate:server.agora-1});await flush();
 assert.equal(server.docs.get(caminho).snap.pausado,true);
 server.gravar(caminho+'/pulsos/pessoa',pulsoValido);await flush();
 const apos=clone(server.docs.get(caminho).snap);
 assert.equal(apos.pausado,false);assert.equal(apos.revisao,parada.snap.revisao+1);
 assert.equal(apos.turnoTerminaEm,server.agora+parada.snap.pausaRestanteTurno);
 assert.equal(apos.partidaTerminaEm,server.agora+parada.snap.pausaRestantePartida);
 assert.equal(player.w.MC_GAME_ENGINE.state.pausado,false);
 server.gravar(caminho+'/pulsos/pessoa',pulsoValido);await flush();
 assert.deepEqual(server.docs.get(caminho).snap,apos,'Pulsos repetidos não duplicam a retomada');
 // Ao acordar o aparelho, o relógio pode disparar antes da primeira renovação da presença.
 server.agora=Math.max(server.agora+40000,apos.turnoTerminaEm+1000);
 master.w.MC_MESA.tick();await flush();
 const antesDoPulso=clone(server.docs.get(caminho).snap);
 assert.ok(antesDoPulso.pausado && antesDoPulso.pausaConexao);
 assert.equal(antesDoPulso.turnoId,apos.turnoId);
 await player.w.MC_MESA.conectar();await flush();
 const aoAcordar=server.docs.get(caminho).snap;
 assert.equal(aoAcordar.pausado,false);
 assert.equal(aoAcordar.turnoId,apos.turnoId);
 assert.equal(aoAcordar.turnoTerminaEm,server.agora+antesDoPulso.pausaRestanteTurno);
 console.log('ok reconexão de mestre e jogador, pausa manual, fechamento e pulso antigo — '+edicao);
 // Recuperação em outro aparelho: código de uso único reata o mesmo lugar, não cria jogador.
 master.w.MC_SALA.pintar();click(master,'[data-recuperar="pessoa"]');await ate(()=>!master.w.document.querySelector('#recuperacao-codigo').hidden);
 const token=master.w.document.querySelector('#recuperacao-codigo').textContent.split('uma vez: ')[1];assert.ok(token);
 const nova=await abrir(server,edicao,'identidade-nova');click(nova,'#btn-recuperar');fill(nova,'#recuperar-token',token);click(nova,'#recuperar-enviar');await ate(()=>nova.w.MC_SALA.playerId||nova.w.document.querySelector('#recuperar-erro').textContent);await flush();
 assert.equal(nova.w.MC_SALA.playerId,'pessoa');assert.equal(nova.w.MC_SALA.ultimoDoc.jogadores.length,2);
 assert.equal(nova.w.MC_GAME_ENGINE.state.saldosPorJogador.pessoa,saldoDepois);
 const intruso=await abrir(server,edicao,'outra-identidade');click(intruso,'#btn-recuperar');fill(intruso,'#recuperar-token',token);click(intruso,'#recuperar-enviar');await ate(()=>intruso.w.document.querySelector('#recuperar-erro').textContent);await flush();assert.match(intruso.w.document.querySelector('#recuperar-erro').textContent,/inválido|usado/);
 assert.equal(player.w.MC_MESA.suaVez(),false);
 // Um convidado com o relógio atrasado entra pelo mesmo lugar recuperado.
 // O servidor confirma presença e as duas escolhas permanecem no mesmo pedido,
 // mesmo com a notificação ao mestre retida até depois do prazo.
 {
  const db=master.w.MC_FB.db, relogio=master.w.MC_MESA;
  nova.w.Date.now=()=>server.agora-31000;
  await nova.w.MC_MESA.conectar();await flush();
  assert.equal(nova.w.MC_MESA.agoraSala(),server.agora);
  assert.ok(relogio.presente(server.docs.get(caminho),'pessoa'));
  assert.ok(await relogio.controle('encerrar-fase'));await flush();
  const estado=()=>server.docs.get(caminho).snap;
  assert.equal(estado().fase,'fechamento');
  server.agora=estado().fechamentoTerminaEm-1200;
  // Os pulsos continuam durante a espera, sem pular um período de 30 s.
  const dados=server.docs.get(caminho);
  for(const p of Object.values(dados.presencas))Object.assign(p,{visto:server.agora,recebido:server.agora,ate:server.agora+30000});
  server.gravar(caminho,dados);await flush();
  const canal=caminho+'/pedidos', assinantes=server.collectionListeners.get(canal);
  server.collectionListeners.delete(canal);
  const botoes=[...nova.w.document.querySelectorAll('[data-final-campo]')];
  const a=botoes[0],b=botoes.find(el=>el.dataset.finalCampo!==a.dataset.finalCampo);
  assert.ok(a&&b);a.click();await flush();
  server.agora+=950;
  assert.equal(b.disabled,false);b.click();await flush();
  const pedido=server.docs.get(canal+'/identidade-nova');
  const respostas={[a.dataset.finalCampo]:a.dataset.finalValor,[b.dataset.finalCampo]:b.dataset.finalValor};
  assert.deepEqual(JSON.parse(pedido.payload).respostas,respostas);
  assert.equal(estado().respostasFinais.pessoa,undefined);
  server.agora+=250;
  const run=db.runTransaction;
  db.runTransaction=async()=>{throw Object.assign(new Error('Rede indisponível'),{code:'unavailable'});};
  relogio.tick();await flush();db.runTransaction=run;
  assert.equal(estado().fase,'fechamento');
  server.agora+=1200;
  relogio.tick();await flush();
  assert.equal(estado().fase,'judge','O mestre tenta de novo automaticamente');
  assert.deepEqual(estado().respostasFinais.pessoa,respostas);
  assert.equal(server.docs.get(canal+'/identidade-nova').resultado.ok,true);
  const placar=clone(estado().ranking);
  assert.equal(placar.length,2);
  server.collectionListeners.set(canal,assinantes);
  server.notificar(canal+'/identidade-nova');relogio.tick();await flush();
  assert.deepEqual(estado().ranking,placar,'Uma entrega repetida não duplica os pontos');
  assert.deepEqual(clone(nova.w.MC_GAME_ENGINE.state.ranking),clone(master.w.MC_GAME_ENGINE.state.ranking));
  console.log('ok horário, dois toques, último segundo, apuração e nova tentativa automática — '+edicao);
 }
 // A limpeza só pode começar depois da confirmação na aba ativa do mestre.
 await assert.rejects(nova.w.MC_MESA.encerrarSala(),/aba ativa do mestre/);
 const mestreDuplicado=await abrir(server,edicao,'mestre',{storage:master.save().storage,google:true});
 await assert.rejects(mestreDuplicado.w.MC_MESA.encerrarSala(),/aba ativa do mestre/);mestreDuplicado.close();
 const outra='salas-'+(edicao==='nt'?'cinema':'nt')+'/'+codigo;
 const vizinha=caminho.slice(0,-6)+(codigo==='ABCDEF'?'UVWXYZ':'ABCDEF');
 const protegidos=['config/mestres',outra,outra+'/pedidos/pessoa',vizinha,vizinha+'/pulsos/pessoa'];
 for(const p of protegidos.slice(1))server.docs.set(p,{preservar:true});
 const antes=protegidos.map(p=>clone(server.docs.get(p)));
 // Mais de uma página de resultados, inclusive vínculos antigos ausentes do documento principal.
 for(let i=0;i<105;i++)server.docs.set(caminho+'/pedidos/antigo'+i,{resultado:{ok:true}});
 server.docs.set(caminho+'/pulsos/antigo',{visto:1});
 server.docs.set(caminho+'/respostasFinais/antigo',{respostas:{}});
 const registros=()=>[...server.docs.keys()].filter(p=>p===caminho||p.startsWith(caminho+'/'));
 const anteriores=registros();
 master.w.confirm=()=>false;click(master,'#btn-encerrar-sala');await flush();assert.equal(master.w.MC_SALA.codigo,codigo);
 assert.equal(server.docs.get(caminho).ativa,true);
 assert.deepEqual(registros(),anteriores,'Cancelar conserva a sala e todos os registros');
 master.w.confirm=()=>true;
 const historico=clone(master.w.MC_GAME_ENGINE.state.maosPorJogador);
 const eventos=[];
 const parar=server.ref(caminho).onSnapshot(doc=>eventos.push(doc.data()));
 click(master,'#btn-encerrar-sala');await flush();
 parar();
 const encerrada=eventos.find(d=>d?.ativa===false&&d.fase==='encerrada');
 assert.ok(encerrada,'A mesa recebe o encerramento antes da exclusão');
 assert.equal(encerrada.snap.fase,'encerrada');assert.deepEqual(encerrada.snap.maosPorJogador,historico);
 assert.deepEqual(registros(),[],'Sem sala nem subcoleções depois de encerrar');
 assert.deepEqual(protegidos.map(p=>server.docs.get(p)),antes,'Preserva outras mesas, outras edições e a lista de mestres');
 assert.equal(master.w.MC_SALA.codigo,null);assert.equal(nova.w.MC_SALA.codigo,null);
 // O resumo do mestre é independente da sala e não leva identidade ou conteúdo da partida.
 const painel=master.w.MCDiag,resumos=clone(painel.listar());
 assert.equal(resumos.length,1);
 assert.equal(nova.w.MCDiag.listar().length,0);
 assert.equal(player.w.MCDiag.listar().length,0);
 const [registro]=resumos;
 assert.equal(registro.edicao,edicao);
 assert.equal(registro.pico,2);
 assert.equal(registro.encerrada,true);
 assert.ok(registro.placar && registro.confirmacoes>0 && registro.pausasManuais>0);
 assert.ok(!JSON.stringify(registro).includes(codigo));
 assert.deepEqual(Object.keys(registro).sort(),
   'id inicio atualizado expira edicao pico confirmacoes totalMs maxMs lentas quedas voltas pausasRede retomadas pausasManuais pausaMs placar encerrada'.split(' ').sort());
 assert.ok(master.w.document.querySelector('#diag-go-rule'));
 assert.equal(registro.expira-registro.inicio,48*3600000);
 const agoraReal=server.agora;
 server.agora=registro.expira-1;assert.deepEqual(clone(painel.listar()),resumos);
 server.agora++;assert.equal(painel.listar().length,0);
 assert.equal(master.w.localStorage.getItem('mc:diagnostico:v1:'+registro.id),null);
 server.agora=agoraReal;
 console.log('ok diagnóstico anônimo no mestre, placar, limpeza e expiração — '+edicao);
 nova.close();intruso.close();
 assert.deepEqual(master.erros,[]);assert.deepEqual(player.erros,[]);
 master.close();player.close();console.log('ok integração DOM, sala, treino, refresh, duas abas e relógio — '+(modo||edicao));
}
// Uma falha após o encerramento deixa a sala bloqueada e uma referência para nova tentativa.
{
 const server=new Servidor(), mestre=await abrir(server,'cinema','mestre',{google:true});
 click(mestre,'#btn-abrir-mesa');await flush();click(mestre,'#btn-abrir-com-mesa');await flush();
 fill(mestre,'#nome','Mestre');click(mestre,'#btn-entrar-mesa');await flush();
 const codigo=mestre.w.MC_SALA.codigo, path='salas-cinema/'+codigo;
 server.docs.set(path+'/pedidos/primeiro',{resultado:{ok:true}});
 const batch=server.batch.bind(server);
 server.batch=()=>({...batch(),commit:async()=>{throw Error('Interrupção simulada');}});
 click(mestre,'#btn-lobby-voltar');await flush();
 const salvo=mestre.save();
 assert.equal(server.docs.get(path).ativa,false);
 assert.ok(server.docs.has(path+'/pedidos/primeiro'));
 assert.ok(Object.keys(salvo.storage).some(k=>k.endsWith(':limpar:mestre:'+codigo)));
 mestre.close();server.batch=batch;
 const retorno=await abrir(server,'cinema','mestre',salvo);await flush();
 assert.equal(server.docs.has(path),false);assert.equal(server.docs.has(path+'/pedidos/primeiro'),false);
 assert.ok(!Object.keys(retorno.save().storage).some(k=>k.includes(':limpar:')));retorno.close();
 // Uma tentativa antiga não apaga uma sala posterior com o mesmo código.
 server.docs.set(path,{codigo,mestre:'mestre',criado:server.agora+1000,ativa:false,fase:'encerrada'});
 const repetido=await abrir(server,'cinema','mestre',salvo);await flush();
 assert.ok(server.docs.has(path));repetido.close();
 console.log('ok recuperação da limpeza após interrupção e proteção de código reutilizado');
}
// Reabrir a mesma aba durante uma pausa não pode duplicar o evento.
for (const rede of [true,false]) {
 const server=new Servidor(),inicio=server.agora;
 let a=await abrir(server,'nt','mestre',{google:true});
 const sinal=(dt,rev,pausado,total)=>{
   server.agora=inicio+dt;
   const instante=server.agora;
   const d={ativa:true,fase:'deal',mestre:'mestre',jogadores:[{id:'mestre'}],
     presencas:{mestre:{visto:instante,ate:instante+30000}},
     snap:{fase:'deal',partidaId:'partida',revisao:rev,pausado,pausaConexao:pausado&&rede,pausaEm:inicio+8000,pausasMs:total}};
   a.w.MCDiag.observar(d,'nt',inicio,{},a.w.MC_MESA_CORE,instante);
 };
 sinal(0,1,false,0);sinal(8000,2,true,0);
 const salvo=a.save();a.close();a=await abrir(server,'nt','mestre',salvo);
 sinal(12000,2,true,0);sinal(16000,3,false,8000);
 a.w.MCDiag.confirmar('nt',inicio,[3000,3500,-20,NaN]);
 const [registro]=a.w.MCDiag.listar();
 assert.equal(registro.pausasRede,Number(rede));assert.equal(registro.pausasManuais,Number(!rede));
 assert.equal(registro.retomadas,Number(rede));assert.equal(registro.pausaMs,rede?8000:0);
 assert.equal(registro.confirmacoes,2);assert.equal(registro.lentas,1);assert.equal(registro.totalMs,6500);
 a.w.MCDiag.apagar(registro.id);sinal(17000,4,false,8000);assert.equal(a.w.MCDiag.listar().length,0);
 a.close();
}
console.log('ok diagnóstico ao recarregar durante pausas de conexão e pausas manuais');
// O documento da sala pode chegar primeiro, seguido por vários avisos com pulsos antigos.
{
 const server=new Servidor(),inicio=server.agora;
 const a=await abrir(server,'lugares','mestre',{google:true});
 const jogadores=Array.from({length:12},(_,i)=>({id:i===0?'mestre':'p'+i}));
 const amostra=(ms,ultimo,semSinal=false)=>{
   server.agora=inicio+ms;
   const presencas=Object.fromEntries(jogadores.map((j,i)=>[j.id,{aba:'a',visto:inicio+(i===0?ms:ultimo)}]));
   if(semSinal)presencas.p3.visto=inicio+45000;
   const d={ativa:true,fase:'deal',mestre:'mestre',jogadores,presencas};
   a.w.MCDiag.observar(d,'lugares',inicio,{},a.w.MC_MESA_CORE,server.agora);
 };
 amostra(0,0);amostra(43000,0);amostra(44000,0);amostra(45000,45000);
 const resumo=()=>a.w.MCDiag.listar()[0];
 assert.equal(resumo().quedas,1,'A queda do mestre não significa a queda dos demais');
 assert.equal(resumo().voltas,1);
 amostra(55000,55000,true);amostra(65000,65000,true);amostra(75000,75000,true);
 assert.equal(resumo().quedas,2,'Uma nova ausência continua detectável');
 assert.equal(resumo().voltas,1);amostra(78000,78000);
 assert.equal(resumo().voltas,2);
 a.close();
}
console.log('ok sinais entregues fora de ordem após a perda da conexão do mestre');
