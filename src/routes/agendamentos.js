import { Router } from 'express'
import { supabaseAdmin } from '../supabase.js'
import { criarAgendamento, concluirAgendamento, verificarSobreposicao } from '../services/agendamentos.js'

const router = Router()

// GET /api/agendamentos?data=2026-09-11&data_inicio=&data_fim=&profissional_id=&status=
router.get('/', async (req, res) => {
  const { data, data_inicio: dataInicio, data_fim: dataFim, profissional_id: profissionalId, status } = req.query

  let q = supabaseAdmin.from('agendamentos').select('*').order('data').order('hora')
  if (data) q = q.eq('data', data)
  if (dataInicio) q = q.gte('data', dataInicio)
  if (dataFim) q = q.lte('data', dataFim)
  if (profissionalId) q = q.eq('profissional_id', profissionalId)
  if (status) q = q.eq('status', status)

  const { data: rows, error } = await q
  if (error) return res.status(500).json({ error: error.message })
  res.json(rows)
})

router.get('/:id', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('agendamentos').select('*').eq('id', req.params.id).maybeSingle()
  if (error) return res.status(500).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Não encontrado.' })
  res.json(data)
})

// POST /api/agendamentos — criado pela recepção/admin
router.post('/', async (req, res) => {
  const { telefone, nome_paciente: nomePaciente, data, hora, servico_id: servicoId, profissional_id: profissionalId, tipo_consulta: tipoConsulta, motivo } = req.body || {}

  if (!telefone || !nomePaciente || !data || !hora) {
    return res.status(400).json({ error: 'telefone, nome_paciente, data e hora são obrigatórios.' })
  }

  try {
    const agendamento = await criarAgendamento({
      telefone, nomePaciente, data, hora, servicoId, profissionalId, tipoConsulta, motivo, origem: 'admin',
    })
    res.status(201).json(agendamento)
  } catch (err) {
    if (err.code === 'SLOT_TAKEN') return res.status(409).json({ error: err.message })
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[agendamentos] POST /:', err)
    res.status(500).json({ error: 'Erro ao criar agendamento.' })
  }
})

// PUT /api/agendamentos/:id — edição livre de campos (admin já está autenticado)
router.put('/:id', async (req, res) => {
  if (req.body?.data || req.body?.hora) {
    const { data: atual, error: buscaErr } = await supabaseAdmin
      .from('agendamentos')
      .select('profissional_id, data, hora, servico_tempo_min')
      .eq('id', req.params.id)
      .maybeSingle()
    if (buscaErr) return res.status(500).json({ error: buscaErr.message })
    if (!atual) return res.status(404).json({ error: 'Não encontrado.' })

    try {
      await verificarSobreposicao({
        profissionalId: req.body.profissional_id || atual.profissional_id,
        data: req.body.data || atual.data,
        hora: req.body.hora || atual.hora.slice(0, 5),
        tempoMin: req.body.servico_tempo_min || atual.servico_tempo_min || 30,
        ignorarAgendamentoId: req.params.id,
      })
    } catch (err) {
      if (err.code === 'SLOT_TAKEN') return res.status(409).json({ error: err.message })
      throw err
    }
  }

  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .update(req.body)
    .eq('id', req.params.id)
    .select()
    .maybeSingle()
  if (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Este horário já está reservado.' })
    return res.status(400).json({ error: error.message })
  }
  if (!data) return res.status(404).json({ error: 'Não encontrado.' })
  res.json(data)
})

router.put('/:id/cancelar', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .update({ status: 'cancelado' })
    .eq('id', req.params.id)
    .select()
    .maybeSingle()
  if (error) return res.status(400).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Não encontrado.' })
  res.json(data)
})

router.put('/:id/concluir', async (req, res) => {
  try {
    const data = await concluirAgendamento(req.params.id)
    res.json(data)
  } catch (err) {
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[agendamentos] PUT /:id/concluir:', err)
    res.status(500).json({ error: 'Erro ao concluir agendamento.' })
  }
})

export default router
