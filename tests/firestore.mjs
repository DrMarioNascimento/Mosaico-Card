import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { abrir, click, fill, jogar, flush } from './mesa-dom.mjs';
firebase.firestore.setLogLevel('silent');
const ate=async teste=>{for(let n=0;n<750&&!teste();n++)await new Promise(r=>setTimeout(r,20));assert.ok(teste(),'O Firebase não confirmou a operação');};
const env=await initializeTestEnvironment({projectId:'demo-mosaico-qa',firestore:{host:'127.0.0.1',port:8085,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
const apps=[];
const colecoes={nt:'salas-nt',cinema:'salas-cinema',lugares:'salas-lugares'};
const subcolecoes=['pedidos','pulsos','respostasFinais'];
const emails=['mestre@example.test','outro-mestre@example.test'];
const expirar={ativa:false,fase:'encerrada',inatividade:true};
const doMestre=(db,col,uid='mestre',limite=25)=>db.collection(col).where('mestre','==',uid).limit(limite).get({source:'server'});
// A leitura administrativa no emulador distingue documentos apagados dos que só ficaram inacessíveis.
async function conferirLimpeza(db,path){
 const ref=db.doc(path);
 let apagada=false;
 const parar=ref.onSnapshot({includeMetadataChanges:true},doc=>{apagada=!doc.exists&&!doc.metadata.fromCache;});
 try { await ate(()=>apagada); }
 catch { assert.fail('A sala não foi removida: '+path); }
 finally { parar(); }
 for(const nome of subcolecoes)assert.ok((await ref.collection(nome).get()).empty,'Resíduos em '+path+'/'+nome);
}
try {
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>c.firestore().doc('config/mestres').set({emails}));
 const master=env.authenticatedContext('mestre',{email:'mestre@example.test',email_verified:true}).firestore();
 const outroMestre=env.authenticatedContext('outro-mestre',{email:emails[1],email_verified:true}).firestore();
 const semVerificacao=env.authenticatedContext('mestre',{email:emails[0],email_verified:false}).firestore();
 const foraDaLista=env.authenticatedContext('mestre',{email:'fora@example.test',email_verified:true}).firestore();
 const player=env.authenticatedContext('pessoa').firestore(),other=env.authenticatedContext('intruso').firestore(),anon=env.unauthenticatedContext().firestore();
 const modelo={schemaVersion:3,autoridade:'mestre',codigo:'RULES1',mestre:'mestre',criado:firebase.firestore.FieldValue.serverTimestamp(),fase:'lobby',ativa:true,config:{modalidade:'maratonar'},jogadores:[{id:'mestre',nome:'Mestre',forma:'n',pronto:true}],ordem:['mestre'],vinculos:{mestre:'mestre'},presencas:{},snap:null,pautaId:null};
 await assertFails(master.doc('salas/RULES1').set({...modelo,config:{...modelo.config,edicao:'nt'}}));
 for(const [edicao,col] of Object.entries(colecoes)){
  const room={...modelo,config:{...modelo.config,edicao},ultimaAtividade:firebase.firestore.FieldValue.serverTimestamp()};
  const path=col+'/RULES1';
  const errada=edicao==='cinema'?'lugares':'cinema';
  await assertFails(semVerificacao.doc(path).set(room));
  await assertFails(foraDaLista.doc(path).set(room));
  await assertFails(master.doc(path).set({...room,config:{...room.config,edicao:errada}}));
  await assertFails(player.doc(path).set(room));
  await assertSucceeds(master.doc(path).set(room));
  assert.deepEqual((await assertSucceeds(doMestre(master,col))).docs.map(doc=>doc.id),['RULES1']);
  await assertFails(master.collection(col).limit(25).get());
  await assertFails(doMestre(master,col,'mestre',26));
  await assertFails(doMestre(outroMestre,col));
  await assertFails(doMestre(player,col,'pessoa'));
  await assertFails(doMestre(foraDaLista,col));
  await assertFails(doMestre(semVerificacao,col));
  await assertFails(master.doc(path).update(expirar));
  await assertFails(master.doc(path).update({ultimaAtividade:firebase.firestore.Timestamp.fromMillis(1)}));
  await assertSucceeds(player.doc(path).get());
  await assertFails(master.doc(path).update({'config.edicao':errada}));
  await assertFails(master.doc(path).delete());
  await assertFails(anon.doc(path).get());await assertFails(player.collection(col).get());
  await assertFails(player.doc(path).update({config:{modalidade:'classica'}}));
  await assertFails(player.doc(path).update({snap:{protocolo:3,fase:'deal'},fase:'deal'}));
  await assertFails(player.doc(path).update({vinculos:{mestre:'mestre',pessoa:'mestre'}}));
  await assertFails(master.doc(path).update({mestre:'pessoa'}));
  await assertFails(master.doc(path).update({schemaVersion:2}));
  await assertFails(master.doc(path).update({autoridade:'livre'}));
  await assertFails(master.doc(path).update({fase:'invalida'}));
  await assertFails(master.doc(path).update({campoNovo:true}));
  await master.doc(path).update({jogadores:[...room.jogadores,{id:'pessoa',nome:'Ana',forma:'n',pronto:true}],ordem:['mestre','pessoa'],vinculos:{mestre:'mestre',pessoa:'pessoa'}});
  const visto=Date.now(),p={aba:'aba-pessoa',visto,ate:visto+30000};
  await assertSucceeds(player.doc(path).update({presencas:{pessoa:p}}));
  // Um UID pode conter ponto: somente sua presença deve ser alterada, sem afetar a de outro jogador.
  const uidPontuado='pessoa.com.ponto', jogadorPontuado=env.authenticatedContext(uidPontuado).firestore();
  await master.doc(path).update({vinculos:{mestre:'mestre',pessoa:'pessoa',[uidPontuado]:uidPontuado}});
  await assertSucceeds(jogadorPontuado.doc(path).update(new firebase.firestore.FieldPath('presencas',uidPontuado),p));
  assert.ok((await master.doc(path).get()).data().presencas.pessoa);
  await assertFails(jogadorPontuado.doc(path).update(new firebase.firestore.FieldPath('presencas','pessoa'),{...p,aba:'tentativa-de-alteracao'}));
  await assertSucceeds(player.doc(path+'/pulsos/pessoa').set(p));
  await assertFails(other.doc(path+'/pulsos/pessoa').set(p));
  await assertFails(other.doc(path+'/pulsos/pessoa').get());
  await assertFails(player.doc(path+'/pulsos/pessoa').set({...p,aba:'aba-inativa'}));
  await assertFails(player.collection(path+'/pulsos').get());
  await assertSucceeds(master.collection(path+'/pulsos').get());
  await assertFails(player.doc(path).update({'presencas.mestre':p}));
  await assertFails(other.doc(path).update({'presencas.pessoa':p}));
  await assertFails(player.doc(path).update({'presencas.pessoa':{...p,ate:visto+999999}}));
  await assertFails(player.doc(path).update({'presencas.pessoa':{...p,aba:'x'.repeat(101)}}));
  const pedido={uid:'pessoa',id:'acao-1',tipo:'acao',aba:'aba-pessoa',payload:'{}',criado:firebase.firestore.FieldValue.serverTimestamp()};
  await assertSucceeds(player.doc(path+'/pedidos/pessoa').set(pedido));
  await assertFails(other.doc(path+'/pedidos/pessoa').get());
  await assertFails(other.doc(path+'/pedidos/pessoa').set(pedido));
  await assertFails(player.collection(path+'/pedidos').get());
  await assertSucceeds(master.collection(path+'/pedidos').get());
  await assertFails(player.doc(path+'/pedidos/pessoa').set({...pedido,resultado:{ok:true,erro:''}}));
  await assertFails(player.doc(path+'/pedidos/pessoa').set({...pedido,payload:'x'.repeat(4097)}));
  await assertFails(player.doc(path+'/pedidos/pessoa').set({...pedido,tipo:'mestre'}));
  await assertFails(player.doc(path+'/pedidos/pessoa').set({...pedido,criado:firebase.firestore.Timestamp.fromMillis(1)}));
  await assertFails(player.doc(col+'/ORFAO1/pedidos/pessoa').set(pedido));
  await assertFails(player.doc(path+'/respostasFinais/pessoa').set({jogadorId:'pessoa',respostas:{}}));
  await assertFails(player.doc(path).delete());
  for(const nome of ['pedidos','pulsos'])await assertFails(master.doc(path+'/'+nome+'/pessoa').delete());
  await assertSucceeds(master.doc(path).update({ativa:false,fase:'encerrada'}));
  await assertFails(master.doc(path).update({ativa:true,fase:'lobby'}));
  await assertFails(foraDaLista.doc(path).delete());
  await assertFails(player.doc(path+'/pedidos/pessoa').set(pedido));
  await assertFails(player.doc(path+'/pulsos/pessoa').set(p));
  for(const nome of ['pedidos','pulsos']){
   const filho=path+'/'+nome+'/pessoa';
   await assertFails(player.doc(filho).delete());
   await assertFails(outroMestre.doc(filho).delete());
   await assertSucceeds(master.doc(filho).delete());
  }
  await assertFails(player.doc(path).delete());
  await assertFails(outroMestre.doc(path).delete());
  await assertSucceeds(master.doc(path).delete());
 }
 await assertSucceeds(master.doc('config/mestres').get());
 await assertFails(player.doc('config/mestres').get());
 await assertFails(player.doc('config/mestres').set({emails:['pessoa@example.test']}));
 console.log('ok regras reais: três coleções, mestres, presença, pedidos privados, campos imutáveis e exclusão restrita ao dono após o encerramento');
 // Scripts reais das três edições, quatro clientes independentes, SDK Firestore real contra o emulador.
 // O SDK roda no realm Node; converte somente objetos literais vindos do JSDOM.
 const normal=x=>Array.isArray(x)?Array.from(x,normal):x&&x.constructor?.name==='Object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,normal(v)])):x;
 const bridge=(db,uid)=>{
  const ref=r=>({_ref:r,id:r.id,path:r.path,get:opts=>r.get(normal(opts)),set:d=>r.set(normal(d)),update:d=>r.update(normal(d)),delete:()=>r.delete(),onSnapshot:(...a)=>r.onSnapshot(...a),collection:n=>col(r.collection(n))});
  const col=c=>({doc:id=>ref(c.doc(id)),where:(...a)=>col(c.where(...a)),startAfter:doc=>col(c.startAfter(doc)),limit:n=>col(c.limit(n)),get:opts=>c.get(normal(opts)),onSnapshot:(...a)=>c.onSnapshot(...a)});
  const batch=()=>{
   const b=db.batch();
   return {delete(r){b.delete(r._ref||r);return this;},commit:()=>b.commit()};
  };
  return {doc:p=>ref(db.doc(p)),collection:n=>col(db.collection(n)),batch,runTransaction:fn=>{
   let antes=null, escrito=null;
   return db.runTransaction(tx=>fn({get:async r=>{const snap=await tx.get(r._ref);if(snap.exists&&snap.data().codigo)antes=JSON.parse(JSON.stringify(snap.data()));return snap;},delete:r=>tx.delete(r._ref||r),set:(r,d)=>{if(d.codigo)escrito=JSON.parse(JSON.stringify(d));return tx.set(r._ref,normal(d));},update:(r,...args)=>{if(args[0]?.presencas)escrito={presencas:JSON.parse(JSON.stringify(args[0].presencas))};if(args.length===2&&args[0] instanceof firebase.firestore.FieldPath)escrito={presencas:{[uid]:JSON.parse(JSON.stringify(args[1]))}};return tx.update(r._ref,...args.map(normal));}})).catch(e=>{
    console.error('TRANSACTION',uid,e.message,JSON.stringify({fase:antes?.fase,ativa:antes?.ativa,vinculo:antes?.vinculos?.[uid],antes:Object.keys(antes?.presencas||{}),depois:Object.keys(escrito?.presencas||{}),presenca:escrito?.presencas?.[antes?.vinculos?.[uid]]}));throw e;
   });
  }};
 };
 const contexts=new Map();
 const server={FieldPath:firebase.firestore.FieldPath,get agora(){return Date.now();},serverTimestamp:()=>firebase.firestore.FieldValue.serverTimestamp(),db(uid){if(!contexts.has(uid))contexts.set(uid,bridge(env.authenticatedContext(uid,uid==='mestre'?{email:'mestre@example.test',email_verified:true}:{}).firestore(),uid));return contexts.get(uid);}};
 // Um aparelho sem histórico local deve localizar também salas antigas de outras edições.
 const agora=Date.now(),antiga=agora-61*60000,recente=agora-57*60000;
 const instante=ms=>firebase.firestore.Timestamp.fromMillis(ms);
 const presenca=(aba,visto)=>({aba,visto,ate:visto+30000});
 const antigaDoMestre=(edicao,codigo,mestre='mestre')=>({
  ...modelo,codigo,mestre,config:{...modelo.config,edicao},criado:instante(agora-2*3600000),
  ultimaAtividade:instante(antiga),vinculos:{[mestre]:mestre},ordem:[mestre],
  jogadores:[{...modelo.jogadores[0],id:mestre}],presencas:{[mestre]:presenca('aba-mestre',antiga)}
 });
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore(),b=db.batch();
  for(const [edicao,col] of Object.entries(colecoes)){
   const gravar=(codigo,campos={})=>b.set(db.doc(col+'/'+codigo),{...antigaDoMestre(edicao,codigo),...campos});
   // Mesmo código nas três coleções. No NT o documento vencido estará na segunda página.
   if(edicao==='nt')for(let i=0;i<25;i++)gravar('A'+String(i).padStart(5,'0'),{ultimaAtividade:instante(recente)});
   gravar('ZVELHA');
   for(const nome of subcolecoes)b.set(db.doc(col+'/ZVELHA/'+nome+'/antigo'),{resultado:{ok:true,erro:''}});
   gravar('ATUAL1',{ultimaAtividade:instante(recente)});
   gravar('ALHEIA',antigaDoMestre(edicao,'ALHEIA','outro-mestre'));
   const legada=antigaDoMestre(edicao,'LEGADA');
   delete legada.ultimaAtividade;
   b.set(db.doc(col+'/LEGADA'),legada);
   b.set(db.doc(col+'/ONLINE'),{...legada,codigo:'ONLINE',presencas:{mestre:presenca('aba-mestre',recente)}});
   gravar('PULSOS',{
    vinculos:{mestre:'mestre',pessoa:'pessoa'},ordem:['mestre','pessoa'],
    jogadores:[...modelo.jogadores,{id:'pessoa',nome:'Ana',forma:'n',pronto:true}],
    presencas:{mestre:presenca('aba-mestre',antiga),pessoa:presenca('aba-pessoa',antiga)}
   });
  }
  await b.commit();
 });
 for(const col of Object.values(colecoes)){
  await assertSucceeds(player.doc(col+'/PULSOS/pulsos/pessoa').set({...presenca('aba-pessoa',Date.now()),recebido:firebase.firestore.FieldValue.serverTimestamp()}));
  await assertFails(master.doc(col+'/PULSOS').update({...expirar,ultimoSinal:Date.now()}));
  await assertFails(master.doc(col+'/ATUAL1').update(expirar));
  await assertFails(master.doc(col+'/ALHEIA').update(expirar));
  await assertFails(player.doc(col+'/ZVELHA').update(expirar));
  await assertFails(foraDaLista.doc(col+'/ZVELHA').update(expirar));
 }
 const novoAparelho=await abrir(server,'cinema','mestre',{google:true});
 apps.push(novoAparelho);
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  for(const col of Object.values(colecoes)){
   for(const codigo of ['ZVELHA','LEGADA'])await conferirLimpeza(db,col+'/'+codigo);
   for(const codigo of ['ALHEIA','ATUAL1','PULSOS','ONLINE']){
    const doc=await db.doc(col+'/'+codigo).get();
    assert.ok(doc.exists&&doc.data().ativa,'A sala deveria permanecer ativa: '+doc.ref.path);
   }
   assert.ok((await db.doc(col+'/PULSOS/pulsos/pessoa').get()).exists);
  }
 });
 novoAparelho.close();apps.pop();
 // A sessão local antiga não deve renovar a atividade antes de detectar o prazo vencido.
 const chave='mc:sessao:v3:nt',salva='SALVA1';
 await env.withSecurityRulesDisabled(c=>c.firestore().doc(colecoes.nt+'/'+salva).set(antigaDoMestre('nt',salva)));
 const retomada=await abrir(server,'nt','mestre',{google:true,storage:{[chave]:JSON.stringify({codigo:salva,playerId:'mestre'})}});
 apps.push(retomada);
 await env.withSecurityRulesDisabled(c=>conferirLimpeza(c.firestore(),colecoes.nt+'/'+salva));
 await ate(()=>!retomada.w.MC_SALA.codigo&&!retomada.w.localStorage.getItem(chave));
 assert.deepEqual((await master.doc('config/mestres').get()).data().emails,emails);
 retomada.close();apps.pop();
 console.log('ok inatividade: busca paginada nas três edições, troca de aparelho, sessão local, atividade recente, pulsos e isolamento entre mestres');
 for(const edicao of ['cinema','nt','lugares']){
  let m=await abrir(server,edicao,'mestre',{google:true});apps.push(m);
  await ate(()=>m.w.MC_FB.ready);await new Promise(r=>setTimeout(r,100));
  click(m,'#btn-abrir-mesa');await ate(()=>!m.w.document.querySelector('#modal-mestre').hidden);
  m.w.document.querySelector('[name=modalidade][value=maratonar]').checked=true;
  click(m,'#btn-abrir-com-mesa');await ate(()=>m.w.MC_SALA.codigo || m.w.document.querySelector('#mestre-status').textContent);assert.ok(m.w.MC_SALA.codigo,m.w.document.querySelector('#mestre-status').textContent);
  fill(m,'#nome','Mestre de teste');click(m,'#btn-entrar-mesa');await ate(()=>m.w.document.querySelector('.scene.active').id==='lobby');
  const codigo=m.w.MC_SALA.codigo,players=[],col=colecoes[edicao],path=col+'/'+codigo;
  assert.equal((await master.doc(path).get()).data().config.edicao,edicao);
  for(let i=1;i<=3;i++){
   const p=await abrir(server,edicao,'jogador'+i);apps.push(p);players.push(p);await ate(()=>p.w.MC_FB.ready);
   click(p,'#btn-ir-entrar');fill(p,'#nome','Jogador '+i);fill(p,'#cod',codigo);click(p,'#btn-entrar-mesa');await ate(()=>p.w.document.querySelector('.scene.active').id==='lobby');
  }
  await ate(()=>m.w.MC_SALA.jogadores.length===4);
  click(m,'#btn-treino');await ate(()=>players.every(p=>p.w.MC_GAME_ENGINE.state.treino));
  const participantes=[m,...players];
  if(edicao==='cinema'){
   // Supera a reserva de 30 s: pulsos individuais e uma publicação do mestre mantêm a sala ativa.
   await new Promise(r=>setTimeout(r,35000));
   assert.equal(m.w.MC_GAME_ENGINE.state.pausado,false);
   assert.ok(m.w.MC_SALA.ultimoDoc.presencas.jogador3.ate>Date.now());
  }
  for(let rodada=0;rodada<2;rodada++)for(const app of participantes){
   await ate(()=>app.w.MC_MESA.suaVez() && app.w.MC_GAME_ENGINE.state.revisao===m.w.MC_GAME_ENGINE.state.revisao);const rev=app.w.MC_GAME_ENGINE.state.revisao;await jogar(app);
   try { await ate(()=>m.w.MC_GAME_ENGINE.state.revisao>rev); }
   catch (e) { console.error('Demonstração sem avanço', {edicao,rodada,jogador:app.w.MC_SALA.playerId,rev,fase:app.w.MC_GAME_ENGINE.state.fase});throw e; }
   const confirmada=m.w.MC_GAME_ENGINE.state.revisao;
   await ate(()=>participantes.every(p=>p.w.MC_GAME_ENGINE.state.revisao>=confirmada));
  }
  // O treino livre atual termina em fechamento e placar, antes de retornar ao lobby.
  await ate(()=>participantes.every(a=>a.w.document.querySelector('.scene.active').id==='fechamento'));
  assert.equal(Object.keys(m.w.MC_GAME_ENGINE.state.pagas).length,1);
  for(const app of participantes){click(app,'#fechamento-concluir');await ate(()=>app.w.MC_GAME_ENGINE.state.finaisProntos?.[app.w.MC_SALA.playerId]||app.w.MC_GAME_ENGINE.state.fase==='judge');}
  await ate(()=>participantes.every(a=>a.w.document.querySelector('.scene.active').id==='judge'));
  assert.equal(m.w.MC_GAME_ENGINE.state.ranking.length,4);
  click(m,'#voltar-demonstracao');await ate(()=>players.every(p=>p.w.MC_SALA.fase==='lobby'));
  click(m,'#btn-iniciar-partida');await ate(()=>players.every(p=>p.w.MC_GAME_ENGINE.state.treino===false&&p.w.MC_GAME_ENGINE.state.fase==='deal'));
  assert.equal(players[0].w.MC_GAME_ENGINE.state.saldosPorJogador.jogador1,12);
  // Só no emulador: a pausa de conexão já foi publicada e todos estão de volta.
  // Apenas a aba ativa do mestre pode gravar a retomada. Não há clique em Retomar.
  {
   const antes=(await master.doc(path).get({source:'server'})).data().snap;
   assert.equal(antes.fase,'deal');
   assert.equal(antes.treino,false);
   assert.equal(antes.pausado,false);
   const estado=p=>p.w.MC_GAME_ENGINE.state;
   await ate(()=>participantes.every(p=>estado(p).partidaId===antes.partidaId && estado(p).revisao===antes.revisao));
   const instantePausa=Date.now(), revPausa=antes.revisao+1;
   const restanteTurno=antes.turnoTerminaEm-instantePausa, restantePartida=antes.partidaTerminaEm-instantePausa;
   assert.ok(restanteTurno>0 && restantePartida>0);
   await env.withSecurityRulesDisabled(c=>c.firestore().doc(path).update({
    'snap.pausado':true,'snap.pausaEm':instantePausa,'snap.pausaConexao':true,'snap.revisao':revPausa,
    'snap.pausaRestanteTurno':restanteTurno,'snap.pausaRestantePartida':restantePartida,
    'snap.pausaRestanteFechamento':Math.max(0,(antes.fechamentoTerminaEm||instantePausa)-instantePausa),
    'snap.log':'Pausa de conexão.'
   }));
   // A revisão posterior evita aceitar o estado inicial ou depender da duração da pausa na tela.
   await ate(()=>participantes.every(p=>{
    const s=estado(p);
    return s.partidaId===antes.partidaId && s.revisao>revPausa && s.pausado===false && !s.pausaConexao;
   }));
   const fim=(await master.doc(path).get({source:'server'})).data().snap;
   const retomadoEm=fim.turnoTerminaEm-restanteTurno;
   assert.ok(retomadoEm>=instantePausa && retomadoEm<=Date.now(),'O relógio do turno conserva o tempo restante');
   assert.equal(fim.partidaTerminaEm-restantePartida,retomadoEm,'Os dois relógios retomam no mesmo instante');
   for(const s of [fim,...participantes.map(estado)]){
    assert.equal(s.revisao,fim.revisao);
    assert.equal(s.pausado,false);
    assert.ok(!s.pausaConexao);
    assert.equal(s.turnoTerminaEm,fim.turnoTerminaEm);
    assert.equal(s.partidaTerminaEm,fim.partidaTerminaEm);
    for(const k of ['partidaId','fase','turnoId','vez','escolhas','maosPorJogador','saldosPorJogador','ledger','ranking','errosPorJogador','resolvidosGlobais']){
     assert.deepEqual(normal(s[k]),antes[k],edicao+' alterou '+k+' ao retomar a partida');
    }
   }
   console.log('ok '+edicao+' retomada automática da pausa de conexão no Firestore com quatro clientes');
  }
  const partida=m.w.MC_GAME_ENGINE.state.partidaId,save=players[0].save(),mao=JSON.stringify(players[0].w.MC_GAME_ENGINE.state.maosPorJogador.jogador1);
  players[0].close();players[0]=await abrir(server,edicao,'jogador1',save);apps.push(players[0]);await ate(()=>players[0].w.MC_GAME_ENGINE.state.partidaId===partida);
  assert.equal(JSON.stringify(players[0].w.MC_GAME_ENGINE.state.maosPorJogador.jogador1),mao);
  click(m,'#btn-pausar');await ate(()=>players[0].w.MC_GAME_ENGINE.state.pausado);
  m.w.MC_SALA.pintar();click(m,'[data-recuperar="jogador1"]');await ate(()=>!m.w.document.querySelector('#recuperacao-codigo').hidden);
  const token=m.w.document.querySelector('#recuperacao-codigo').textContent.split('uma vez: ')[1];
  const recuperado=await abrir(server,edicao,'recuperado');apps.push(recuperado);await ate(()=>recuperado.w.MC_FB.ready);click(recuperado,'#btn-recuperar');fill(recuperado,'#recuperar-token',token);click(recuperado,'#recuperar-enviar');await ate(()=>(recuperado.w.MC_SALA.playerId==='jogador1' && recuperado.w.MC_GAME_ENGINE.state.partidaId===partida)||recuperado.w.document.querySelector('#recuperar-erro').textContent);assert.equal(recuperado.w.document.querySelector('#recuperar-erro').textContent,'');
  assert.equal(JSON.stringify(recuperado.w.MC_GAME_ENGINE.state.maosPorJogador.jogador1),mao);
  await assertFails(server.db('jogador1').doc(col+'/'+codigo).update({'presencas.jogador1':{aba:'antiga',visto:Date.now(),ate:Date.now()+30000}}));
  const mSave=m.save();m.close();m=await abrir(server,edicao,'mestre',mSave);apps.push(m);await ate(()=>m.w.MC_GAME_ENGINE.state.partidaId===partida);assert.equal(m.w.MC_SALA.souMestre(),true);
  click(m,'#btn-pausar');await ate(()=>!recuperado.w.MC_GAME_ENGINE.state.pausado);
  click(m,'#btn-encerrar-fase');await ate(()=>recuperado.w.MC_GAME_ENGINE.state.fase==='fechamento');
  const campo=recuperado.w.MC_GAME_ENGINE.state.campos[0];
  click(recuperado,'[data-final-campo="'+campo.id+'"][data-final-valor="'+campo.resposta+'"]');
  await ate(()=>m.w.MC_GAME_ENGINE.state.respostasFinais.jogador1?.[campo.id]===campo.resposta);
  click(m,'#btn-encerrar-fase');await ate(()=>recuperado.w.MC_GAME_ENGINE.state.fase==='judge');
  assert.equal(recuperado.w.MC_GAME_ENGINE.state.ranking.length,4);
  assert.equal(recuperado.w.MC_GAME_ENGINE.state.saldosPorJogador.jogador1,12,'Fechamento não cobra ingressos');
  // O placar fica disponível até o mestre confirmar o encerramento da sala.
  const antesEncerrar=(await master.doc(path).get()).data();
  assert.equal(antesEncerrar.ativa,true);
  assert.equal(antesEncerrar.snap.fase,'judge');
  assert.equal(antesEncerrar.snap.ranking.length,4);
  // Apenas no emulador: faz a limpeza atravessar o limite de um lote e inclui resíduos de versão anterior.
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore(),b=db.batch();
   for(let i=0;i<(edicao==='nt'?101:1);i++)b.set(db.doc(path+'/pedidos/antigo'+i),{resultado:{ok:true,erro:''}});
   b.set(db.doc(path+'/pulsos/antigo'),{aba:'antiga'});
   b.set(db.doc(path+'/respostasFinais/antigo'),{jogadorId:'antigo'});
   await b.commit();
  });
  assert.equal(m.w.document.querySelector('#encerrar-placar').hidden,false);
  assert.equal(recuperado.w.document.querySelector('#encerrar-placar').hidden,true);
  click(m,'#encerrar-placar');
  await ate(()=>!m.w.MC_SALA.codigo || m.w.document.querySelector('#sala-status').textContent.startsWith('Não foi possível'));
  assert.equal(m.w.MC_SALA.codigo,null,m.w.document.querySelector('#sala-status').textContent);
  await ate(()=>!recuperado.w.MC_SALA.codigo);
  await env.withSecurityRulesDisabled(c=>conferirLimpeza(c.firestore(),path));
  assert.deepEqual((await master.doc('config/mestres').get()).data().emails,emails);
  for(const app of apps.splice(0))app.close();
  console.log('ok Firestore + DOM: 4 clientes, treino, nova partida, refresh, recuperação, placar e limpeza integral — '+edicao);
 }
} finally {for(const app of apps)app.close();await env.cleanup();}
