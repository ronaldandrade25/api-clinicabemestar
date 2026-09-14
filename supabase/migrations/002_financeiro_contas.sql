-- ============================================================================
-- Financeiro: Contas a Pagar (despesas) e Contas a Receber (pagamentos)
-- Rode este arquivo no SQL Editor do Supabase depois do schema.sql inicial.
-- ============================================================================

-- despesas passa a funcionar como "Contas a Pagar": ganha status (pendente/pago)
-- e data em que foi de fato paga. O campo "data" existente vira a data de
-- vencimento da conta.
alter table despesas add column if not exists status text not null default 'pago' check (status in ('pendente', 'pago'));
alter table despesas add column if not exists data_pagamento date;

-- Contas já cadastradas antes desta migração são tratadas como já pagas,
-- usando a própria data como data de pagamento (preserva o histórico).
update despesas set data_pagamento = data where status = 'pago' and data_pagamento is null;

-- Daqui pra frente, uma nova conta a pagar começa como pendente por padrão.
alter table despesas alter column status set default 'pendente';

-- financeiro_pagamentos ("Contas a Receber") ganha snapshot de profissional e
-- serviço, para os gráficos de receita por profissional/serviço sem precisar
-- fazer join com agendamentos (que pode já ter sido alterado depois).
alter table financeiro_pagamentos add column if not exists profissional_nome text;
alter table financeiro_pagamentos add column if not exists servico_nome text;

create index if not exists despesas_status_idx on despesas (status);
create index if not exists financeiro_pagamentos_status_idx on financeiro_pagamentos (status);
