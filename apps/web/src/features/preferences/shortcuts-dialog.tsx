import { useEffect, useRef, type ReactNode } from "react";
import { X } from "@/components/icons";
import { Kbd } from "@/components/kbd";

const GROUPS: { title: string; items: { keys: ReactNode[]; label: string }[] }[] = [
  {
    title: "Em qualquer tela",
    items: [
      { keys: ["?"], label: "Mostrar ou esconder esta lista" },
      { keys: ["Esc"], label: "Fechar janela ou painel" },
      { keys: ["Tab"], label: "Ir para o próximo controle" },
    ],
  },
  {
    title: "Notas",
    items: [
      { keys: ["/"], label: "Buscar por fornecedor, CNPJ ou número" },
      { keys: ["↑", "↓"], label: "Mover entre as notas (ou J e K)" },
      { keys: ["Home", "End"], label: "Ir para a primeira ou a última" },
      { keys: ["PgUp", "PgDn"], label: "Pular 10 notas" },
      { keys: ["Enter"], label: "Abrir a nota selecionada" },
    ],
  },
];

/** Modal list of shortcuts. showModal() gives focus containment and Esc for free. */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    return () => {
      element.close();
      opener?.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="shortcuts-title"
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="shortcuts-dialog m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-rule bg-sheet p-0 text-sm text-ink shadow-float backdrop:bg-[hsl(var(--shadow-color)/0.35)]"
    >
      <div className="p-5">
        <div className="flex items-center justify-between">
          <h2 id="shortcuts-title" className="font-serif text-lg font-semibold">
            Atalhos de teclado
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="press -mr-1.5 grid size-7 place-items-center rounded-md text-ink-3 transition-[background-color,color,scale] duration-100 hover:bg-well hover:text-ink"
          >
            <X size={14} aria-hidden />
          </button>
        </div>
        {GROUPS.map((group) => (
          <section key={group.title} className="mt-4">
            <h3 className="text-xs font-medium text-ink-3">{group.title}</h3>
            <dl className="mt-1.5 divide-y divide-rule">
              {group.items.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 py-2">
                  <dt className="text-ink-2">{item.label}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {item.keys.map((key, index) => (
                      <Kbd key={index}>{key}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </dialog>
  );
}
