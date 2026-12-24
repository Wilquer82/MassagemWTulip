const test=require('node:test');const assert=require('node:assert');
const {horariosLivres,validar}=require('../agenda');
// 2026-12-28 segunda, 2026-12-27 domingo
test('domingo fechado',()=>{assert.deepEqual(horariosLivres('2026-12-27','relaxante',[]),[]);assert.match(validar('2026-12-27','09:00','relaxante',[]),/Domingo/)});
test('fora do horário',()=>{assert.match(validar('2026-12-28','07:30','relaxante',[]),/Fora/);assert.match(validar('2026-12-28','17:30','relaxante',[]),/Fora/)});
test('conflito e margem de deslocamento',()=>{
 const ocup=[{data:'2026-12-28',hora:'09:00',duracao:60,status:'confirmado'}];
 const livres=horariosLivres('2026-12-28','relaxante',ocup);
 assert.ok(!livres.includes('09:00'));assert.ok(!livres.includes('10:00')); // margem 15min após 10:00
 assert.ok(livres.includes('10:30'));assert.ok(!livres.includes('08:00')); // terminaria 09:00 sem margem
});
test('cancelado libera',()=>{
 const ocup=[{data:'2026-12-28',hora:'09:00',duracao:60,status:'cancelado'}];
 assert.ok(horariosLivres('2026-12-28','relaxante',ocup).includes('09:00'));
});
test('criação e cancelamento via API',async()=>{
 process.env.ADMIN_PASSWORD='teste';
 const {app}=require('../server');
 const srv=app.listen(0);const base='http://127.0.0.1:'+srv.address().port;
 try{
  const corpo={servico:'relaxante',cidade:'Lindóia',data:'2026-12-28',hora:'09:00',nome:'Cliente Fictícia',telefone:'19999999999',endereco:'Rua Teste, 1',lgpd:true};
  let r=await fetch(base+'/api/agendamentos',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(corpo)});
  assert.equal(r.status,201);const id=(await r.json()).agendamento.id;
  r=await fetch(base+'/api/agendamentos',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(corpo)});
  assert.equal(r.status,409);
  r=await fetch(base+'/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({senha:'teste'})});
  const token=(await r.json()).token;
  r=await fetch(base+'/api/admin/agendamentos/'+id,{method:'PATCH',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({status:'cancelado'})});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/disponibilidade?data=2026-12-28&servico=relaxante');
  assert.ok((await r.json()).horarios.includes('09:00'));
 }finally{srv.close()}
});
