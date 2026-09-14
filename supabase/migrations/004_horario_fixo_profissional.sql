-- ============================================================================
-- Horário de trabalho padrão por profissional, diferente do horário geral da
-- clínica (config_horarios), sem precisar criar uma exceção pra cada data.
-- Se ficarem em branco, o profissional continua usando o horário da clínica.
-- Rode este arquivo no SQL Editor do Supabase depois das migrações anteriores.
-- ============================================================================

alter table profissionais add column if not exists horario_inicio time;
alter table profissionais add column if not exists horario_fim time;
