# landingpage/ — não é a landing canônica

Esta pasta **não** é a fonte de verdade da landing do My Gym Code.

A landing **servida em produção** na raiz `https://mygymcode.com/` vive em:

**[`frontend/public/landing/`](../frontend/public/landing/)**

O Nginx (`frontend/nginx.conf`) mapeia `/` para essa pasta. `/landing/` redireciona para a raiz. Edite só `frontend/public/landing/`.

O conteúdo daqui é cópia legada / referência de marketing. Mudanças só nesta pasta **não** entram no deploy Docker.

Não mover binários grandes desta pasta para `releases/`.

## Analytics / pixel

Configure via variáveis de ambiente no build ou snippet documentado em `frontend/public/landing/` (ver comentários em `index.html`). Não invente IDs de GTM/Meta Pixel.
