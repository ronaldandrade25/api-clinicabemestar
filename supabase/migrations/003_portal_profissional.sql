-- ============================================================================
-- Portal do Profissional: login vinculado, receituário e snapshot de
-- profissional_id no financeiro (para o dashboard de receita por profissional).
-- Rode este arquivo no SQL Editor do Supabase depois das migrações anteriores.
-- ============================================================================

-- Vincula um profissional a um usuário do Supabase Auth. Esse usuário é
-- criado pela recepção/admin na tela de Profissionais (nunca pelo próprio
-- profissional) e é o que ele usa para entrar no portal dele.
alter table profissionais add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

-- Snapshot do id do profissional no recebimento, para filtrar o dashboard de
-- receita do profissional sem depender de casar pelo nome (que pode mudar).
alter table financeiro_pagamentos add column if not exists profissional_id uuid references profissionais(id);
create index if not exists financeiro_pagamentos_profissional_idx on financeiro_pagamentos (profissional_id);

-- ============================================================================
-- RECEITUÁRIO — vinculado ao prontuário do paciente
-- ============================================================================
create table if not exists receituarios (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id) on delete cascade,
  profissional_id uuid not null references profissionais(id),
  prontuario_registro_id uuid references prontuario_registros(id) on delete set null,
  agendamento_id uuid references agendamentos(id),
  conteudo text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_receituarios_updated before update on receituarios
  for each row execute function set_updated_at();
create index if not exists receituarios_paciente_idx on receituarios (paciente_id, created_at desc);

alter table receituarios enable row level security;
create policy "admin all receituarios" on receituarios for all to authenticated using (true) with check (true);

-- ============================================================================
-- Depois de rodar:
--  1. Na tela Profissionais do admin, use "Criar acesso" para gerar o login
--     de cada profissional (isso cria o usuário no Supabase Auth e já
--     preenche profissionais.auth_user_id automaticamente pelo backend).
-- ============================================================================
