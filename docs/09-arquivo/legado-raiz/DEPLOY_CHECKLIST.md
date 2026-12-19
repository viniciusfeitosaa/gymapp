> **Arquivado em 2026-12-19.** Não usar como estado atual. Produção vigente: Mac mini M1 — ver [`../../05-operacao/05.02-deploy-macmini.md`](../../05-operacao/05.02-deploy-macmini.md).  
> Secrets que estavam neste guia foram **redigidos** nesta reorganização.

# ✅ Checklist de Deploy - GymApp (legado Render/Netlify)

## 🎯 Resumo Executivo

```
Backend:  Render (Docker) + Neon PostgreSQL
Frontend: Netlify (Build estático)
Custo:    $0/mês (Free tier completo)
```

Este fluxo **não** é mais o de produção. Conservado só como histórico.

O texto original (passos Render + Netlify + Neon) permanece abaixo para consulta, **sem** connection strings nem JWT.

---

## 📦 PREPARAÇÃO (Você já fez!)

- [x] Código no GitHub: https://github.com/viniciusfeitosaa/gymapp
- [x] Dockerfiles de produção criados
- [x] Configurações do Render e Netlify prontas
- [x] Guias de deploy criados
- [x] Push para GitHub concluído

---

## 🔧 PASSO 1: BACKEND NO RENDER

### Configuração Inicial
- [ ] Acessar https://dashboard.render.com/
- [ ] Criar conta (usar GitHub para login)
- [ ] Clicar em "New +" → "Web Service"

### Conectar Repositório
- [ ] Conectar com GitHub
- [ ] Selecionar repositório: `viniciusfeitosaa/gymapp`
- [ ] Autorizar acesso se necessário

### Configurar Serviço
- [ ] **Name**: `gymapp-backend`
- [ ] **Region**: Oregon (US West)
- [ ] **Branch**: `main`
- [ ] **Root Directory**: `backend`
- [ ] **Environment**: Docker
- [ ] **Dockerfile Path**: `./Dockerfile.production`
- [ ] **Docker Context**: `./`
- [ ] **Plan**: Free

### Variáveis de Ambiente
Clicar em "Advanced" e adicionar:

```
NODE_ENV = production
PORT = 3001
DATABASE_URL = postgresql://USUARIO:SENHA@HOST/neondb?sslmode=require
JWT_SECRET = (gerar com openssl rand -hex 64 — NUNCA colar valor real neste Markdown)
FRONTEND_URL = https://seu-app.netlify.app
```

**⚠️ Atenção**: Você vai atualizar `FRONTEND_URL` depois que o Netlify gerar a URL

### Deploy
- [ ] Clicar em "Create Web Service"
- [ ] Aguardar build (5-10 minutos)
- [ ] Verificar logs (deve aparecer "Server is running")
- [ ] Testar health check: `https://seu-app.onrender.com/health`

### Anotar URL do Backend
```
Backend URL: https://_____________________.onrender.com
```

---

## 🌐 PASSO 2: FRONTEND NO NETLIFY

### Configuração Inicial
- [ ] Acessar https://app.netlify.com/
- [ ] Criar conta (usar GitHub para login)
- [ ] Clicar em "Add new site" → "Import an existing project"

### Conectar Repositório
- [ ] Conectar com GitHub
- [ ] Selecionar repositório: `viniciusfeitosaa/gymapp`
- [ ] Autorizar acesso se necessário

### Configurar Build
- [ ] **Site name**: `gymapp` (ou nome disponível)
- [ ] **Branch to deploy**: `main`
- [ ] **Base directory**: `frontend`
- [ ] **Build command**: `npm run build`
- [ ] **Publish directory**: `frontend/dist`

### Variáveis de Ambiente
Clicar em "Show advanced" → "New variable":

```
VITE_API_URL = https://SEU-BACKEND.onrender.com
```

**⚠️ Usar a URL do backend que você anotou no Passo 1**

### Deploy
- [ ] Clicar em "Deploy site"
- [ ] Aguardar build (2-5 minutos)
- [ ] Verificar se site está no ar

### Anotar URL do Frontend
```
Frontend URL: https://_____________________.netlify.app
```

---

## 🔄 PASSO 3: ATUALIZAR URLs CRUZADAS

### Atualizar Backend (Render)
- [ ] Voltar ao Render Dashboard
- [ ] Acessar seu serviço `gymapp-backend`
- [ ] Ir em "Environment"
- [ ] Atualizar `FRONTEND_URL` com a URL do Netlify
- [ ] Salvar (vai fazer redeploy automático)

### Verificar Frontend (Netlify)
- [ ] Voltar ao Netlify Dashboard
- [ ] Verificar que `VITE_API_URL` está com URL correta do Render
- [ ] Se mudou algo, fazer redeploy manual

---

## 🧪 PASSO 4: TESTAR APLICAÇÃO

### Teste Backend
```bash
curl https://SEU-BACKEND.onrender.com/health
```

### Teste Frontend
- [ ] Abrir URL do Netlify no navegador
- [ ] Verificar se página carrega
- [ ] Abrir DevTools (F12) → Console (verificar erros)
- [ ] Abrir DevTools → Network (verificar chamadas API)

### Teste Integração
- [ ] Tentar fazer cadastro de novo Personal Trainer
- [ ] Tentar fazer login
- [ ] Criar um aluno
- [ ] Criar um treino
- [ ] Fazer logout

---

## 🐛 TROUBLESHOOTING

### Backend não inicia
Verificar logs no Render. Problemas comuns: `DATABASE_URL` incorreta, migrations não rodaram, `JWT_SECRET` faltando.

### Frontend carrega mas não conecta API
CORS → `FRONTEND_URL`; hibernação do free tier; `VITE_API_URL` errada.

---

## 💰 CUSTOS E LIMITES (free tier histórico)

Render Free: 750 h/mês, hiberna após 15 min. Netlify Free: 100 GB/mês. Neon Free: 0,5 GB.

---

**Estado atual:** Mac mini + Docker Compose + Cloudflare Tunnel. Não reativar Render/Netlify como produção sem decisão explícita.
