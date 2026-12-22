// Paquetes de diamantes 💎 que se venden con dinero real. Es la ÚNICA fuente de precios: el navegador solo manda el id del paquete y la moneda,
// el servidor calcula el importe aquí. Los precios son una PROPUESTA y se pueden cambiar en este archivo (no hace falta tocar la base de datos).
// Los diamantes son un artículo virtual: sirven solo dentro del juego, no se canjean por dinero ni se transfieren entre cuentas.

export const PAY_CURRENCIES = ['mxn', 'usd'] as const;
export type PayCurrency = (typeof PAY_CURRENCIES)[number];

export interface DiamondPack {
  id: string;
  name: string;
  /** Diamantes base del paquete. */
  diamonds: number;
  /** Diamantes extra de regalo (cuanto más grande el paquete, más bono). */
  bonus: number;
  /** Precio en la unidad menor de cada moneda (centavos). */
  price: Record<PayCurrency, number>;
  /** Etiqueta opcional que se muestra en la tarjeta. */
  tag?: 'popular' | 'best';
}

export const DIAMOND_PACKS: readonly DiamondPack[] = [
  { id: 'dp_100', name: 'Puñado', diamonds: 100, bonus: 0, price: { usd: 99, mxn: 1900 } },
  { id: 'dp_300', name: 'Bolsa', diamonds: 300, bonus: 30, price: { usd: 299, mxn: 5900 } },
  { id: 'dp_700', name: 'Cofre', diamonds: 700, bonus: 100, price: { usd: 699, mxn: 12900 }, tag: 'popular' },
  { id: 'dp_1500', name: 'Baúl', diamonds: 1500, bonus: 300, price: { usd: 1399, mxn: 25900 } },
  { id: 'dp_3500', name: 'Tesoro', diamonds: 3500, bonus: 900, price: { usd: 2999, mxn: 54900 }, tag: 'best' },
];

/** Mínimos de cobro de Stripe (en la unidad menor). Un paquete por debajo sería rechazado. */
export const STRIPE_MIN: Record<PayCurrency, number> = { usd: 50, mxn: 1000 };
/** Máximo de sesiones de pago abiertas (sin completar) por jugador en una hora, para que no se llene la base de pagos pendientes. */
export const PAYMENT_LIMITS = { pendingPerHour: 5, historyRows: 20 } as const;

export const diamondPackById = (id: unknown): DiamondPack | undefined => DIAMOND_PACKS.find((p) => p.id === id);
export const isPayCurrency = (c: unknown): c is PayCurrency => (PAY_CURRENCIES as readonly string[]).includes(c as string);
export const diamondPackTotal = (p: DiamondPack) => p.diamonds + p.bonus;
export const payPrice = (p: DiamondPack, c: PayCurrency) => p.price[c];

/** Texto del importe, p. ej. «$129.00 MXN». */
export function formatMoney(cents: number, currency: string, locale?: string): string {
  const cur = currency.toUpperCase();
  try { return `${new Intl.NumberFormat(locale ?? 'es-MX', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).format(cents / 100)} ${cur}`; }
  catch { return `${(cents / 100).toFixed(2)} ${cur}`; }
}

/** Moneda sugerida según el idioma del navegador (español de México o Latinoamérica → pesos; el resto → dólares). Siempre se puede cambiar en la pantalla. */
export const suggestCurrency = (locale: string | undefined): PayCurrency => (/^es(-(MX|419))?$/i.test(locale ?? '') ? 'mxn' : 'usd');

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'refunded' | 'disputed';
export interface PaymentRow { id: string; provider_ref: string; pack_id: string; diamonds: number; amount: number; currency: string; status: PaymentStatus; created_at: string; paid_at: string | null }
