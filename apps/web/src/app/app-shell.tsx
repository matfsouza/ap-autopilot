import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { useLiveEvents } from "@/api/live";
import { metricsQuery } from "@/api/queries";
import { LiveIndicator } from "@/components/live-indicator";
import { ThemeToggle } from "@/components/theme-toggle";
import { Wordmark } from "@/components/wordmark";
import { ROLE_LABEL, useLogout, useMe } from "@/features/auth/session";
import { money } from "@/lib/format";
import { NAV } from "./nav";

function useBadges(): Partial<Record<string, number>> {
  const { data } = useQuery(metricsQuery);
  return {
    "/notas": data?.byStatus.needs_review,
    "/aprovacoes": data?.byStatus.pending_approval,
  };
}

function Badge({ count }: { count: number | undefined }) {
  if (!count) return null;
  return (
    <span className="tnum ml-auto rounded-full bg-sheet px-1.5 text-2xs font-semibold text-ink-2 ring-1 ring-rule group-data-[status=active]:bg-pen-fill group-data-[status=active]:text-pen-ink group-data-[status=active]:ring-0">
      {count}
    </span>
  );
}

function UserCard() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const initials = me.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");

  return (
    <div className="flex items-center gap-2.5 rounded-lg p-2">
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-tag-sky text-xs font-semibold text-tag-sky-fg"
      >
        {initials}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate font-medium text-ink">{me.name}</p>
        <p className="truncate text-xs text-ink-3">
          {ROLE_LABEL[me.role]}
          {me.role === "analyst" ? null : ` · até ${money(me.approvalLimitCentavos)}`}
        </p>
      </div>
      <button
        type="button"
        aria-label="Sair"
        onClick={() =>
          logout.mutate(undefined, { onSettled: () => void navigate({ to: "/login" }) })
        }
        className="press grid size-8 place-items-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-well hover:text-ink"
      >
        <LogOut size={16} aria-hidden />
      </button>
    </div>
  );
}

export function AppShell() {
  useLiveEvents();
  const badges = useBadges();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-pen-fill px-3 py-2 text-pen-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-rule bg-rail md:flex">
        <div className="flex h-14 items-center justify-between px-4">
          <Link to="/" aria-label="AP Autopilot, visão geral">
            <Wordmark />
          </Link>
          <ThemeToggle />
        </div>
        <nav aria-label="Principal" className="flex-1 px-2 pt-2">
          <ul className="space-y-0.5">
            {NAV.map(({ to, label, icon: Icon, exact }) => (
              <li key={to}>
                <Link
                  to={to}
                  activeOptions={{ exact }}
                  className="group flex h-9 items-center gap-2.5 rounded-md px-2.5 font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink data-[status=active]:bg-sheet data-[status=active]:text-ink data-[status=active]:shadow-sheet"
                >
                  <Icon
                    size={16}
                    aria-hidden
                    className="text-ink-3 group-data-[status=active]:text-pen"
                  />
                  {label}
                  <Badge count={badges[to]} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="px-4 pb-3">
          <LiveIndicator />
        </div>
        <div className="border-t border-rule p-2">
          <UserCard />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-rule bg-paper/90 px-4 backdrop-blur-md md:hidden">
        <Link to="/" aria-label="AP Autopilot, visão geral">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-3">
          <LiveIndicator compact />
          <ThemeToggle />
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="page min-w-0 px-4 pt-6 pb-24 md:px-8 md:pt-8 md:pb-12"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <ul className="grid grid-cols-5">
          {NAV.map(({ to, short, icon: Icon, exact }) => (
            <li key={to}>
              <Link
                to={to}
                activeOptions={{ exact }}
                className="relative flex h-14 flex-col items-center justify-center gap-1 text-2xs font-medium text-ink-3 data-[status=active]:text-pen"
              >
                <Icon size={18} aria-hidden />
                {short}
                {badges[to] ? (
                  <span className="absolute top-2 right-[calc(50%-1.1rem)] size-2 rounded-full bg-stamp" />
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
