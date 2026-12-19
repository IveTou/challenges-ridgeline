# Problema

-  ~4000 requests para cotação (Requests for quotes (RFQs)) chegam a cada semana 
- O maior problema não é delay de digitação ou IA: cerca de 30% das cotações esperam de 4 a 6 semanas para um gerente regional aprovar discontos acima de 15%*. Outro time está criando uma IA que transformam RQFS em cotações em draft, logo considere os drafts prontos
- Desafio é cosntruir um serviço que pega esses drafts, aplica checagens de pricing e stock e então roteia para a aprovação. Deste modo ficam prontas rapido. Sempre tem alguem para aprovar cada quote
- O Ridgeline exige um registro completo de quem aprovou cada item, bem como o momento em que a aprovação ocorreu.
- tudo que for mocado deve ser explicado assim como sua versão para produção
- COnstruir apenas um data store para cotações, aprovals e audit log


## Sistema

### Pricing and stock (Extraction)

para cada draft aplique o contract pricing (reporting db) e checagem de estoque pela API. Trate dados defasados ​​ou indisponíveis de forma clara. 


## Approval routing

implemente a politica de aprovação como regras configuráveis. Aprovação por um especialista é necessária apenas para valores abaixo de um determinado limite. Acima deste limite roteie para um gerente regional ou VP e defina um aprovador substituto caso o aprovador principal esteja ausente; Linhas com baixo nível de confiança vindas do time de extração devem sempre ir para o especialista.

Regras devem mudar sem um deploy.

** Regras sem release **: documento versionado no Postgres (15%, 25%, US$ 25.000, confiança 0,85, idades de estoque e de export). Troca cria versão nova com autor e effective_at. Quem está de folga e o backup vêm de approvers no export noturno.

## Review and approve

uma API basica onde o especialista ou gerente pode listas as quotes e aprovar ou rejeitar.

## Auditoria
Grave toda ação feita na cotação(quem, o que, quando e status antes e depois)


# Requisitos funcionais

**As chamadas à API de estoque devem incluir uma lógica de nova tentativa** (por exemplo, utilizando *timeout* e *backoff*). Caso as tentativas se esgotem, a proposta deve ser marcada como "estoque indisponível", em vez de ser bloqueada ou ter seu status definido com base em suposições.

Cotações duplicadas devem ser detectadas. O sistema deve prever isso mas não precisa implementar politica

Utilize controle de acesso baseado em funções (especialista versus gerente). Uma verificação simples é suficiente — por exemplo, por meio de um ID de usuário no cabeçalho da requisição —, garantindo que apenas um especialista ou o aprovador designado possa realizar a aprovação. 

Duplicatas: mesmo rfq_id e as mesmas linhas em 24 h não abre segundo pedido de aprovação.

ninguém envia a cotação sem assinatura humana. O serviço não dispara e-mail ao cliente e não grava pedido no SAP.

## Decisões

API HTTP (rascunhos, listagem, aprovar/rejeitar) e o trabalho de preço, estoque e roteamento no mesmo serviço. Dois containers atrás de um balanceador interno bastam para deploy sem queda. Segredos em variáveis de ambiente / cofre, nunca no repositório.

**Postgres**  no lugar do SQLite do desafio: cotações, aprovações, log de auditoria append-only e versões das regras. Se a auditoria não gravar, a ação falha.

** Stock API **: timeout, retry com backoff e, esgotadas as tentativas, stock unavailable na cotação. Leitura antiga (mais de 24 h) também vai para o especialista. Não bloqueia a fila nem inventa estoque.

** Regras sem release **: documento versionado no Postgres (15%, 25%, US$ 25.000, confiança 0,85, idades de estoque e de export). Troca cria versão nova com autor e effective_at. Quem está de folga e o backup vêm de approvers no export noturno.

*Identidade*: no desafio, user id no header. 

Alterações das regras só podem ser feitas por um geente  ou VP

Ao iniciar o sistema, este verifica se o stock api está ok, assim como se há o reporting_db e draft quotes. Após a checagem, o sistema é iniciado lendo as draft quotes e processando

Todas as operações feitas pelo sistema assim como ações manual devem logar no terminal e serem gravadas no audit log de uma forma estruturada e simples, incluindo erros. 


