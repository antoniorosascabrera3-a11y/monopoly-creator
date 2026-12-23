# Idiomas

El juego se puede usar en **Español** (idioma base), **English**, **Português (Brasil)**, **Français**, **Deutsch** e **Italiano**. Se elige en *Ajustes → Idioma* y se guarda en ese navegador. La primera vez se usa el idioma del navegador si es uno de esos; si no, español. Cada jugador de una sala ve el juego en **su** idioma (los demás no se ven afectados).

## Cómo funciona

- **El texto en español es la clave.** En el código se escribe `t('Comprar')`; si hay traducción se muestra, y si falta se muestra el español (nunca queda en blanco ni se rompe la pantalla). Los textos con datos llevan `{nombre}`: `t('Patrimonio ${netWorth}', { netWorth })`.
- `T('texto')` solo *marca* un texto que vive en una tabla (por ejemplo los nombres del catálogo) y se traduce al dibujarlo con `t(...)`.
- Los diccionarios están en `src/i18n/en.ts`, `pt.ts`, `fr.ts`, `de.ts` e `it.ts` y se descargan solo cuando alguien elige ese idioma (cada uno pesa unos 45–50 KB comprimido).
- **Lo que escribe el servidor** (líneas del registro de la partida y mensajes de error) sigue guardándose **en español**: el navegador lo traduce al mostrarlo, con plantillas (`{0} compra {1} por {2}.`). Los nombres de jugadores, de salas y de configuraciones guardadas **nunca se traducen**; los bots (`Bot 1 (normal)`) sí traducen su nivel.
- Fechas, horas y números usan el formato del idioma (`fmtDate`, `fmtTime`, `fmtNum`). La página de pago de Stripe se abre en el idioma elegido cuando Stripe lo ofrece.
- **Cartas de Suerte y Cofre y nombres de casillas de los mapas:** cada texto completo de carta es una entrada propia del diccionario («Herencia: cobra $100»); los nombres de casillas con palabras en español («Puente de Brooklyn») tienen su traducción y los nombres propios (Times Square, Wall Street…) se dejan igual.

## Corregir una traducción

Edita la línea en `src/i18n/<idioma>.ts` (la clave —el español— no se toca; solo el valor). Respeta los `{marcadores}`: tienen que ser **los mismos** que en la clave. Luego `npm test`: avisa si falta un texto o si un marcador no coincide.

## Añadir un texto nuevo al juego

1. Escríbelo en español dentro de `t('...')` en el código.
2. `npm test` fallará con la lista «falta: «…» (archivo)» hasta que añadas una línea con ese texto en los cinco diccionarios. Si no lo añades, el juego muestra el español (no se rompe).
3. Si el texto lo escribe el **servidor** (`log(...)`, `need(...)`, `err(...)`…), la plantilla lleva `{0}`, `{1}`… en el orden en que aparecen los datos, y hay que **redesplegar la Edge Function `api`**.

## Añadir un idioma

1. Añádelo a `LANGS` y a `loaders` en `src/lib/i18n.ts` (con su código regional y el de Stripe).
2. Crea `src/i18n/<id>.ts` con las mismas claves que `en.ts`.
3. Añádelo a `DICTS` en `tests/i18n.test.ts`.

## Qué comprueban las pruebas (`tests/i18n.test.ts`)

- Los cinco diccionarios tienen las **mismas claves**, ninguna traducción vacía y los **mismos marcadores** que su clave.
- Todo `t('...')`/`T('...')` escrito en `src/` tiene traducción en los cinco idiomas.
- Todo el catálogo (piezas, estelas, sonidos, victorias, rangos, logros, misiones, modos, eventos, cartas especiales, mapas, paquetes de diamantes) y los nombres de casillas con palabras en español.
- Los mensajes que escribe el servidor en el código tienen plantilla.
- **Partidas simuladas** en los 16 tableros (clásico, ampliado y 14 mapas) con cartas especiales, eventos, tratos, subastas, tiempos agotados, abandonos y órdenes inválidas: cada línea del registro (más de 5.000 distintas) y cada error se traduce en los cinco idiomas, y lo que queda en español dentro de una línea traducida (fuera de nombres de jugadores y nombres propios de lugares) hace fallar la prueba.
- Funciones: `t`, `tServer`, `displayName`, `errText`, `detectLang`, formato de números, nombres peligrosos como `constructor` o `toString`.

## Límites (sin maquillar)

- **Las traducciones las redacté yo (una IA); ninguna persona nativa las revisó.** Pueden tener giros poco naturales o términos de juego distintos a los de la edición oficial de cada país; conviene revisarlas con hablantes nativos antes de promocionar el juego en esos países.
- El portugués es de Brasil (tratamiento «você»); el francés usa «vous»; el alemán, el italiano y el inglés usan el trato directo («du», «tu», «you»).
- El contenido que escribe la gente (nombres, chat, nombres de salas) y la música de YouTube no se traducen. Los términos y la política de reembolsos de las compras de diamantes los tiene que redactar el dueño con un profesional y en cada idioma que quiera ofrecer.
- Las pruebas verifican que **todo tenga traducción y que los marcadores coincidan**, no que la traducción sea buena. Se revisaron capturas del menú, ajustes, sala de espera, partida, tienda y creación de sala en alemán y francés (los idiomas con textos más largos) en pantalla de móvil sin encontrar textos cortados; no se probó en un teléfono real ni con todas las pantallas del juego en todos los idiomas.
