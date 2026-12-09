import { ANOS_POR_TIPO_CALCULO, vigenciaAPartirDeHoje } from "./steps/StepSeguro";

type SeguroSalvo = {
  tipo_calculo?: string | null;
  vig_ini?: string | null;
  vig_fim?: string | null;
};

/** Tipo de cálculo: o salvo vence; sem nada salvo, nasce "Anual". */
export function tipoCalculoPadrao(sg: SeguroSalvo, atual?: string): string {
  return sg.tipo_calculo || atual || "Anual";
}

/**
 * Vigência ao abrir uma cotação: a salva vence (não sobrescreve o que o vendedor
 * gravou); sem vigência, calcula a partir de hoje (fuso local) pelo tipo de cálculo.
 */
export function vigenciaPadrao(
  sg: SeguroSalvo,
  atual?: string,
): { vigIni: string; vigFim: string } {
  if (sg.vig_ini && sg.vig_fim) return { vigIni: sg.vig_ini, vigFim: sg.vig_fim };
  const anos = ANOS_POR_TIPO_CALCULO[tipoCalculoPadrao(sg, atual)];
  if (anos) {
    const v = vigenciaAPartirDeHoje(anos);
    return { vigIni: v.ini, vigFim: v.fim };
  }
  return { vigIni: sg.vig_ini ?? "", vigFim: sg.vig_fim ?? "" };
}
