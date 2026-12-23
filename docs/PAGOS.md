# Cobrar diamantes 💎 con dinero real (Stripe)

TOÑOPOLY vende **diamantes** (una moneda virtual para cosméticos: no dan ventajas) mediante **Stripe Checkout**. El juego nunca ve ni guarda los datos
de la tarjeta: el jugador paga en la página segura de Stripe y el servidor acredita los diamantes **solo cuando Stripe confirma el cobro**.

Mientras no hagas los pasos de abajo, los botones de compra dicen "no disponible todavía" y **no se cobra ni se simula nada**.

## Cómo funciona (resumen técnico)

1. El jugador (con cuenta de correo, no invitado) elige un paquete y marca la confirmación de mayoría de edad / permiso.
2. `api` → `createCheckout`: el servidor calcula el importe con su propio catálogo (`supabase/functions/_shared/engine/payments.ts`), crea la sesión en Stripe y
   guarda un pago `pending`. El navegador solo recibe la dirección de Stripe y se redirige.
3. Stripe avisa a la función **`stripe-webhook`** (`checkout.session.completed`). El aviso se acepta solo si la firma `Stripe-Signature` es válida y reciente.
   La función `apply_payment` (SQL) acredita los diamantes **una sola vez** aunque el aviso llegue repetido.
4. Al volver a la tienda (`?pago=ok&session_id=…`), el juego llama a `checkPayment`, que le pregunta a Stripe directamente (por si el aviso aún no llegó).
5. Reembolsos y disputas (`charge.refunded`, `charge.dispute.created`) quitan los diamantes correspondientes (nunca deja el saldo negativo; lo que ya se gastó queda
   anotado en `payments.shortfall` para que lo revises). Si ganas la disputa (`charge.dispute.closed` → `won`) se devuelven.

## Paso a paso

1. **Cuenta de Stripe**: crea una en https://dashboard.stripe.com (empieza en *modo de prueba*; no se mueve dinero real).
2. **Claves**: en *Developers → API keys* copia la **clave secreta** (`sk_test_…`). Para producción usarás `sk_live_…` (o una *restricted key* con permiso de escritura en *Checkout Sessions* y lectura de *PaymentIntents/Charges*).
   > ⚠️ La clave secreta **nunca** se pega en el código, en `.env` del navegador, en GitHub ni en el chat. Solo se guarda como secreto de Supabase (paso 5).
3. **Migraciones** (SQL Editor de Supabase, en este orden, si aún no las corriste):
   `20261222000000_diamonds.sql` → `20261223000000_payments.sql` → `20261224000000_retire_old_items.sql`.
4. **Desplegar funciones** (PowerShell, en la carpeta del proyecto):
   ```powershell
   npx supabase functions deploy api --no-verify-jwt
   npx supabase functions deploy stripe-webhook --no-verify-jwt
   ```
5. **Webhook en Stripe**: *Developers → Webhooks → Add endpoint*
   - URL: `https://tzzojggnxfbyewjfthci.supabase.co/functions/v1/stripe-webhook`
   - Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`,
     `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`.
   - Al crearlo, Stripe muestra el **secreto de firma** (`whsec_…`).
6. **Secretos en Supabase** (PowerShell):
   ```powershell
   npx supabase secrets set STRIPE_SECRET_KEY=sk_test_XXXX STRIPE_WEBHOOK_SECRET=whsec_XXXX SITE_URL=https://www.xn--toopoly-5za.online
   ```
   `SITE_URL` es la dirección pública del juego **sin barra final** (de aquí salen las páginas a las que Stripe devuelve al jugador; el navegador no puede cambiarla).
   `xn--toopoly-5za.online` es la forma interna («punycode») de `toñopoly.online`; el sitio publicado usa la forma con `www` (`https://www.xn--toopoly-5za.online`), que es la que debe ir en `SITE_URL` para que Stripe devuelva al jugador a la dirección canónica (sin pasar por una redirección). **Antes de guardarla, pégala en el navegador: tiene que abrir tu juego.** Si no abre (o usas otro dominio), pon la dirección exacta donde sí abre, por ejemplo la de Vercel (`https://tu-proyecto.vercel.app`): después de pagar, Stripe devuelve al jugador a esa dirección.
7. **Probar** (modo de prueba): entra con una cuenta con correo, *Tienda → Diamantes*, marca la confirmación y compra un paquete con la tarjeta `4242 4242 4242 4242`,
   cualquier fecha futura y cualquier CVC. Deben aparecer los 💎 y el pago como "Pagado". La tienda muestra el aviso "Modo de prueba" mientras uses `sk_test_`.
   Con la tarjeta `4000 0000 0000 0002` el pago se rechaza (no debe acreditar nada).
8. **Pasar a producción**: activa tu cuenta de Stripe (datos del negocio y cuenta bancaria), crea el webhook **también en modo producción**, y vuelve a correr el
   paso 6 con `sk_live_…` y el `whsec_…` del webhook de producción. Haz una compra real pequeña tú mismo y reembólsala desde Stripe para comprobar que los diamantes se quitan.

## Precios

Están en `supabase/functions/_shared/engine/payments.ts` (`DIAMOND_PACKS`) y son una **propuesta**: cambia ahí los importes (en centavos, por moneda: MXN y USD) y vuelve a
desplegar `api` y la tienda. El servidor siempre cobra lo que dice su propio catálogo. Stripe exige mínimos (USD 0.50, MXN 10.00).

## Lo que debes revisar tú (no soy abogado ni contador)

- **Impuestos** (IVA/ISR, facturación) y obligaciones fiscales de vender un artículo digital: consúltalo con un contador.
- **Términos, aviso de privacidad y política de reembolsos**: publícalos y enlázalos en el juego. Los diamantes son virtuales, no canjeables por dinero ni transferibles.
- **Menores de edad**: la casilla de confirmación no verifica la edad; si tu público incluye menores, decide una política con apoyo legal.
- **Soporte**: define a dónde escriben quienes tengan un problema con un cobro.

## Límites conocidos

- Si un jugador compra diamantes, gasta todo y luego hace un contracargo, el objeto comprado **no se retira** (solo se quitan los diamantes que aún tenga); el faltante queda en `payments.shortfall`.
- El historial de pagos muestra los últimos 20.
- Solo hay Stripe como proveedor; la tabla `payments` guarda el proveedor para poder agregar otros.
