# Instruções para agentes de IA

Antes de explorar o repositório inteiro ou refazer decisões já tomadas, **leia a pasta [`docs/`](./docs/)**.

Humanos: [`docs/01-navegacao/01.02-onboarding.md`](./docs/01-navegacao/01.02-onboarding.md) e [`docs/README.md`](./docs/README.md).

## Isolamento de projetos (obrigatório)

Este repo é **somente My Gym Code** (`mygymcode.com`, Mac mini, Asaas, Capacitor).

**Separação total** de **Viva Saúde / AppVS**, **Coopvitta** e **Delta**:

- Não copiar secrets, bancos, Tunnels, Firebase ou Docker desses projetos
- Não apontar DNS/produção do Gym Code para a VPS de outro produto
- Não misturar código ou deploy

Detalhe: [`docs/06-seguranca/06.04-separacao-projetos.md`](./docs/06-seguranca/06.04-separacao-projetos.md).

## Ordem de leitura

1. [`docs/README.md`](./docs/README.md)
2. [`docs/01-navegacao/01.05-regras-do-dia-a-dia.md`](./docs/01-navegacao/01.05-regras-do-dia-a-dia.md)
3. [`docs/01-navegacao/01.01-indice.md`](./docs/01-navegacao/01.01-indice.md)
4. [`docs/01-navegacao/01.03-docs-as-code.md`](./docs/01-navegacao/01.03-docs-as-code.md)
5. [`docs/01-navegacao/01.04-mapa-de-bordo.md`](./docs/01-navegacao/01.04-mapa-de-bordo.md)
6. O `NN.MM` da tarefa
7. [`docs/03-arquitetura/03.01-arquitetura.md`](./docs/03-arquitetura/03.01-arquitetura.md)

## Docs-as-code

No mesmo PR do código, atualize o `NN.MM` afetado e, se o estado mudou, o mapa de bordo.  
Política: [`docs/01-navegacao/01.03-docs-as-code.md`](./docs/01-navegacao/01.03-docs-as-code.md).

## Produção (Mac mini)

Validação: Mac mini M1. VPS só depois do primeiro cliente pagante.

- Deploy: `./scripts/deploy-macmini.sh` ou o workflow **Deploy produção (Mac Mini)**
- **Nunca** force push em `main`
- **Nunca** fazer deploy de commit/árvore **anterior** à produção
- Rollback só com pedido humano explícito

Ver [`docs/05-operacao/05.02-deploy-macmini.md`](./docs/05-operacao/05.02-deploy-macmini.md).

## Organização da raiz

Não entulhar a raiz. Guias longos → `docs/`. Scripts → `scripts/`.  
Landing canônica: `frontend/public/landing/`. `landingpage/` **não** é a fonte.

## Não fazer sem necessidade

- Reescanear o monorepo se `docs/` já responder
- Duplicar documentação longa no `README.md`
- Usar `docs/09-arquivo/` como estado atual
- Commitar secrets
- Reverter produção ou `main` para commits antigos
