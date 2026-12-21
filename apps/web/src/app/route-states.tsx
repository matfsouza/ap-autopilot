import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ApiError } from "@/api/client";
import { Button } from "@/components/button";

export function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="font-serif text-5xl text-ink-3">404</p>
      <h1 className="mt-3 text-2xl font-semibold">Página não encontrada</h1>
      <p className="mt-2 text-ink-2">O endereço pode ter mudado ou a nota não existe mais.</p>
      <Link to="/" className="mt-6 inline-block font-medium text-pen underline">
        Voltar para a visão geral
      </Link>
    </div>
  );
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  const message =
    error instanceof ApiError
      ? `${error.title}${error.detail ? `: ${error.detail}` : ""}`
      : "Algo deu errado ao carregar esta tela.";
  return (
    <div role="alert" className="mx-auto max-w-md py-24 text-center">
      <h1 className="text-2xl font-semibold">Não deu para carregar</h1>
      <p className="mt-2 text-ink-2">{message}</p>
      <Button className="mt-6" onClick={reset}>
        Tentar de novo
      </Button>
    </div>
  );
}

export function RoutePending() {
  return (
    <div aria-busy className="space-y-3 pt-1" role="status">
      <span className="sr-only">Carregando</span>
      <div className="skeleton h-6 w-48 rounded" />
      <div className="skeleton h-4 w-full max-w-80 rounded" />
    </div>
  );
}
