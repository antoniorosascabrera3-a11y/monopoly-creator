# Liga de niveles de bots (IA contra IA)

> Generado con `node scripts/sim/arena.ts --games 1200 --seed 1 --players 4 --board classic --max-turns 60` el 22 de diciembre de 2026 a las 7:59 p.m.. Motor: `23974b1 + cambios sin confirmar`, huella `5dc23566e6e8` (los resultados valen para ESA versión). 1200 partidas de IA directa (misma decisión que usan los bots reales, sin temporizadores), jugadores: 4, mapa: classic, límite de 60 turnos por jugador. Tiempo: 236 s.

Niveles, del más débil al más fuerte (motor (en tiempo de ejecución)): **easy < normal < hard**. 1200 de 1200 partidas tuvieron ganador.

## 1. Fuerza de cada nivel

| Nivel | Asientos | Victorias | Esperadas si todos fueran iguales | Patrimonio relativo (IC 95 %) | Eliminados al final |
|---|---|---|---|---|---|
| easy | 1639 | 363 | 409.8 | 0.86 (0.83 – 0.88) | 15.5 % |
| normal | 1573 | 370 | 393.3 | 1.01 (0.97 – 1.04) | 12.5 % |
| hard | 1588 | 467 | 397.0 | 1.14 (1.10 – 1.18) | 9.4 % |

“Patrimonio relativo” = patrimonio final del asiento ÷ patrimonio medio de su partida (1,00 = igual que la media; un jugador eliminado cuenta 0). El intervalo sale de remuestrear partidas completas.

## 2. ¿La escalera de niveles está ordenada?

| Más débil → más fuerte | Diferencia de patrimonio relativo | IC 95 % | P(no es mejor) | Veredicto |
|---|---|---|---|---|
| easy → normal | +0.152 | +0.104 a +0.201 | 0.000 | **mejor** (significativo) |
| normal → hard | +0.129 | +0.061 a +0.200 | 0.000 | **mejor** (significativo) |
| easy → hard (extremos) | +0.281 | +0.224 a +0.338 | 0.000 | **mejor** (significativo) |

**Escalera ordenada:** cada nivel supera al anterior con significación unilateral del 5 %.

## 3. Calidad de la corrida

- Partidas con violaciones de invariantes de gravedad “error”: **0**.
- Remuestreos: 2000. Semilla fija: el mismo comando da exactamente el mismo informe.

## 4. Límites

- Mide la fuerza **relativa** entre niveles en el motor, no la diversión ni la dificultad que percibe una persona.
- Los bots no negocian tratos (no hay lógica de respuesta), así que las partidas se deciden por compras, subastas y construcción.
- Con pocas partidas los intervalos son anchos: un nivel nuevo debe medirse con cientos de partidas antes de afirmar que es más fuerte.
