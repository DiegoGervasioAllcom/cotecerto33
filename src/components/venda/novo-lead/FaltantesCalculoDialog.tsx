import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  open: boolean;
  onClose: () => void;
  faltantes: string[];
};

/** Aviso exibido ao clicar em Calcular com campos obrigatórios pendentes. */
export function FaltantesCalculoDialog({ open, onClose, faltantes }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="faltantes-calculo-dialog">
        <DialogHeader>
          <DialogTitle>Faltam campos para calcular</DialogTitle>
          <DialogDescription>
            Preencha os campos abaixo e clique em Calcular de novo.
          </DialogDescription>
        </DialogHeader>
        <ul style={{ paddingLeft: 18, listStyle: "disc" }}>
          {faltantes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <DialogFooter>
          <button className="btn btn-yellow" autoFocus onClick={onClose}>
            Entendi
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
