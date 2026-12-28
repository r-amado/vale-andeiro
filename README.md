# Loteamento Vale do Andeiro · Azeitão — Modelo 3D

Aplicação reservada com o modelo 3D V2.5 do Loteamento Vale do Andeiro. O acesso pede um endereço de correio eletrónico autorizado e um código de 6 dígitos, de utilização única, válido durante 10 minutos.

## Acesso

- `/` mostra o ecrã de entrada, ou o modelo 3D depois de uma sessão válida.
- `/modelo` e `/index.html` servem o ficheiro original do modelo, sem alterações.
- Os administradores gerem os endereços autorizados a partir do botão **Acessos**.

O modelo está em `private/modelo/index.html` e só é enviado depois de uma sessão válida. A resposta usa `Cache-Control: private, no-store`. Não o coloque na raiz do repositório, em `public/`, nem o importe a partir de código do browser. O GitHub Pages deve permanecer como está até a aplicação publicada ser verificada.

Administradores iniciais:

- `ricardo@amado.com.pt`
- `ricardo.amado@tyurama.com`

Utilizador autorizado inicial:

- `yury@tyurama.com`

Não há outros utilizadores por omissão. Não existe chave de arranque nem outro mecanismo que abra o conteúdo sem um código enviado por correio eletrónico.

## Correio eletrónico

O envio usa as mesmas variáveis dos portais Wake Park e Casa Azeitão:

- `RESEND_API_KEY` e `OTP_FROM_EMAIL`
- ou `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`

Enquanto o envio não estiver configurado, o pedido de código falha e o conteúdo continua inacessível.

A sessão fica no cookie `va_session` (`HttpOnly`, `SameSite=Lax`, `Secure` em produção, 7 dias).

## Desenvolvimento

```bash
npm install
npm run dev
```

Sem `DATABASE_URL`, a aplicação usa PGlite em `.pglite/`.
