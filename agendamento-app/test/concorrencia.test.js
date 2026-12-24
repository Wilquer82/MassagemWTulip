const test=require('node:test');const assert=require('node:assert');

// Duas pessoas marcando o mesmo horário ao mesmo tempo: só uma grava,
// a outra recebe conflito claro (409). Vale também para horário encostado
// dentro da margem de deslocamento de 15 min.
test('concorrência: mesmo horário simultâneo, só uma grava',async()=>{
 process.env.ADMIN_PASSWORD='teste';process.env.INTEGRATION_API_KEY='chave-teste';
 const {app}=require('../server');
 const srv=app.listen(0);const base='http://127.0.0.1:'+srv.address().port;
 const post=corpo=>fetch(base+'/api/agendamentos',{method:'POST',
   headers:{'content-type':'application/json'},body:JSON.stringify(corpo)});
 try{
  const mk=(nome,hora)=>({servico:'relaxante',cidade:'Lindóia',data:'2026-12-30',hora,
    nome,telefone:'19999999999',endereco:'Rua Teste, 1',lgpd:true});
  // mesmo horário, disparado junto
  let rs=await Promise.all([post(mk('Ana','09:00')),post(mk('Bia','09:00')),post(mk('Cida','09:00'))]);
  let status=rs.map(r=>r.status).sort();
  assert.deepEqual(status,[201,409,409]);
  const conflito=await rs.find(r=>r.status===409).json();
  assert.match(conflito.erro,/indisponível|escolha outro horário/i);
  // margem: 09:00 ocupa até 10:00 + 15 min; 10:00 simultâneo com 10:30
  rs=await Promise.all([post(mk('Duda','10:00')),post(mk('Eva','10:30'))]);
  status=rs.map(r=>r.status).sort();
  assert.deepEqual(status,[201,409]); // 10:00 cai na margem; 10:30 grava
  // só duas sessões gravadas no dia
  const r=await fetch(base+'/api/integracao/agenda?data=2026-12-30',{headers:{'x-api-key':'chave-teste'}});
  const dia=await r.json();
  assert.equal(dia.sessoes.length,2);
  assert.deepEqual(dia.sessoes.map(s=>s.hora),['09:00','10:30']);
 }finally{srv.close()}
});
