import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { extrairOrigemMovida } from "@/lib/mensagem-whatsapp-cotacao";

/** Loja, vendedor da Movida e e-mail do lead que originou a cotação. */
export function useOrigemMovida(cotacaoId: string | null) {
  return useQuery({
    queryKey: ["cotacao-origem-movida", cotacaoId],
    enabled: !!cotacaoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cotacoes")
        .select("lead:leads(dados)")
        .eq("id", cotacaoId as string)
        .maybeSingle();
      if (error) throw error;
      return extrairOrigemMovida(data?.lead?.dados);
    },
  });
}
