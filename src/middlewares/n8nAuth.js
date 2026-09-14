// Protege as rotas /api/n8n/*: exige o header x-n8n-secret com o mesmo valor
// configurado em N8N_SECRET (ver credencial "Header Auth" no fluxo n8n).
export const n8nAuth = (req, res, next) => {
  const secret = req.headers['x-n8n-secret']

  if (!process.env.N8N_SECRET) {
    console.error('[n8nAuth] N8N_SECRET não configurado no .env')
    return res.status(500).json({ error: 'Configuração do servidor incompleta.' })
  }

  if (!secret || secret !== process.env.N8N_SECRET) {
    return res.status(401).json({ error: 'Não autorizado.' })
  }

  next()
}
