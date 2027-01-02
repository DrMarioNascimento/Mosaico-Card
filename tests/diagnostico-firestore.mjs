// Exclusivo para o emulador. Move a data do início, sem trocar condições de acesso.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
firebase.firestore.setLogLevel('silent');
const endereco=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endereco || '',/^127[.]0[.]0[.]1:[0-9]+$/);
const raw=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
const t=Date.now(),h=3600000;
const regra="timestamp.date(2027, 1, 2) + duration.value(3,'h')";
assert.equal(raw.split(regra).length,2);
const coluna='diagnosticos_20270102';
const chave=(id,uid)=>createHash('sha256').update(id+':'+uid).digest('hex');
const ts=()=>firebase.firestore.FieldValue.serverTimestamp();
const conta=(uid)=>({email:uid+'@example.test',email_verified:true});
for(const [cenario,base] of [['original',Date.UTC(2027,0,2,3)],['dia',t-h],['madrugada',t-26*h],['passou',t-31*h]]){
 const rules=cenario==='original'?raw:raw.replace(regra,'timestamp.value('+base+')');
 const env=await initializeTestEnvironment({projectId:'demo-mosaico-qa',firestore:{host:'127.0.0.1',port:Number(endereco.split(':')[1]),rules}});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>c.firestore().doc('config/mestres').set({emails:['m1@example.test','m2@example.test']}));
  const mestre=env.authenticatedContext('m1',conta('m1')).firestore(),outro=env.authenticatedContext('m2',conta('m2')).firestore();
  const sem=[env.unauthenticatedContext().firestore(),env.authenticatedContext('anon').firestore(),env.authenticatedContext('m3',conta('m3')).firestore(),env.authenticatedContext('m1',{...conta('m1'),email_verified:false}).firestore()];
  for(const [i,edicao]of ['nt','lugares','cinema'].entries()){
   const id=String(i+1).repeat(32),path=coluna+'/'+chave(id,'m1'),ref=mestre.doc(path);
   const d={id,edicao,inicio:base+5000,recebido:ts(),fase:'lobby',pico:0,confirmacoes:0,totalMs:0,maxMs:0,lentas:0,quedas:0,voltas:0,pausasRede:0,retomadas:0,pausasManuais:0,pausaMs:0,placar:false,encerrada:false};
   if(t<d.inicio||t>=base+30*h){await assertFails(ref.set(d));continue;}
   await assertSucceeds(ref.set(d));
   for(const nao of [...sem,outro]){
    await assertFails(nao.doc(path).set({...d,pico:1}));await assertFails(nao.doc(path).get());
   }
   await assertFails(sem[1].doc(coluna+'/'+chave(id,'anon')).set(d));
   await assertFails(sem[2].doc(coluna+'/'+chave(id,'m3')).set(d));
   await assertFails(ref.get());await assertFails(mestre.collection(coluna).get());await assertFails(ref.delete());
   const jogo={...d,pico:12,fase:'deal',quedas:1,voltas:1,pausasRede:1,retomadas:1,pausaMs:29000,confirmacoes:12,lentas:3,totalMs:40000,maxMs:6500};
   await assertSucceeds(ref.set(jogo));
   for(const errado of [{edicao:'outra'},{edicao:i?'nt':'cinema'},{pico:13},{pico:1},{pico:2.5},{confirmacoes:11},{lentas:13},{fase:'privada'},{encerrada:true},{nome:'Fictício'},{codigo:'ABCDEF'},{respostas:{}},{email:'m1@example.test'},{id:'0'.repeat(32)},{recebido:firebase.firestore.Timestamp.fromMillis(t-300000)},{inicio:d.inicio+1000}]){
    await assertFails(ref.set({...jogo,...errado}));
   }
   const id2=String(i+4).repeat(32),outroRef=mestre.doc(coluna+'/'+chave(id2,'m1'));
   await assertFails(outroRef.set({...d,id:id2,inicio:base-1}));
   await assertFails(outroRef.set({...d,id:id2,inicio:base+24*h}));
   await assertSucceeds(ref.set({...jogo,placar:true,fase:'judge'}));
   await assertSucceeds(ref.set({...jogo,placar:true,fase:'encerrada',encerrada:true}));
   await assertFails(ref.set(jogo));
   await env.withSecurityRulesDisabled(async c=>{
    const x=(await c.firestore().doc(path).get()).data();
    assert.ok(x.placar && x.encerrada);assert.equal(x.confirmacoes,12);
    assert.ok(!JSON.stringify(x).includes('example.test'));
   });
  }
  console.log('ok regras de diagnóstico',cenario,'— três edições');
 }finally{await env.cleanup();}
}
