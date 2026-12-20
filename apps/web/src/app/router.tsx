import type { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
} from "@tanstack/react-router";
import { meQuery } from "@/api/queries";
import type { InvoiceStatus } from "@/api/types";
import { STATUS } from "@/components/status-pill";
import { AppShell } from "./app-shell";
import { NotFound, RouteError, RoutePending } from "./route-states";

interface RouterContext {
  queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === "string" && search.redirect.startsWith("/")
      ? { redirect: search.redirect }
      : {},
  component: lazyRouteComponent(() => import("@/features/auth/login-page"), "LoginPage"),
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.ensureQueryData(meQuery).catch(() => null);
    if (!me) throw redirect({ to: "/login", search: { redirect: location.href } });
    return { me };
  },
  component: AppShell,
  errorComponent: RouteError,
});

const overviewRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  component: lazyRouteComponent(() => import("@/features/overview/overview-page"), "OverviewPage"),
});

export interface InboxSearch {
  status?: InvoiceStatus;
  q?: string;
}

const inboxRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/notas",
  validateSearch: (search: Record<string, unknown>): InboxSearch => {
    const result: InboxSearch = {};
    if (typeof search.status === "string" && search.status in STATUS) {
      result.status = search.status as InvoiceStatus;
    }
    if (typeof search.q === "string" && search.q.trim()) result.q = search.q.slice(0, 120);
    return result;
  },
  component: lazyRouteComponent(() => import("@/features/inbox/inbox-page"), "InboxPage"),
});

const invoiceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/notas/$invoiceId",
  component: lazyRouteComponent(() => import("@/features/invoice/invoice-page"), "InvoicePage"),
});

const approvalsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/aprovacoes",
  component: lazyRouteComponent(
    () => import("@/features/approvals/approvals-page"),
    "ApprovalsPage",
  ),
});

const reconciliationRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/conciliacao",
  component: lazyRouteComponent(
    () => import("@/features/reconciliation/reconciliation-page"),
    "ReconciliationPage",
  ),
});

const auditRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/auditoria",
  component: lazyRouteComponent(() => import("@/features/audit/audit-page"), "AuditPage"),
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  appRoute.addChildren([
    overviewRoute,
    inboxRoute,
    invoiceRoute,
    approvalsRoute,
    reconciliationRoute,
    auditRoute,
  ]),
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    basepath: import.meta.env.BASE_URL,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: RoutePending,
    defaultPendingMs: 150,
    defaultViewTransition: true,
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
