import "server-only";
import { crearBd, type Bd } from "@imsspira/db";

// Una sola instancia por proceso (en desarrollo, sobrevive a las recargas en caliente).
const global_ = globalThis as unknown as { __bd?: Bd };

export function bd(): Bd {
  return (global_.__bd ??= crearBd());
}
