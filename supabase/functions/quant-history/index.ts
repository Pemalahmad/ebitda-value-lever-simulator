import { quantHistoryHandler } from './handler.mjs';

Deno.serve(quantHistoryHandler({ env: (name: string) => Deno.env.get(name) }));
