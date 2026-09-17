import { Router } from 'express'
import { supabaseAdmin } from '../supabase.js'
import { horariosDisponiveis } from '../services/disponibilidade.js'
import {
  criarAgendamento,
  buscarAgendamentosPorTelefone,
  reagendar,
  cancelar,
} from '../services/agendamentos.js'
import { todayYmd } from '../utils/horarios.js'

// Rotas dedicadas ao agente de WhatsApp (n8n). O agente SÓ agenda, consulta,
// reagenda e cancela — nunca acessa prontuário ou dado clínico do paciente.
const router = Router()

router.get('/profissionais', async (_req, res) => {
  const { data, error } = await supabaseAdmin
    .from('profissionais')
    .select('id, nome, especialidade')
    .eq('ativo', true)
  if (error) return res.status(500).json({ error: 'Erro ao buscar profissionais.' })
  res.json(data)
})

router.get('/servicos', async (_req, res) => {
  const { data, error } = await supabaseAdmin
    .from('servicos')
    .select('id, nome, especialidade, valor, tempo_min')
    .eq('ativo', true)
  if (error) return res.status(500).json({ error: 'Erro ao buscar serviços.' })
  res.json(data.map((s) => ({
    ...s,
    valor_formatado: `R$ ${Number(s.valor).toFixed(2).replace('.', ',')}`,
  })))
})

router.get('/horarios-disponiveis', async (req, res) => {
  const data = req.query.data || todayYmd()
  const profissionalId = req.query.profissional_id || null
  const servicoId = req.query.servico_id || null

  try {
    let duracaoMin = null
    if (servicoId) {
      const { data: servico } = await supabaseAdmin.from('servicos').select('tempo_min').eq('id', servicoId).maybeSingle()
      duracaoMin = servico?.tempo_min || null
    }
    const horarios = await horariosDisponiveis({ data, profissionalId, duracaoMin })
    res.json({ data, horarios })
  } catch (err) {
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[n8n] GET /horarios-disponiveis:', err)
    res.status(500).json({ error: 'Erro ao consultar horários.' })
  }
})

router.post('/agendamentos', async (req, res) => {
  const {
    telefone, nome_paciente: nomePacienteBody, nome_cliente: nomeClienteLegado, data, hora,
    servico_id: servicoId, profissional_id: profissionalId,
    tipo_consulta: tipoConsulta, motivo,
  } = req.body || {}
  // aceita "nome_cliente" por compatibilidade com fluxos n8n já publicados
  const nomePaciente = nomePacienteBody || nomeClienteLegado

  if (!telefone || !nomePaciente || !data || !hora) {
    return res.status(400).json({ error: 'telefone, nome_paciente, data e hora são obrigatórios.' })
  }

  try {
    const agendamento = await criarAgendamento({
      telefone,
      nomePaciente,
      data,
      hora,
      servicoId: servicoId || null,
      profissionalId: profissionalId || null,
      tipoConsulta,
      motivo,
      origem: 'whatsapp',
    })
    res.status(201).json({ id: agendamento.id, status: agendamento.status })
  } catch (err) {
    if (err.code === 'SLOT_TAKEN') return res.status(409).json({ error: err.message })
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[n8n] POST /agendamentos:', err)
    res.status(500).json({ error: 'Erro ao criar agendamento.' })
  }
})

router.get('/agendamentos', async (req, res) => {
  const { telefone } = req.query
  if (!telefone) return res.status(400).json({ error: "'telefone' é obrigatório." })

  try {
    const agendamentos = await buscarAgendamentosPorTelefone(telefone)
    res.json(agendamentos.map((a) => ({
      id: a.id,
      servico: a.servico_nome || '',
      profissional: a.profissional_nome || '',
      data: a.data,
      hora: a.hora?.slice(0, 5),
      status: a.status,
    })))
  } catch (err) {
    console.error('[n8n] GET /agendamentos:', err)
    res.status(500).json({ error: 'Erro ao buscar agendamentos.' })
  }
})

router.put('/agendamentos/:id', async (req, res) => {
  const { telefone, data, hora } = req.body || {}
  if (!telefone || !data || !hora) {
    return res.status(400).json({ error: 'telefone, data e hora são obrigatórios.' })
  }

  try {
    const agendamento = await reagendar(req.params.id, { telefone, novaData: data, novaHora: hora })
    res.json({ id: agendamento.id, data: agendamento.data, hora: agendamento.hora, status: agendamento.status })
  } catch (err) {
    if (err.code === 'SLOT_TAKEN') return res.status(409).json({ error: err.message })
    if (err.code === 'FORBIDDEN') return res.status(403).json({ error: err.message })
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[n8n] PUT /agendamentos/:id:', err)
    res.status(500).json({ error: 'Erro ao reagendar.' })
  }
})

router.delete('/agendamentos/:id', async (req, res) => {
  const { telefone } = req.query
  if (!telefone) return res.status(400).json({ error: "'telefone' é obrigatório." })

  try {
    await cancelar(req.params.id, { telefone })
    res.json({ success: true })
  } catch (err) {
    if (err.code === 'FORBIDDEN') return res.status(403).json({ error: err.message })
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[n8n] DELETE /agendamentos/:id:', err)
    res.status(500).json({ error: 'Erro ao cancelar.' })
  }
})

// Equivalentes em POST às rotas PUT/DELETE acima, para clientes que só
// suportam GET/POST (ex.: Intenções do GPT Maker). Reaproveitam as mesmas
// funções de serviço — nenhuma regra de negócio duplicada.
router.post('/agendamentos/:id/reagendar', async (req, res) => {
  const { telefone, data, hora } = req.body || {}
  if (!telefone || !data || !hora) {
    return res.status(400).json({ error: 'telefone, data e hora são obrigatórios.' })
  }

  try {
    const agendamento = await reagendar(req.params.id, { telefone, novaData: data, novaHora: hora })
    res.json({ id: agendamento.id, data: agendamento.data, hora: agendamento.hora, status: agendamento.status })
  } catch (err) {
    if (err.code === 'SLOT_TAKEN') return res.status(409).json({ error: err.message })
    if (err.code === 'FORBIDDEN') return res.status(403).json({ error: err.message })
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[n8n] POST /agendamentos/:id/reagendar:', err)
    res.status(500).json({ error: 'Erro ao reagendar.' })
  }
})

router.post('/agendamentos/:id/cancelar', async (req, res) => {
  const { telefone } = req.body || {}
  if (!telefone) return res.status(400).json({ error: "'telefone' é obrigatório." })

  try {
    await cancelar(req.params.id, { telefone })
    res.json({ success: true })
  } catch (err) {
    if (err.code === 'FORBIDDEN') return res.status(403).json({ error: err.message })
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message })
    console.error('[n8n] POST /agendamentos/:id/cancelar:', err)
    res.status(500).json({ error: 'Erro ao cancelar.' })
  }
})

export default router
