# DESPLIEGUE — Bloque 1 (bots) · TOÑOPOLY 2.0

Nada se publica solo: tú decides cuándo. Este bloque **no toca pagos, saldos ni claves**. Orden obligatorio: **1) migración → 2) función `api` → 3) sitio**.

## 0. Antes de empezar
* Tu `.env` NO está en el zip y no se toca. Si Windows te pregunta si reemplazar archivos, di que sí a todos (son los modificados).
* Nunca pegues claves (`service_role`, Stripe, `CRON_SECRET`) en un chat ni en un archivo del repositorio.

## 1. Copiar los archivos (PowerShell)
Ajusta la ruta del zip si lo descargaste en otra carpeta. Copia el CONTENIDO de la carpeta `monopoly-creator` del zip sobre tu proyecto:

```powershell
cd $HOME\Downloads
Expand-Archive -Path .\TONOPOLY-2.0-BLOQUE1-PARCHE.zip -DestinationPath .\tonopoly-bloque1 -Force
Copy-Item -Path .\tonopoly-bloque1\monopoly-creator\* -Destination C:\Users\USER\Desktop\monopolyv1 -Recurse -Force
cd C:\Users\USER\Desktop\monopolyv1
npm install
npm test
npm run build
```

Limpieza opcional (un respaldo viejo que quedó en tu repositorio y que el zip no puede borrar; no afecta al funcionamiento):
```powershell
Remove-Item C:\Users\USER\Desktop\monopolyv1\supabase\functions\api\index.ts.bak -ErrorAction SilentlyContinue
```

`npm test` debe terminar sin errores (las pruebas de integración con PostgreSQL real no forman parte de este comando: se ejecutan aparte y solo en Linux). `npm run build` debe compilar sin errores.

## 2. Migración de la base (Supabase → SQL Editor)
1. Abre `MIGRACIONES.sql`, copia **todo** y pégalo en *SQL Editor → New query* → **Run**.
2. Debe terminar con «Success». Es seguro repetirlo. Si dice «Faltan las tablas base…» o «Falta rooms.…», ejecuta primero la migración que menciona.
3. No borra nada ni reinicia saldos.

Mientras la migración esté puesta y la función antigua siga desplegada, el sitio funciona igual que antes (probado: `tests/integration/migration_compat.int.test.ts`).

## 3. Función `api`
```powershell
npx supabase functions deploy api --no-verify-jwt
```
`stripe-webhook` **no cambia** en este bloque: no hace falta volver a desplegarla.
Si lo haces antes de la migración, las salas muestran «Falta actualizar la base de datos del servidor (migración 20261226)» en lugar de fallar en silencio; ejecuta la migración y listo.

## 4. Subir el sitio
```powershell
git add .
git commit -m "Bots: reparación total, avance de turnos en el servidor y pruebas reales (bloque 1)"
git push
```
Vercel despliega solo. Cuando termine: **Ctrl + F5** y, en Ajustes, comprueba que «Versión del sitio» cambió.

## 5. Comprobarlo con dos dispositivos (5 minutos)
1. En el celular y en la computadora entra a `https://www.xn--toopoly-5za.online`.
2. En la computadora crea una sala y, en el celular, entra con el código.
3. En la computadora toca **«Llenar con bots»**: deben aparecer todos los que quepan, sin repetir ficha ni color, en los dos dispositivos. Quita todos con **«Quitar todos»** y añádelos de uno en uno con **«Añadir bot»**: cada clic suma exactamente un bot (si haces doble clic muy rápido suma uno, porque el botón espera la respuesta del servidor antes de aceptar otro clic).
4. Cambia la dificultad de un bot con su selector y quita uno con la **X**: el cambio se ve en los dos dispositivos y el bot conserva su ficha.
5. Inicia la partida. Los bots deben jugar solos a su ritmo (cada jugada tarda unos segundos). Cierra la pestaña del celular: la partida no debe detenerse.
6. Si algo falla, avísame con la hora aproximada: el servidor deja el motivo en `server_log`:
   `select at, level, op, code, message from public.server_log order by at desc limit 50;`

## 6. Opcional: que la partida avance aunque se cierren todas las pestañas
Sigue `supabase/cron/bot_turns_cron.sql` (instrucciones dentro del archivo y en `docs/BOTS.md`, sección 5). Necesita un secreto `CRON_SECRET` que tú inventas y guardas en Supabase (Secrets y Vault); **no me lo pases a mí ni lo pegues en el repositorio**. Si no lo instalas, todo lo demás funciona igual.

## 7. Cómo volver atrás
Ver `ROLLBACK.md`.
