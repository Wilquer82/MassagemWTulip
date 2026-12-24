# API de integração — Ipê × Agenda Home Massagem Humanizada

Fechado com a Ipê em 24/12/2026. Modelo: **a Ipê consulta a API** (sem webhook),
a cada **2 minutos entre 7h e 21h** e espaçado de madrugada. Guarde o `cursor`
da última resposta e deduplique pelo `id` de cada evento.

## Autenticação

Header em todas as chamadas de integração:

```
x-api-key: <chave entregue pelo fluxo seguro>
```

Sem chave ou com chave errada: `401`. Integração não configurada no servidor: `503`.
A chave nunca vai em URL, chat ou repositório.

## Limite de consultas sugerido

- Feed de eventos: 1 consulta a cada 2 min (7h–21h), espaçado de madrugada.
- Agenda do dia / próximas: sob demanda. O resumo é consulta às **20h da véspera** pedindo a agenda do **dia seguinte** (`/agenda?data=<amanhã>`), não resumo da manhã; lembretes usam `/proximas`.
- `limite` do feed: padrão 100, máximo 500. Se `temMais: true`, consulte de novo
  com o novo `cursor` até esgotar.

## GET /api/integracao/eventos?desde=<cursor|ISO>&limite=100

Eventos em ordem crescente. `desde` aceita o `cursor` da resposta anterior
(recomendado) ou uma data ISO 8601. Eventos retidos por **pelo menos 7 dias**
(purga só após 30 dias).

Resposta:

```json
{
  "eventos": [ { "...": "ver exemplos abaixo" } ],
  "cursor": "1766540000000123",
  "temMais": false
}
```

### Conteúdo de cada evento

`id` (único, para dedupe), `seq`, `tipo`, `criadoEm`, `agendamentoId`,
`servico`, `servicoId`, `clientePrimeiroNome`, `cidade`, `bairro`, `inicio`,
`duracaoMin`, `status`, `canalOrigem`, `teste`. Horários em ISO 8601 com fuso
`America/Sao_Paulo` (ex.: `2026-12-28T09:00:00-03:00`).

**Privacidade:** o feed nunca traz endereço completo, telefone, sobrenome nem
dado de saúde/anamnese. Endereço e telefone só em `/agenda` e `/proximas`.

### Exemplos por tipo

Agendamento novo:

```json
{"id":"9b1d...","seq":1766540000000001,"tipo":"agendamento_criado","criadoEm":"2026-12-24T02:30:00.000-03:00","agendamentoId":"507f...","servico":"Massagem Relaxante","servicoId":"relaxante","clientePrimeiroNome":"Maria","cidade":"Lindóia","bairro":"Centro","inicio":"2026-12-28T09:00:00-03:00","duracaoMin":60,"status":"confirmado","canalOrigem":"site","teste":false}
```

Cancelamento:

```json
{"id":"a2c4...","tipo":"agendamento_cancelado","agendamentoId":"507f...","servico":"Massagem Relaxante","clientePrimeiroNome":"Maria","cidade":"Lindóia","inicio":"2026-12-28T09:00:00-03:00","status":"cancelado","canalOrigem":"painel","teste":false}
```

Remarcação (com `horarioAnterior`):

```json
{"id":"b7e1...","tipo":"agendamento_remarcado","agendamentoId":"507f...","inicio":"2026-12-29T14:00:00-03:00","horarioAnterior":"2026-12-28T09:00:00-03:00","status":"confirmado","canalOrigem":"painel","teste":false}
```

Bloqueio e desbloqueio:

```json
{"id":"c91a...","tipo":"bloqueio_criado","agendamentoId":"60aa...","servico":"Bloqueio","clientePrimeiroNome":null,"inicio":"2026-12-30T08:00:00-03:00","duracaoMin":120,"status":"bloqueio","canalOrigem":"painel","teste":false}
{"id":"d03f...","tipo":"bloqueio_removido","agendamentoId":"60aa...","servico":"Bloqueio","inicio":"2026-12-30T08:00:00-03:00","status":"cancelado","canalOrigem":"painel","teste":false}
```

Confirmação da cliente:

```json
{"id":"e55b...","tipo":"confirmacao_cliente","agendamentoId":"507f...","clientePrimeiroNome":"Maria","inicio":"2026-12-28T09:00:00-03:00","status":"confirmado_cliente","canalOrigem":"painel","teste":false}
```

Alteração de endereço/contato de sessão marcada (só os campos, sem os valores):

```json
{"id":"f812...","tipo":"contato_alterado","agendamentoId":"507f...","camposAlterados":["endereco"],"inicio":"2026-12-28T09:00:00-03:00","canalOrigem":"painel","teste":false}
```

Conflito de bloqueio com sessão existente:

```json
{"id":"07aa...","tipo":"conflito_bloqueio","agendamentoId":"60aa...","conflitoCom":"507f...","inicio":"2026-12-28T09:30:00-03:00","canalOrigem":"painel","teste":false}
```

Evento de teste (ignorar no aviso à Silmara):

```json
{"id":"19cd...","tipo":"evento_teste","servico":"Teste de integração","cidade":"Lindóia","status":"teste","canalOrigem":"integracao","teste":true}
```

## POST /api/integracao/eventos/teste

Gera um `evento_teste` no feed para validar a consulta ponta a ponta.

## GET /api/integracao/agenda?data=2026-12-28

Sessões do dia (sem canceladas), **com endereço completo e telefone** — uso:
resumo das 20h da véspera (consultar a data do dia seguinte) e lembrete. Inclui bloqueios do dia.

```json
{"data":"2026-12-28","sessoes":[{"id":"507f...","servico":"Massagem Relaxante","cliente":"Maria Clara Souza","telefone":"19999999999","endereco":"Rua Exemplo, 123","cidade":"Lindóia","bairro":"Centro","inicio":"2026-12-28T09:00:00-03:00","duracaoMin":60,"status":"confirmado"}]}
```

## GET /api/integracao/proximas?limite=20

Próximas sessões a partir de agora, em ordem, mesmo formato da agenda do dia.

## Escopo da chave: somente leitura + evento de teste

A `INTEGRATION_API_KEY` só lê (`GET` de eventos, agenda, próximas e
disponibilidade) e gera o evento de teste. Escrita fica só pelo site e pelo
painel da Silmara. Estes endpoints recusam a chave com `403`:

- `POST /api/integracao/agendamentos` — não cria agendamento.
- `POST /api/integracao/agendamentos/:id/confirmacao` — não registra confirmação.

## Já existentes

- `GET /api/integracao/disponibilidade?data=YYYY-MM-DD&servico=<id>`
