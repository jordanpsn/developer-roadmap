# 🐾 PetShop — site completo

Loja online + agendamento de banho e tosa + área do cliente (pets e vacinas) + painel administrativo.

- **Front-end:** React + Vite (`client/`)
- **Back-end:** Node.js (Express) + SQLite embutido (`server/`, requer Node 22.5+)

## Rodando

```bash
npm run install:all
# desenvolvimento (2 terminais)
npm run dev:server      # API em :3001
npm run dev:client      # site em :5173 (proxy para a API)

# produção (um só processo: API + site)
npm run build
JWT_SECRET="troque-por-um-segredo-longo" npm start   # http://localhost:3001
```

Variáveis do servidor: `PORT`, `JWT_SECRET` (**obrigatório em produção**), `DB_FILE` (padrão `petshop.db`),
`ADMIN_EMAIL` / `ADMIN_PASSWORD` (usados só na 1ª execução; padrão `admin@petshop.com` / `admin123` — **troque!**),
`SLOT_CAPACITY` (atendimentos simultâneos por horário, padrão 2).

## Personalizar
Edite `client/src/config.js` (nome, WhatsApp, endereço, horário, frete). Produtos e serviços se editam no painel `/admin`.
Horários de atendimento: constante `OPEN_SLOTS` em `server/index.js` (domingo fechado).

## Funcionalidades
- Loja: busca, categorias, carrinho, pedido (retirada/entrega, Pix/cartão/dinheiro), baixa de estoque; cancelar devolve estoque.
- Agendamento: serviço → pet → data → horários livres (sem overbooking).
- Cliente: cadastro/login, pets, carteirinha de vacinas (alerta de reforço atrasado), agendamentos, pedidos.
- Admin: resumo (pedidos, faturamento, agenda, estoque baixo), pedidos, agenda, produtos, serviços, clientes.

## Integração com o sistema atual
O site é independente. Para integrar (estoque/preços/agenda) com o sistema do seu irmão, os pontos de troca são os
endpoints `/api/admin/products` e `/api/admin/appointments` — basta um script que sincronize via API do sistema dele.

## Antes de publicar
Pagamento é combinado na retirada/entrega (sem gateway). Use HTTPS, defina `JWT_SECRET`, troque a senha do admin e faça backup do `.db`.
