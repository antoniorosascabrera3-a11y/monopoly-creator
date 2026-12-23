// Ejecuta UNA Edge Function real en Deno, sin modificar sus archivos.
// Las funciones llaman a `Deno.serve(handler)` sin puerto (en Supabase lo decide la plataforma); aquí se les asigna el puerto del
// gateway local y se escucha solo en 127.0.0.1. Uso: deno run -A --no-check fn_runner.ts <ruta-a-index.ts> <puerto>
const [entry, portArg] = Deno.args;
const port = Number(portArg);
if (!entry || !Number.isInteger(port)) { console.error('uso: fn_runner.ts <index.ts> <puerto>'); Deno.exit(2); }

type Handler = (req: Request) => Response | Promise<Response>;
const original = Deno.serve.bind(Deno) as (...a: unknown[]) => unknown;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (...args: unknown[]) => {
  const first = args[0] as Handler | { handler?: Handler };
  const handler = typeof first === 'function' ? first : (first?.handler ?? (args[1] as Handler));
  return original({ port, hostname: '127.0.0.1', onListen: () => console.log(`[fn] ${entry} escuchando en 127.0.0.1:${port}`) }, handler);
};

// Registro de errores no capturados (igual que el panel de logs de Supabase: lo ve quien revise el archivo de log).
addEventListener('unhandledrejection', (e) => { console.error('[fn] unhandledrejection:', (e as PromiseRejectionEvent).reason); });
addEventListener('error', (e) => { console.error('[fn] error:', (e as ErrorEvent).message); });

await import(new URL(entry, 'file:///').href);
