# Entregas Gerencial — Cloudflare Workers + D1 + Zero Trust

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

### 2. Publicar como Worker (com os arquivos do app)
O projeto roda como **Worker com arquivos estáticos** (é o que o botão "Connect to Git" do painel cria e roda `npx wrangler deploy`).
Em `wrangler.toml`, `name` deve ser igual ao nome do Worker no painel (`webapp-entregas`) e `GESTOR_INICIAL` deve ser **o seu e-mail**
(o primeiro acesso com ele vira gestor automaticamente). Deixe `TEAM_DOMAIN` e `POLICY_AUD` como estão por enquanto.

- **Pelo Git (recomendado):** *Workers & Pages › o Worker › Settings › Build*: comando de build vazio, comando de deploy `npx wrangler deploy`, e o branch que contém estes arquivos. Cada push publica sozinho.
- **Pelo computador:** `npx wrangler login` e depois `npx wrangler deploy`.

O endereço sai como `https://webapp-entregas.SEU-SUBDOMINIO.workers.dev`.

### 3. Zero Trust (Access) — só para autenticar
1. Painel Cloudflare › **Zero Trust › Settings › Authentication**: deixe ativo o método **One-time PIN**.
2. No Worker: **Settings › Domains & Routes › workers.dev › Enable Cloudflare Access** (protege o endereço do Worker e os de preview).
   Isso cria a aplicação no Access. Abra **Zero Trust › Access › Applications**, edite-a e use a política **Action = Allow**, regra **Include = Everyone**:
   qualquer pessoa consegue *entrar com o e-mail dela*, e o app decide quem tem acesso pela lista de usuários. Não cadastre ninguém na equipe do Zero Trust.
   (Se preferir criar à mão: *Add an application › Self-hosted*, com o domínio do Worker. Para domínio próprio, adicione-o também.)
3. Em **Session duration** escolha algo longo (1 mês) para o motorista não entrar toda hora no celular.
4. Na aplicação, copie a **Application Audience (AUD) Tag**. O **Team domain** é `SUA-EQUIPE.cloudflareaccess.com`.
5. Preencha em `wrangler.toml` `TEAM_DOMAIN` e `POLICY_AUD` e publique de novo (novo commit ou `npx wrangler deploy`).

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
public/            app (index.html, sw.js, manifest, ícones, bibliotecas de PDF/Excel)
server/worker.js   entrada do Worker (/api/* → API, resto → arquivos)
server/api.js      regras da API: validação do token, perfis, usuários, dias, backup
schema.sql         tabelas do D1
wrangler.toml      bindings e variáveis
```
