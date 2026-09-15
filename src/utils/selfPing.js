import cron from 'node-cron'

// Evita que o serviço no Render (plano free) "durma" por inatividade.
// Só roda em produção; em dev não há SELF_URL/RENDER_EXTERNAL_URL configurada.
export function startSelfPing() {
  if (process.env.NODE_ENV !== 'production') return

  const baseUrl = process.env.SELF_URL || process.env.RENDER_EXTERNAL_URL
  if (!baseUrl) {
    console.warn('[self-ping] Nenhuma SELF_URL/RENDER_EXTERNAL_URL definida, self-ping desativado.')
    return
  }

  const url = new URL('/health', baseUrl).toString()

  cron.schedule('*/10 * * * *', async () => {
    try {
      const res = await fetch(url)
      console.log(`[self-ping] ${res.status} ${url}`)
    } catch (err) {
      console.error(`[self-ping] falhou ao pingar ${url}:`, err.message)
    }
  })

  console.log(`[self-ping] Agendado a cada 10 minutos para ${url}`)
}
