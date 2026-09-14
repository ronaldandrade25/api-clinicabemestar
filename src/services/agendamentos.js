import { supabaseAdmin } from '../supabase.js'
import { encontrarOuCriarPaciente, limparTelefone } from './pacientes.js'
import { toMinutes } from '../utils/horarios.js'

// Verifica se [hora, hora+tempoMin) do novo agendamento colide com algum
// agendamento já ativo do mesmo profissional naquela data. A constraint
// única do banco (profissional_id, data, hora) só barra o exato mesmo
// horário de início — não impede, por exemplo, marcar às 9:30 quando já
// existe uma consulta de 60 min começando às 9:00. Essa checagem cobre
// esse caso, para qualquer forma de agendar (site, admin ou WhatsApp).
export async function verificarSobreposicao({ profissionalId, data, hora, tempoMin, ignorarAgendamentoId }) {
  const inicioNovo = toMinutes(hora)
  const fimNovo = inicioNovo + tempoMin

  let query = supabaseAdmin
    .from('agendamentos')
    .select('id, hora, servico_tempo_min')
    .eq('profissional_id', profissionalId)
    .eq('data', data)
    .neq('status', 'cancelado')

  if (ignorarAgendamentoId) query = query.neq('id', ignorarAgendamentoId)

  const { data: existentes, error } = await query
  if (error) throw error

  const colide = (existentes || []).some((a) => {
    const inicio = toMinutes(a.hora.slice(0, 5))
    const fim = inicio + (a.servico_tempo_min || 30)
    return inicioNovo < fim && fimNovo > inicio
  })

  if (colide) throw Object.assign(new Error('Este horário já está reservado.'), { code: 'SLOT_TAKEN' })
}

// Cria um agendamento validando serviço/profissional e resolvendo o paciente
// pelo telefone (cria o cadastro se for a primeira vez). Usado tanto pelo
// site público quanto pelas tools do agente de WhatsApp (n8n).
export async function criarAgendamento({ telefone, nomePaciente, data, hora, servicoId, profissionalId, tipoConsulta, motivo, origem }) {
  const [{ data: servicos }, { data: profissionais }] = await Promise.all([
    supabaseAdmin.from('servicos').select('*').eq('ativo', true),
    supabaseAdmin.from('profissionais').select('*').eq('ativo', true),
  ])

  let servico = null
  if (servicoId) {
    servico = servicos.find((s) => s.id === servicoId)
    if (!servico) throw Object.assign(new Error('Serviço não encontrado.'), { code: 'NOT_FOUND' })
  }

  let profissional = null
  if (profissionalId) {
    profissional = profissionais.find((p) => p.id === profissionalId)
    if (!profissional) throw Object.assign(new Error('Profissional não encontrado.'), { code: 'NOT_FOUND' })
  } else {
    profissional = profissionais[0]
    if (!profissional) throw Object.assign(new Error('Nenhum profissional disponível.'), { code: 'NOT_FOUND' })
  }

  const tempoMin = servico?.tempo_min || profissional.duracao_padrao_min || 30
  await verificarSobreposicao({ profissionalId: profissional.id, data, hora, tempoMin })

  const paciente = await encontrarOuCriarPaciente({ telefone, nome: nomePaciente })

  const { data: agendamento, error } = await supabaseAdmin
    .from('agendamentos')
    .insert({
      paciente_id: paciente.id,
      paciente_nome: nomePaciente?.trim() || paciente.nome,
      paciente_telefone: limparTelefone(telefone),
      profissional_id: profissional.id,
      profissional_nome: profissional.nome,
      servico_id: servico?.id || null,
      servico_nome: servico?.nome || null,
      servico_valor: servico?.valor || null,
      servico_tempo_min: tempoMin,
      data,
      hora,
      tipo_consulta: tipoConsulta === 'retorno' ? 'retorno' : 'primeira_vez',
      motivo: motivo || null,
      status: 'confirmado',
      origem: origem || 'admin',
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') throw Object.assign(new Error('Este horário já está reservado.'), { code: 'SLOT_TAKEN' })
    throw error
  }

  return agendamento
}

export async function buscarAgendamentosPorTelefone(telefone) {
  const telefoneLimpo = limparTelefone(telefone)
  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .select('*')
    .eq('paciente_telefone', telefoneLimpo)
    .neq('status', 'cancelado')
    .order('data', { ascending: true })
    .order('hora', { ascending: true })
  if (error) throw error
  return data
}

export async function obterAgendamentoOuFalhar(id) {
  const { data, error } = await supabaseAdmin.from('agendamentos').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw Object.assign(new Error('Agendamento não encontrado.'), { code: 'NOT_FOUND' })
  return data
}

export function validarDonoPorTelefone(agendamento, telefone) {
  const donoTelefone = limparTelefone(agendamento.paciente_telefone)
  const telefoneLimpo = limparTelefone(telefone)
  if (!telefoneLimpo || telefoneLimpo !== donoTelefone) {
    throw Object.assign(new Error('Este agendamento não pertence a este telefone.'), { code: 'FORBIDDEN' })
  }
}

export async function reagendar(id, { telefone, novaData, novaHora }) {
  const agendamento = await obterAgendamentoOuFalhar(id)
  validarDonoPorTelefone(agendamento, telefone)

  await verificarSobreposicao({
    profissionalId: agendamento.profissional_id,
    data: novaData,
    hora: novaHora,
    tempoMin: agendamento.servico_tempo_min || 30,
    ignorarAgendamentoId: id,
  })

  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .update({ data: novaData, hora: novaHora, reagendado_de: id, lembrete_d1_enviado: false, lembrete_h2_enviado: false })
    .eq('id', id)
    .select()
    .single()

  if (error) {
    if (error.code === '23505') throw Object.assign(new Error('Este novo horário já está reservado.'), { code: 'SLOT_TAKEN' })
    throw error
  }
  return data
}

// Marca um agendamento como concluído e gera automaticamente uma conta a
// receber (pendente) a partir dele, refletindo a operação real da clínica no
// financeiro. Usado tanto pelo admin quanto pelo portal do profissional
// (nesse caso, profissionalId garante que ele só conclui os próprios).
export async function concluirAgendamento(id, { profissionalId } = {}) {
  let query = supabaseAdmin.from('agendamentos').update({ status: 'concluido' }).eq('id', id)
  if (profissionalId) query = query.eq('profissional_id', profissionalId)

  const { data, error } = await query.select().maybeSingle()
  if (error) throw error
  if (!data) throw Object.assign(new Error('Agendamento não encontrado.'), { code: 'NOT_FOUND' })

  const { data: pagamentoExistente } = await supabaseAdmin
    .from('financeiro_pagamentos')
    .select('id')
    .eq('agendamento_id', data.id)
    .maybeSingle()

  if (!pagamentoExistente) {
    await supabaseAdmin.from('financeiro_pagamentos').insert({
      agendamento_id: data.id,
      profissional_id: data.profissional_id,
      paciente_nome: data.paciente_nome,
      profissional_nome: data.profissional_nome,
      servico_nome: data.servico_nome,
      valor: data.servico_valor || 0,
      forma_pagamento: data.forma_pagamento || null,
      status: 'pendente',
    })
  }

  return data
}

export async function cancelar(id, { telefone }) {
  const agendamento = await obterAgendamentoOuFalhar(id)
  validarDonoPorTelefone(agendamento, telefone)

  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .update({ status: 'cancelado' })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}
