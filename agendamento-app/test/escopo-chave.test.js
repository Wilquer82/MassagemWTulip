const test=require('node:test');const assert=require('node:assert');

// Chave de integração (Ipê): somente leitura + evento de teste.
// Escrita com x-api-key é recusada (403); leitura e teste funcionam.
test('escopo da chave: leitura ok, escrita recusada',async()=>{
 process.env.INTEGRATION_API_KEY='chave-teste';
 process.env.ADMIN_PASSWORD='senha-teste';
 const {app}=require('../server');
 const srv=app.listen(0);const base='http://127.0.0.1:'+srv.address().port;
 const h={'x-api-key':'chave-teste','content-type':'application/json'};
 try{
  // leitura funciona
  let r=await fetch(base+'/api/integracao/eventos',{headers:h});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/integracao/agenda?data=2026-12-30',{headers:h});
  assert.equal(r.status,200);
  // evento de teste funciona
  r=await fetch(base+'/api/integracao/eventos/teste',{method:'POST',headers:h});
  assert.equal(r.status,201);
  // escrita recusada: criar agendamento
  r=await fetch(base+'/api/integracao/agendamentos',{method:'POST',headers:h,
   body:JSON.stringify({servico:'relaxante',cidade:'Lindóia',data:'2026-12-30',hora:'09:00',
    nome:'Ana',telefone:'19999999999',endereco:'Rua Teste, 1',lgpd:true})});
  assert.equal(r.status,403);
  // escrita recusada: registrar confirmação
  r=await fetch(base+'/api/integracao/agendamentos/abc/confirmacao',{method:'POST',headers:h});
  assert.equal(r.status,403);
  // nada foi gravado pela tentativa de escrita
  r=await fetch(base+'/api/integracao/agenda?data=2026-12-30',{headers:h});
  const dia=await r.json();
  assert.equal(dia.sessoes.filter(s=>s.cliente==='Ana').length,0);
 }finally{srv.close()}
});
