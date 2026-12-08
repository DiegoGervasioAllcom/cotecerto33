import { MARCA_MANUAL, MODELO_MANUAL } from "@/lib/fipe-brasilapi";

type Marca = { codigo: string; nome: string };
type Modelo = { codigo: number; nome: string };

/** Mantém as entradas manuais e a já selecionada (nome restaurado do rascunho) ao recarregar a lista. */
export const manterMarcaManual = (prev: Marca[], atual = "") =>
  prev.filter((m) => m.codigo === MARCA_MANUAL || (!!atual && m.codigo === atual));
export const manterModeloManual = (prev: Modelo[], atual = "") =>
  prev.filter((m) => m.codigo === MODELO_MANUAL || (!!atual && String(m.codigo) === atual));

/** Junta a lista carregada com as entradas preservadas que ela não traz. */
export function mesclarCatalogo<T extends { codigo: string | number }>(
  lista: T[],
  preservadas: T[],
): T[] {
  const tem = new Set(lista.map((x) => String(x.codigo)));
  return [...lista, ...preservadas.filter((x) => !tem.has(String(x.codigo)))];
}

/** Troca a entrada manual de marca (nome vazio remove). */
export function comMarcaManual(prev: Marca[], nome: string): Marca[] {
  const base = prev.filter((m) => m.codigo !== MARCA_MANUAL);
  const n = nome.trim().slice(0, 150);
  return n ? [...base, { codigo: MARCA_MANUAL, nome: n }] : base;
}

export function comModeloManual(prev: Modelo[], nome: string): Modelo[] {
  const base = prev.filter((m) => m.codigo !== MODELO_MANUAL);
  const n = nome.trim().slice(0, 150);
  return n ? [...base, { codigo: MODELO_MANUAL, nome: n }] : base;
}

/**
 * Placa trouxe marca/modelo que a lista não resolve: o veículo é preenchido
 * em modo manual com os nomes do decodificador.
 */
export function veiculoManualDaPlaca(
  marca: string,
  modelo: string,
): { marca: string; modelo: string; marcaNome: string; modeloNome: string } {
  return {
    marca: MARCA_MANUAL,
    modelo: modelo.trim() ? String(MODELO_MANUAL) : "",
    marcaNome: marca.trim(),
    modeloNome: modelo.trim(),
  };
}
