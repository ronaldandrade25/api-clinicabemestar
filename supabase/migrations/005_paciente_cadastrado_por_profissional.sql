-- ============================================================================
-- Permite ao profissional cadastrar um novo paciente pelo próprio portal.
-- Guarda quem cadastrou, pra ele poder ver a ficha mesmo antes de existir
-- qualquer agendamento entre os dois (a regra de acesso do portal já exigia
-- um agendamento em comum; agora também libera para quem cadastrou).
-- Rode este arquivo no SQL Editor do Supabase depois das migrações anteriores.
-- ============================================================================

alter table pacientes add column if not exists cadastrado_por_profissional_id uuid references profissionais(id);
