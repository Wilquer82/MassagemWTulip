const test=require('node:test');const assert=require('node:assert');
const {montarEvento,filtrarEventos,eventosPurgaveis,RETENCAO_MINIMA_DIAS}=require('../eventos');

const doc={_id:'abc123',servico:'Massagem Relaxante',servicoId:'relaxante',nome:'Maria Clara Souza',
 telefone:'19999999999',endereco:'Rua Secreta, 123',cidade:'Lindóia',bairro:'Centro',
 data:'2026-12-28',hora:'09:00',duracao:60,status:'confirmado'};

test('payload do feed não vaza endereço, telefone nem sobrenome',()=>{
 const ev=montarEvento('agendamento_criado',doc,{canalOrigem:'site'});
 const txt=JSON.stringify(ev);
 assert.ok(!txt.includes('Rua Secreta'));assert.ok(!txt.includes('19999999999'));
 assert.ok(!txt.includes('Clara'));assert.equal(ev.clientePrimeiroNome,'Maria');
 assert.equal(ev.inicio,'2026-12-28T09:00:00-03:00');assert.equal(ev.cidade,'Lindóia');
 assert.equal(ev.bairro,'Centro');assert.ok(ev.id);assert.equal(ev.teste,false);
});
test('evento de teste marcado como teste',()=>{
 const ev=montarEvento('evento_teste',{servico:'Teste'},{});
 assert.equal(ev.teste,true);assert.equal(ev.tipo,'evento_teste');
});
test('cursor pagina em ordem e dedupe por id',()=>{
 const evs=[1,2,3].map(()=>montarEvento('agendamento_criado',doc,{}));
 assert.equal(new Set(evs.map(e=>e.id)).size,3);
 const p1=filtrarEventos(evs,{limite:2});
 assert.equal(p1.eventos.length,2);assert.equal(p1.temMais,true);
 const p2=filtrarEventos(evs,{desde:p1.cursor,limite:2});
 assert.equal(p2.eventos.length,1);assert.equal(p2.temMais,false);
 const p3=filtrarEventos(evs,{desde:p2.cursor});
 assert.equal(p3.eventos.length,0);
});
test('desde aceita ISO',()=>{
 const ev=montarEvento('agendamento_criado',doc,{});
 assert.equal(filtrarEventos([ev],{desde:'2020-01-01T00:00:00-03:00'}).eventos.length,1);
 assert.equal(filtrarEventos([ev],{desde:'2999-01-01T00:00:00-03:00'}).eventos.length,0);
});
test('retenção mínima de 7 dias: nada purgável antes de 30 dias',()=>{
 assert.equal(RETENCAO_MINIMA_DIAS,7);
 const agora=new Date('2026-12-24T12:00:00-03:00');
 const recente={criadoEm:'2026-12-20T12:00:00-03:00'}; // 4 dias
 const semana={criadoEm:'2026-12-17T12:00:00-03:00'}; // 7 dias
 const velho={criadoEm:'2026-11-01T12:00:00-03:00'}; // 53 dias
 assert.deepEqual(eventosPurgaveis([recente,semana],agora),[]);
 assert.deepEqual(eventosPurgaveis([velho],agora),[velho]);
});

test('fluxo completo: criar, feed, agenda do dia, remarcar, cancelar, bloqueio com conflito',async()=>{
 process.env.ADMIN_PASSWORD='teste';process.env.INTEGRATION_API_KEY='chave-teste';
 delete require.cache[require.resolve('../server')];
 const {app}=require('../server');
 const srv=app.listen(0);const base='http://127.0.0.1:'+srv.address().port;
 const chave={'x-api-key':'chave-teste'};
 try{
  // sem chave não entra
  let r=await fetch(base+'/api/integracao/eventos');assert.equal(r.status,401);
  const corpo={servico:'drenagem',cidade:'Serra Negra',bairro:'Centro',data:'2026-12-29',hora:'10:00',
   nome:'Joana Prado',telefone:'19888888888',endereco:'Av. Oculta, 9',lgpd:true};
  r=await fetch(base+'/api/agendamentos',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(corpo)});
  assert.equal(r.status,201);const id=(await r.json()).agendamento.id;
  r=await fetch(base+'/api/integracao/eventos',{headers:chave});
  let feed=await r.json();
  const criado=feed.eventos.find(e=>e.tipo==='agendamento_criado'&&e.agendamentoId===id);
  assert.ok(criado);assert.equal(criado.clientePrimeiroNome,'Joana');
  assert.ok(!JSON.stringify(feed).includes('Av. Oculta'));
  assert.ok(!JSON.stringify(feed).includes('19888888888'));
  // agenda do dia tem endereço e telefone (resumo/lembrete)
  r=await fetch(base+'/api/integracao/agenda?data=2026-12-29',{headers:chave});
  const dia=await r.json();
  assert.equal(dia.sessoes[0].endereco,'Av. Oculta, 9');assert.equal(dia.sessoes[0].telefone,'19888888888');
  // confirmação da cliente: chave de integração é leitura, escrita recusada;
  // confirmação entra pelo painel
  r=await fetch(base+'/api/integracao/agendamentos/'+id+'/confirmacao',{method:'POST',headers:chave});
  assert.equal(r.status,403);
  r=await fetch(base+'/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({senha:'teste'})});
  const auth={'content-type':'application/json',authorization:'Bearer '+(await r.json()).token};
  r=await fetch(base+'/api/admin/agendamentos/'+id,{method:'PATCH',headers:auth,body:JSON.stringify({status:'confirmado_cliente'})});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/admin/agendamentos/'+id,{method:'PATCH',headers:auth,body:JSON.stringify({data:'2026-12-29',hora:'14:00',endereco:'Rua Nova, 5'})});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/admin/bloqueios',{method:'POST',headers:auth,body:JSON.stringify({data:'2026-12-29',hora:'14:30',duracao:60})});
  assert.equal(r.status,201);const bloq=await r.json();assert.equal(bloq.conflito,id);
  r=await fetch(base+'/api/admin/agendamentos/'+bloq.id,{method:'PATCH',headers:auth,body:JSON.stringify({status:'cancelado'})});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/admin/agendamentos/'+id,{method:'PATCH',headers:auth,body:JSON.stringify({status:'cancelado'})});
  assert.equal(r.status,200);
  // evento de teste
  r=await fetch(base+'/api/integracao/eventos/teste',{method:'POST',headers:chave});
  assert.equal(r.status,201);assert.equal((await r.json()).evento.teste,true);
  // feed final em ordem, todos os tipos, sem vazamento
  r=await fetch(base+'/api/integracao/eventos?limite=100',{headers:chave});
  feed=await r.json();
  const tipos=feed.eventos.map(e=>e.tipo);
  for(const t of ['agendamento_criado','confirmacao_cliente','agendamento_remarcado','contato_alterado','bloqueio_criado','conflito_bloqueio','bloqueio_removido','agendamento_cancelado','evento_teste'])
    assert.ok(tipos.includes(t),'faltou '+t);
  const seqs=feed.eventos.map(e=>e.seq);
  assert.deepEqual(seqs,[...seqs].sort((a,b)=>a-b));
  const remarcado=feed.eventos.find(e=>e.tipo==='agendamento_remarcado');
  assert.equal(remarcado.horarioAnterior,'2026-12-29T10:00:00-03:00');
  assert.ok(!JSON.stringify(feed).includes('Rua Nova'));
  // cursor a partir do meio não repete
  r=await fetch(base+'/api/integracao/eventos?desde='+feed.cursor,{headers:chave});
  assert.equal((await r.json()).eventos.length,0);
 }finally{srv.close()}
});
