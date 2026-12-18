# Helpdesk TI Manager

Plataforma **self-hosted** de gestão de TI: chamados, armário digital (base de conhecimento), patrimônio, licenças, estoque e (em breve) chat interno. Cada organização instala a própria cópia, e os dados ficam na infraestrutura dela.

Funciona em dois modos, escolhidos na instalação:

- **TI interna**: o setor de TI atende a própria organização (unidades → setores → salas).
- **MSP**: a equipe atende várias empresas clientes, com dados separados por cliente.

## Stack

| Camada | Tecnologia |
|---|---|
| Front | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| API | NestJS 11 + TypeScript |
| Banco | PostgreSQL 16 + Drizzle ORM |
| Login | JWT local + Active Directory/LDAP (opcional) |
| E-mail | SMTP (opcional) |
| Deploy | Docker Compose |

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

Para pular o assistente e já ter dados de exemplo: `npm run db:seed` (com o banco vazio, depois de `npm run db:migrate`). Vem com equipe, chamados e procedimentos de exemplo. Todos usam a senha `senha1234`:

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
- [ ] **Fase 4 — Comunicação**: chat (canais, mensagens diretas, chat do chamado), comunicados com confirmação de leitura, incidente em massa
- [ ] **Fase 5 — Gestão**: relatórios e indicadores, manutenção preventiva, fornecedores e contratos, horas e contratos do MSP, planta baixa

## Licença

MIT
