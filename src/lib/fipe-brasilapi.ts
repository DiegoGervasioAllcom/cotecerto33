// Catálogo FIPE (marcas e modelos) via BrasilAPI. A API oscila (500
// intermitente), então: timeout por tentativa, até 3 tentativas com espera
// crescente e validação do formato — corpo de erro/HTML nunca vira lista.

export type MarcaFipe = { codigo: string; nome: string };
export type ModeloFipe = { codigo: number; nome: string };
export type TipoFipe = "carros" | "motos";

export const BRASILAPI_FIPE = "https://brasilapi.com.br/api/fipe";
export const FIPE_TIMEOUT_MS = 10_000;
export const FIPE_TENTATIVAS = 3;

/** Código sintético do modo manual (marca/modelo digitados). */
export const MARCA_MANUAL = "manual";
export const MODELO_MANUAL = 0;

export const tipoFipe = (ramo?: string): TipoFipe => (ramo === "Moto" ? "motos" : "carros");

export type OpcoesFipe = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  tentativas?: number;
  /** Espera base entre tentativas (cresce linearmente). */
  esperaMs?: number;
};

export class FipeIndisponivelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FipeIndisponivelError";
  }
}

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function buscarJson(url: string, o: OpcoesFipe): Promise<unknown> {
  const f = o.fetchImpl ?? fetch;
  const tentativas = o.tentativas ?? FIPE_TENTATIVAS;
  let ultimo = "sem resposta";
  for (let i = 0; i < tentativas; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), o.timeoutMs ?? FIPE_TIMEOUT_MS);
    try {
      const r = await f(url, { signal: ctrl.signal });
      if (r.ok) return await r.json();
      ultimo = `HTTP ${r.status}`;
    } catch (e) {
      ultimo = e instanceof Error ? e.message : "falha de rede";
    } finally {
      clearTimeout(t);
    }
    if (i < tentativas - 1) await dormir((o.esperaMs ?? 600) * (i + 1));
  }
  throw new FipeIndisponivelError(`FIPE indisponível (${ultimo})`);
}

function lista<T>(j: unknown, mapear: (item: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(j)) throw new FipeIndisponivelError("FIPE devolveu formato inesperado");
  const itens: T[] = [];
  for (const x of j) {
    if (x && typeof x === "object") {
      const m = mapear(x as Record<string, unknown>);
      if (m) itens.push(m);
    }
  }
  // Lista vazia (ou sem item válido) é tratada como indisponibilidade.
  if (itens.length === 0) throw new FipeIndisponivelError("FIPE devolveu formato inesperado");
  return itens;
}

export function mapearMarcas(j: unknown): MarcaFipe[] {
  return lista(j, (x) =>
    typeof x.nome === "string" && typeof x.valor === "string" && x.valor && x.nome
      ? { codigo: x.valor, nome: x.nome }
      : null,
  );
}

export function mapearModelos(j: unknown): ModeloFipe[] {
  return lista(j, (x) => {
    if (typeof x.modelo !== "string" || typeof x.valor !== "string" || !x.modelo) return null;
    const n = Number(x.valor);
    return Number.isFinite(n) && x.valor.trim() !== "" ? { codigo: n, nome: x.modelo } : null;
  });
}

/** Lança `FipeIndisponivelError` se esgotar as tentativas. */
export async function buscarMarcas(tipo: TipoFipe, o: OpcoesFipe = {}): Promise<MarcaFipe[]> {
  return mapearMarcas(await buscarJson(`${BRASILAPI_FIPE}/marcas/v1/${tipo}`, o));
}

export async function buscarModelos(
  tipo: TipoFipe,
  codigoMarca: string,
  o: OpcoesFipe = {},
): Promise<ModeloFipe[]> {
  const url = `${BRASILAPI_FIPE}/veiculos/v1/${tipo}/${encodeURIComponent(codigoMarca)}`;
  return mapearModelos(await buscarJson(url, o));
}
