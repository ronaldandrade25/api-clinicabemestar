import { Router } from 'express'
import { supabaseAdmin } from '../supabase.js'
import { concluirAgendamento } from '../services/agendamentos.js'
import { todayYmd } from '../utils/horarios.js'

// Portal do profissional: todas as rotas aqui já passam por requireAuth +
// attachProfissional + requireProfissional (ver server.js), então
// req.profissional sempre existe e cada consulta é filtrada por ele mesmo —
// um profissional nunca enxerga ou altera dados de outro.
const router = Router()

async function pacienteVinculado(profissionalId, pacienteId) {
  const { count } = await supabaseAdmin
    .from('agendamentos')
    .select('id', { count: 'exact', head: true })
    .eq('profissional_id', profissionalId)
    .eq('paciente_id', pacienteId)
  return (count || 0) > 0
}

router.get('/me', (req, res) => {
  res.json(req.profissional)
})

// PUT /api/portal/me  { dias_folga: [0..6], duracao_padrao_min, whatsapp, horario_inicio, horario_fim }
router.put('/me', async (req, res) => {
  const {
    dias_folga: diasFolga,
    duracao_padrao_min: duracaoPadraoMin,
    whatsapp,
    horario_inicio: horarioInicio,
    horario_fim: horarioFim,
  } = req.body || {}
  const patch = {}
  if (Array.isArray(diasFolga)) patch.dias_folga = diasFolga
  if (duracaoPadraoMin) patch.duracao_padrao_min = duracaoPadraoMin
  if (whatsapp !== undefined) patch.whatsapp = whatsapp
  // string vazia = volta a usar o horário geral da clínica
  if (horarioInicio !== undefined) patch.horario_inicio = horarioInicio || null
  if (horarioFim !== undefined) patch.horario_fim = horarioFim || null

  const { data, error } = await supabaseAdmin
    .from('profissionais')
    .update(patch)
    .eq('id', req.profissional.id)
    .select()
    .single()
  if (error) return res.status(400).json({ error: error.message })
  res.json(data)
})

// ============================================================================
// AGENDA
// ============================================================================

router.get('/agendamentos', async (req, res) => {
  const { data, data_inicio: dataInicio, data_fim: dataFim, status } = req.query
  let q = supabaseAdmin.from('agendamentos').select('*').eq('profissional_id', req.profissional.id).order('data').order('hora')
  if (data) q = q.eq('data', data)
  if (dataInicio) q = q.gte('data', dataInicio)
  if (dataFim) q = q.lte('data', dataFim)
  if (status) q = q.eq('status', status)

  const { data: rows, error } = await q
  if (error) return res.status(500).json({ error: error.message })
  res.json(rows)
})

router.put('/agendamentos/:id/concluir', async (req, res) => {
  try {
    const data = await concluirAgendamento(req.params.id, { profissionalId: req.profissional.id })
    res.json(data)
  } catch (err) {
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[portal] PUT /agendamentos/:id/concluir:', err)
    res.status(500).json({ error: 'Erro ao concluir agendamento.' })
  }
})

// PUT /api/portal/agendamentos/:id/reagendar  { data, hora }
router.put('/agendamentos/:id/reagendar', async (req, res) => {
  const { data, hora } = req.body || {}
  if (!data || !hora) return res.status(400).json({ error: 'data e hora são obrigatórios.' })

  const { data: atualizado, error } = await supabaseAdmin
    .from('agendamentos')
    .update({ data, hora, lembrete_d1_enviado: false, lembrete_h2_enviado: false })
    .eq('id', req.params.id)
    .eq('profissional_id', req.profissional.id)
    .select()
    .maybeSingle()

  if (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Este horário já está reservado.' })
    return res.status(400).json({ error: error.message })
  }
  if (!atualizado) return res.status(404).json({ error: 'Agendamento não encontrado.' })
  res.json(atualizado)
})

router.put('/agendamentos/:id/cancelar', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .update({ status: 'cancelado' })
    .eq('id', req.params.id)
    .eq('profissional_id', req.profissional.id)
    .select()
    .maybeSingle()
  if (error) return res.status(400).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Agendamento não encontrado.' })
  res.json(data)
})

// ============================================================================
// HORÁRIOS DE TRABALHO / FOLGAS (exceções por data)
// ============================================================================

router.get('/excecoes', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('profissional_excecoes')
    .select('*')
    .eq('profissional_id', req.profissional.id)
    .order('data')
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.post('/excecoes', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('profissional_excecoes')
    .upsert({ ...req.body, profissional_id: req.profissional.id }, { onConflict: 'profissional_id,data' })
    .select()
    .single()
  if (error) return res.status(400).json({ error: error.message })
  res.status(201).json(data)
})

router.delete('/excecoes/:excecaoId', async (req, res) => {
  const { error } = await supabaseAdmin
    .from('profissional_excecoes')
    .delete()
    .eq('id', req.params.excecaoId)
    .eq('profissional_id', req.profissional.id)
  if (error) return res.status(400).json({ error: error.message })
  res.json({ ok: true })
})

// ============================================================================
// PACIENTES (só os que já tiveram algum agendamento com este profissional)
// ============================================================================

router.get('/pacientes', async (req, res) => {
  const { data: agendamentos, error: agErr } = await supabaseAdmin
    .from('agendamentos')
    .select('paciente_id')
    .eq('profissional_id', req.profissional.id)
  if (agErr) return res.status(500).json({ error: agErr.message })

  const ids = [...new Set(agendamentos.map((a) => a.paciente_id).filter(Boolean))]
  if (ids.length === 0) return res.json([])

  const { data, error } = await supabaseAdmin.from('pacientes').select('*').in('id', ids).order('nome')
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.get('/pacientes/:id', async (req, res) => {
  if (!(await pacienteVinculado(req.profissional.id, req.params.id))) {
    return res.status(403).json({ error: 'Este paciente nunca foi atendido por você.' })
  }
  const { data, error } = await supabaseAdmin.from('pacientes').select('*').eq('id', req.params.id).maybeSingle()
  if (error) return res.status(500).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Paciente não encontrado.' })
  res.json(data)
})

router.get('/pacientes/:id/agendamentos', async (req, res) => {
  if (!(await pacienteVinculado(req.profissional.id, req.params.id))) {
    return res.status(403).json({ error: 'Este paciente nunca foi atendido por você.' })
  }
  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .select('*')
    .eq('paciente_id', req.params.id)
    .eq('profissional_id', req.profissional.id)
    .order('data', { ascending: false })
    .order('hora', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// ============================================================================
// PRONTUÁRIO — visível para qualquer profissional que já atendeu o paciente
// (continuidade do cuidado), mas só ele pode criar registros em nome dele.
// ============================================================================

router.get('/pacientes/:id/prontuario', async (req, res) => {
  if (!(await pacienteVinculado(req.profissional.id, req.params.id))) {
    return res.status(403).json({ error: 'Este paciente nunca foi atendido por você.' })
  }
  const { data, error } = await supabaseAdmin
    .from('prontuario_registros')
    .select('*, profissionais(nome, especialidade)')
    .eq('paciente_id', req.params.id)
    .order('data_consulta', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.post('/pacientes/:id/prontuario', async (req, res) => {
  if (!(await pacienteVinculado(req.profissional.id, req.params.id))) {
    return res.status(403).json({ error: 'Este paciente nunca foi atendido por você.' })
  }
  const { agendamento_id: agendamentoId, queixa_principal: queixaPrincipal, evolucao, prescricao, data_consulta: dataConsulta } = req.body || {}

  const { data, error } = await supabaseAdmin
    .from('prontuario_registros')
    .insert({
      paciente_id: req.params.id,
      profissional_id: req.profissional.id,
      agendamento_id: agendamentoId || null,
      data_consulta: dataConsulta || todayYmd(),
      queixa_principal: queixaPrincipal || null,
      evolucao: evolucao || null,
      prescricao: prescricao || null,
    })
    .select()
    .single()
  if (error) return res.status(400).json({ error: error.message })
  res.status(201).json(data)
})

// ============================================================================
// RECEITUÁRIO — vinculado ao prontuário do paciente
// ============================================================================

router.get('/pacientes/:id/receituarios', async (req, res) => {
  if (!(await pacienteVinculado(req.profissional.id, req.params.id))) {
    return res.status(403).json({ error: 'Este paciente nunca foi atendido por você.' })
  }
  const { data, error } = await supabaseAdmin
    .from('receituarios')
    .select('*, profissionais(nome, especialidade)')
    .eq('paciente_id', req.params.id)
    .order('created_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.post('/pacientes/:id/receituarios', async (req, res) => {
  if (!(await pacienteVinculado(req.profissional.id, req.params.id))) {
    return res.status(403).json({ error: 'Este paciente nunca foi atendido por você.' })
  }
  const { conteudo, prontuario_registro_id: prontuarioRegistroId, agendamento_id: agendamentoId } = req.body || {}
  if (!conteudo?.trim()) return res.status(400).json({ error: 'O conteúdo da receita é obrigatório.' })

  const { data, error } = await supabaseAdmin
    .from('receituarios')
    .insert({
      paciente_id: req.params.id,
      profissional_id: req.profissional.id,
      prontuario_registro_id: prontuarioRegistroId || null,
      agendamento_id: agendamentoId || null,
      conteudo,
    })
    .select()
    .single()
  if (error) return res.status(400).json({ error: error.message })
  res.status(201).json(data)
})

// ============================================================================
// DASHBOARD DO PROFISSIONAL
// ============================================================================

router.get('/dashboard', async (req, res) => {
  const hoje = todayYmd()
  const inicioMes = `${hoje.slice(0, 7)}-01`
  const profissionalId = req.profissional.id

  const [
    { data: agendaHoje, error: e1 },
    { data: proximos, error: e2 },
    { data: recebidoMes, error: e3 },
    { data: todosAgendamentos, error: e4 },
  ] = await Promise.all([
    supabaseAdmin.from('agendamentos').select('*').eq('profissional_id', profissionalId).eq('data', hoje).neq('status', 'cancelado').order('hora'),
    supabaseAdmin.from('agendamentos').select('*').eq('profissional_id', profissionalId).gt('data', hoje).neq('status', 'cancelado').order('data').order('hora').limit(5),
    supabaseAdmin.from('financeiro_pagamentos').select('valor').eq('profissional_id', profissionalId).eq('status', 'pago').gte('data_pagamento', inicioMes),
    supabaseAdmin.from('agendamentos').select('paciente_id').eq('profissional_id', profissionalId),
  ])
  const error = e1 || e2 || e3 || e4
  if (error) return res.status(500).json({ error: error.message })

  const totalPacientes = new Set(todosAgendamentos.map((a) => a.paciente_id).filter(Boolean)).size
  const receitaMes = recebidoMes.reduce((acc, r) => acc + Number(r.valor), 0)

  res.json({
    data: hoje,
    agenda_hoje: agendaHoje,
    proximos_agendamentos: proximos,
    total_pacientes: totalPacientes,
    receita_mes: receitaMes,
  })
})

export default router
