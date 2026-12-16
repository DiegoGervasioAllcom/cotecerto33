/** Desconto "%" por seguradora: o grupo Porto (porto, azul, itaú) aceita
 * vários produtos na cotação; as demais seguradoras continuam bloqueadas. */
import { describe, expect, it } from "vitest";
import { descontoAceitaVariosProdutos } from "@/components/venda/cotacoes/useDescontoAdicional";

describe("descontoAceitaVariosProdutos", () => {
  it.each(["porto", "Porto Seguro", "azul", "Azul Seguros", "itau", "Itaú"])(
    "libera %s",
    (nome) => {
      expect(descontoAceitaVariosProdutos(nome)).toBe(true);
    },
  );
  it.each(["hdi seguros", "Bradesco", "allianz", "suhai", ""])("mantém bloqueio em %s", (nome) => {
    expect(descontoAceitaVariosProdutos(nome)).toBe(false);
  });
});
