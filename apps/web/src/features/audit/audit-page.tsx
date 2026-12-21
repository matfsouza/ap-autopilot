import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/button";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/skeleton";
import { cn } from "@/lib/cn";
import { IS_DEMO } from "@/lib/env";
import { dateTime } from "@/lib/format";
import { ChainSeal } from "./chain-seal";
import { auditEventsQuery, useTamper, useVerify, type Tampered } from "./use-audit";

export function AuditPage() {
  const events = useQuery(auditEventsQuery);
  const verify = useVerify();
  const { tamper, restore } = useTamper();
  const [tampered, setTampered] = useState<Tampered | null>(null);
  const brokenAt = verify.data?.valid === false ? verify.data.brokenAt : undefined;

  const runTamper = () =>
    tamper.mutate(undefined, {
      onSuccess: (entry) => {
        setTampered(entry);
        verify.reset();
      },
    });

  const runRestore = () => {
    if (!tampered) return;
    restore.mutate(tampered, {
      onSuccess: () => {
        setTampered(null);
        verify.reset();
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Auditoria"
        description="Tudo o que acontece com uma nota vira um evento encadeado por hash. Nada é apagado ou editado."
        actions={
          <Button variant="primary" busy={verify.isPending} onClick={() => verify.mutate()}>
            Verificar trilha
          </Button>
        }
      />
      <div className="space-y-4">
        <ChainSeal result={verify.data} checking={verify.isPending} />

        {IS_DEMO ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-rule-strong bg-sheet/60 px-4 py-3 text-sm">
            <span className="text-ink-2">
              {tampered
                ? brokenAt === undefined
                  ? `Evento #${tampered.seq} alterado direto na base. Verifique a trilha de novo.`
                  : "Desfaça a alteração e verifique outra vez: a corrente volta a fechar."
                : "Teste: altere um evento antigo como faria alguém com acesso ao banco."}
            </span>
            <span className="ml-auto flex gap-2">
              {tampered ? (
                <Button size="sm" variant="ghost" busy={restore.isPending} onClick={runRestore}>
                  Desfazer
                </Button>
              ) : (
                <Button size="sm" variant="danger" busy={tamper.isPending} onClick={runTamper}>
                  Adulterar um evento
                </Button>
              )}
            </span>
          </div>
        ) : null}

        <section className="overflow-hidden rounded-lg border border-rule bg-sheet">
          <h2 className="border-b border-rule px-4 py-3 font-semibold">Eventos recentes</h2>
          {events.isPending ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="h-10" />
              ))}
            </div>
          ) : (
            <ol className="divide-y divide-rule">
              {events.data?.map((event) => {
                const broken = brokenAt !== undefined && event.seq >= brokenAt;
                return (
                  <li
                    key={event.seq}
                    className={cn(
                      "grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 px-4 py-2.5 sm:grid-cols-[3.5rem_minmax(0,1fr)_9rem_8rem]",
                      broken && "bg-tag-red/40",
                    )}
                  >
                    <span
                      className={cn(
                        "tnum text-xs",
                        event.seq === brokenAt ? "font-semibold text-stamp" : "text-ink-3",
                      )}
                    >
                      #{event.seq}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{event.summary}</span>
                      <span className="block text-xs text-ink-3">
                        {event.actor} · {event.type}
                      </span>
                    </span>
                    <time
                      dateTime={event.at}
                      className="tnum col-start-2 text-xs text-ink-3 sm:col-start-auto sm:text-right"
                    >
                      {dateTime(event.at)}
                    </time>
                    <code
                      title={`hash ${event.hash}\nanterior ${event.prevHash}`}
                      className={cn(
                        "col-start-2 truncate font-mono text-xs sm:col-start-auto",
                        broken ? "text-stamp" : "text-ink-2",
                      )}
                    >
                      {event.hash.slice(0, 12)}
                    </code>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
