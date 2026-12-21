import { useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowRight } from "@/components/icons/shell";
import { useState, type FormEvent } from "react";
import { ApiError } from "@/api/client";
import type { Me } from "@/api/types";
import { Button } from "@/components/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { PreferencesButton } from "@/features/preferences/preferences-button";
import { Wordmark } from "@/components/brand/wordmark";
import { IS_DEMO } from "@/lib/env";
import { money } from "@/lib/format";
import { DEMO_PASSWORD, DEMO_USERS } from "@/mocks/demo-users";
import { LoginShowcase } from "./login-showcase";
import { ROLE_LABEL, useLogin } from "./session";

const ROLE_HINT: Record<Me["role"], string> = {
  analyst: "Sobe notas e corrige campos. Não aprova.",
  manager: "Aprova dentro da alçada.",
  director: "Alçada alta, aprova o que o gestor não pode.",
};

export function LoginPage() {
  const navigate = useNavigate();
  const { redirect } = useSearch({ from: "/login" });
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const enter = (credentials: { email: string; password: string }) =>
    login.mutate(credentials, {
      onSuccess: () => void navigate({ to: redirect ?? "/" }),
    });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    enter({ email, password });
  };

  const error =
    login.error instanceof ApiError && login.error.status === 401
      ? "E-mail ou senha não conferem."
      : login.error
        ? "Não foi possível entrar agora. Tente de novo em instantes."
        : null;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(26rem,34rem)_minmax(0,1fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Wordmark />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <PreferencesButton placement="below" />
          </div>
        </div>

        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-3xl font-semibold">Entrar</h1>
          <p className="mt-1.5 text-ink-2">
            Contas a pagar com leitura automática de notas, checagens antifraude e aprovação por
            alçada.
          </p>

          {IS_DEMO ? (
            <section aria-labelledby="demo-title" className="mt-8">
              <h2 id="demo-title" className="text-sm font-medium text-ink">
                Escolha um perfil de demonstração
              </h2>
              <ul className="mt-3 space-y-2">
                {DEMO_USERS.map((user) => (
                  <li key={user.id}>
                    <button
                      type="button"
                      disabled={login.isPending}
                      onClick={() => enter({ email: user.email, password: DEMO_PASSWORD })}
                      className="press group flex w-full items-center gap-3 rounded-lg border border-rule bg-sheet p-3 text-left transition-[border-color,background-color,scale] duration-100 ease-out hover:border-rule-strong hover:bg-well disabled:opacity-60"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-tag-sky text-sm font-semibold text-tag-sky-fg">
                        {user.name[0]}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="font-medium text-ink">{user.name}</span>
                          <span className="text-xs text-ink-3">{ROLE_LABEL[user.role]}</span>
                        </span>
                        <span className="block text-xs text-ink-2">
                          {ROLE_HINT[user.role]}
                          {user.approvalLimitCentavos
                            ? ` Até ${money(user.approvalLimitCentavos)}.`
                            : null}
                        </span>
                      </span>
                      <ArrowRight
                        size={16}
                        aria-hidden
                        className="text-ink-3 transition-[translate,color] duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-ink"
                      />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-ink-3">
                Demo com dados fictícios: tudo roda no seu navegador, fica só nesta aba e nenhum
                dinheiro se move. O XML da NF-e e o DANFE em PDF com texto são lidos de verdade; ler
                foto pede uma IA paga, que roda à parte no sistema completo, e aqui é simulado.
              </p>
            </section>
          ) : (
            <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
              <label className="block">
                <span className="text-sm font-medium">E-mail</span>
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md bg-sheet px-3 text-ink shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-shadow duration-100 outline-none focus:shadow-[inset_0_0_0_1px_var(--focus),0_0_0_3px_var(--pen-wash)]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Senha</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md bg-sheet px-3 text-ink shadow-[inset_0_0_0_1px_var(--rule-strong)] transition-shadow duration-100 outline-none focus:shadow-[inset_0_0_0_1px_var(--focus),0_0_0_3px_var(--pen-wash)]"
                />
              </label>
              <Button type="submit" variant="primary" className="w-full" busy={login.isPending}>
                Entrar
              </Button>
            </form>
          )}

          {error ? (
            <p role="alert" className="mt-4 text-sm text-stamp">
              {error}
            </p>
          ) : null}
        </main>
      </div>

      <LoginShowcase />
    </div>
  );
}
