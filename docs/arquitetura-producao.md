# Serviço de aprovação

Um serviço HTTP e um Postgres. Cerca de 4000 RFQs por semana. As cotações já estão em draft no arquivo `data-pack_platform/draft_quotes.json`. O serviço lê esse arquivo para processar. O arquivo não é carregado no banco.

Dois containers do mesmo serviço atrás de um balanceador interno, na rede da Ridgeline. Segredos em variável de ambiente, nomes no `.env.example`, valores fora do repositório.

```mermaid
flowchart TB
  draft[draft_quotes.json]
  sap[SAP sistema de registro]
  reporting[(Reporting DB somente leitura)]
  stock[Stock API]

  svc[Servico unico]

  pg[(Postgres - aprovacoes auditoria regras)]
  people[Especialista gerente ou backup VP]
  cliente[Cliente]

  sap -.->|export noturno da TI| reporting
  draft -->|leitura para processar| svc
  reporting -->|SELECT preco e aprovadores| svc
  stock -->|GET timeout e backoff| svc
  svc --> pg
  svc -->|fila| people
  people -->|CLI ou HTTP| svc
  people -->|so a pessoa envia| cliente
```

O resultado do processamento (aprovação e auditoria) fica no Postgres até uma pessoa enviar a cotação. O draft em si permanece no JSON. O serviço não grava no SAP e não envia e-mail.

## O que cada caixa cobre

- **draft_quotes.json.** As cotações já estão em draft. O serviço lê o arquivo na hora de processar. Não há carga desse arquivo no Postgres e não há POST de draft.
- **Reporting DB.** Preço de contrato (ou lista) e a lista de aprovadores, inclusive quem está de folga e o backup. Export com mais de 36 h vai para o especialista. Usuário só de leitura. O SAP alimenta esse export; o serviço não fala com o SAP.
- **Stock API.** `GET` com timeout e backoff. Retry esgotado marca estoque indisponível. Leitura com mais de 24 h vai para o especialista. Não bloqueia a fila e não inventa estoque.
- **Serviço, passo 1.** Preço de contrato válido; contrato vencido usa lista e marca a linha.
- **Passo 3.** Mesmo `rfq_id` e as mesmas linhas em 24 h não abrem segundo pedido. A política fica prevista no desenho; a implementação pode ser stub, explicada na gravação.
- **Passo 4.** Regras no Postgres, versionadas, com autor e `effective_at`. Trocar 15%, 25%, US$ 25.000, confiança 0,85 ou as idades não pede deploy. Só gerente regional ou VP grava a versão nova. Abaixo do limite, especialista. Acima, gerente regional ou VP. Backup se o titular está fora. Linha com confiança abaixo de 0,85 passa pelo especialista antes.
- **Passo 5.** Login, listar, aprovar e rejeitar são feitos por CLI ou por HTTP. Os scripts da CLI ficam no `package.json`. Só o especialista ou o aprovador roteado age.
- **Passo 6.** Cada operação do sistema e cada ação manual grava quem, o quê, quando e o status antes e depois, no terminal e no audit log, inclusive erros. Se a auditoria não gravar, a ação falha.
- **Postgres.** Guarda aprovações, auditoria e as versões das regras. O resultado de cada draft processado entra aqui. O JSON de entrada não é copiado para o banco.
- **Pessoa → cliente.** Sempre há assinatura humana. O serviço não envia a cotação.

## Especificações

- **Quem altera regra.** Só um gerente regional ou o VP grava uma versão nova das regras. O especialista não altera regra.
- **Checagem na partida.** Ao iniciar, o sistema verifica se a Stock API responde, se o reporting existe e se `draft_quotes.json` existe. Se algum falhar, o erro vai para o terminal e para o audit log, e o processamento não começa.
- **Início do processamento.** Depois da checagem, o sistema é iniciado lendo as draft quotes e processando cada uma.
- **Log e auditoria.** Toda operação do sistema e toda ação manual escreve no terminal e no audit log, de forma estruturada e simples, inclusive os erros.
- **CLI e HTTP.** As ações de login e de aprovação são feitas por CLI e também por HTTP. Os scripts da CLI ficam no `package.json`. As duas entradas usam a mesma regra: só o especialista ou o aprovador roteado age.

## Passos para construir

### 1. Subir o Postgres

Um banco para aprovações, auditoria e regras. Se a auditoria não gravar, a ação falha. Não crie uma carga dos drafts nesse banco.

### 2. Verificar na partida

Ao iniciar, chame `GET /v1/health` da Stock API e confira se a pasta do reporting e o `draft_quotes.json` existem. Se algo falhar, registre o erro no terminal e no audit log e não processe. Se a checagem passar, o sistema segue para a leitura e o processamento.

### 3. Ler os drafts

Depois da checagem, inicie o sistema lendo `data-pack_platform/draft_quotes.json` e processando cada cotação a partir do arquivo. O JSON continua sendo a fonte dos drafts. O processamento de cada uma é o preço, o estoque, a duplicata e o roteamento dos passos seguintes.

### 4. Aplicar o preço

Leia o reporting com usuário só de `SELECT`. Use o preço de contrato válido. Contrato vencido usa a lista e marca a linha. Export com mais de 36 h vai para o especialista.

### 5. Consultar o estoque

`GET` na Stock API com timeout e novas tentativas. Se acabarem, marque estoque indisponível. Leitura com mais de 24 h também vai para o especialista.

### 7. Rotear pela regra

Carregue a versão vigente no Postgres (15%, 25%, US$ 25.000, confiança 0,85). Abaixo do limite, especialista. Acima, gerente regional ou VP, com backup se o titular está fora. Confiança abaixo de 0,85 passa pelo especialista antes. Trocar a regra grava outra versão, sem deploy. Só gerente regional ou VP pode gravar essa versão. O login da CLI ou o usuário da requisição HTTP identifica quem pediu a troca.

### 8. Listar, aprovar e rejeitar

As ações de login e de aprovação são feitas por CLI e por HTTP. Cadastre os scripts da CLI no `package.json`. No HTTP, o serviço expõe as mesmas ações: login, listar a fila, aprovar e rejeitar. O especialista ou o gerente usa qualquer uma das duas entradas. Só o especialista ou o aprovador roteado age.

### 9. Gravar a auditoria

Cada operação do sistema e cada ação manual registra quem, o quê, quando e o status antes e depois. O mesmo registro sai no terminal e no audit log, em formato estruturado e simples. Erros entram no mesmo log. Se a auditoria não gravar, a ação falha.

### 10. Publicar o serviço

Dois containers atrás de um balanceador interno. Segredos em variável de ambiente. O serviço não envia e-mail e não grava no SAP. A pessoa envia a cotação ao cliente.
