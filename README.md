# Gestão de Entregas — Cloudflare Pages + D1 + Zero Trust

Versão **gestor** e versão **motorista** no mesmo app. O Zero Trust (Access) só **autentica** (confirma o e-mail de quem entra).
**Quem pode usar o app, e com qual perfil, é controlado dentro do app**, em *Configurações › Usuários* (você não precisa incluir ninguém na equipe do Zero Trust).

| | Gestor | Motorista |
|---|---|---|
| Resumo, Dias, Relatórios | de todos os motoristas | só os próprios |
| Lançar / editar dias | para qualquer motorista | só os próprios, só nas empresas liberadas |
| Empresas, metas, bônus, valores | cria e edita | vê só as suas empresas (sem metas) |
| Usuários, backup | sim | não |
| Relatório "Por motorista" | sim | não |

Um mesmo usuário pode ser **gestor e motorista** ao mesmo tempo.

## Como funciona o login

1. O Access exige login (código por e-mail) antes de qualquer página ou chamada `/api`.
2. O Access anexa a cada requisição um token assinado (`Cf-Access-Jwt-Assertion`).
3. A API (`functions/api/[[path]].js`) **valida a assinatura, o `aud`, o `iss` e a validade** do token e lê o e-mail.
4. Esse e-mail é procurado na tabela `usuarios` do D1. Não achou: tela "Acesso não liberado". Achou: abre como gestor e/ou motorista.

## Passo a passo

Você precisa de uma conta Cloudflare e do Node.js 18+ no computador (para o `wrangler`). Rode os comandos dentro desta pasta.

### 1. Banco de dados D1
```bash
npx wrangler login
npx wrangler d1 create entregas
```
Se o banco `entregas` já foi criado com as tabelas e o `database_id` já está no `wrangler.toml`, pule para o passo 2. Caso contrário, copie o `database_id` mostrado e cole em `wrangler.toml`, e crie as tabelas:
```bash
npx wrangler d1 execute entregas --remote --file=schema.sql
```

### 2. Publicar no Cloudflare Pages
Em `wrangler.toml`, `GESTOR_INICIAL` deve ser **o seu e-mail** (o primeiro acesso com ele vira gestor automaticamente). Deixe `TEAM_DOMAIN` e `POLICY_AUD` como estão por enquanto.

- **Pelo Git (recomendado):** *Workers & Pages › Create › Pages › Connect to Git*. Comando de build vazio e pasta de saída `public`. O Pages lê o `wrangler.toml` (banco D1 e variáveis) e a pasta `functions/` (a API). Cada push publica sozinho.
  Se aparecer "Wrangler configuration ... not valid", confira se o `wrangler.toml` tem a linha `pages_build_output_dir = "public"`.
- **Pelo computador:** `npx wrangler login`, `npx wrangler pages project create space-logistics --production-branch main` e `npx wrangler pages deploy`.

### 3. Zero Trust (Access) — só para autenticar
1. Painel Cloudflare › **Zero Trust › Settings › Authentication**: deixe ativo o método **One-time PIN**.
2. **Access › Applications › Add an application › Self-hosted**. Domínio: o endereço do Pages (`space-logistics.pages.dev`). Para proteger também as versões de teste, adicione `*.space-logistics.pages.dev`. Se usar domínio próprio, adicione-o também.
3. Política: **Action = Allow**, regra **Include = Everyone**: qualquer pessoa consegue *entrar com o e-mail dela*, e o app decide quem tem acesso pela lista de usuários. Não cadastre ninguém na equipe do Zero Trust.
4. Em **Session duration** escolha algo longo (1 mês) para o motorista não entrar toda hora no celular.
5. Copie a **Application Audience (AUD) Tag** da aplicação. O **Team domain** é `SUA-EQUIPE.cloudflareaccess.com`.
6. Preencha `TEAM_DOMAIN` e `POLICY_AUD` no `wrangler.toml` e publique de novo (novo commit ou `npx wrangler pages deploy`).

### 4. Primeiro uso
1. Abra o endereço, digite o e-mail de `GESTOR_INICIAL` e o código que chegar por e-mail.
2. *Configurações › Empresas*: cadastre empresas, valores, bônus e metas.
3. *Configurações › Usuários*: adicione cada motorista (e-mail, nome, veículo, placa e **pelo menos uma empresa**). Pode adicionar outros gestores.
4. Avise o motorista para abrir o endereço, entrar com **o e-mail cadastrado** e instalar o app (Chrome › Instalar app / Adicionar à tela inicial).
5. Dados do app antigo: *Configurações › Backup › Importar*, escolhendo o motorista que receberá os registros.

Para tirar o acesso de alguém, **desative** o usuário (mantém os registros). Só dá para **excluir** usuários sem registros.

## Teste local (opcional)
```bash
cp .dev.vars.exemplo .dev.vars        # DEV_EMAIL = e-mail com o qual você quer "entrar"
npx wrangler d1 execute entregas --local --file=schema.sql
npx wrangler dev
```
`DEV_EMAIL` só vale quando o endereço é `localhost`; em produção é ignorado. Não envie `.dev.vars` para lugar nenhum.

## Pontos de atenção
- **Cálculo de bônus no aparelho:** o ganho do dia é calculado no app e a API valida formato, dono, empresa liberada e limites, mas **não recalcula** os valores. Um motorista técnico poderia enviar um ganho diferente do que as regras dariam. O botão *Recalcular bônus dos dias já lançados* (Empresas › Bonificação) refaz o cálculo pelas regras atuais.
- **Sem internet:** o app abre com a última cópia dos dados, e o que o motorista lançar fica pendente neste aparelho e é enviado quando a conexão volta (aparece em *Conta*). Se a sessão do Access vencer, uma tela pede para entrar de novo, sem perder o que está pendente.
- **Backup:** faça um backup de vez em quando em *Configurações › Backup* (restaura por e-mail). O D1 também tem *Time Travel* para voltar o banco no tempo.
- **Plano gratuito:** a API usa grupos de até 40 comandos em importações, por causa do limite de consultas por requisição.
- Nada aqui foi testado na Cloudflare de verdade: o código passou em testes locais com D1 simulado, tokens de teste do Access e navegador simulado.

## Arquivos
```
public/            app: index.html (só a estrutura), app.css, js/ (base, dados, telas, form, config, relatorios), lib/, sw.js, manifest, ícones
                   (PDF/Excel só são baixados na primeira exportação)
functions/api/     entrada da API (Pages Functions)
server/api.js      regras da API: validação do token, perfis, usuários, dias, backup
schema.sql         tabelas do D1
wrangler.toml      bindings e variáveis
```

## Testes (opcional, rodam no seu computador)

```
cd tests && npm install && npm test
```

Precisa do Node 22 ou mais novo. A pasta `tests/` não é usada pelo Cloudflare Pages.


## Recursos de controle (gestor)

- **Ganhos recalculados no servidor:** o cálculo de horas, bônus e ganho fica em `public/lib/calc.js`, o mesmo arquivo usado pelo app e pela API. O motorista não altera preço por pacote, valor fixo nem bônus manual; esses valores vêm da empresa (o gestor pode ajustar por dia).
- **Histórico de edições:** *Configurações › Histórico* mostra quem alterou o quê e quando (dias, empresas, usuários, fechamento, liberações, backups). Cada dia também tem o seu histórico no formulário.
- **Fechamento de mês:** *Configurações › Fechamento*. Com o mês fechado, o motorista não inclui, edita nem exclui dias dele. O gestor libera por dia, semana (domingo a sábado) ou mês, para um motorista ou todos. A liberação vale por 7 dias e pode ser revogada.
- **Carga de 90 dias:** o app abre com os últimos 90 dias. Meses mais antigos são buscados quando escolhidos em *Dias* ou *Relatórios*. O backup baixado inclui tudo.
- **Tema:** *Conta › Tema* (Claro, Escuro ou Automático), guardado no aparelho.
- **CSP:** a política de conteúdo está em `public/_headers`. Se você incluir scripts de outros endereços no app, é preciso liberá-los ali.

As tabelas `auditoria`, `fechamentos` e `liberacoes` são criadas sozinhas pela API (`CREATE TABLE IF NOT EXISTS`).

## Resumo do gestor: ranking e atalhos de empresa

- **Ranking de motoristas** (só gestor): três visões no mesmo gráfico — Taxa de sucesso, Pacotes entregues e Insucessos. Em Insucessos, quem tem menos fica em primeiro. A marca vertical na visão de taxa é a meta de sucesso da(s) empresa(s) do motorista. A visão escolhida fica guardada no aparelho.
- **Atalhos de empresa:** até 5 botões acima do Resumo. O gestor escolhe quais pelo botão de ajustes (ao lado dos atalhos); sem escolha, valem as 5 primeiras empresas. Ao tocar numa empresa, o Resumo mostra só ela (ganho **bruto**, porque despesas são lançadas por dia e não por empresa). "Geral" volta à visão completa. A escolha dos atalhos vale por aparelho. Com uma única empresa cadastrada, os atalhos não aparecem.
- **Ícones:** o app usa ícones SVG embutidos (sprite no `index.html`), sem emojis. Para trocar um ícone, edite o `<symbol id="i-...">` correspondente.
- **Mobile:** botões e campos com pelo menos 44 px, campos com fonte de 16 px (evita zoom no iPhone), cabeçalho fixo, formulário em folha inferior no celular e respeito às áreas seguras (notch e barra de gestos).

## Despesas: exclusivas do motorista (só no aparelho)

- As despesas **nunca são enviadas ao servidor nem gravadas no D1**. Ficam no `localStorage` do aparelho do motorista (chave `entregas_desp_<id>`) e entram só no líquido e nos relatórios pessoais dele.
- O servidor ignora qualquer despesa recebida (`desp: []`, `dep: 0`) e remove despesas de registros antigos em todas as leituras (boot, `/api/dias`, backup, histórico de edições).
- O **gestor vê apenas o ganho bruto** (pacotes, valor fixo e bônus): Resumo, Dias, PDF, XLSX, CSV e cópia de dados não têm despesas nem líquido.
- Quem é **gestor e motorista** ao mesmo tempo alterna em Conta → "Modo de uso". No modo Motorista vê só os próprios dias e registra despesas.
- Conta → "Despesas deste aparelho": baixar/restaurar backup das despesas (JSON). Trocar de aparelho ou limpar os dados do navegador apaga as despesas locais, por isso o backup.
- Backup antigo (v2) com despesas: elas só são importadas quando o motorista escolhido é o próprio usuário logado, e ficam apenas no aparelho.
- O D1 de produção foi conferido: não havia despesas gravadas, então não foi necessária migração.

## Novo layout (barra de abas)

- **Navegação:** barra inferior (Início, Dias, "+" Registrar, Relatórios, Meta para o motorista / Config. para o gestor). **Conta** fica no botão redondo do cabeçalho.
- **Início:** seletor de mês em largura total; motorista com cartão escuro (anel de meta, líquido, bruto − despesas), cartão "Hoje" e donut de despesas (só neste aparelho).
- **Meta (motorista):** meta mensal em R$ e meta de pacotes (semanal/mensal), salvas apenas no aparelho.
- **Gestor:** "Ganho no mês" com comparativo contra o mesmo período do mês anterior, cartão "Precisa de atenção" (claro #FFEB9C/#9C5700; escuro #3A2E0B/#F5C451), rankings de motoristas e de empresas em blocos separados.
- **Evolução (motorista):** gráfico de barras do líquido do mês exibido, com botões Diário e Semanal (domingo a sábado), acima de "Por empresa".
- **Comparativo:** os cartões "Ganho no mês" (gestor) e "Líquido no mês" (motorista) comparam com o mesmo período do mês anterior; o app carrega o mês anterior automaticamente.
- **Registro do dia:** o campo Km foi substituído por **Paradas**; indicadores "por km" viraram "por parada" (valores antigos de km continuam guardados).
- **Fonte:** Inter (variável, licença OFL) embutida em `public/fonts/` e carregada via `@font-face`, sem depender do Google Fonts (CSP `font-src 'self'`).
- **Números:** valores em R$ e percentuais sempre com duas casas decimais.

## Banco de dados em tabelas e colunas
- `empresas` (nome, valor por pacote, valor fixo, metas) e `empresa_regras` (bonificações); `usuario_empresas` liga motorista a empresa.
- `dias` guarda os totais do dia em **colunas** (pacotes, insucessos, paradas, km, horas, início, término, bônus, ganho…); `dia_rotas` e `dia_bonus` guardam as rotas e os bônus de cada dia. Não há JSON nessas tabelas e despesas nunca são gravadas.
- Migração automática: na primeira requisição depois do deploy, a API detecta o banco antigo (dias com coluna `json`, empresas em `config`) e converte tudo em uma transação. A cópia antiga fica em `dias_legado_json` (e `config`) até você apagar. `schema.sql` é gerado de `server/esquema.js` e serve para criar um banco do zero.
- O campo "Observações" do registro do dia foi removido.

## Gestor: barra e seções
- Barra: Início, **Motorista**, +, **Empresas**, Mais. "Dias" e "Relatórios" ficam em Mais.
- Motorista: ganho do mês com comparativo, KPIs completos, comparação com a equipe, evolução (Diário/Semanal), por empresa e destaques.
- Empresas: ganho com comparativo, KPIs, meta de ganhos, evolução, ranking e desempenho por motorista.
- Campos de valor e percentual são digitados com vírgula e exibidos com duas casas (2,50).

## Lançamento retroativo, top 5 e destaques
- **Retroativo:** o motorista só lança/edita o dia de hoje (e datas futuras). Dia anterior a hoje exige liberação do gestor (Configurações › Fechamento › Liberar edição: dia, semana ou mês; vale 7 dias). O servidor confere (`retroativo` / `mes_fechado`, horário de Brasília); o gestor nunca é bloqueado.
- **Banco:** a coluna `km` saiu da tabela `dias` (o km continua em `dia_rotas`). Bancos já migrados perdem a coluna sozinhos na primeira requisição (`ALTER TABLE dias DROP COLUMN km`).
- **Por empresa (motorista):** barra e % de contribuição de cada empresa para a receita líquida (proporcional ao ganho, pois despesas são do motorista).
- **Gestor:** rankings de motoristas e empresas mostram só o top 5, com cores distintas (sem vermelho); tocar no nome do motorista abre a seção Motorista; em Empresas, "Desempenho por motorista" tem um sub-bloco por motorista; "Destaques do mês" usa verde, azul e âmbar nos temas claro e escuro.

## Melhorias de robustez (v. atual)

- **Código separado**: HTML, CSS e scripts em arquivos próprios; a CSP agora é `script-src 'self'` (sem `unsafe-inline` em scripts).
- **Pedido de liberação**: em dia bloqueado o motorista toca em "Pedir liberação"; o gestor vê em Configurações › Fechamento e no painel de atenção, e libera ou recusa.
- **Alertas e projeção** no painel do gestor (abaixo da meta, sem registro, pedidos pendentes, liberações a vencer, projeção do mês).
- **"Hoje"** vem do relógio do servidor (Brasília), igual para front e API.
- **Manutenção automática**: liberações vencidas há 30 dias, pedidos resolvidos há 90 e auditoria com mais de 2 anos são apagados; índices extras no D1.
- **Observabilidade**: erros internos devolvem um código (`e` + 10 hex) também gravado no log do Worker; `GET /api/saude` (só gestor) mostra latência do banco, esquema e contagens.
- **Acessibilidade**: anúncio de troca de tela (aria-live), tabela alternativa para o gráfico de evolução, `prefers-reduced-motion`, esqueleto de carregamento e erro com "Tentar de novo".
- **Offline**: lançamentos feitos sem internet ficam em fila no aparelho e sobem sozinhos ao reconectar. Backup automático semanal das despesas (as 4 últimas cópias ficam só no aparelho, nada vai ao servidor); o arquivo de backup continua disponível em Relatórios.
- Testes novos: fluxo completo de liberação, estados de carregamento/erro, contraste WCAG dos temas (`tests/contraste.test.mjs`).
- **Painel desktop do gestor** (`public/desk.css` + `public/js/desktop.js`): o sistema identifica o equipamento (gestor em tela com 1100 px ou mais) e usa o layout **Híbrido**, ponto de encontro entre o celular e o desktop (mesma família de fontes, cores e blocos conhecidos, em outra organização). Todas as telas seguem a mesma linguagem: menu lateral claro (Início, Dias, Relatórios e grupo “Mais”) com status de conexão, modo gestor/motorista, tema (Claro/Escuro/Auto) e Sair no rodapé; barra superior com título, seletor (empresas no Início, motoristas ou empresas nas fichas, motoristas em Dias) e mês. Início: destaque escuro + indicadores, “Precisa de atenção” em lista, “Destaques do mês”, gráfico de ganho e taxa com meta e faixa de dias, rankings. Motorista e Empresas usam a mesma estrutura do Início; Dias é tabela com total; Relatórios em duas colunas; Configurações com seções à esquerda; Conta em cartões. Mesmos dados e cálculos do celular; motorista e telas abaixo de 1100 px continuam no layout móvel.

## Migrações do D1

O esquema também é criado em tempo de execução (`server/esquema.js`), então o app funciona sem nenhum passo manual.
A pasta `migrations/` guarda o mesmo esquema versionado para quem prefere aplicar à mão:

```
npx wrangler d1 migrations apply entregas --remote
```

A migração `0002_indice_rotas_empresa.sql` cria o índice usado pelas telas de Empresas.

## Backup, alertas e testes

- **Banco (D1):** o D1 mantém histórico para restauração por ponto no tempo (Time Travel, últimos 30 dias). Para voltar o banco a um instante anterior: `npx wrangler d1 time-travel restore entregas --timestamp=<AAAA-MM-DDThh:mm:ssZ>`. Não há agendador no Pages, então não existe backup automático em arquivo; para guardar uma cópia, use Configurações › Backup.
- **Alertas:** aparecem dentro do app (Início do gestor): taxa abaixo da meta, sem registro há 3 dias, taxa abaixo da meta por 3 dias seguidos e meta de ganhos em risco. Envio por e-mail exigiria um Worker separado com Cron Trigger e não foi feito.
- **Fechamento do mês:** "Fechar mês" mostra primeiro uma conferência (lacunas de registro, insucessos fora do normal, pedidos pendentes).
- **Testes:** `node tests/*.test.mjs` (inclui `css_colisao`), `python3 tests/csp_navegador.py`, `python3 tests/desktop_navegador.py` e `python3 tests/visual.py` (regressão visual; use `--update` depois de conferir uma mudança de aparência).
