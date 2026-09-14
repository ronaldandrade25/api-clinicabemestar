import { Router } from 'express'
import { makeCrudRouter } from '../utils/crud.js'
import { supabaseAdmin } from '../supabase.js'

const router = Router()

router.use('/pagamentos', makeCrudRouter(supabaseAdmin, 'financeiro_pagamentos', { orderBy: 'data_pagamento', ascending: false }))
router.use('/despesas', makeCrudRouter(supabaseAdmin, 'despesas', { orderBy: 'data', ascending: false }))

// GET /api/financeiro/resumo?data_inicio=&data_fim=
// Visão geral: recebido e pago (já quitados) no período, mais o que ainda
// está em aberto (contas a receber / contas a pagar), refletindo a operação
// real da clínica.
router.get('/resumo', async (req, res) => {
  const { data_inicio: dataInicio, data_fim: dataFim } = req.query

  let recebidoQ = supabaseAdmin.from('financeiro_pagamentos').select('valor').eq('status', 'pago')
  let aReceberQ = supabaseAdmin.from('financeiro_pagamentos').select('valor').eq('status', 'pendente')
  let pagoQ = supabaseAdmin.from('despesas').select('valor').eq('status', 'pago')
  let aPagarQ = supabaseAdmin.from('despesas').select('valor').eq('status', 'pendente')

  if (dataInicio) {
    recebidoQ = recebidoQ.gte('data_pagamento', dataInicio)
    pagoQ = pagoQ.gte('data_pagamento', dataInicio)
  }
  if (dataFim) {
    recebidoQ = recebidoQ.lte('data_pagamento', dataFim)
    pagoQ = pagoQ.lte('data_pagamento', dataFim)
  }

  const [{ data: recebido, error: e1 }, { data: aReceber, error: e2 }, { data: pago, error: e3 }, { data: aPagar, error: e4 }] =
    await Promise.all([recebidoQ, aReceberQ, pagoQ, aPagarQ])
  const error = e1 || e2 || e3 || e4
  if (error) return res.status(500).json({ error: error.message })

  const soma = (arr) => arr.reduce((acc, r) => acc + Number(r.valor), 0)
  const totalRecebido = soma(recebido)
  const totalPago = soma(pago)

  res.json({
    total_recebido: totalRecebido,
    total_despesas: totalPago,
    saldo: totalRecebido - totalPago,
    contas_a_receber: soma(aReceber),
    contas_a_pagar: soma(aPagar),
  })
})

// GET /api/financeiro/series?data_inicio=&data_fim=
// Receita x despesas por dia no período — usado no gráfico de evolução.
router.get('/series', async (req, res) => {
  const { data_inicio: dataInicio, data_fim: dataFim } = req.query

  let recebidoQ = supabaseAdmin.from('financeiro_pagamentos').select('data_pagamento, valor').eq('status', 'pago')
  let pagoQ = supabaseAdmin.from('despesas').select('data_pagamento, valor').eq('status', 'pago')
  if (dataInicio) { recebidoQ = recebidoQ.gte('data_pagamento', dataInicio); pagoQ = pagoQ.gte('data_pagamento', dataInicio) }
  if (dataFim) { recebidoQ = recebidoQ.lte('data_pagamento', dataFim); pagoQ = pagoQ.lte('data_pagamento', dataFim) }

  const [{ data: recebido, error: e1 }, { data: pago, error: e2 }] = await Promise.all([recebidoQ, pagoQ])
  if (e1 || e2) return res.status(500).json({ error: (e1 || e2).message })

  const porDia = {}
  for (const r of recebido) {
    const dia = r.data_pagamento
    porDia[dia] = porDia[dia] || { data: dia, receita: 0, despesa: 0 }
    porDia[dia].receita += Number(r.valor)
  }
  for (const d of pago) {
    const dia = d.data_pagamento
    porDia[dia] = porDia[dia] || { data: dia, receita: 0, despesa: 0 }
    porDia[dia].despesa += Number(d.valor)
  }

  res.json(Object.values(porDia).sort((a, b) => a.data.localeCompare(b.data)))
})

// GET /api/financeiro/por-profissional?data_inicio=&data_fim=
router.get('/por-profissional', async (req, res) => {
  const { data_inicio: dataInicio, data_fim: dataFim } = req.query
  let q = supabaseAdmin.from('financeiro_pagamentos').select('profissional_nome, valor').eq('status', 'pago')
  if (dataInicio) q = q.gte('data_pagamento', dataInicio)
  if (dataFim) q = q.lte('data_pagamento', dataFim)

  const { data, error } = await q
  if (error) return res.status(500).json({ error: error.message })

  const porProfissional = {}
  for (const r of data) {
    const nome = r.profissional_nome || 'Sem profissional'
    porProfissional[nome] = (porProfissional[nome] || 0) + Number(r.valor)
  }
  res.json(Object.entries(porProfissional).map(([profissional, total]) => ({ profissional, total })).sort((a, b) => b.total - a.total))
})

// GET /api/financeiro/por-servico?data_inicio=&data_fim=
router.get('/por-servico', async (req, res) => {
  const { data_inicio: dataInicio, data_fim: dataFim } = req.query
  let q = supabaseAdmin.from('financeiro_pagamentos').select('servico_nome, valor').eq('status', 'pago')
  if (dataInicio) q = q.gte('data_pagamento', dataInicio)
  if (dataFim) q = q.lte('data_pagamento', dataFim)

  const { data, error } = await q
  if (error) return res.status(500).json({ error: error.message })

  const porServico = {}
  for (const r of data) {
    const nome = r.servico_nome || 'Sem serviço'
    porServico[nome] = (porServico[nome] || 0) + Number(r.valor)
  }
  res.json(Object.entries(porServico).map(([servico, total]) => ({ servico, total })).sort((a, b) => b.total - a.total))
})

// GET /api/financeiro/despesas-por-categoria?data_inicio=&data_fim=
router.get('/despesas-por-categoria', async (req, res) => {
  const { data_inicio: dataInicio, data_fim: dataFim } = req.query
  let q = supabaseAdmin.from('despesas').select('categoria, valor').eq('status', 'pago')
  if (dataInicio) q = q.gte('data_pagamento', dataInicio)
  if (dataFim) q = q.lte('data_pagamento', dataFim)

  const { data, error } = await q
  if (error) return res.status(500).json({ error: error.message })

  const porCategoria = {}
  for (const r of data) {
    const nome = r.categoria || 'Outros'
    porCategoria[nome] = (porCategoria[nome] || 0) + Number(r.valor)
  }
  res.json(Object.entries(porCategoria).map(([categoria, total]) => ({ categoria, total })).sort((a, b) => b.total - a.total))
})

export default router
