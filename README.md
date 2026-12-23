# Helpdesk TI Manager

Plataforma de gestão de TI: chamados, armário digital (base de conhecimento), patrimônio, licenças, estoque, chat interno, comunicados e incidentes em massa.

**Dois jeitos de rodar, com o mesmo código:**

| | Plataforma (`MODO_AMBIENTES=multi`, padrão) | Instalação própria (`MODO_AMBIENTES=unico`) |
|---|---|---|
| Para quem | Você hospeda uma vez (nuvem, Codespace) e cada equipe cria o seu espaço | Uma organização instala no próprio servidor (o `docker compose` de produção já usa este) |
| Primeira tela | Apresentação, com **Criar conta** e **Entrar** | Assistente de instalação |
| Login | Uma conta para todos os espaços; cada espaço fica em `/e/<espaço>` | Em qualquer endereço, direto no único espaço |
| Dados | No banco da organização | Num banco só (ex.: Supabase), **separados por ambiente pelo próprio Postgres** |

Cada ambiente escolhe, ao ser criado, como a TI trabalha:

- **TI interna**: o setor de TI atende a própria organização (unidades → setores → salas).
- **MSP**: a equipe atende várias empresas clientes, com dados separados por cliente.

E como as pessoas entram: **e-mail e senha** (sempre) e, se quiser, **usuário de rede do AD/LDAP** (Configurações → Login de rede).

## Stack

| Camada | Tecnologia |
|---|---|
| Front | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| API | NestJS 11 + TypeScript |
| Banco | PostgreSQL 16 + Drizzle ORM |
| Login | JWT local + Active Directory/LDAP (opcional) |
| Tempo real | WebSocket (socket.io): chat, sino, chamado aberto e avisos atualizam sozinhos |
| E-mail | SMTP (opcional) |
| Arquivos | Disco do servidor ou storage S3 (Supabase Storage, AWS S3, R2, MinIO) |
| Deploy | Docker Compose, ou qualquer hospedagem Node + Supabase |

## Rodando em desenvolvimento (Codespaces ou local)

No Codespaces o `.devcontainer` já instala tudo e cria os arquivos `.env`. Localmente:

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
npm install
```

Depois, em terminais separados:

```bash
npm run db:up      # sobe o Postgres no Docker
npm run dev:api    # API em http://localhost:3000/api (aplica as migrations sozinha)
npm run dev:web    # Front em http://localhost:5173
```

Abra o front e a **apresentação** aparece: clique em **Criar conta**, veja o passo a passo e crie o seu espaço (nome, cor, modo TI interna/MSP).

**Esqueci minha senha sem SMTP**: em desenvolvimento, se não houver e-mail configurado, o link de redefinição aparece na própria tela (e no log da API), para dar para testar. Em produção (`NODE_ENV=production`) ele **só** vai por e-mail.

Para testar a **instalação própria** (uma organização só, com assistente de instalação), coloque `MODO_AMBIENTES=unico` no `apps/api/.env` e reinicie a API.

Para pular o assistente e já ter dados de exemplo: `npm run db:seed` (com o banco vazio, depois de `npm run db:migrate`). Ele cria o ambiente `demo` (no modo multi, entre por `/entrar/demo`). Vem com equipe, chamados e procedimentos de exemplo. Todos usam a senha `senha1234`:

| Login | Perfil |
|---|---|
| `admin@demo.local` | Administrador |
| `carlos@demo.local` | Gestor de TI |
| `ana@demo.local` / `lucas@demo.local` | Técnicos |
| `juliana@demo.local` | Gestora (RH) — tem um notebook com termo para aceitar depois de uma transferência |
| `joao@demo.local` | Colaborador |

## Rodando em produção

```bash
cp .env.example .env   # troque JWT_SECRET e POSTGRES_PASSWORD!
docker compose --profile prod up -d --build
```

O sistema fica em `http://<servidor>:8080`.

## Colocando na nuvem (Render + Supabase, plano grátis)

O sistema inteiro (front, API e tempo real) roda num **serviço só** no Render, usando a imagem do `Dockerfile` da raiz. O **Supabase** guarda o banco (Postgres) e os anexos (Storage). O login continua sendo o do próprio sistema (e-mail e senha); o Supabase Auth não é usado.

> **Região:** o Render não tem servidor no Brasil. Coloque o Supabase em **East US (North Virginia)** e o Render em **Virginia** (já está no `render.yaml`): API e banco ficam lado a lado e cada tela responde rápido. Os dados ficam nos EUA, o que vale conversar com a chefia/DTI antes de colocar dados reais (LGPD, transferência internacional).

### 1. Supabase (banco e anexos)

1. Crie uma conta em supabase.com e um projeto na região **East US (North Virginia)**. Anote a senha do banco.
2. **Banco**: botão **Connect** → copie a string do **Session pooler** (porta 5432, funciona em IPv4) e troque `[YOUR-PASSWORD]` pela senha. A conexão direta (`db.<projeto>.supabase.co`) só funciona em IPv6, e o *Transaction pooler* (6543) não serve para este sistema.
3. **Anexos**: em **Storage**, crie um bucket **privado** chamado `anexos`. Em **Storage → S3 Configuration**, gere uma chave de acesso e copie o **endpoint**, o **access key id** e o **secret access key**.

### 2. Render (o sistema)

1. Crie uma conta em render.com entrando com o GitHub.
2. **New → Blueprint**, escolha este repositório. O Render lê o `render.yaml` e pede os valores que faltam:
   - `DATABASE_URL`: a string do Session pooler.
   - `S3_ENDPOINT`, `S3_CHAVE_ACESSO`, `S3_CHAVE_SECRETA`: os da etapa 1.3.
   - `CONTATO_RESPONSAVEL`: quem responde pela instalação, aparece nos termos e na política de privacidade (ex.: `Matheus Quaresma (seu-email@exemplo.com)`).
   - `JWT_SECRET` e `CHAVE_CRIPTOGRAFIA` são gerados sozinhos. **Não troque depois**: trocar o JWT desloga todo mundo e trocar a chave obriga a redigitar as senhas de e-mail/AD salvas.
3. **Apply**. O primeiro deploy leva alguns minutos; a própria API cria as tabelas no Supabase. O endereço fica como `https://helpdesk-ti-xxxx.onrender.com`.
4. Abra o endereço, **crie a sua conta** e, na página inicial, **crie o espaço** da sua organização (ex.: `pgm`). Para chamar a equipe, gere um **link de convite** em *Usuários* (ou adicione as pessoas pelo e-mail).
5. Para o **"Esqueci minha senha"** mandar e-mail, em *Environment* do serviço acrescente `SMTP_HOST`, `SMTP_PORTA`, `SMTP_USUARIO`, `SMTP_SENHA` e `SMTP_REMETENTE` (ex.: Gmail com senha de app: `smtp.gmail.com`, `587`). Sem isso, o link sai pelo e-mail configurado em algum espaço da pessoa e, se nenhum tiver, o administrador define uma senha provisória.

Cada `git push` na `main` roda os testes no GitHub e, **se passarem**, o Render publica a versão nova sozinho (as migrations rodam ao iniciar).

### 3. Despertador (evita a espera de 1 minuto)

No plano grátis, o Render desliga o serviço depois de **15 minutos sem acesso**, e o próximo acesso leva cerca de 1 minuto. Para evitar:

1. Crie uma conta gratuita em um serviço de ping agendado, como o **cron-job.org**.
2. Crie uma tarefa que acesse `https://<seu-endereço>.onrender.com/api/saude` **a cada 10 minutos**.

O `/api/saude` também consulta o banco, então o Supabase não é pausado por inatividade. Ligado o mês inteiro, o serviço usa cerca de 744 das **750 horas grátis por mês** do Render: não crie outro serviço grátis na mesma conta.

### 4. Backup automático

O workflow **Backup** (`.github/workflows/backup.yml`) copia todo dia o banco e os anexos, **criptografa** e guarda no GitHub por 30 dias. Para ativar, em *Settings → Secrets and variables → Actions* do repositório, crie:

| Segredo | Valor |
| --- | --- |
| `BACKUP_DATABASE_URL` | a mesma string do Session pooler |
| `BACKUP_SENHA` | senha longa (16+ caracteres) para criptografar. **Guarde fora do GitHub**: sem ela, o backup não abre |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGIAO` (`us-east-1`), `BACKUP_S3_BUCKET` (`anexos`), `BACKUP_S3_CHAVE_ACESSO`, `BACKUP_S3_CHAVE_SECRETA` | opcionais, para incluir os anexos |

Depois, em *Actions → Backup → Run workflow*, rode uma vez para testar. O arquivo aparece em *Artifacts* da execução.

**Restaurar** (num banco novo ou no mesmo):

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass pass:'SUA_SENHA' -in helpdesk-AAAA-MM-DD.tar.gz.enc | tar -xz
# 1) banco novo: suba a API uma vez apontando para ele (cria o papel helpdesk_app e as tabelas) e pare
# 2) restaure por cima (cliente do Postgres 17):
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" banco.dump
# 3) anexos (se o backup tiver):
aws s3 sync anexos s3://anexos --endpoint-url "$S3_ENDPOINT"
```

### 5. Antes de abrir para outras equipes

- Revise o texto dos **termos de uso** e da **política de privacidade** (`apps/web/src/paginas/Legal.tsx`, de preferência com o jurídico). Quem cria um ambiente precisa aceitá-los, e o aceite fica na auditoria com a versão (`VERSAO_TERMOS` em `apps/api/src/setup/setup.service.ts`: troque quando mudar o texto).
- Ao hospedar dados de outras organizações, você passa a ser **operador** desses dados (LGPD).
- Para fechar o cadastro, mude `CADASTRO_ABERTO` para `false` no Render.

### Limites do plano grátis

- **Render**: 512 MB de memória; dorme sem acesso (veja o despertador); arquivos locais somem a cada deploy (por isso os anexos ficam no Supabase).
- **Supabase**: banco de 500 MB e 1 GB de arquivos; pausa o projeto depois de 1 semana sem uso (o despertador evita); sem backup baixável no plano grátis (por isso o workflow de backup).
- **Login de rede (AD)** não funciona na nuvem, a menos que o AD esteja acessível pela internet (LDAPS). Use e-mail e senha.
- **E-mail**: configure em *Configurações → E-mail* com um SMTP (ex.: uma conta Gmail com senha de app).

Quando o uso crescer, o caminho é o plano pago do Render (sempre ligado) e o Pro do Supabase (sem pausa, backups diários).

### Detalhes técnicos

- **Contas da plataforma**: as tabelas `contas`, `conta_espacos`, `convites` e `tokens_senha` são da plataforma (sem `ambiente_id` de dono, sem RLS): a API só lê nelas filtrando pela conta logada ou pelo espaço atual. Tudo de dentro de um espaço continua isolado por RLS.

- **Isolamento**: a migration cria o papel `helpdesk_app`, e a API trabalha com ele. Cada requisição roda numa transação marcada com o ambiente do usuário, e as políticas de **Row Level Security** do Postgres recusam qualquer linha de outro ambiente, mesmo que o código tenha um erro. Em modo multi, **a API se recusa a subir** se o RLS não estiver completo.
- **API REST automática do Supabase**: o sistema não usa. A migration tira o acesso dos papéis `anon` e `authenticated` às tabelas; se quiser, desligue também o *Data API* nas configurações do projeto.
- **Cadastro aberto**: no máximo 5 tentativas de criar espaço e 10 contas novas por hora por IP. Atrás do proxy do Render, o IP real vem do cabeçalho `cf-connecting-ip` (`IP_CLIENTE_CABECALHO`).
- **Variáveis** usadas pela imagem: `WEB_DIR` (pasta do front, já definida no `Dockerfile`), `CORS_ORIGENS` (só se o front ficar em outro endereço), `TRUST_PROXY`, `IP_CLIENTE_CABECALHO`, `CONTATO_RESPONSAVEL`, além das do `.env.example`.

### Etiquetas QR

O código `AT-00001` existe em cada espaço, então a etiqueta leva o espaço junto: `/e/<espaço>/p/AT-00001`. Quem lê sem estar logado entra na conta e volta para a etiqueta. Etiquetas impressas antes (`/p/<ambiente>/AT-00001` ou `/p/AT-00001`) continuam funcionando.

## Estrutura

```
apps/
  api/
    drizzle/              migrations SQL (geradas, versionadas no git)
    src/
      db/schema.ts        tabelas, enums e relações
      common/             guards de login/perfil, decorators, tipos
      setup/              assistente de instalação e configuração
      chamados/           chamados, SLA, atribuição, avaliação
      artigos/            armário digital (busca, versões)
      anexos/             upload e download protegido de arquivos
      categorias/         categorias de atendimento
      notificacoes/       avisos no sino (e por e-mail, se configurado)
      integracoes/        AD/LDAP, e-mail (SMTP) e parâmetros
      patrimonio/         equipamentos, vida útil, termos, licenças, importação de planilha
      estoque/            itens, entradas/saídas, peças usadas em chamados
      auth/               login e sessão
      clientes/           clientes (modo MSP)
      organizacao/        unidades, setores e salas
      usuarios/           usuários, disponibilidade, senhas
      auditoria/          registro de todas as ações
      chat/ comunicados/ incidentes/ tempo-real/   comunicação (Fase 4)
      relatorios/ preventivas/ fornecedores/ horas/ plantas/ rotinas/   gestão (Fase 5)
  web/
    src/
      paginas/            uma tela (ou grupo de telas) por arquivo, carregadas sob demanda
      componentes/        Layout, gráficos e componentes de UI
testes/                   testes de ponta a ponta (rodar.sh) e AD/SMTP falsos
Dockerfile                imagem única da nuvem (a API entrega o front)
render.yaml               blueprint do Render
.github/workflows/        testes a cada push e backup diário
```

### Mudando o banco

Toda tabela de dados tem `ambiente_id` (preenchido sozinho pelo banco) e uma política `isolamento_ambiente`. **Tabela nova**: use `...doAmbiente()` nas colunas, registre `isolamento(tabela)` no fim do `schema.ts` e, na migration, ligue `ENABLE` e `FORCE ROW LEVEL SECURITY`. A API não sobe em modo multi se esquecer.

1. Edite `apps/api/src/db/schema.ts`
2. `npm run db:generate -w apps/api -- --name descricao_da_mudanca`
3. Reinicie a API (ela aplica a migration) ou rode `npm run db:migrate -w apps/api`

`npm run db:studio -w apps/api` abre uma interface para ver os dados.

## Contas e espaços

Uma **conta** (e-mail e senha) é a pessoa na plataforma. Com ela, a pessoa participa de quantos **espaços** quiser; cada espaço é um helpdesk separado (chamados, equipamentos, chat, relatórios), com um perfil próprio para ela em cada um.

- **Página inicial** (`/`): passo a passo de primeiros passos e os cards dos espaços (perfil, avisos não lidos, chamados em aberto). Dentro de um espaço, o endereço é `/e/<espaço>/…`, então dá para ter espaços diferentes em abas diferentes. O nome do espaço, no topo do menu, troca de espaço.
- **Iguais em toda a plataforma**: o **sino** (avisos de todos os espaços, com o nome de cada um; clicar leva para o espaço certo) e **Minha conta** (nome, e-mail, senha, sair de um espaço). O que é de cada espaço (perfil, setor, equipamentos, avisos por e-mail) fica em *Meu perfil neste espaço*.
- **Entrar num espaço existente**:
  - **link de convite**, gerado em *Usuários* (perfil de quem entra, só e-mails de um domínio, validade). Quem abre cria a conta ou usa a que já tem, e entra direto;
  - **o admin adiciona o e-mail**. E-mail sem conta: a conta é criada com uma **senha provisória**, que a pessoa troca no primeiro acesso (antes disso ela não entra em nenhum outro espaço). E-mail que já tem conta: o espaço só aparece na página inicial da pessoa, e a senha continua a dela.
- **Quem mexe no quê**: nome, e-mail e senha são da pessoa. O admin de um espaço só altera esses dados (ou define senha provisória) se a conta participa **apenas** daquele espaço; senão, a própria pessoa faz em *Minha conta* ou em *Esqueci minha senha*.
- **Esqueci minha senha**: link de uso único, válido por 1 hora (no banco fica só o hash). Trocar a senha encerra as sessões abertas em outros aparelhos.
- **Login de rede (AD)**: continua por espaço. Quem entra pelo AD tem uma conta de rede que vale só naquele espaço (o AD de uma organização não responde por contas de outras).
- **Modo único** (instalação própria): o login vai direto para o espaço da organização; a página inicial fica no menu da conta.
- **Quem já usava**: cada pessoa virou uma conta automaticamente (migration `0008`). Se o mesmo e-mail estava em mais de um ambiente com senhas diferentes, vale a senha do ambiente usado por último. Links antigos (`/entrar/<ambiente>`, `/chamados/…`) e etiquetas QR já impressas continuam funcionando.

## Perfis de acesso

| Perfil | Quem é | Pode |
|---|---|---|
| `ADMIN` | Administrador do sistema | Tudo, inclusive auditoria e outros admins |
| `GESTOR_TI` | Coordenação de TI | Gerenciar usuários, estrutura e clientes |
| `TECNICO` | Equipe de TI | Ver usuários e estrutura; atender chamados |
| `GESTOR` | Chefia de setor / responsável no cliente | Ver as pessoas do próprio cliente |
| `COLABORADOR` | Usuário final | Abrir chamados, ver o portal |

**Regra do modo MSP:** a tabela `clientes` sempre existe. No modo interno há um único cliente (`principal = true`), escondido da interface. A equipe de TI (`ADMIN`, `GESTOR_TI`, `TECNICO`) não pertence a nenhum cliente e atende todos; `GESTOR` e `COLABORADOR` sempre pertencem a um, e só enxergam os dados dele.

## Chamados

- **Abertura:** resumo, categoria, criticidade, descrição, "já tentou reiniciar?", local do problema, observações e anexos (fotos, PDF, Office, até 10 arquivos de 10 MB). Enquanto a pessoa escreve, o sistema sugere procedimentos do armário digital.
- **Fluxo:** `Aberto → Em atendimento ⇄ Aguardando solicitante → Resolvido → Fechado` (ou `Cancelado`). Pedir informação, resolver, cancelar e reabrir exigem um texto.
- **SLA:** prazos de 1ª resposta e de solução por criticidade, editáveis em Configurações. Mudar a criticidade recalcula os prazos.
- **Integração com a disponibilidade:** quem assume um chamado vira "Em atendimento · Chamado #N"; ao terminar o último, volta para "Disponível".
- **Notas internas:** só a equipe de TI vê (inclusive os anexos delas).
- **Avaliação:** o solicitante confirma a solução com nota de 1 a 5, ou reabre.

Os arquivos ficam em `apps/api/uploads` (ou em `UPLOADS_DIR`). No Docker, ficam no volume `uploads`. **Inclua essa pasta no backup**, junto com o banco.

## Armário digital

Procedimentos em Markdown, com categoria, palavras-chave, imagens, histórico de versões e visibilidade (**só TI** ou **todos**). A busca entende português: procurar "impressoras" acha "impressora". Técnicos vinculam o procedimento usado ao chamado.

## Login de rede (Active Directory)

Em **Configurações → Login de rede (AD)** (só administradores):

1. Informe o endereço (`ldaps://dc01.empresa.local:636` é o recomendado), a **conta de serviço** (só precisa ler usuários) e o **DN base**.
2. Use **Testar conexão** com um usuário real: o teste mostra se conectou, se achou a pessoa, que perfil ela receberia e se a senha confere.
3. Ative e salve.

Depois disso, as pessoas entram com o mesmo usuário e senha do computador (`joao.silva`, `EMPRESA\joao.silva` ou o e-mail).

- **Primeiro login:** a conta é criada sozinha (pode desligar). O perfil vem do padrão ou dos **grupos do AD** configurados. Com grupos configurados, o AD decide o perfil a cada login.
- **Contas locais continuam valendo.** O admin criado na instalação sempre entra com a senha do sistema, mesmo com o AD fora do ar.
- **Migrar uma conta existente:** edite o usuário e preencha "Usuário de rede". O histórico de chamados é mantido.
- **Segurança:** a senha da conta de serviço fica criptografada no banco (AES-256-GCM, chave em `CHAVE_CRIPTOGRAFIA` ou `JWT_SECRET`). Senha vazia nunca é aceita (evita o "bind anônimo"). Os filtros de busca são escapados, e depois de 8 tentativas erradas o login fica bloqueado por 15 minutos.

## E-mail

Em **Configurações → E-mail**: servidor SMTP, porta, usuário, senha, remetente e o **endereço do sistema** (usado nos links). Tem botão de teste.

Com o e-mail ativo, cada aviso do sino também vai por e-mail, um por pessoa. Cada um pode desligar os e-mails em **Minha conta**.

## Fechamento automático

Em **Configurações → Atendimento**: chamado resolvido que o solicitante não confirma é fechado depois de N dias (padrão 3; 0 desliga). A verificação roda de hora em hora, e o botão "Executar agora" roda na hora.

## Patrimônio

- Cada equipamento ganha um **código interno** (`AT-00012`) e pode ter o número de patrimônio da organização, série, hostname, nota fiscal, valor e garantia.
- **Vida útil:** cadastro, transferências ("de João · RH para Maria · TI"), mudanças de situação, edições, manutenções, peças trocadas, chamados, termos e licenças. Tudo fica registrado sozinho.
- **Termo de responsabilidade:** ao entregar um equipamento, a TI gera o termo; a pessoa lê e aceita dentro do sistema (fica registrado data, hora e IP). Também pode ser impresso para assinatura. O texto modelo está em `apps/api/src/patrimonio/termo.ts`: ajuste com o jurídico/RH.
- **Quem vê o quê:** a TI vê tudo, o gestor vê os equipamentos do seu cliente/organização e o colaborador vê "Meus equipamentos".
- **Importação de planilha** (`.xlsx` ou `.csv`): as colunas são reconhecidas pelo nome (Patrimônio, Tipo, Responsável, Setor, Garantia…). Antes de gravar, o sistema mostra os erros linha a linha, e só importa quando não sobra nenhum erro. Há uma planilha modelo para baixar.
- **Etiquetas QR (opcional):** a página *Etiquetas QR* imprime etiquetas para colar. O QR leva para `/p/AT-00012`: a TI e o responsável caem na ficha, e qualquer outra pessoa da organização cai em "abrir chamado" já com o equipamento. **Imprima as etiquetas acessando o sistema pelo endereço definitivo**, porque é ele que vai dentro do QR.

## Licenças

Quantidade, validade, fornecedor, custo e em quais máquinas cada licença está instalada. O sistema não deixa passar do total comprado. A chave fica criptografada; só administradores e gestores de TI podem vê-la, e cada visualização vai para a auditoria.

## Estoque

Itens com saldo, estoque mínimo e local. As entradas registram custo e nota fiscal; as saídas registram quem retirou; o ajuste de inventário fica só com a gestão e exige motivo. O saldo nunca fica negativo, mesmo com retiradas simultâneas. Quando um item cruza o mínimo, a gestão recebe um aviso.

**No chamado**, o técnico usa *Usar peça do estoque*: o estoque dá baixa, o chamado registra a peça e o equipamento do chamado ganha a anotação na vida útil.

## Chat

Canais e conversas diretas, em tempo real, com arquivos, respostas, edição e "digitando…".

- **#equipe-ti** (só a TI) e **#geral** (TI interna: todo mundo) já vêm criados, e quem é cadastrado (ou entra pelo AD) cai neles sozinho.
- **Canais** são criados por gestores e pela TI. Público: aparece para todos do escopo, que entram com um clique. Privado: só quem for adicionado.
- **Conversa direta** só com quem é da mesma organização (no MSP, do mesmo cliente) ou da equipe de TI.
- **Privacidade**: canal privado e conversa direta não são lidos por ninguém de fora, nem pelo administrador do sistema. A auditoria registra criação de canal e entrada/saída de pessoas, **nunca o conteúdo das mensagens**.
- Mensagem apagada some para todos, junto com os arquivos dela. Conversa silenciada não conta no selo do menu.

## Comunicados

Avisos oficiais com **confirmação de leitura**. Publicam: administrador e gestor de TI (para todos, a equipe de TI, uma organização, unidade ou setor) e gestor (só para a própria organização). Os destinatários são fixados na publicação, então o relatório de quem leu e quem confirmou é exato, e dá para **lembrar** quem falta. Comunicado que pede confirmação (ou urgente não lido) fica numa faixa no topo de todas as telas até a pessoa abrir/confirmar.

## Incidentes em massa

Para problemas que afetam muita gente ("internet caiu no prédio"):

1. A TI abre o incidente e ele aparece numa **faixa no topo** para os afetados, e também na tela de abrir chamado.
2. Quem é afetado clica em **"Isso me afeta"**: abre um chamado já ligado ao incidente (sem duplicar). A TI também liga chamados que já existiam.
3. Cada **atualização** ("causa identificada", "monitorando") vai para o sino e para o histórico de todos os chamados ligados.
4. **Resolver o incidente resolve todos os chamados ligados** de uma vez, com o texto da solução; cada solicitante confirma como de costume.

## Tempo real

O navegador fica conectado à API por WebSocket (`/api/socket.io`, mesmo login). Os avisos só saem **depois que a operação foi gravada** e só para quem pode ver. Desativar um usuário derruba a conexão dele na hora. Se a conexão cair, reconecta sozinho e as telas recarregam.

Para rodar **mais de uma instância da API** (balanceador), é preciso o adaptador Redis do socket.io, ainda não incluído: com uma instância só, funciona como está. No nginx/proxy, o `/api/` precisa repassar o *upgrade* de WebSocket (o `nginx.conf` do projeto já faz).

## Relatórios

Em **Relatórios** (TI e gestores; o gestor vê só a própria organização), com período de 7/30/90 dias, 12 meses ou datas livres, e filtro por técnico, categoria e cliente (MSP):

- **Atendimento**: abertos e resolvidos por dia/semana/mês, SLA de resposta e de solução, tempos médios e medianas, satisfação, reabertos, desempenho por técnico (com horas registradas), por categoria, criticidade, setor e cliente, quem mais abre chamado, equipamentos com mais chamados, categorias em alta e escalações para fornecedores.
- **Patrimônio, contratos e horas** (só TI): equipamentos por situação e garantias vencendo, licenças, estoque abaixo do mínimo e consumo, contratos vencendo em 90 dias e custo mensal por fornecedor.
- Todo gráfico tem **"Ver como tabela"**. Dá para **exportar para Excel** (CSV) e **imprimir/salvar em PDF**.

## Manutenção preventiva

A TI cadastra um **plano** ("limpeza dos notebooks a cada 6 meses") para **um equipamento** ou para **todos de um tipo** (ex.: todos os Notebooks, de um cliente ou de todos), com checklist, técnico, criticidade e antecedência. Na data, a rotina abre **um chamado por equipamento**, já com o checklist, e não duplica se o anterior ainda estiver aberto. A tela tem lista, **agenda do mês** (previstas e geradas), histórico e o botão *Gerar agora*.

No chamado, a TI marca o checklist item a item (fica registrado quem e quando). Ao resolver, o equipamento ganha na vida útil "Manutenção preventiva concluída · checklist 4/4".

## Fornecedores e contratos

- **Fornecedores**: dados, contato e como acionar o suporte.
- **Contratos** (serviço, manutenção, locação, licenciamento, telecom, suporte): valor mensal/total, vigência, SLA em horas, responsável, documentos (PDF do contrato) e **quais equipamentos/licenças ele cobre**. A situação (vigente, vencendo, vencido, encerrado) é calculada sozinha.
- **Vencimento**: o responsável e a gestão de TI recebem aviso no prazo do contrato, com 7 dias e no dia. Contrato com renovação automática é renovado pelo mesmo período.
- **Escalação**: no chamado, *Escalar para fornecedor* registra protocolo e previsão. Se o equipamento tem contrato, ele aparece como sugestão, e o tempo do fornecedor é comparado com o SLA do contrato (entra nos relatórios).
- A ficha do equipamento mostra os contratos que o cobrem e o telefone do suporte.

## Horas

O técnico registra o tempo gasto no próprio chamado (painel *Horas*) ou em **Horas** para tarefas fora de chamado. Cada técnico vê e corrige as suas; a gestão vê e corrige as de todos, filtra e exporta.

**No modo MSP**, a gestão cadastra **pacotes de horas** por cliente ("20 h/mês", valor mensal e valor da hora excedente). A aba *Pacotes e saldo do mês* mostra o consumo de cada cliente; a gestão é avisada em 80% e em 100%. Hora marcada como não faturável não consome o pacote. O **relatório mensal do cliente** (atendimentos, horas, saldo, excedente e valor) sai pronto para imprimir ou salvar em PDF e mandar junto com a cobrança.

## Plantas

A TI envia a imagem da planta de cada andar (PNG, JPG ou WebP) e **marca salas e equipamentos** nela, arrastando para ajustar. Cada ponto fica amarelo quando há chamado em aberto e vermelho quando é crítico ou alto. Qualquer pessoa da organização vê a planta e, clicando num equipamento, abre chamado para ele. A ficha do equipamento tem o link *Ver na planta*.

## Rotinas

De hora em hora a API fecha resolvidos não confirmados, abre as preventivas do dia e manda os avisos de contrato. Em **Configurações → Atendimento**, "Executar agora" roda na hora. Com mais de uma instância da API, deixe `ROTINAS=true` em uma só.

## Testes

`testes/` tem testes de ponta a ponta (mais de 535 verificações): sobem a API de verdade contra um Postgres de verdade, com AD e SMTP falsos, nos modos único e multi (inclusive o isolamento entre ambientes). Rodam no GitHub a cada push (`.github/workflows/testes.yml`), junto com a checagem de tipos, o build e a montagem da imagem da nuvem.

Para rodar no Codespace (pare o `npm run dev:api` antes, porque usa a porta 3000):

```bash
npm run build -w apps/api
cd testes && npm install && pip install pillow
PGPASSWORD=helpdesk bash rodar.sh
```

Eles usam o banco `helpdesk_teste` (apagado e recriado a cada rodada), nunca o `helpdesk` de desenvolvimento.

## Acessibilidade

As telas principais passam na verificação automática do **axe** (WCAG 2.1 AA): contraste de texto, nomes acessíveis em campos e filtros, links distinguíveis sem depender da cor. As telas são carregadas sob demanda: o primeiro acesso baixa só o necessário.

## Princípios

- **Disponibilidade é informada pela própria pessoa**, nunca rastreada.
- **Toda ação relevante vai para a auditoria** (quem, o quê, quando).
- **Nada é apagado de verdade**: cadastros são desativados.
- **Sem IA**: é uma ferramenta de gestão, não um chatbot.

## Roadmap

- [x] **Fase 1 — Base**: instalação, modos interno/MSP, estrutura organizacional, usuários, perfis, disponibilidade, auditoria
- [x] **Fase 2 — Núcleo**: chamados (filas, SLA, criticidade, anexos, avaliação), armário digital, notificações no sistema
- [x] **Fase 2.1**: login via AD/LDAP, notificações por e-mail, fechamento automático de resolvidos, Minha conta
- [x] **Fase 3 — Recursos**: patrimônio com vida útil, termo de responsabilidade, licenças, estoque integrado aos chamados, garantias, importação de planilha, etiquetas QR (opcional)
- [x] **Ambientes**: modo nuvem com vários ambientes isolados por RLS, cadastro público, Supabase (banco + storage S3)
- [x] **Fase 4 — Comunicação**: chat em tempo real (canais, mensagens diretas, arquivos), comunicados com confirmação de leitura, incidente em massa, chamado e sino ao vivo
- [x] **Nuvem**: um serviço só no Render (front + API + tempo real) com Supabase, despertador, backup diário criptografado, termos de uso e privacidade
- [x] **Contas**: uma conta para vários espaços, página inicial com passo a passo, convites, senha provisória, esqueci minha senha, sino e Minha conta únicos
- [x] **Visual da plataforma**: apresentação, página inicial, passo a passo e telas de conta redesenhados (fonte Schibsted Grotesk embutida), rodapé com o autor (edite em `apps/web/src/autor.ts`)
- [x] **Acabamento**: telas sob demanda, revisão de acessibilidade, testes automáticos no GitHub
- [x] **Fase 5 — Gestão**: relatórios e indicadores, manutenção preventiva, fornecedores e contratos, horas e contratos do MSP, planta baixa

## Licença

MIT

## Autor

Feito por **Matheus Rodrigues Quaresma**, desenvolvedor e suporte de TI em São Paulo/SP.
[LinkedIn](https://www.linkedin.com/in/matheus-quaresma-/) · [GitHub](https://github.com/amquaresma)
