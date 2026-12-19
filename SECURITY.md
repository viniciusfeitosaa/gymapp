# Segurança — My Gym Code

Padrão obrigatório para o My Gym Code (`mygymcode.com`). O backend é a fonte de verdade; o frontend e o app nativo não são confiáveis.

Capítulo detalhado: [`docs/06-seguranca/`](./docs/06-seguranca/06.01-politica.md).

## Isolamento

Separação **total** de Viva Saúde / AppVS, Coopvitta e Delta: secrets, bancos, DNS, Docker, Firebase e Tunnels. Ver [`docs/06-seguranca/06.04-separacao-projetos.md`](./docs/06-seguranca/06.04-separacao-projetos.md).

## Princípios

- Validar e autorizar no backend (JWT de personal ou de aluno).
- Aluno só acessa treinos com `activationStatus === ACTIVE`.
- Fail closed em recibos, webhooks e SSO.
- Sem senhas, tokens ou `.env` em logs, Markdown ou Git.
- CORS com allowlist (`FRONTEND_URL` / `CORS_ORIGINS`); origens Capacitor explícitas.

## Secrets

Somente `.env` e arquivos locais no Mac mini. Lista: [`docs/06-seguranca/06.02-secrets-env.md`](./docs/06-seguranca/06.02-secrets-env.md).

Nunca commitar:

- `.env`
- `infra/cloudflared/credentials.json`
- keystores, `google-services.json`, plist Firebase
- JSON de service account
- dumps em `backups/`

## Pagamentos

- Lojas: validar recibo/token no servidor antes de ativar Pro.
- Web: webhook Asaas autenticado.
- `STORE_BILLING_SANDBOX_TRUST=1` apenas em teste.

Ver [`docs/06-seguranca/06.03-webhooks-recibos.md`](./docs/06-seguranca/06.03-webhooks-recibos.md).

## Produção

Checklist antes de tráfego pago: [`docs/06-seguranca/06.05-checklist-producao.md`](./docs/06-seguranca/06.05-checklist-producao.md).

## Reportar

Vulnerabilidades: não abrir issue pública com exploit. Contato do produto: `noreply@mygymcode.com` (caixa operacional) ou o canal privado combinado com o responsável pelo repositório.
