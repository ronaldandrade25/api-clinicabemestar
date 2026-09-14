import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import 'express-async-errors'

import { requireAuth } from './middlewares/auth.js'
import { n8nAuth } from './middlewares/n8nAuth.js'

import authRoutes from './routes/auth.js'
import dashboardRoutes from './routes/dashboard.js'
import pacientesRoutes from './routes/pacientes.js'
import profissionaisRoutes from './routes/profissionais.js'
import servicosRoutes from './routes/servicos.js'
import agendamentosRoutes from './routes/agendamentos.js'
import prontuarioRoutes from './routes/prontuario.js'
import financeiroRoutes from './routes/financeiro.js'
import configRoutes from './routes/config.js'
import publicRoutes from './routes/public.js'
import n8nRoutes from './routes/n8n.js'

const app = express()

app.set('trust proxy', 1)

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}))

app.use(cors({
  origin: (origin, callback) => {
    const permitidos = [
      ...(process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).filter(Boolean),
      'http://localhost:5173',
    ]
    if (!origin) return callback(null, true)
    if (permitidos.includes(origin)) return callback(null, true)
    console.warn('[CORS] Origem bloqueada:', origin)
    callback(new Error('Não permitido pelo CORS'))
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-n8n-secret'],
}))

const limiterGeral = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas requisições. Tente novamente em alguns minutos.' },
})
app.use(limiterGeral)

const limiterAuth = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' },
})
app.use('/api/auth/login', limiterAuth)

app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

app.get('/health', (_req, res) => res.json({ ok: true }))

// Rotas públicas (site) — sem autenticação
app.use('/api/public', publicRoutes)

// Rotas do agente de WhatsApp (n8n) — protegidas por segredo compartilhado
app.use('/api/n8n', n8nAuth, n8nRoutes)

// Login do painel
app.use('/api/auth', authRoutes)

// Rotas do painel admin — protegidas por JWT do Supabase Auth
app.use('/api/dashboard', requireAuth, dashboardRoutes)
app.use('/api/pacientes', requireAuth, pacientesRoutes)
app.use('/api/profissionais', requireAuth, profissionaisRoutes)
app.use('/api/servicos', requireAuth, servicosRoutes)
app.use('/api/agendamentos', requireAuth, agendamentosRoutes)
app.use('/api/prontuario', requireAuth, prontuarioRoutes)
app.use('/api/financeiro', requireAuth, financeiroRoutes)
app.use('/api/config', requireAuth, configRoutes)

app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada' })
})

app.use((err, _req, res, _next) => {
  if (err.message === 'Não permitido pelo CORS') {
    return res.status(403).json({ error: 'Origem não permitida' })
  }
  const isProd = process.env.NODE_ENV === 'production'
  console.error('[ERROR]', err.message, isProd ? '' : err.stack)
  res.status(err.status || 500).json({ error: isProd ? 'Erro interno do servidor' : err.message })
})

const PORT = process.env.PORT || 3001
app.listen(PORT, () => {
  console.log(`Backend Clínica Bem Estar rodando na porta ${PORT}`)
})
