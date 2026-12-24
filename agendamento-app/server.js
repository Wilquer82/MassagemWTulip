const express=require('express');const crypto=require('crypto');const path=require('path');
const {SERVICOS,CIDADES,horariosLivres,validar,minutos}=require('./agenda');
const {montarEvento,filtrarEventos,eventosPurgaveis,isoSP}=require('./eventos');
const app=express();app.use(express.json());app.use(express.static(path.join(__dirname,'public')));
let col=null;let colEventos=null;let memoria=[];let memoriaEventos=[];
async function conectar(){
 if(process.env.MONGODB_URI){
   const {MongoClient}=require('mongodb');
   const client=new MongoClient(process.env.MONGODB_URI);
   await client.connect();
   const db=client.db(process.env.MONGODB_DB||'home_massagem_agendamento');
   col=db.collection('agendamentos');colEventos=db.collection('eventos');
   await col.createIndex({data:1,hora:1});await colEventos.createIndex({seq:1});
   console.log('Mongo conectado');
 } else console.log('Sem MONGODB_URI: memória local (só desenvolvimento)');
}
async function listar(){ if(col) return col.find({}).sort({data:1,hora:1}).toArray(); return memoria; }
async function inserir(doc){ if(col){const r=await col.insertOne(doc);doc._id=r.insertedId;} else {doc._id=crypto.randomUUID();memoria.push(doc);} return doc; }
async function atualizar(id,campos){
 if(col){const {ObjectId}=require('mongodb');let oid;try{oid=new ObjectId(id)}catch{return null}
   const r=await col.findOneAndUpdate({_id:oid},{$set:campos},{returnDocument:'after'});return r;}
 const d=memoria.find(x=>x._id===id);if(d)Object.assign(d,campos);return d||null;
}
async function registrarEvento(tipo,doc,extras){
 const ev=montarEvento(tipo,doc,extras);
 if(colEventos){await colEventos.insertOne(ev);
   const purgaveis=eventosPurgaveis(await colEventos.find({}).toArray());
   if(purgaveis.length)await colEventos.deleteMany({id:{$in:purgaveis.map(e=>e.id)}});
 } else {memoriaEventos.push(ev);
   const ids=new Set(eventosPurgaveis(memoriaEventos).map(e=>e.id));
   memoriaEventos=memoriaEventos.filter(e=>!ids.has(e.id));}
 return ev;
}
async function listarEventos(){ if(colEventos) return colEventos.find({}).sort({seq:1}).toArray(); return memoriaEventos; }
app.get('/health',(req,res)=>res.json({status:'ok',db:col?'mongo':'memoria'}));
app.get('/api/servicos',(req,res)=>res.json({servicos:SERVICOS,cidades:CIDADES}));
app.get('/api/disponibilidade',async(req,res)=>{
 const {data,servico}=req.query;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data||''))return res.status(400).json({erro:'Data inválida'});
 res.json({data,horarios:horariosLivres(data,servico,await listar())});
});
async function criar(req,res,canalOrigem='site'){
 const {servico,cidade,bairro,data,hora,nome,telefone,endereco,observacao,lgpd}=req.body||{};
 const s=SERVICOS.find(x=>x.id===servico);
 if(!s||!CIDADES.includes(cidade)||!nome||!telefone||!endereco||lgpd!==true)
   return res.status(400).json({erro:'Preencha serviço, cidade, nome, telefone, endereço e aceite LGPD'});
 const erro=validar(data,hora,servico,await listar());
 if(erro)return res.status(409).json({erro});
 const doc=await inserir({servico:s.nome,servicoId:servico,preco:s.preco,duracao:s.duracao,cidade,bairro:bairro||'',data,hora,nome,telefone,endereco,observacao:observacao||'',status:'confirmado',criadoEm:new Date().toISOString()});
 await registrarEvento('agendamento_criado',doc,{canalOrigem});
 res.status(201).json({agendamento:{id:String(doc._id),servico:doc.servico,preco:doc.preco,cidade,data,hora,nome}});
}
app.post('/api/agendamentos',criar);
function chaveBot(req,res,next){
 if(!process.env.INTEGRATION_API_KEY)return res.status(503).json({erro:'Integração não configurada'});
 if(req.get('x-api-key')!==process.env.INTEGRATION_API_KEY)return res.status(401).json({erro:'Chave inválida'});
 next();
}
app.get('/api/integracao/disponibilidade',chaveBot,async(req,res)=>{
 const {data,servico}=req.query;res.json({data,horarios:horariosLivres(data,servico,await listar())});
});
app.post('/api/integracao/agendamentos',chaveBot,(req,res)=>criar(req,res,'integracao'));
// Integração Ipê: consulta de eventos (sem webhook), agenda do dia e próximas.
// Feed sem endereço/telefone; agenda/próximas com endereço e telefone para
// resumo e lembrete.
app.get('/api/integracao/eventos',chaveBot,async(req,res)=>{
 const limite=parseInt(req.query.limite||'100',10)||100;
 res.json(filtrarEventos(await listarEventos(),{desde:req.query.desde,limite}));
});
app.post('/api/integracao/eventos/teste',chaveBot,async(req,res)=>{
 const ev=await registrarEvento('evento_teste',{servico:'Teste de integração',servicoId:'teste',cidade:'Lindóia',status:'teste'},{canalOrigem:'integracao'});
 res.status(201).json({evento:ev});
});
function sessaoCompleta(d){return{id:String(d._id),servico:d.servico,servicoId:d.servicoId,preco:d.preco||null,
 cliente:d.nome,telefone:d.telefone||null,endereco:d.endereco||null,cidade:d.cidade||null,bairro:d.bairro||null,
 inicio:isoSP(d.data,d.hora),data:d.data,hora:d.hora,duracaoMin:d.duracao,status:d.status};}
app.get('/api/integracao/agenda',chaveBot,async(req,res)=>{
 const {data}=req.query;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data||''))return res.status(400).json({erro:'Data inválida'});
 const doDia=(await listar()).filter(d=>d.data===data&&d.status!=='cancelado');
 res.json({data,sessoes:doDia.map(sessaoCompleta)});
});
app.get('/api/integracao/proximas',chaveBot,async(req,res)=>{
 const limite=Math.min(parseInt(req.query.limite||'20',10)||20,100);
 const agora=new Date(Date.now()-3*3600*1000).toISOString();
 const futuras=(await listar()).filter(d=>d.status!=='cancelado'&&d.servicoId!=='bloqueio'&&isoSP(d.data,d.hora)>=agora.slice(0,19)+'-03:00')
   .sort((a,b)=>(a.data+a.hora).localeCompare(b.data+b.hora)).slice(0,limite);
 res.json({sessoes:futuras.map(sessaoCompleta)});
});
app.post('/api/integracao/agendamentos/:id/confirmacao',chaveBot,async(req,res)=>{
 const d=await atualizar(req.params.id,{status:'confirmado_cliente'});
 if(!d)return res.status(404).json({erro:'Não encontrado'});
 await registrarEvento('confirmacao_cliente',d,{canalOrigem:'integracao'});
 res.json({ok:true});
});
// Painel
function tokenAdmin(){return crypto.createHmac('sha256',process.env.ADMIN_PASSWORD||'').update('home-massagem-admin').digest('hex')}
function authAdmin(req,res,next){
 if(!process.env.ADMIN_PASSWORD)return res.status(503).json({erro:'Senha do painel não configurada'});
 if(req.get('authorization')!=='Bearer '+tokenAdmin())return res.status(401).json({erro:'Não autorizado'});
 next();
}
app.post('/api/admin/login',(req,res)=>{
 if(!process.env.ADMIN_PASSWORD)return res.status(503).json({erro:'Senha do painel ainda não definida'});
 if(req.body?.senha!==process.env.ADMIN_PASSWORD)return res.status(401).json({erro:'Senha incorreta'});
 res.json({token:tokenAdmin()});
});
app.get('/api/admin/agendamentos',authAdmin,async(req,res)=>res.json({agendamentos:await listar()}));
app.patch('/api/admin/agendamentos/:id',authAdmin,async(req,res)=>{
 const campos={};
 const anterior={...(await listar()).find(x=>String(x._id)===req.params.id)};
 if(!anterior)return res.status(404).json({erro:'Não encontrado'});
 if(req.body.status)campos.status=req.body.status;
 const camposContato=['endereco','telefone'].filter(c=>req.body[c]&&req.body[c]!==anterior[c]);
 camposContato.forEach(c=>campos[c]=req.body[c]);
 if(req.body.data&&req.body.hora){
   const todos=(await listar()).filter(x=>String(x._id)!==req.params.id);
   const atual=(await listar()).find(x=>String(x._id)===req.params.id);
   if(!atual)return res.status(404).json({erro:'Não encontrado'});
   const erro=validar(req.body.data,req.body.hora,atual.servicoId,todos);
   if(erro)return res.status(409).json({erro});
   campos.data=req.body.data;campos.hora=req.body.hora;
 }
 const d=await atualizar(req.params.id,campos);
 if(!d)return res.status(404).json({erro:'Não encontrado'});
 if(campos.data&&campos.hora&&(campos.data!==anterior.data||campos.hora!==anterior.hora))
   await registrarEvento('agendamento_remarcado',d,{canalOrigem:'painel',horarioAnterior:isoSP(anterior.data,anterior.hora)});
 if(campos.status==='cancelado'&&anterior.status!=='cancelado')
   await registrarEvento(anterior.servicoId==='bloqueio'?'bloqueio_removido':'agendamento_cancelado',d,{canalOrigem:'painel'});
 if(camposContato.length)
   await registrarEvento('contato_alterado',d,{canalOrigem:'painel',camposAlterados:camposContato});
 res.json({ok:true});
});
app.post('/api/admin/bloqueios',authAdmin,async(req,res)=>{
 const {data,hora,duracao}=req.body||{};
 if(!data||!hora)return res.status(400).json({erro:'Data e hora obrigatórias'});
 const existentes=(await listar()).filter(d=>d.data===data&&d.status!=='cancelado'&&d.servicoId!=='bloqueio');
 const ini=minutos(hora),fim=ini+(duracao||60);
 const conflito=existentes.find(d=>ini<minutos(d.hora)+d.duracao&&minutos(d.hora)<fim);
 const doc=await inserir({servico:'Bloqueio',servicoId:'bloqueio',duracao:duracao||60,data,hora,nome:'Bloqueado pela Silmara',status:'bloqueio',criadoEm:new Date().toISOString()});
 await registrarEvento('bloqueio_criado',doc,{canalOrigem:'painel'});
 if(conflito)await registrarEvento('conflito_bloqueio',doc,{canalOrigem:'painel',conflitoCom:String(conflito._id)});
 res.status(201).json({id:String(doc._id),conflito:conflito?String(conflito._id):null});
});
const port=process.env.PORT||3000;
if(require.main===module)conectar().then(()=>app.listen(port,()=>console.log('Ouvindo',port)));
module.exports={app,conectar};
