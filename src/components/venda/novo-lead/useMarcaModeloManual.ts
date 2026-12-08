import { useState } from "react";
import { MARCA_MANUAL, MODELO_MANUAL } from "@/lib/fipe-brasilapi";
import type { Form } from "./types";
import { comMarcaManual, comModeloManual } from "./veiculoManual";

type Marca = { codigo: string; nome: string };
type Modelo = { codigo: number; nome: string };
type Setter<T> = React.Dispatch<React.SetStateAction<T[]>>;

type Args = {
  f: Pick<Form, "marca" | "modelo">;
  up: <K extends keyof Form>(k: K, v: Form[K]) => void;
  marcas: Marca[];
  modelos: Modelo[];
  catalogoErro: boolean;
  setMarcas: Setter<Marca>;
  setModelos: Setter<Modelo>;
};

/** Regras de quando marca/modelo viram texto livre (catálogo FIPE fora do ar ou escolha do vendedor). */
export function useMarcaModeloManual(a: Args) {
  const [forcado, setForcado] = useState(false);
  const { f, marcas, modelos } = a;
  const marcaTexto = forcado || f.marca === MARCA_MANUAL || (a.catalogoErro && !marcas.length);
  const modeloTexto =
    marcaTexto ||
    f.modelo === String(MODELO_MANUAL) ||
    (a.catalogoErro && !!f.marca && !modelos.length);
  const nomeMarca = marcas.find((m) => m.codigo === MARCA_MANUAL)?.nome ?? "";
  const nomeModelo = modelos.find((m) => m.codigo === MODELO_MANUAL)?.nome ?? "";

  return {
    marcaTexto,
    modeloTexto,
    nomeMarca,
    nomeModelo,
    ativarManual: () => setForcado(true),
    digitarMarca(v: string) {
      a.setMarcas((p) => comMarcaManual(p, v));
      a.up("marca", v.trim() ? MARCA_MANUAL : "");
    },
    digitarModelo(v: string) {
      a.setModelos((p) => comModeloManual(p, v));
      a.up("modelo", v.trim() ? String(MODELO_MANUAL) : "");
    },
  };
}
