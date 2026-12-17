# Helpdesk TI Manager

Plataforma **self-hosted** de gestão de TI: chamados, armário digital (base de conhecimento), patrimônio, estoque e chat interno. Cada organização instala a própria cópia, e os dados ficam na infraestrutura dela.

Funciona em dois modos, escolhidos na instalação:

- **TI interna**: o setor de TI atende a própria organização (unidades → setores → salas).
- **MSP**: a equipe atende várias empresas clientes, com dados separados por cliente.

## Stack

| Camada | Tecnologia |
|---|---|
| Front | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| API | NestJS 11 + TypeScript |
| Banco | PostgreSQL 16 + Drizzle ORM |
| Login | JWT (LDAP/Active Directory no roadmap) |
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
| `juliana@demo.local` | Gestora (RH) |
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
      notificacoes/       avisos dentro do sistema
      auth/               login e sessão
      clientes/           clientes (modo MSP)
      organizacao/        unidades, setores e salas
      usuarios/           usuários, disponibilidade, senhas
      auditoria/          registro de todas as ações
  web/
    src/
      paginas/            Painel, Chamados, Armário digital, Configurações, Organização, Usuários, Clientes, Auditoria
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

## Princípios

- **Disponibilidade é informada pela própria pessoa**, nunca rastreada.
- **Toda ação relevante vai para a auditoria** (quem, o quê, quando).
- **Nada é apagado de verdade**: cadastros são desativados.
- **Sem IA**: é uma ferramenta de gestão, não um chatbot.

## Roadmap

- [x] **Fase 1 — Base**: instalação, modos interno/MSP, estrutura organizacional, usuários, perfis, disponibilidade, auditoria
- [x] **Fase 2 — Núcleo**: chamados (filas, SLA, criticidade, anexos, avaliação), armário digital, notificações no sistema
- [ ] **Fase 2.1**: login via LDAP/AD, notificações por e-mail, fechamento automático de resolvidos
- [ ] **Fase 3 — Recursos**: patrimônio com etiqueta QR, estoque integrado aos chamados, termo de responsabilidade, licenças e garantias, importação de planilhas
- [ ] **Fase 4 — Comunicação**: chat (canais, mensagens diretas, chat do chamado), comunicados com confirmação de leitura, incidente em massa
- [ ] **Fase 5 — Gestão**: relatórios e indicadores, manutenção preventiva, fornecedores e contratos, horas e contratos do MSP, planta baixa

## Licença

MIT
