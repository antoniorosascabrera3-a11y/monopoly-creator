// Reloj del servidor: las cuentas atrás se calculan con la hora del servidor, no con la del dispositivo.
let skew = 0;
export const setServerNow = (server: number, t0: number, t1: number) => { if (Number.isFinite(server)) skew = server - (t0 + t1) / 2; };
export const serverNow = () => Date.now() + skew;
