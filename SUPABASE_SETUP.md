# Configurar o Supabase

O app usa o Supabase para manter uma agenda única. Clientes podem consultar horários e criar ou gerenciar seus próprios agendamentos sem conta. Somente usuários cadastrados como proprietários podem entrar no painel e ver todos os agendamentos.

## Preparar o projeto

1. No Supabase, abra **SQL Editor**, cole e execute `supabase/schema.sql`.
2. Em **Authentication → Settings**, desative novos cadastros públicos.
3. Em **Authentication → Users**, adicione a conta da dona e confirme o e-mail.
4. No SQL Editor, substitua o e-mail pelo e-mail da conta criada e execute:

   ```sql
   insert into public.studio_owners (user_id)
   select id from auth.users where email = lower('EMAIL_DA_DONA')
   on conflict do nothing;
   ```

5. Em **Authentication → URL Configuration**, defina como Site URL:

   `https://brunaramosbeautystudio-lgtm.github.io/Bruna-Ramos-Beauty-Studio/`

O URL do projeto e a chave publishable/anon já estão configurados em `supabase-config.js`. Essa chave é feita para uso público no navegador; a proteção depende das políticas RLS do schema. Nunca coloque uma chave `service_role` ou senha de banco no site.

Se o schema ainda não tiver sido executado, o app mostra uma mensagem de configuração em vez de carregar a agenda local antiga.

Os agendamentos e serviços salvos anteriormente apenas no navegador não são migrados automaticamente. Depois da configuração, novos agendamentos passam a ficar na agenda compartilhada do Supabase.
