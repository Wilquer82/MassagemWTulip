// Feed de eventos para a Ipê (integração por consulta, sem webhook).
// Privacidade: o feed NUNCA carrega endereço completo, telefone nem dado de
// saúde/anamnese. Endereço e telefone só nos endpoints de agenda do dia e
// próximas sessões, para resumo e lembrete.
const crypto = require('crypto');

const TIPOS = [
  'agendamento_criado',
  'agendamento_cancelado',
  'agendamento_remarcado',
  'bloqueio_criado',
  'bloqueio_removido',
  'confirmacao_cliente',
  'contato_alterado',
  'conflito_bloqueio',
  'evento_teste',
];

const RETENCAO_MINIMA_DIAS = 7;
// Purga só bem depois do mínimo, para nunca apagar evento que a Ipê
// ainda não teve chance de ler.
const PURGA_APOS_DIAS = 30;

// ISO 8601 com fuso America/Sao_Paulo (UTC-3, sem horário de verão).
function isoSP(data, hora) {
  if (!data || !hora) return null;
  return `${data}T${hora}:00-03:00`;
}
function agoraSP(d = new Date()) {
  const sp = new Date(d.getTime() - 3 * 3600 * 1000);
  return sp.toISOString().replace('Z', '-03:00');
}
function primeiroNome(nome) {
  return String(nome || '').trim().split(/\s+/)[0] || null;
}

let contador = 0;
function proximoSeq() {
  contador = (contador + 1) % 1000;
  return Date.now() * 1000 + contador;
}

// Monta o evento com o conteúdo mínimo combinado. `doc` é o agendamento
// ou bloqueio; campos sensíveis do doc são ignorados de propósito.
function montarEvento(tipo, doc = {}, extras = {}) {
  if (!TIPOS.includes(tipo)) throw new Error('Tipo de evento inválido: ' + tipo);
  const evento = {
    id: crypto.randomUUID(),
    seq: proximoSeq(),
    tipo,
    criadoEm: agoraSP(),
    agendamentoId: doc._id ? String(doc._id) : (extras.agendamentoId || null),
    servico: doc.servico || null,
    servicoId: doc.servicoId || null,
    clientePrimeiroNome: doc.servicoId === 'bloqueio' ? null : primeiroNome(doc.nome),
    cidade: doc.cidade || null,
    bairro: doc.bairro || null,
    inicio: isoSP(doc.data, doc.hora),
    duracaoMin: doc.duracao || null,
    status: doc.status || null,
    canalOrigem: extras.canalOrigem || 'sistema',
    teste: tipo === 'evento_teste' ? true : false,
  };
  if (extras.horarioAnterior) evento.horarioAnterior = extras.horarioAnterior;
  if (extras.camposAlterados) evento.camposAlterados = extras.camposAlterados;
  if (extras.conflitoCom) evento.conflitoCom = extras.conflitoCom;
  return evento;
}

// Cursor opaco: último seq lido. Aceita também ISO em `desde`.
function filtrarEventos(eventos, { desde, limite = 100 } = {}) {
  const ordenados = [...eventos].sort((a, b) => a.seq - b.seq);
  let filtrados = ordenados;
  if (desde !== undefined && desde !== null && desde !== '') {
    if (/^\d+$/.test(String(desde))) {
      const seq = Number(desde);
      filtrados = ordenados.filter(e => e.seq > seq);
    } else {
      const t = Date.parse(desde);
      if (!Number.isNaN(t)) filtrados = ordenados.filter(e => Date.parse(e.criadoEm) > t);
    }
  }
  const pagina = filtrados.slice(0, Math.min(Math.max(limite, 1), 500));
  return {
    eventos: pagina,
    cursor: pagina.length ? String(pagina[pagina.length - 1].seq) : (desde ? String(desde) : null),
    temMais: filtrados.length > pagina.length,
  };
}

// Eventos que já podem ser purgados: só os mais velhos que PURGA_APOS_DIAS,
// sempre respeitando a retenção mínima de 7 dias.
function eventosPurgaveis(eventos, agora = new Date()) {
  const limite = agora.getTime() - PURGA_APOS_DIAS * 86400 * 1000;
  return eventos.filter(e => Date.parse(e.criadoEm) < limite);
}

module.exports = {
  TIPOS, RETENCAO_MINIMA_DIAS, PURGA_APOS_DIAS,
  isoSP, agoraSP, primeiroNome, montarEvento, filtrarEventos, eventosPurgaveis,
};
