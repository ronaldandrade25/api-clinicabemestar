import { Router } from 'express'
import { makeCrudRouter } from '../utils/crud.js'
import { supabaseAdmin } from '../supabase.js'

const router = Router()

router.use('/pagamentos', makeCrudRouter(supabaseAdmin, 'financeiro_pagamentos', { orderBy: 'data_pagamento', ascending: false }))
router.use('/despesas', makeCrudRouter(supabaseAdmin, 'despesas', { orderBy: 'data', ascending: false }))

// GET /api/financeiro/resumo?data_inicio=&data_fim=
router.get('/resumo', async (req, res) => {
  const { data_inicio: dataInicio, data_fim: dataFim } = req.query

  let pagamentosQ = supabaseAdmin.from('financeiro_pagamentos').select('valor, status').eq('status', 'pago')
  let despesasQ = supabaseAdmin.from('despesas').select('valor')

  if (dataInicio) { pagamentosQ = pagamentosQ.gte('data_pagamento', dataInicio); despesasQ = despesasQ.gte('data', dataInicio) }
  if (dataFim) { pagamentosQ = pagamentosQ.lte('data_pagamento', dataFim); despesasQ = despesasQ.lte('data', dataFim) }

  const [{ data: pagamentos, error: pagErr }, { data: despesas, error: despErr }] = await Promise.all([pagamentosQ, despesasQ])
  if (pagErr || despErr) return res.status(500).json({ error: (pagErr || despErr).message })

  const totalRecebido = pagamentos.reduce((acc, p) => acc + Number(p.valor), 0)
  const totalDespesas = despesas.reduce((acc, d) => acc + Number(d.valor), 0)

  res.json({ total_recebido: totalRecebido, total_despesas: totalDespesas, saldo: totalRecebido - totalDespesas })
})

export default router
