# Configuração do Monitoramento automático

Passo a passo para ligar a coleta de hora em hora, o histórico, os avisos no app e o Google Chat.

## 1. Variáveis na Vercel

Em **Project Settings > Environment Variables** (Production), crie:

| Variável | Valor | Obrigatória |
|---|---|---|
| `CRON_SECRET` | Texto aleatório com 16 caracteres ou mais. Gere com `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` | Sim |
| `GOOGLE_CHAT_WEBHOOK_URL` | URL do webhook do espaço do Google Chat (`https://chat.googleapis.com/v1/spaces/...`) | Não. Sem ela, os avisos ficam só no app |
| `APP_URL` | `https://fluig-suporte.vercel.app` (vai no link da mensagem) | Não |

Faça um novo deploy depois de criar as variáveis.

O webhook é um segredo (contém `key` e `token`): quem tiver a URL pode postar no espaço. Guarde só na Vercel e no `.env` local, nunca no código.

## 2. Migrations no Supabase (SQL Editor, nesta ordem)

1. `20261201000008_monitoring_snapshots.sql`: histórico de métricas.
2. `20261201000009_notifications.sql`: avisos no app.
3. Grave os segredos no Vault (uma vez):

   ```sql
   select vault.create_secret('https://fluig-suporte.vercel.app/api/cron/monitoring', 'fis_cron_url');
   select vault.create_secret('<o mesmo valor de CRON_SECRET>', 'fis_cron_secret');
   ```

4. `20261201000010_monitoring_cron.sql`: agenda a coleta (minuto 7 de cada hora) e a limpeza diária (histórico com mais de 30 dias e avisos com mais de 90 dias).

As três migrations são idempotentes: reaplicar não duplica tabelas nem jobs.

## 3. Conferir

- Jobs agendados: `select jobname, schedule, active from cron.job;`
- Últimas execuções: `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`
- Respostas da rota: `select status_code, content from net._http_response order by created desc limit 5;` (esperado `200` e `{"collected":N,...}`; `401` indica segredo diferente entre Vault e Vercel).

## Regras dos avisos

| Regra | Severidade |
|---|---|
| Disco a partir de 80% | Média |
| Disco a partir de 90% | Alta |
| Previsão de disco cheio em até 15 dias (até 7 dias: alta) | Média ou alta |
| Solr ou servidor de licenças em falha | Média |
| Qualquer alerta de severidade alta (healthCheck fora do ar, heap a 90% e outros) | Alta |

O mesmo aviso (ambiente + regra) não se repete por 24 horas. E-mail e tempo real em falha aparecem no painel, mas não geram aviso (impacto baixo).

## Trocar o segredo

1. Altere `CRON_SECRET` na Vercel e faça deploy.
2. No Supabase: `select vault.update_secret((select id from vault.secrets where name = 'fis_cron_secret'), '<novo>');`
