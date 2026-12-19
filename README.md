# My Gym Code

Plataforma B2B para personal trainers: alunos, treinos, marca própria e área do aluno.  
Produção de validação: [https://mygymcode.com](https://mygymcode.com) no Mac mini M1.

## Documentação

Toda a documentação de produto e operação está em **[`docs/`](./docs/)** (numeração `NN.MM`, docs-as-code).

| Entrada | Documento |
|---------|-----------|
| Mapa | [`docs/01-navegacao/01.01-indice.md`](./docs/01-navegacao/01.01-indice.md) |
| Dia a dia | [`docs/01-navegacao/01.05-regras-do-dia-a-dia.md`](./docs/01-navegacao/01.05-regras-do-dia-a-dia.md) |
| Onboarding | [`docs/01-navegacao/01.02-onboarding.md`](./docs/01-navegacao/01.02-onboarding.md) |
| Docs as code | [`docs/01-navegacao/01.03-docs-as-code.md`](./docs/01-navegacao/01.03-docs-as-code.md) |
| Mapa de bordo | [`docs/01-navegacao/01.04-mapa-de-bordo.md`](./docs/01-navegacao/01.04-mapa-de-bordo.md) |
| Agentes IA | [`AGENTS.md`](./AGENTS.md) |
| Segurança | [`SECURITY.md`](./SECURITY.md) |

## Rodar localmente

```bash
git clone git@github.com:viniciusfeitosaa/gymapp.git
cd gymapp
cp .env.example .env
make dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

Produção no Mac mini: `make setup` / `./scripts/deploy-macmini.sh` — ver [`docs/05-operacao/05.01-setup-macmini.md`](./docs/05-operacao/05.01-setup-macmini.md).

## Variáveis de ambiente

Fonte: [`.env.example`](./.env.example). Nunca commitar `.env` nem `infra/cloudflared/credentials.json`.

## Stack

| Camada | Tecnologia |
|--------|------------|
| Frontend | Vite, React, TypeScript, Tailwind, Capacitor |
| Backend | Node.js, Express, TypeScript, Prisma |
| Dados | PostgreSQL 16 |
| Borda | Caddy + Cloudflare Tunnel |
| E-mail | Maddy (+ relay Brevo) |
| Mobile | `com.mygymcode.app` |

Landing canônica: [`frontend/public/landing/`](./frontend/public/landing/).
