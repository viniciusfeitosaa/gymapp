# Landing page (não canônica)

A landing **servida em produção** na raiz `https://mygymcode.com/` vive em:

**[`frontend/public/landing/`](../frontend/public/landing/)**

O Nginx (`frontend/nginx.conf`) mapeia `/` para essa pasta. Edite lá.

Esta pasta `landingpage/` é cópia legada / referência de marketing. Não altere só aqui — as mudanças não entram no deploy Docker.

## Analytics / pixel

Configure via variáveis de ambiente no build ou snippet documentado em `frontend/public/landing/` (ver comentários em `index.html`). Não invente IDs de GTM/Meta Pixel.
