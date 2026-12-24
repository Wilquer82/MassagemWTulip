const SERVICOS=[
 {id:'relaxante',nome:'Massagem Relaxante',preco:180,duracao:60},
 {id:'drenagem',nome:'Drenagem Linfática',preco:200,duracao:60},
 {id:'reflexologia',nome:'Reflexologia',preco:150,duracao:50},
 {id:'facial',nome:'Massagem Facial',preco:140,duracao:50},
 {id:'terapeutica',nome:'Massagem Terapêutica',preco:220,duracao:60}];
const CIDADES=['Lindóia','Águas de Lindóia','Serra Negra','Itapira'];
const ABRE=8*60, FECHA=18*60, MARGEM=15;
function minutos(h){const[a,b]=h.split(':').map(Number);return a*60+b}
function hora(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
function diaSemana(data){return new Date(data+'T12:00:00Z').getUTCDay()}
function horariosLivres(data,servicoId,ocupados){
 const s=SERVICOS.find(x=>x.id===servicoId); if(!s||diaSemana(data)===0) return [];
 const livres=[];
 for(let ini=ABRE; ini+s.duracao<=FECHA; ini+=30){
   const fim=ini+s.duracao;
   const conflito=ocupados.some(o=>o.data===data && o.status!=='cancelado' && ini < minutos(o.hora)+o.duracao+MARGEM && minutos(o.hora) < fim+MARGEM);
   if(!conflito) livres.push(hora(ini));
 }
 return livres;
}
function validar(data,horaStr,servicoId,ocupados){
 const s=SERVICOS.find(x=>x.id===servicoId);
 if(!s) return 'Serviço inválido';
 if(diaSemana(data)===0) return 'Domingo fechado';
 const ini=minutos(horaStr);
 if(ini<ABRE||ini+s.duracao>FECHA) return 'Fora do horário de atendimento (08:00–18:00)';
 if(!horariosLivres(data,servicoId,ocupados).includes(horaStr)) return 'Horário indisponível';
 return null;
}
module.exports={SERVICOS,CIDADES,ABRE,FECHA,MARGEM,horariosLivres,validar,minutos,hora};
