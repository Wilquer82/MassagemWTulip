const express=require('express');const crypto=require('crypto');const path=require('path');
const {SERVICOS,CIDADES,horariosLivres,validar}=require('./agenda');
const app=express();app.use(express.json());app.use(express.static(path.join(__dirname,'public')));
let col=null;let memoria=[];
async function conectar(){
 if(process.env.MONGODB_URI){
   const {MongoClient}=require('mongodb');
   const client=new MongoClient(process.env.MONGODB_URI);
   await client.connect();
   col=client.db(process.env.MONGODB_DB||'home_massagem_agendamento').collection('agendamentos');
   await col.createIndex({data:1,hora:1});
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
app.get('/health',(req,res)=>res.json({status:'ok',db:col?'mongo':'memoria'}));
app.get('/api/servicos',(req,res)=>res.json({servicos:SERVICOS,cidades:CIDADES}));
app.get('/api/disponibilidade',async(req,res)=>{
 const {data,servico}=req.query;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data||''))return res.status(400).json({erro:'Data inválida'});
 res.json({data,horarios:horariosLivres(data,servico,await listar())});
});
async function criar(req,res){
 const {servico,cidade,data,hora,nome,telefone,endereco,observacao,lgpd}=req.body||{};
 const s=SERVICOS.find(x=>x.id===servico);
 if(!s||!CIDADES.includes(cidade)||!nome||!telefone||!endereco||lgpd!==true)
   return res.status(400).json({erro:'Preencha serviço, cidade, nome, telefone, endereço e aceite LGPD'});
 const erro=validar(data,hora,servico,await listar());
 if(erro)return res.status(409).json({erro});
 const doc=await inserir({servico:s.nome,servicoId:servico,preco:s.preco,duracao:s.duracao,cidade,data,hora,nome,telefone,endereco,observacao:observacao||'',status:'confirmado',criadoEm:new Date().toISOString()});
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
app.post('/api/integracao/agendamentos',chaveBot,criar);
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
 if(req.body.status)campos.status=req.body.status;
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
 res.json({ok:true});
});
app.post('/api/admin/bloqueios',authAdmin,async(req,res)=>{
 const {data,hora,duracao}=req.body||{};
 if(!data||!hora)return res.status(400).json({erro:'Data e hora obrigatórias'});
 const doc=await inserir({servico:'Bloqueio',servicoId:'bloqueio',duracao:duracao||60,data,hora,nome:'Bloqueado pela Silmara',status:'bloqueio',criadoEm:new Date().toISOString()});
 res.status(201).json({id:String(doc._id)});
});
const port=process.env.PORT||3000;
if(require.main===module)conectar().then(()=>app.listen(port,()=>console.log('Ouvindo',port)));
module.exports={app,conectar};
