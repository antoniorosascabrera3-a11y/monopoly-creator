import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { t } from '../lib/i18n';

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Face({ n }: { n: number }) {
  return (
    <div className="grid h-full w-full grid-cols-3 grid-rows-3 gap-[6%] p-[14%]">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="rounded-full" style={{ background: PIPS[n]?.includes(i) ? (n === 1 ? '#c8102e' : '#10202e') : 'transparent' }} />
      ))}
    </div>
  );
}

export function Dice({ dice, rollKey, size = '9cqw' }: { dice: [number, number] | null; rollKey: string; size?: string }) {
  const [shown, setShown] = useState<[number, number]>(dice ?? [1, 1]);
  const single = !!dice && dice[1] === 0; // Antidado: un solo dado
  const [rolling, setRolling] = useState(false);
  useEffect(() => {
    if (!dice) return;
    setRolling(true);
    const iv = setInterval(() => setShown([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 70);
    const to = setTimeout(() => { clearInterval(iv); setShown(dice); setRolling(false); }, 650);
    return () => { clearInterval(iv); clearTimeout(to); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey]);
  return (
    <div className="flex gap-[2cqw]" aria-label={dice ? t('Dados: {v} y {v2}', { v: dice[0], v2: dice[1] }) : t('Dados')}>
      {(single ? [shown[0]] : shown).map((n, i) => (
        <motion.div key={i} className="rounded-[18%] bg-white shadow-lg ring-2 ring-[#10202e]" style={{ width: size, height: size }}
          animate={rolling ? { rotate: [0, 120, 240, 360], y: [0, -16, 0, -8, 0] } : { rotate: 0, y: 0 }} transition={{ duration: 0.65 }}>
          <Face n={n} />
        </motion.div>
      ))}
    </div>
  );
}
