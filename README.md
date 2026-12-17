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

Para pular o assistente e já ter dados de exemplo: `npm run db:seed -w apps/api` (com o banco vazio, depois de `npm run db:migrate`). Login: `admin@demo.local` / `senha1234`.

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
      auth/               login e sessão
      clientes/           clientes (modo MSP)
      organizacao/        unidades, setores e salas
      usuarios/           usuários, disponibilidade, senhas
      auditoria/          registro de todas as ações
  web/
    src/
      paginas/            Setup, Login, Painel, Organização, Usuários, Clientes, Auditoria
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

## Princípios

- **Disponibilidade é informada pela própria pessoa**, nunca rastreada.
- **Toda ação relevante vai para a auditoria** (quem, o quê, quando).
- **Nada é apagado de verdade**: cadastros são desativados.
- **Sem IA**: é uma ferramenta de gestão, não um chatbot.

## Roadmap

- [x] **Fase 1 — Base**: instalação, modos interno/MSP, estrutura organizacional, usuários, perfis, disponibilidade, auditoria
- [ ] **Fase 2 — Núcleo**: chamados (filas, SLA, criticidade, anexos), armário digital, notificações, login via LDAP/AD
- [ ] **Fase 3 — Recursos**: patrimônio com etiqueta QR, estoque integrado aos chamados, termo de responsabilidade, licenças e garantias, importação de planilhas
- [ ] **Fase 4 — Comunicação**: chat (canais, mensagens diretas, chat do chamado), comunicados com confirmação de leitura, incidente em massa
- [ ] **Fase 5 — Gestão**: relatórios e indicadores, manutenção preventiva, fornecedores e contratos, horas e contratos do MSP, planta baixa

## Licença

MIT
