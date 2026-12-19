> **Arquivado em 2026-12-19.** Não usar como estado atual. Produção vigente: Mac mini M1 — ver [`../../05-operacao/05.02-deploy-macmini.md`](../../05-operacao/05.02-deploy-macmini.md).  
> Secrets que estavam neste guia foram **redigidos** nesta reorganização.

# 🚀 Deploy no Render (Backend) e Netlify (Frontend) — legado

## 📦 Arquitetura de Deploy (histórica)

- **Backend (API):** Render com Docker
- **Frontend (React):** Netlify
- **Database:** Neon Database (PostgreSQL)

Este fluxo **não** é mais o de produção.

---

## 🔧 PARTE 1: Deploy do Backend no Render

### 1️⃣ Preparar Variáveis de Ambiente

- `DATABASE_URL` - Neon Database URL (nunca versionar)
- `JWT_SECRET` - chave JWT (nunca versionar)
- `FRONTEND_URL` - URL do Netlify (adicionar depois)

### 2️⃣ Deploy no Render

1. Acesse: https://dashboard.render.com/
2. Clique em **"New +"** → **"Web Service"**
3. Conecte o repositório GitHub: `viniciusfeitosaa/gymapp`
4. Configure:
   - **Name:** `gymapp-backend`
   - **Region:** Oregon (Free)
   - **Branch:** `main`
   - **Root Directory:** `backend`
   - **Environment:** `Docker`
   - **Dockerfile Path:** `./Dockerfile.production`
   - **Plan:** Free

5. **Environment Variables**:
   ```
   NODE_ENV=production
   PORT=3001
   DATABASE_URL=postgresql://USUARIO:SENHA@HOST/neondb?sslmode=require
   JWT_SECRET=(gerar com openssl rand -hex 64 — NUNCA colar valor real neste Markdown)
   FRONTEND_URL=https://seu-app.netlify.app
   ```

6. Clique em **"Create Web Service"** e aguarde o deploy.

### Render Free Tier (histórico)
- Hiberna após 15 minutos de inatividade
- Cold start 30–60 s

---

## 🌐 PARTE 2: Deploy do Frontend no Netlify

O arquivo `netlify.toml` ainda existe no repo (legado). Configuração típica:

- **Base directory:** `frontend`
- **Build command:** `npm run build`
- **Publish directory:** `frontend/dist`
- `VITE_API_URL` apontando para a API

---

## 🔄 PARTE 3: URLs cruzadas

Atualizar `FRONTEND_URL` no backend e `VITE_API_URL` no frontend após os deploys.

---

## ✅ Checklist

- Backend healthy em `/health`
- Frontend publicado
- CORS alinhado
- Login/cadastro/APIs ok

---

**Estado atual:** Mac mini + Docker Compose. Ver `docs/05-operacao/`.
