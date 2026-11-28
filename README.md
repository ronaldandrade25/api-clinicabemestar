# API — Clínica Bem Estar (backend)

API REST em **Node.js + Express** que usa o **Supabase** (Postgres + Auth + Storage) como banco de dados e sistema de login.

Ela atende:

| Quem usa | Prefixo | Proteção |
|---|---|---|
| Site público (agendar, consultar, cancelar) | `/api/public/*` | nenhuma (rate limit) |
| Agente de WhatsApp (n8n / GPT Maker) | `/api/n8n/*` | header `x-n8n-secret` |
| Login do painel | `/api/auth/*` | e-mail + senha (Supabase Auth) |
| Painel administrativo (recepção/superadmin) | `/api/dashboard`, `/pacientes`, `/profissionais`, `/servicos`, `/agendamentos`, `/prontuario`, `/financeiro`, `/config` | JWT + conta **admin** |
| Portal do profissional | `/api/portal/*` | JWT + conta **vinculada a um profissional** |
| Health check | `/health` | nenhuma |

> O frontend (React/Vite) está na pasta irmã **`clinica bem estar`**. Os dois projetos usam o **mesmo projeto Supabase**.

---

## 1. Pré-requisitos

- [Node.js 18+](https://nodejs.org)
- Uma conta gratuita no [Supabase](https://supabase.com)

---

## 2. Criar e conectar o Supabase (passo a passo)

### 2.1 Criar o projeto
1. Acesse [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Escolha nome, região e uma **senha do banco** (guarde-a).
3. Aguarde o projeto terminar de ser criado.

### 2.2 Criar as tabelas (rodar os SQLs **na ordem**)
No Supabase: **SQL Editor → New query**, cole o conteúdo de cada arquivo e clique em **Run**:

1. [`supabase/schema.sql`](supabase/schema.sql) — tabelas, RLS, buckets de Storage e Realtime
2. [`supabase/migrations/002_financeiro_contas.sql`](supabase/migrations/002_financeiro_contas.sql)
3. [`supabase/migrations/003_portal_profissional.sql`](supabase/migrations/003_portal_profissional.sql)
4. [`supabase/migrations/004_horario_fixo_profissional.sql`](supabase/migrations/004_horario_fixo_profissional.sql)
5. [`supabase/migrations/005_paciente_cadastrado_por_profissional.sql`](supabase/migrations/005_paciente_cadastrado_por_profissional.sql)

> Rode o `schema.sql` **uma única vez** (ele usa `create table` sem `if not exists`; rodar de novo dá erro de "already exists"). Para confirmar: **Table Editor** deve listar `profissionais`, `servicos`, `pacientes`, `agendamentos`, `despesas` etc., e **Storage** deve ter os buckets `clinica` e `prontuario`.

### 2.3 Copiar as chaves da API
No Supabase: **Project Settings → API** (ou **Connect**). Copie:

| Valor no Supabase | Vai para a variável |
|---|---|
| Project URL | `SUPABASE_URL` |
| `anon` / publishable key | `SUPABASE_ANON_KEY` |
| `service_role` / secret key | `SUPABASE_SERVICE_ROLE_KEY` |

> ⚠️ A `service_role` **ignora todas as regras de segurança (RLS)**. Use **somente** neste backend. Nunca coloque no frontend nem no Git.

---

## 3. Configurar e rodar o backend

```bash
# na pasta api-clinicabemestar
npm install
```

Crie (ou edite) o arquivo **`.env`** na raiz do projeto. Ele já está no `.gitignore`, então não vai para o Git. Conteúdo:

```env
PORT=3001

SUPABASE_URL=https://xxxxxxxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

# Origem(ns) do frontend, separadas por vírgula (CORS)
FRONTEND_URL=http://localhost:5173

# Segredo compartilhado com o n8n / GPT Maker (rotas /api/n8n/*)
N8N_SECRET=troque-por-um-segredo-longo

# (opcional) só estes e-mails conseguem logar no painel. Vazio = qualquer usuário do Supabase Auth
ALLOWED_EMAILS=admin@suaclinica.com
```

> **Atenção:** a variável deve se chamar exatamente `N8N_SECRET`. O nome do **header** HTTP é que é `x-n8n-secret`. Se o `.env` tiver `x-n8n-secret=...` como nome de variável, o servidor responde 500 ("Configuração do servidor incompleta") nas rotas `/api/n8n`.

Rodar:

```bash
npm run dev     # desenvolvimento (nodemon)
npm start       # produção
```

Teste: abra <http://localhost:3001/health> → deve retornar `{"ok":true}`.

---

## 4. Login e senha do **superadmin**

O sistema **não guarda senha própria**: o login é feito pelo **Supabase Auth**. O "superadmin" é simplesmente um usuário do Supabase Auth que **não está vinculado a nenhum profissional** — esse tipo de conta tem acesso total ao painel `/admin`.

### 4.1 Cadastrar o superadmin
1. No Supabase: **Authentication → Users → Add user → Create new user**.
2. Informe **e-mail** e **senha** (ex.: `admin@suaclinica.com` / uma senha forte).
3. Marque **Auto Confirm User** (senão o login falha com "E-mail ainda não confirmado").
4. Clique em **Create user**.

### 4.2 Conectar o login ao sistema
1. **Backend** — (opcional, recomendado) no `.env` coloque o mesmo e-mail em `ALLOWED_EMAILS` para restringir quem pode entrar. Vários e-mails: separe por vírgula. Reinicie o backend.
2. **Frontend** — configure o `.env` do frontend com a **mesma** `URL` e `anon key` do Supabase (veja o README do frontend) e `VITE_API_URL` apontando para esta API.
3. Acesse **`/admin/login`** no frontend (ex.: <http://localhost:5173/admin/login>) e entre com o e-mail e a senha cadastrados no passo 4.1.

### 4.3 Como o sistema decide quem é admin e quem é profissional
Após o login, o frontend chama `GET /api/auth/me`. O backend procura em `profissionais.auth_user_id` o id do usuário logado:

- **Não encontrou** → conta **admin/superadmin** → vai para `/admin` (acesso total).
- **Encontrou** → conta de **profissional** → vai para `/portal` (só vê a própria agenda/pacientes) e é bloqueada nas rotas de admin (403).

### 4.4 Criar login para um profissional
Entre como admin → tela **Profissionais** → **Criar acesso**. O backend cria o usuário no Supabase Auth e preenche `profissionais.auth_user_id` automaticamente. Não precisa criar manualmente.

### 4.5 Trocar / recuperar a senha do superadmin
Supabase → **Authentication → Users** → clique nos `…` do usuário → **Send password recovery** ou **Update user** (define nova senha).

---

## 5. Integração com WhatsApp (n8n / GPT Maker)

Todas as chamadas a `/api/n8n/*` precisam do header:

```
x-n8n-secret: <mesmo valor de N8N_SECRET>
```

Principais rotas: `GET /api/n8n/profissionais`, `/servicos`, `/horarios-disponiveis`, `GET|POST /agendamentos`, `PUT|DELETE /agendamentos/:id`, `POST /agendamentos/:id/reagendar`, `POST /agendamentos/:id/cancelar`.

---

## 6. Deploy (ex.: Render)

- **Build command:** `npm install` · **Start command:** `npm start`
- Configure no painel as mesmas variáveis do `.env` e `NODE_ENV=production`.
- `FRONTEND_URL` = URL do frontend publicado (várias separadas por vírgula).
- Em produção o servidor faz um *self-ping* em `/health` a cada 10 min (usa `RENDER_EXTERNAL_URL` ou `SELF_URL`) para o plano gratuito não "dormir".

---

## 7. Estrutura

```
src/
  server.js          # app Express, CORS, rate limit, montagem das rotas
  supabase.js        # clientes Supabase (service_role e anon)
  config/            # ALLOWED_EMAILS
  middlewares/       # auth (JWT), roles (admin/profissional), n8nAuth
  routes/            # public, n8n, auth, portal e rotas do painel
  services/          # regras de agendamento, disponibilidade, pacientes
  utils/             # crud genérico, horários, self-ping
supabase/
  schema.sql         # schema inicial
  migrations/        # 002 … 005 (rodar em ordem)
```

## 8. Problemas comuns

| Sintoma | Causa / solução |
|---|---|
| `[supabase] SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar definidos` | `.env` ausente ou incompleto |
| "E-mail ou senha inválidos" | usuário não existe no Supabase Auth ou senha errada |
| "E-mail ainda não confirmado" | recriar o usuário com **Auto Confirm User** marcado |
| "E-mail não autorizado" | e-mail não está em `ALLOWED_EMAILS` |
| Erro de CORS / "Origem não permitida" | URL do frontend não está em `FRONTEND_URL` |
| `/api/n8n` retorna 500 / 401 | `N8N_SECRET` ausente no servidor / header `x-n8n-secret` diferente |
| Admin cai em `/portal` | o usuário está vinculado a um profissional (`profissionais.auth_user_id`); use outra conta para admin |
