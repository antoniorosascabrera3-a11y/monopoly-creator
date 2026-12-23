// F-01 (motor): un postor ausente que no tiene el turno deja la partida en fase «subasta» sin subasta.
// Función reutilizable por la repro de consola y por tests/bots_sim.test.ts.
import { applyAction, applyTimeout, actorOf, classicConfig, createGame, IDLE_LIMIT, type GameState } from '../../../supabase/functions/_shared/engine/index.ts';

export interface F01Result { stuck: boolean; phase: string; hasAuction: boolean; eliminated: boolean; detail: string; state: GameState }

export function reproF01(): F01Result {
  const cfg = classicConfig(); cfg.rules.botReplace = false; cfg.rules.auctions = true; // casual sin reemplazo por bot (o competitivo): el ausente abandona
  const rng = () => 0.37; let now = 1_000_000;
  const init = ['A', 'B', 'C'].map((id, i) => ({ id, name: id, token: `t${i}`, color: `#00${i}` }));
  let s: GameState = createGame(init, cfg, rng, now);
  const idxA = s.players.findIndex((p) => p.id === 'A'); s.turn = idxA; s.players.find((p) => p.id === 'B')!.idle = IDLE_LIMIT - 1; // a B solo le falta 1 vencimiento
  s.players[idxA].pos = 1; s.phase = 'buy';
  s = applyAction(s, { type: 'decline' }, 'A', cfg, rng, now); // A rechaza comprar: empieza la subasta
  while (s.phase === 'auction' && actorOf(s) !== 'B') s = applyAction(s, actorOf(s) === 'A' ? { type: 'bid', amount: 10 } : { type: 'pass' }, actorOf(s)!, cfg, rng, now);
  if (actorOf(s) === 'B') { now = s.timer!.deadline; s = applyTimeout(s, cfg, rng, now).state; } // B, ausente, deja vencer su turno de pujar
  const b = s.players.find((p) => p.id === 'B')!;
  const stuck = s.phase === 'auction' && !s.auction;
  return { stuck, phase: s.phase, hasAuction: !!s.auction, eliminated: b.bankrupt, detail: stuck ? 'fase «auction» sin subasta: ninguna acción es legal' : 'estado coherente', state: s };
}
