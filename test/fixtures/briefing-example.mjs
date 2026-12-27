export function briefing() {
  return `# Raw Briefing

## Problema

Pequenas equipes perdem tarefas de suporte porque os pedidos chegam em canais dispersos.

## Pessoas envolvidas

Analistas de suporte, clientes internos e líderes que acompanham a fila.

## Resultado desejado

Uma fila única permite registrar, priorizar e acompanhar cada pedido sem planilhas paralelas.

## Contexto, restrições e referências

Primeiro piloto em oito semanas; integração inicial somente com e-mail corporativo.
`;
}

export function criticalInterview() {
  return `# Entrevista crítica de briefing

## Matriz de cobertura

| Tema | Estado | Evidência |
| --- | --- | --- |
| Problema e métrica de sucesso | resolved | A fila única reduz pedidos perdidos e mede o tempo até primeira resposta. |
| Usuários e papéis | resolved | Analistas tratam pedidos; líderes acompanham SLA; solicitantes acompanham o retorno. |
| Escopo e não-escopo | resolved | O piloto centraliza e-mail; não inclui chatbot nem automação de resposta. |
| Regras e exceções | resolved | Todo pedido recebe prioridade; urgências exigem justificativa registrada. |
| Dados e ownership | resolved | Suporte é dono da fila; solicitantes são donos do conteúdo de seus pedidos. |
| Autorização e privacidade | resolved | Somente membros autenticados veem dados internos de sua área. |
| Integrações e dependências | deferred | A integração com e-mail corporativo depende de credenciais do time de infraestrutura. |
| UX, acessibilidade e canais | resolved | A fila web precisa operar por teclado e informar falhas de envio claramente. |
| Restrições operacionais | resolved | O piloto deve estar disponível em oito semanas com suporte no horário comercial. |
| Riscos e critérios de aceite | resolved | Adoção baixa será medida semanalmente; sucesso exige pedidos rastreáveis sem planilhas paralelas. |

## Questões e decisões

### Q-001

- Classificação: blocking
- Pergunta: Quem pode visualizar pedidos que contêm informações internas de outra área?
- Resposta: Apenas analistas autorizados e líderes da área responsável podem ver o pedido completo.
- Contraponto: Confirmamos que solicitantes de outras áreas não devem acessar anexos ou comentários internos.
- Decisão: O piloto terá visibilidade restrita por área e a política detalhada será refinada no discovery.
- Estado: resolved

## Decisão de readiness

O briefing está pronto para discovery porque o problema, o recorte do piloto e as decisões de acesso estão claros; a credencial de e-mail possui dono e foi formalmente adiada.
`;
}

export function projectBrief() {
  return `# Project Brief

## Nome do projeto

Fila de suporte interno.

## Elevator pitch

Uma fila única para equipes pequenas registrarem, priorizarem e acompanharem pedidos internos sem planilhas paralelas.

## Problema e métrica de sucesso

Pedidos chegam em canais dispersos; o sucesso do piloto será reduzir pedidos perdidos e medir o tempo até a primeira resposta.

## Usuários e papéis

Analistas tratam pedidos, líderes acompanham o SLA e solicitantes consultam o retorno das próprias demandas.

## Escopo e prioridades

O primeiro piloto centraliza pedidos recebidos por e-mail, permite priorização e acompanha o status de cada solicitação.

## Não-escopo explícito

Chatbot, automação de respostas, integrações adicionais e relatórios avançados ficam fora deste piloto.

## Regras de negócio e exceções

Todo pedido recebe prioridade; urgências precisam de justificativa e a visibilidade respeita a área responsável.

## UX, acessibilidade e canais

A aplicação web deve funcionar por teclado, comunicar falhas de envio e manter a jornada de consulta simples para solicitantes.

## Dados, ownership e integrações

Suporte é dono da fila; solicitantes são donos do conteúdo. A única integração inicial é o e-mail corporativo.

## Autenticação, autorização e privacidade

Pessoas autenticadas acessam somente sua área; analistas e líderes autorizados podem ver pedidos completos e anexos internos.

## Restrições operacionais

O piloto precisa operar em oito semanas, no horário comercial, com desempenho adequado para a fila diária e sem custo extra não aprovado.

## Hipóteses, perguntas abertas e riscos

A credencial de e-mail depende da infraestrutura; o risco de baixa adoção será acompanhado semanalmente por pedidos criados na fila.

## Critérios de aceite

Um pedido pode ser registrado, priorizado, acompanhado e consultado por pessoas autorizadas, sem depender de planilhas paralelas.

## Readiness para discovery

O briefing está pronto para detalhar regras, integrações e domínio; a credencial de e-mail foi adiada com responsável conhecido.
`;
}
