-- ============================================================================
-- Clínica Bem Estar — Schema Supabase (Postgres)
-- Rode este arquivo inteiro no SQL Editor do Supabase (Project → SQL Editor → New query)
-- ============================================================================

create extension if not exists "pgcrypto";

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ============================================================================
-- PROFISSIONAIS
-- ============================================================================
create table profissionais (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  especialidade text not null,
  registro_conselho text,                        -- CRM/CRP/CREFITO etc.
  whatsapp text,
  foto_url text,
  ativo boolean not null default true,
  dias_folga int[] not null default '{}',        -- 0=domingo ... 6=sábado
  duracao_padrao_min int not null default 30,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profissionais_updated before update on profissionais
  for each row execute function set_updated_at();

create table profissional_excecoes (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  data date not null,
  fechado boolean not null default false,
  inicio time,
  fim time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profissional_id, data)
);
create trigger trg_prof_excecoes_updated before update on profissional_excecoes
  for each row execute function set_updated_at();

-- ============================================================================
-- SERVIÇOS (consultas/procedimentos)
-- ============================================================================
create table servicos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  especialidade text,
  valor numeric(10,2) not null default 0,
  tempo_min int not null default 30,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_servicos_updated before update on servicos
  for each row execute function set_updated_at();

-- Quais profissionais realizam quais serviços (N:N)
create table servico_profissionais (
  servico_id uuid not null references servicos(id) on delete cascade,
  profissional_id uuid not null references profissionais(id) on delete cascade,
  primary key (servico_id, profissional_id)
);

-- ============================================================================
-- PACIENTES
-- ============================================================================
create table pacientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text not null,                         -- somente dígitos
  cpf text,
  data_nascimento date,
  email text,
  endereco text,
  alergias text,
  medicamentos_uso text,
  observacoes text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_pacientes_updated before update on pacientes
  for each row execute function set_updated_at();
create index pacientes_telefone_idx on pacientes (telefone);
create unique index pacientes_telefone_uk on pacientes (telefone) where ativo is true;

-- ============================================================================
-- CONFIGURAÇÕES (linhas únicas / singleton, id fixo = 1)
-- ============================================================================
create table config_horarios (
  id smallint primary key default 1 check (id = 1),
  inicio time not null default '08:00',
  fim time not null default '18:00',
  interval_min int not null default 30,
  break_start time,
  break_end time,
  updated_at timestamptz not null default now()
);
insert into config_horarios (id) values (1);
create trigger trg_config_horarios_updated before update on config_horarios
  for each row execute function set_updated_at();

create table config_semana (
  id smallint primary key default 1 check (id = 1),
  weekdays int[] not null default '{1,2,3,4,5}',
  updated_at timestamptz not null default now()
);
insert into config_semana (id) values (1);
create trigger trg_config_semana_updated before update on config_semana
  for each row execute function set_updated_at();

create table config_excecoes (
  id uuid primary key default gen_random_uuid(),
  data date not null unique,
  fechado boolean not null default true,          -- feriado/recesso da clínica
  inicio time,
  fim time,
  motivo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_config_excecoes_updated before update on config_excecoes
  for each row execute function set_updated_at();

create table config_clinica (
  id smallint primary key default 1 check (id = 1),
  nome text not null default 'Clínica Bem Estar',
  logo_url text,
  banner_image_url text,
  banner_titulo text,
  banner_subtitulo text,
  cor_primaria text not null default '#2F8F7A',
  cor_secundaria text not null default '#0F2A24',
  endereco text,
  maps_embed_url text,
  telefone text,
  whatsapp text,
  instagram text,
  facebook text,
  updated_at timestamptz not null default now()
);
insert into config_clinica (id) values (1);
create trigger trg_config_clinica_updated before update on config_clinica
  for each row execute function set_updated_at();

-- ============================================================================
-- AGENDAMENTOS
-- ============================================================================
create table agendamentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid references pacientes(id),
  paciente_nome text not null,                    -- snapshot
  paciente_telefone text not null,                -- snapshot, somente dígitos
  profissional_id uuid references profissionais(id),
  profissional_nome text,                         -- snapshot
  servico_id uuid references servicos(id),
  servico_nome text,                              -- snapshot
  servico_valor numeric(10,2),
  servico_tempo_min int not null default 30,
  data date not null,
  hora time not null,
  tipo_consulta text not null default 'primeira_vez' check (tipo_consulta in ('primeira_vez','retorno')),
  motivo text,                                     -- motivo declarado pelo paciente, texto livre
  forma_pagamento text,
  status text not null default 'confirmado' check (status in ('confirmado','concluido','cancelado','bloqueado')),
  origem text not null default 'admin' check (origem in ('site','admin','whatsapp')),
  reagendado_de uuid references agendamentos(id),
  lembrete_d1_enviado boolean not null default false,
  lembrete_h2_enviado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_agendamentos_updated before update on agendamentos
  for each row execute function set_updated_at();

-- Um profissional não pode ter 2 agendamentos ativos no mesmo horário.
create unique index agendamentos_slot_uk
  on agendamentos (profissional_id, data, hora)
  where status not in ('cancelado');

create index agendamentos_data_idx on agendamentos (data);
create index agendamentos_telefone_idx on agendamentos (paciente_telefone);
create index agendamentos_paciente_idx on agendamentos (paciente_id);
create index agendamentos_prof_data_idx on agendamentos (profissional_id, data);

-- ============================================================================
-- PRONTUÁRIO (uso exclusivo do painel administrativo — nunca exposto à IA)
-- ============================================================================
create table prontuario_registros (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  profissional_id uuid references profissionais(id),
  agendamento_id uuid references agendamentos(id),
  data_consulta date not null default current_date,
  queixa_principal text,
  evolucao text,
  prescricao text,
  anexos_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_prontuario_updated before update on prontuario_registros
  for each row execute function set_updated_at();
create index prontuario_paciente_idx on prontuario_registros (paciente_id, data_consulta desc);

-- ============================================================================
-- FINANCEIRO
-- ============================================================================
create table financeiro_pagamentos (
  id uuid primary key default gen_random_uuid(),
  agendamento_id uuid references agendamentos(id),
  paciente_nome text,
  valor numeric(10,2) not null default 0,
  forma_pagamento text,
  status text not null default 'pago' check (status in ('pago','pendente','estornado')),
  data_pagamento date not null default current_date,
  created_at timestamptz not null default now()
);
create index financeiro_pagamentos_data_idx on financeiro_pagamentos (data_pagamento);

create table despesas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  descricao text not null,
  categoria text,
  forma_pagamento text,
  valor numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_despesas_updated before update on despesas
  for each row execute function set_updated_at();
create index despesas_data_idx on despesas (data);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
-- Modelo:
--  - anon (site público / navegador): SEM acesso direto a nenhuma tabela.
--    Toda leitura/escrita pública (vitrine de serviços, agendar, consultar,
--    reagendar, cancelar) passa pelo backend (rotas /api/public e /api/n8n),
--    que usa a service_role key — assim dados de paciente/prontuário nunca
--    ficam expostos a políticas anon por engano.
--  - authenticated (login do painel admin via Supabase Auth): acesso total.
--  - service_role (backend Node): ignora RLS automaticamente.

alter table profissionais enable row level security;
alter table profissional_excecoes enable row level security;
alter table servicos enable row level security;
alter table servico_profissionais enable row level security;
alter table pacientes enable row level security;
alter table config_horarios enable row level security;
alter table config_semana enable row level security;
alter table config_excecoes enable row level security;
alter table config_clinica enable row level security;
alter table agendamentos enable row level security;
alter table prontuario_registros enable row level security;
alter table financeiro_pagamentos enable row level security;
alter table despesas enable row level security;

create policy "admin all profissionais" on profissionais for all to authenticated using (true) with check (true);
create policy "admin all profissional_excecoes" on profissional_excecoes for all to authenticated using (true) with check (true);
create policy "admin all servicos" on servicos for all to authenticated using (true) with check (true);
create policy "admin all servico_profissionais" on servico_profissionais for all to authenticated using (true) with check (true);
create policy "admin all pacientes" on pacientes for all to authenticated using (true) with check (true);
create policy "admin all config_horarios" on config_horarios for all to authenticated using (true) with check (true);
create policy "admin all config_semana" on config_semana for all to authenticated using (true) with check (true);
create policy "admin all config_excecoes" on config_excecoes for all to authenticated using (true) with check (true);
create policy "admin all config_clinica" on config_clinica for all to authenticated using (true) with check (true);
create policy "admin all agendamentos" on agendamentos for all to authenticated using (true) with check (true);
create policy "admin all prontuario_registros" on prontuario_registros for all to authenticated using (true) with check (true);
create policy "admin all financeiro_pagamentos" on financeiro_pagamentos for all to authenticated using (true) with check (true);
create policy "admin all despesas" on despesas for all to authenticated using (true) with check (true);

-- ============================================================================
-- STORAGE
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('clinica', 'clinica', true)
on conflict (id) do nothing;

create policy "public read clinica bucket" on storage.objects
  for select to anon using (bucket_id = 'clinica');

create policy "admin upload clinica bucket" on storage.objects
  for insert to authenticated with check (bucket_id = 'clinica');

create policy "admin update clinica bucket" on storage.objects
  for update to authenticated using (bucket_id = 'clinica');

insert into storage.buckets (id, name, public)
values ('prontuario', 'prontuario', false)
on conflict (id) do nothing;

create policy "admin manage prontuario bucket" on storage.objects
  for all to authenticated using (bucket_id = 'prontuario') with check (bucket_id = 'prontuario');

-- ============================================================================
-- REALTIME
-- ============================================================================
alter publication supabase_realtime add table agendamentos;
alter publication supabase_realtime add table pacientes;
alter publication supabase_realtime add table profissionais;
alter publication supabase_realtime add table servicos;

-- ============================================================================
-- FIM. Depois de rodar:
--  1. Authentication → Users: crie manualmente os usuários do painel admin.
--  2. Project Settings → API: copie Project URL, anon key e service_role key
--     para o .env do backend (service_role NUNCA vai no frontend).
-- ============================================================================
