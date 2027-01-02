import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url), C = require('../mesa-core.js');
let serial = 0;
function modelo(file, key) { const ctx = { window: {} }; vm.runInNewContext(readFileSync(new URL(file, import.meta.url), 'utf8'), ctx); return ctx.window.MC_CASOS[key]; }
for (const [edicao, arquivo, key, rules] of [
  ['Cinema','../filmes-e-series/case-pipoca.js','pipoca',require('../filmes-e-series/game-core.js')],
  ['NT','../case-ovelha.js','ovelha',require('../game-core.js')],
  ['Lugares','../lugares/case-bussola.js','bussola',require('../game-core.js')]
]) {
 const m = modelo(arquivo,key);
 function sala(n=4, modalidade='maratonar', training=false) {
   const jogadores = Array.from({length:n},(_,i)=>({id:'p'+i,nome:'Pessoa '+i,pronto:true}));
   const d = Object.assign({mestre:'p0',jogadores,ativa:true,fase:'deal',presencas:{}}, C.treino(m,jogadores,{modalidade,tempoPorJogada:45,duracao:'padrao'},1000,'partida'));
   jogadores.forEach(j => d.presencas[j.id] = {aba:j.id,ate:1e9,visto:1000});
   if (!training) { d.snap.treino=false; d.snap.demo=false; d.snap.turnoTerminaEm=46000; }
   return d;
 }
 function cmd(d,id,tipo,extra={},now=2000) { return {c:{tipo,id:'cmd'+(++serial),partidaId:d.snap.partidaId,turnoId:d.snap.turnoId,...extra},ctx:{uid:id,aba:id,agora:now}}; }
 function apply(d,id,tipo,extra={},now=2000) { const {c,ctx}=cmd(d,id,tipo,extra,now); return C.executar(d,c,ctx,rules); }
 // A confirmação do servidor prevalece sobre celulares 31 s fora de hora.
 for (const desvio of [-31000,31000]) {
   const visto=100500+desvio;
   for (const recebido of [100500, {seconds:100,nanoseconds:500000000}, {toMillis:()=>100500}]) {
     const sinal={visto,ate:visto+30000,recebido};
     assert.equal(C.instantePresenca(sinal),100500);
     assert.equal(C.presente(sinal,130499),true);
     assert.equal(C.presente(sinal,130500),false);
     assert.equal(C.presente({...sinal,saiu:true},100500),false);
   }
 }
 assert.equal(C.presente({ate:1000},999),true);
 assert.equal(C.presente({ate:1000},1000),false);
 // Uma aba que concluiu a demonstração continua apta a responder na partida.
 {
   let x=sala(12,'classica');
   const antes=x.snap, novoCampo=antes.campos[0];
   antes.finaisProntos=Object.fromEntries(x.ordem.map(id=>[id,true]));
   antes.respostasFinais={p0:{antigo:'valor'}};
   x.snap=C.preparar(antes,{partidaId:'nova',pecas:antes.catalogo,campos:antes.campos,caso:antes.caso,ordem:x.ordem},1500);
   assert.deepEqual(x.snap.finaisProntos,{});
   assert.deepEqual(x.snap.respostasFinais,{});
   assert.equal(antes.finaisProntos.p0,true);
   x=apply(x,'p0','encerrar');
   for(const id of x.ordem) x=apply(x,id,'final',{respostas:{[novoCampo.id]:novoCampo.resposta}},3000);
   assert.equal(Object.keys(x.snap.respostasFinais).length,12);
 }
 // Demonstração livre: duas rodadas, escolha de Arriscar na primeira vez e placar.
 for (let n=1;n<=12;n++) for (const modalidade of ['classica','maratonar']) {
   let d=sala(n,modalidade,true), jogadas=0;
   const primeira=d.snap.campos[0];
   while (d.snap.fase==='deal' && jogadas<150) {
     for (const id of C.grupo(d.snap,d.ordem).filter(id=>!d.snap.escolhas[id])) {
       if (id.startsWith('treino-bot')) d=apply(d,'p0','bot',{jogador:id});
       else if (id==='p0' && d.snap.vez===0) d=apply(d,id,'arriscar',{campo:primeira.id,valor:primeira.resposta});
       else { const acao=C.acaoTreino(d.snap,d.ordem,id); d=apply(d,id,acao.tipo,acao); }
       jogadas++;
     }
   }
   assert.equal(d.snap.vez,Math.max(4,n)*2);
   assert.equal(d.snap.fase,'fechamento',`${n} ${modalidade}`);
   assert.equal(d.snap.fechamentoIniciaEm,2000);
   assert.equal(d.snap.fechamentoTerminaEm,27000);
   assert.ok(d.snap.ledger.some(e=>e.jogadorId==='p0' && e.campoId===primeira.id));
   const final=d.snap.campos.find(c=>!d.snap.resolvidosGlobais[c.id] && !d.snap.errosPorJogador.p0[c.id]);
   d=apply(d,'p0','final',{respostas:{[final.id]:final.resposta}},3000);
   if (n===1) d=apply(d,'p0','relogio',{},27000);
   else for (const j of d.jogadores) d=apply(d,j.id,'final-pronto',{},4000);
   assert.equal(d.snap.fase,'judge');
   assert.equal(d.snap.ranking.length,Math.max(4,n));
   assert.ok(d.snap.ledger.some(e=>e.jogadorId==='p0' && e.campoId===final.id));
 }
 // Maratonar: acertar simultaneamente não depende de quem enviou primeiro.
 let d=sala(), campo=d.snap.campos[0];
 d=apply(d,'p1','arriscar',{campo:campo.id,valor:campo.resposta});
 assert.equal(d.snap.ledger.length,0); assert.equal(d.snap.vez,0);
 d=apply(d,'p0','arriscar',{campo:campo.id,valor:campo.resposta});
 assert.equal(d.snap.ledger.length,2); assert.equal(d.snap.ledger[0].pontos,d.snap.ledger[1].pontos);
 assert.equal(d.snap.vez,2); assert.equal(d.snap.saldosPorJogador.p0,12);
 assert.throws(()=>apply(d,'p0','comprar',{carta:d.snap.monte[0]}),/Aguarde/);
 // Captura concorrente: conserva a carta, cobra só um, permite outra ação sem reaplicar a primeira.
 d=sala(); const alvo=d.snap.maosPorJogador.p2[0];
 d=apply(d,'p1','capturar',{alvo:'p2',carta:alvo}); d=apply(d,'p0','capturar',{alvo:'p2',carta:alvo});
 assert.equal(d.snap.saldosPorJogador.p0,10); assert.equal(d.snap.saldosPorJogador.p1,12);
 assert.equal(Object.values(d.snap.maosPorJogador).flat().filter(id=>id===alvo).length,1);
 d=apply(d,'p1','comprar',{carta:d.snap.monte[0]});
 assert.equal(d.snap.saldosPorJogador.p0,10); assert.equal(d.snap.saldosPorJogador.p1,8); assert.equal(d.snap.vez,2);
 // Dois cliques no mesmo verso não duplicam a carta.
 d=sala(); const pid=d.snap.monte[0]; d=apply(d,'p0','comprar',{carta:pid}); d=apply(d,'p1','comprar',{carta:pid});
 assert.equal(d.snap.saldosPorJogador.p0,8); assert.equal(d.snap.saldosPorJogador.p1,8);
 assert.equal(new Set(Object.values(d.snap.maosPorJogador).flat()).size,10);
 // Refresh depois do commit mas antes da resposta: recibo idempotente, sem nova cobrança nem bônus.
 d=sala(2,'classica'); d.snap.monte.unshift('TBONUS');
 const r=cmd(d,'p0','comprar',{carta:'TBONUS'}); d=C.executar(d,r.c,r.ctx,rules);
 const salvo=C.clone(d); d=C.executar(d,r.c,r.ctx,rules); assert.deepEqual(d,salvo); assert.equal(d.snap.saldosPorJogador.p0,18);
 // Aba antiga, nova identidade e nova partida não podem reutilizar uma ação.
 assert.throws(()=>C.executar(d,{...r.c,id:'novo'},{...r.ctx,aba:'outra'},rules),/aba|sessão/);
 assert.throws(()=>C.executar(d,{...r.c,id:'novo'},{...r.ctx,uid:'intruso'},rules),/identidade/);
 assert.throws(()=>C.executar(d,{...r.c,id:'novo',partidaId:'anterior'},r.ctx,rules),/terminou/);
 d.jogadores[1].authUid='novo-uid'; assert.equal(C.participante(d,'novo-uid').id,'p1'); assert.equal(C.participante(d,'p1'),undefined);
 // Controle do mestre: pausa conserva relógios e acréscimo funciona durante pausa.
 d=sala(); d=apply(d,'p0','pausar'); assert.equal(d.snap.pausado,true);
 assert.throws(()=>apply(d,'p1','pausar'),/mestre/);
 d=apply(d,'p0','tempo'); d=apply(d,'p0','pausar',{},10000); assert.equal(d.snap.turnoTerminaEm,99000);
 // Um clique atrasado em Retomar não alterna o estado já retomado.
 assert.equal(C.pausaDeConexao(d.snap),false);
 assert.deepEqual(apply(d,'p0','pausar',{pausarAgora:false},10001),d);
 assert.equal(C.pausaDeConexao({pausado:true,log:"Partida pausada pelo mestre."}),false);
 assert.equal(C.pausaDeConexao({pausado:true,log:"Pausa de conexão. O mestre pode retomar, passar a vez ou suspender quem saiu."}),true);
 // Uma troca durante a pausa não deixa os 5 s antigos na vez ou na fase seguinte.
 for (const conexao of [false,true]) for (const tipo of ['pular','suspender']) {
   let x=apply(sala(12,'classica'),'p0','pular');
   const limite=x.snap.partidaTerminaEm;
   C.pausar(x.snap,42000,'Pausa',conexao);
   assert.equal(x.snap.pausaRestanteTurno,5000);
   x=apply(x,'p0',tipo,{jogador:'p1'},75000);
   assert.equal(x.snap.vez,2);
   assert.equal(x.snap.pausado,true);
   assert.equal(C.pausaDeConexao(x.snap),conexao);
   assert.equal(x.snap.pausaRestanteTurno,45000);
   x=apply(x,'p0','pausar',{pausarAgora:false},80000);
   assert.equal(x.snap.turnoTerminaEm,125000);
   assert.equal(x.snap.partidaTerminaEm,limite+38000);
   assert.equal(x.snap.pausasMs,38000);
   assert.equal(x.snap.pausasNoGrupo,5000);

   x=sala(12,'classica');
   const fim=1000+36*45000;
   x.snap.partidaTerminaEm=fim;
   for(let i=0;i<35;i++) x=apply(x,'p0','relogio',{},x.snap.turnoTerminaEm);
   assert.equal(x.snap.turnoId,36);
   C.pausar(x.snap,fim-5000,'Pausa',conexao);
   x=apply(x,'p0',tipo,{jogador:'p11'},fim+28000);
   assert.equal(x.snap.fase,'fechamento');
   assert.equal(x.snap.fechamentoIniciaEm,fim+28000);
   assert.equal(x.snap.pausado,true);
   assert.equal(C.pausaDeConexao(x.snap),conexao);
   assert.equal(x.snap.pausaRestanteFechamento,60000);
   x=apply(x,'p0','pausar',{pausarAgora:false},fim+50000);
   assert.equal(x.snap.fechamentoTerminaEm,fim+110000);
   x=apply(x,'p0','relogio',{},fim+109999);
   assert.equal(x.snap.fase,'fechamento');
   x=apply(x,'p0','relogio',{},fim+110000);
   assert.equal(x.snap.fase,'judge');
   assert.equal(x.snap.ranking.length,12);
 }
 // Encerrar a fase manualmente e suspender sem trocar a vez também preservam a pausa.
 for(const treino of [true,false]){
   let x=sala(12,'classica',treino);
   x=apply(x,'p0','pausar',{},41000);
   x=apply(x,'p0','suspender',{jogador:'p2'},42000);
   assert.equal(x.snap.pausaRestanteTurno,treino?0:5000);
   x=apply(x,'p0','encerrar',{},60000);
   assert.equal(x.snap.pausado,true);
   assert.equal(x.snap.pausaRestanteFechamento,treino?25000:60000);
   x=apply(x,'p0','pausar',{},70000);
   assert.equal(x.snap.fechamentoTerminaEm,treino?95000:130000);
 }
 // Pausas longas não alteram a faixa de pontos nem o instante do início da vez.
 for (const [inicio,terco] of [[10999,1],[11000,2],[21000,3]]) {
  let x=sala(2,'classica');
  x.snap.inicioGrupo=inicio;x.snap.partidaIniciaEm=1000;x.snap.partidaTerminaEm=31000;
  const id=x.snap.campos[0].id,valor=x.snap.campos[0].resposta;
  C.pausar(x.snap,inicio+80,'Conexão',true);
  assert.equal(C.pausaDeConexao(x.snap),true);
  assert.equal(C.retomar(x.snap,inicio+90080),true);
  assert.equal(C.retomar(x.snap,inicio+90090),false);
  x=apply(x,'p0','arriscar',{campo:id,valor},inicio+90100);
  assert.equal(x.snap.ledger[0].terco,terco);assert.equal(x.snap.ledger[0].fechadoEm,inicio);
  assert.equal(x.snap.pausasNoGrupo,0);
  assert.equal(x.snap.pausasMs,90000);
 }
 // Fechamento salva no mesmo estado canônico; não perde respostas em reload ou corrida com apuração.
 d=apply(d,'p0','encerrar',{},10000);
 assert.equal(d.snap.fechamentoIniciaEm,10000);
 // O pedido foi recebido a tempo, mas o mestre só conseguiu processá-lo após o prazo.
 {
   const {c,ctx}=cmd(d,'p1','final',{respostas:{[campo.id]:campo.resposta}},71000);
   const processar=recebido=>C.executar(d,c,{...ctx,recebido},rules);
   assert.throws(()=>processar(9999),/terminou/);
   assert.equal(processar(10000).snap.respostasFinais.p1[campo.id],campo.resposta);
   assert.equal(processar(69999).snap.respostasFinais.p1[campo.id],campo.resposta);
   assert.throws(()=>processar(70000),/terminou/);
   assert.throws(()=>C.executar(d,{...c,recebido:69000},ctx,rules),/terminou/);
   const pausada=apply(d,'p0','pausar',{},12000);
   assert.throws(()=>C.executar(pausada,c,{...ctx,recebido:13000},rules),/pausado/);
 }
 d=apply(d,'p1','final',{respostas:{[campo.id]:campo.resposta}},11000);
 assert.equal(d.snap.respostasFinais.p1[campo.id],campo.resposta);
 assert.throws(()=>apply(d,'p1','final',{respostas:{}},70001),/terminou/);
 d=apply(d,'p0','relogio',{},70001); assert.equal(d.fase,'judge'); assert.ok(d.snap.ledger.some(e=>e.jogadorId==='p1'));
 // Número ímpar: todos têm uma vez por rodada, e o participante que joga sozinho alterna.
 d=sala(5); const solos=[];
 for(let ciclo=0;ciclo<5;ciclo++) { const ids=[]; for(let pos=0;pos<5;pos+=2) { d.snap.vez=ciclo*5+pos; const g=C.grupo(d.snap,d.ordem); ids.push(...g); if(g.length===1)solos.push(g[0]); } assert.equal(new Set(ids).size,5); }
 assert.equal(new Set(solos).size,5);
 console.log('ok mesa transacional, treino 2–12 e Maratonar — '+edicao);
}
