import { useCallback, useEffect, useRef, useState } from "react";
import {
  buscarMarcas,
  buscarModelos,
  MARCA_MANUAL,
  tipoFipe,
  type MarcaFipe,
  type ModeloFipe,
} from "@/lib/fipe-brasilapi";
import { manterMarcaManual, manterModeloManual, mesclarCatalogo } from "../veiculoManual";

export type AnoFipe = { codigo: string; nome: string };

/** Anos/valor ainda vêm da parallelum (melhor esforço; a BrasilAPI não os tem). */
const FIPE_URL = "https://parallelum.com.br/fipe/api/v1";

/** Tabela FIPE do item segurado: moto tem tabela própria (`/motos`); o resto segue `/carros`. */
export function fipeBase(ramo?: string): string {
  return `${FIPE_URL}/${ramo === "Moto" ? "motos" : "carros"}`;
}

/**
 * Escolhe o código de ano/combustível da FIPE ("2015-5") para o ano e o
 * combustível do formulário.
 *
 * Por que consultar a lista em vez de montar o código: o sufixo NÃO é
 * 1=Gasolina/2=Álcool/3=Diesel como parecia — Flex é 5, e montar
 * `${ano}-1` para um carro flex devolvia "veículo não encontrado", ou
 * seja, o Valor FIPE ficava vazio para boa parte da frota. Aqui o
 * sufixo vem da própria API e o combustível só desempata.
 */
export function escolherAnoFipe(
  anos: AnoFipe[],
  anoModelo: string,
  combustivel: string,
): AnoFipe | null {
  const doAno = (anos ?? []).filter((a) => String(a?.codigo ?? "").startsWith(`${anoModelo}-`));
  if (doAno.length === 0) return null;
  const alvo = combustivel.trim().toLowerCase();
  if (!alvo) return doAno[0];
  // O nome vem como "2015 Flex" / "2015 Gasolina" / "2015 Diesel".
  const exato = doAno.find((a) =>
    String(a.nome ?? "")
      .toLowerCase()
      .includes(alvo),
  );
  return exato ?? doAno[0];
}

/** fetch JSON com timeout curto; qualquer falha vira `null` (silenciosa). */
async function jsonComTimeout(url: string, ms = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Marcas e modelos via BrasilAPI (com retentativas); anos e valor de tabela
 * via parallelum em melhor esforço. Se o catálogo não carregar, `catalogoErro`
 * liga o modo manual na tela (marca/modelo digitados) e `tentarDeNovo` refaz.
 */
export function useFipe(
  marca: string,
  modelo: string,
  anoModelo: string,
  combustivel: string,
  ramo?: string,
) {
  const FIPE_BASE = fipeBase(ramo);
  const tipo = tipoFipe(ramo);
  const [marcas, setMarcasRaw] = useState<MarcaFipe[]>([]);
  const [modelos, setModelosRaw] = useState<ModeloFipe[]>([]);
  const [fipeValor, setFipeValor] = useState<string>("");
  const [marcasErro, setMarcasErro] = useState(false);
  const [modelosErro, setModelosErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const marcaRef = useRef(marca);
  const modeloRef = useRef(modelo);
  marcaRef.current = marca;
  modeloRef.current = modelo;
  // Último Valor FIPE preenchido automaticamente (distingue do digitado à mão).
  const valorAuto = useRef("");
  const setMarcas = setMarcasRaw;
  const setModelos = setModelosRaw;

  // Marcas (recarrega ao trocar carro <-> moto: as tabelas são distintas)
  useEffect(() => {
    let cancelado = false;
    setMarcasRaw((p) => manterMarcaManual(p, marcaRef.current));
    setMarcasErro(false);
    buscarMarcas(tipo)
      .then((l) => {
        if (!cancelado)
          setMarcasRaw((prev) => mesclarCatalogo(l, manterMarcaManual(prev, marcaRef.current)));
      })
      .catch(() => {
        if (!cancelado) setMarcasErro(true);
      });
    return () => {
      cancelado = true;
    };
  }, [tipo, tentativa]);
  // Modelos quando a marca muda
  useEffect(() => {
    setModelosErro(false);
    if (!marca) {
      setModelosRaw([]);
      return;
    }
    if (marca === MARCA_MANUAL) return;
    let cancelado = false;
    buscarModelos(tipo, marca)
      .then((l) => {
        if (!cancelado)
          setModelosRaw((prev) => mesclarCatalogo(l, manterModeloManual(prev, modeloRef.current)));
      })
      .catch(() => {
        if (!cancelado) {
          setModelosRaw((p) => manterModeloManual(p, modeloRef.current));
          setModelosErro(true);
        }
      });
    return () => {
      cancelado = true;
    };
  }, [marca, tipo, tentativa]);
  // Valor de tabela quando modelo+ano (melhor esforço: falha NÃO limpa o que o
  // vendedor digitou; o campo Valor FIPE é editável).
  useEffect(() => {
    if (!marca || !modelo || !anoModelo) {
      setFipeValor("");
      return;
    }
    if (marca === MARCA_MANUAL || modelo === "0") {
      // Veículo manual: some o valor auto-preenchido do anterior; o digitado fica.
      setFipeValor((v) => (v === valorAuto.current ? "" : v));
      return;
    }
    let cancelado = false;
    (async () => {
      const jAnos = await jsonComTimeout(`${FIPE_BASE}/marcas/${marca}/modelos/${modelo}/anos`);
      const anos: AnoFipe[] = Array.isArray(jAnos) ? (jAnos as AnoFipe[]) : [];
      const ano = escolherAnoFipe(anos, anoModelo, combustivel);
      if (!ano) return;
      const j = await jsonComTimeout(
        `${FIPE_BASE}/marcas/${marca}/modelos/${modelo}/anos/${ano.codigo}`,
      );
      const valor =
        j && typeof j === "object" && "Valor" in j ? String((j as { Valor: unknown }).Valor) : "";
      if (!cancelado && valor) {
        valorAuto.current = valor;
        setFipeValor(valor);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [marca, modelo, anoModelo, combustivel, FIPE_BASE]);

  const tentarDeNovo = useCallback(() => setTentativa((n) => n + 1), []);

  return {
    marcas,
    setMarcas,
    modelos,
    setModelos,
    fipeValor,
    setFipeValor,
    /** Catálogo não carregou: a tela libera digitar marca/modelo. */
    catalogoErro: marcasErro || modelosErro,
    tentarDeNovo,
  };
}
