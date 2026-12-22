# Publicar la web (gratis)

Primero completa `docs/SETUP_SUPABASE.md`. Luego, en cualquiera de estos servicios:

## Cloudflare Pages
1. Sube el proyecto a un repositorio de GitHub (el `.env` NO se sube; está en `.gitignore`).
2. Cloudflare → Workers & Pages → Create → Pages → conecta el repositorio.
3. Build command: `npm run build` · Output directory: `dist` · Variable `NODE_VERSION` = `22`.
4. En *Environment variables* añade `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. Deploy. La URL resultante es la que compartes con tus amigos.

## Vercel
1. Importa el repositorio → framework **Vite** (detecta `npm run build` y `dist`).
2. Añade las mismas dos variables de entorno → Deploy.

## Probar con varios dispositivos
1. Abre la URL en el PC → **Crear sala** → copia el código (o el enlace).
2. En el celular (otra red, por ejemplo datos móviles) abre la URL → **Unirse a una sala** → pega el código.
3. Cada uno elige ficha → el anfitrión pulsa **Iniciar partida**.
4. Prueba: lanzar dados, comprar, que el otro vea el movimiento al instante, subasta, cortar el internet de un jugador y volver a entrar con el mismo código.

## Pagos con dinero real (opcional)
Las migraciones nuevas son `20261223000000_payments.sql` y `20261224000000_retire_old_items.sql`, y hay una función nueva: `npx supabase functions deploy stripe-webhook --no-verify-jwt` (además de volver a desplegar `api`). La configuración de Stripe, los secretos y las pruebas están en `docs/PAGOS.md`.
