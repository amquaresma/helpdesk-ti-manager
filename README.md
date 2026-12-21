# Helpdesk TI Manager

Plataforma de gestão de TI: chamados, armário digital (base de conhecimento), patrimônio, licenças, estoque, chat interno, comunicados e incidentes em massa.

**Dois jeitos de rodar, com o mesmo código:**

| | Instalação própria (`MODO_AMBIENTES=unico`, padrão) | Nuvem (`MODO_AMBIENTES=multi`) |
|---|---|---|
| Para quem | Uma organização instala no próprio servidor | Você hospeda uma vez e cada equipe de TI cria o seu ambiente |
| Primeira tela | Assistente de instalação | "Entre no seu ambiente" / "Criar meu ambiente" |
| Login | Em qualquer endereço | `/entrar/<ambiente>` (ex.: `/entrar/pgm-sp`) |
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

Abra o front e o **assistente de instalação** aparece: nome da organização, cor, modo (TI interna/MSP) e a conta do administrador.

Para testar o **modo nuvem** localmente, coloque `MODO_AMBIENTES=multi` no `apps/api/.env` e reinicie a API: a primeira tela vira "Entre no seu ambiente", com o link **Criar meu ambiente**.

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

## Rodando na nuvem com Supabase (modo multi)

O Supabase entra como **banco (Postgres) e storage dos anexos**. O login continua sendo o do próprio sistema (e-mail/senha e AD opcional); o Supabase Auth não é usado.

1. **Crie o projeto** no Supabase, de preferência na região **São Paulo (sa-east-1)**.
2. **Banco**: em *Connect*, copie a string do **Session pooler** (porta 5432, funciona em IPv4) e coloque em `DATABASE_URL`. A conexão direta (`db.<projeto>.supabase.co`) só funciona em IPv6, e o *Transaction pooler* (6543) é para funções serverless.
3. **Anexos**: crie um bucket **privado** (ex.: `anexos`) em *Storage*. Em *Storage → S3 Configuration*, gere uma chave de acesso e copie o endpoint e a região.
4. **Variáveis da API**:

   ```bash
   MODO_AMBIENTES=multi
   DATABASE_URL=postgresql://postgres.<projeto>:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres
   JWT_SECRET=<valor longo e aleatório>
   CHAVE_CRIPTOGRAFIA=<outro valor longo e aleatório>
   ARMAZENAMENTO=s3
   S3_ENDPOINT=https://<projeto>.storage.supabase.co/storage/v1/s3
   S3_REGIAO=sa-east-1
   S3_BUCKET=anexos
   S3_CHAVE_ACESSO=<access key id>
   S3_CHAVE_SECRETA=<secret access key>
   ```

5. **Suba a API** (ela cria as tabelas sozinha) e o front. Depois acesse `/criar-ambiente`.

Detalhes importantes:

- **Isolamento**: a migration cria o papel `helpdesk_app`, e a API trabalha com ele. Cada requisição roda numa transação marcada com o ambiente do usuário, e as políticas de **Row Level Security** do Postgres recusam qualquer linha de outro ambiente, mesmo que o código tenha um erro. Em modo multi, **a API se recusa a subir** se o RLS não estiver completo.
- **API REST automática do Supabase**: o sistema não usa. A migration tira o acesso dos papéis `anon` e `authenticated` às tabelas; se quiser, desligue também o *Data API* nas configurações do projeto.
- **Cadastro aberto**: por padrão qualquer pessoa cria um ambiente (máximo de 5 tentativas por hora por IP). Para só você criar, use `CADASTRO_ABERTO=false` depois de criar os ambientes.
- **Login de rede (AD) na nuvem**: só funciona se o servidor da API conseguir alcançar o AD da organização (VPN ou LDAPS exposto). Para quem não tem isso, e-mail e senha.
- **Plano gratuito** do Supabase: bom para testar; ele pausa projetos parados e tem limite de espaço. Para uso real, plano pago e backups ativados.
- **LGPD**: ao hospedar dados de outras organizações, você passa a ser operador desses dados. Tenha termos de uso e política de privacidade antes de abrir o cadastro ao público.

### Etiquetas QR no modo multi

O código `AT-00001` existe em cada ambiente, então a etiqueta leva o ambiente junto: `/p/<ambiente>/AT-00001`. Quem lê sem estar logado cai no login daquele ambiente e volta para a etiqueta.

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
  web/
    src/
      paginas/            Painel, Chamados, Armário digital, Patrimônio, Licenças, Estoque, Configurações, Minha conta, Organização, Usuários, Clientes, Auditoria
      componentes/        Layout e componentes de UI
```

### Mudando o banco

Toda tabela de dados tem `ambiente_id` (preenchido sozinho pelo banco) e uma política `isolamento_ambiente`. **Tabela nova**: use `...doAmbiente()` nas colunas, registre `isolamento(tabela)` no fim do `schema.ts` e, na migration, ligue `ENABLE` e `FORCE ROW LEVEL SECURITY`. A API não sobe em modo multi se esquecer.

1. Edite `apps/api/src/db/schema.ts`
2. `npm run db:generate -w apps/api -- --name descricao_da_mudanca`
3. Reinicie a API (ela aplica a migration) ou rode `npm run db:migrate -w apps/api`

`npm run db:studio -w apps/api` abre uma interface para ver os dados.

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
- [x] **Fase 5 — Gestão**: relatórios e indicadores, manutenção preventiva, fornecedores e contratos, horas e contratos do MSP, planta baixa

## Licença

MIT
