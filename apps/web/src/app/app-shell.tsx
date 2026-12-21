import { useQuery } from "@tanstack/react-query";
import { LogoutIcon } from "@/components/brand/icons";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useLiveEvents } from "@/api/live";
import { metricsQuery } from "@/api/queries";
import { LiveIndicator } from "@/components/live-indicator";
import { ThemeToggle } from "@/components/theme-toggle";
import { Wordmark } from "@/components/brand/wordmark";
import { ROLE_LABEL, useLogout, useMe } from "@/features/auth/session";
import { PreferencesButton } from "@/features/preferences/preferences-button";
import { ShortcutsHost } from "@/features/preferences/shortcuts-host";
import { cn } from "@/lib/cn";
import { money, moneyShort } from "@/lib/format";
import { NAV } from "./nav";

interface NavBadge {
  count: number | undefined;
  tone: string;
}

function useBadges(): Partial<Record<string, NavBadge>> {
  const { data } = useQuery(metricsQuery);
  return {
    "/notas": { count: data?.byStatus.needs_review, tone: "bg-tag-peach text-tag-peach-fg" },
    "/aprovacoes": {
      count: data?.byStatus.pending_approval,
      tone: "bg-tag-yellow text-tag-yellow-fg",
    },
  };
}

function Badge({ badge }: { badge: NavBadge | undefined }) {
  if (!badge?.count) return null;
  return (
    <span
      className={cn(
        "tnum ml-auto grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full px-1.5 text-2xs font-semibold",
        badge.tone,
      )}
    >
      {badge.count}
    </span>
  );
}

function LogoutButton() {
  const navigate = useNavigate();
  const logout = useLogout(() => navigate({ to: "/login" }));
  return (
    <button
      type="button"
      aria-label="Sair"
      onClick={() => logout.mutate()}
      className="press grid size-7 pointer-coarse:size-9 place-items-center rounded-md text-ink-3 transition-[background-color,color,scale] duration-100 hover:bg-well hover:text-ink"
    >
      <LogoutIcon size={16} aria-hidden />
    </button>
  );
}

function UserCard() {
  const me = useMe();
  const initials = me.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");

  return (
    <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-tag-sky text-xs font-semibold text-tag-sky-fg ring-1 ring-rule"
      >
        {initials}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate font-medium text-ink">{me.name}</p>
        <p
          className="truncate text-xs text-ink-3"
          title={
            me.role === "analyst" ? undefined : `Alçada até ${money(me.approvalLimitCentavos)}`
          }
        >
          {ROLE_LABEL[me.role]}
          {me.role === "analyst" ? null : ` · até ${moneyShort(me.approvalLimitCentavos)}`}
        </p>
      </div>
      <LogoutButton />
    </div>
  );
}

export function AppShell() {
  useLiveEvents();
  const badges = useBadges();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-pen-fill px-3 py-2 text-pen-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-rule bg-rail md:flex">
        <div className="flex h-14 items-center justify-between pr-3 pl-4">
          <Link to="/" aria-label="AP Autopilot, visão geral">
            <Wordmark />
          </Link>
          <ThemeToggle />
        </div>
        <nav aria-label="Principal" className="min-h-0 flex-1 overflow-y-auto px-2 pt-1">
          <ul className="space-y-px">
            {NAV.map(({ to, label, icon: Icon, exact }) => (
              <li key={to}>
                <Link
                  to={to}
                  activeOptions={{ exact }}
                  className="group flex h-8 pointer-coarse:h-10 items-center gap-2.5 rounded-md px-2 text-ink-2 transition-colors duration-100 hover:bg-well hover:text-ink data-[status=active]:bg-sheet data-[status=active]:font-medium data-[status=active]:text-ink data-[status=active]:shadow-[0_0_0_1px_var(--rule),0_1px_2px_hsl(var(--shadow-color)/0.05)]"
                >
                  <Icon
                    size={18}
                    aria-hidden
                    className="text-ink-3 transition-colors duration-100 group-hover:text-ink-2 group-data-[status=active]:text-ink"
                  />
                  {label}
                  <Badge badge={badges[to]} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center justify-between pr-3 pb-2 pl-4">
          <LiveIndicator />
          <PreferencesButton placement="above" shortcuts />
        </div>
        <div className="border-t border-rule p-2">
          <UserCard />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-rule bg-paper/90 px-4 backdrop-blur-md md:hidden">
        <Link to="/" aria-label="AP Autopilot, visão geral">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-2">
          <LiveIndicator compact />
          <ThemeToggle />
          <PreferencesButton placement="below" shortcuts />
          <LogoutButton />
        </div>
      </header>

      <main id="main" tabIndex={-1} className="min-w-0 px-4 pt-6 pb-24 md:px-8 md:pt-8 md:pb-12">
        <div key={pathname} className="page-enter mx-auto w-full max-w-[88rem]">
          <Outlet />
        </div>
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
                className="relative flex h-14 flex-col items-center justify-center gap-1 text-2xs font-medium text-ink-3 transition-colors duration-100 data-[status=active]:text-ink"
              >
                <Icon size={20} aria-hidden />
                {short}
                {badges[to]?.count ? (
                  <span className="absolute top-2 right-[calc(50%-1.15rem)] size-2 rounded-full bg-tag-peach-dot ring-2 ring-paper" />
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <ShortcutsHost />
    </div>
  );
}
