import { AdminScrollNav } from "@/components/admin/pages/AdminScrollNav";
import { BrandLockup } from "@/components/ui/BrandLockup";
import type { AdminRoute } from "@/lib/instance-admin/routes";
import Link from "next/link";
import type { ReactNode } from "react";
import { AdminNavLabel } from "./AdminNavLabel";
import { AdminRouteRefresh } from "./AdminRouteRefresh";
export type AdminChromeLabels = {
  context: string;
  back: string;
  title: string;
  description: string;
  navigation: string;
  views: string;
  question: string;
  tabs: Record<string, string>;
  subtabs: Record<string, string>;
};
/** Server-rendered chrome, also rendered by fixture stories for geometry checks. */
export function AdminRouteChrome({
  loading = false,
  active,
  tabs,
  subtabs,
  labels,
  children,
}: {
  loading?: boolean;
  active: AdminRoute;
  tabs: AdminRoute[];
  subtabs: AdminRoute[];
  labels: AdminChromeLabels;
  children: ReactNode;
}) {
  const linkClass = (selected: boolean) =>
    `-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] font-semibold transition-colors sm:px-4 ${
      selected ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg"
    }`;
  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="border-b border-border bg-bg-sidebar px-4 sm:px-6">
        <div className="flex min-h-[60px] items-center gap-3">
          <BrandLockup className="sm:hidden" markOnly />
          <BrandLockup className="hidden sm:inline-flex" />
          <span className="hidden rounded-full border border-border bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-muted md:inline">
            {labels.context}
          </span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <AdminRouteRefresh loading={loading} />
            <Link
              className="shrink-0 rounded-control border border-border bg-bg-elev px-2.5 py-1.5 text-xs font-medium text-fg transition-colors hover:border-border-control-hover"
              href="/app"
            >
              {labels.back}
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-[1200px] min-w-0 grid-cols-1 gap-5 px-4 pt-6 pb-20 sm:px-6 sm:pt-7">
        <div className="grid gap-1">
          <h1 className="m-0 text-xl font-semibold tracking-[-0.4px] text-fg">{labels.title}</h1>
          <p className="m-0 text-[13px] text-fg-muted">{labels.description}</p>
        </div>
        <AdminScrollNav label={labels.navigation} activeKey={active.tab}>
          {tabs.map((route) => (
            <Link
              key={route.tab}
              href={route.href}
              aria-current={active.tab === route.tab ? "page" : undefined}
              className={linkClass(active.tab === route.tab)}
            >
              <AdminNavLabel>{labels.tabs[route.tab]}</AdminNavLabel>
            </Link>
          ))}
        </AdminScrollNav>
        {subtabs.length > 1 && (
          <nav
            aria-label={labels.views}
            className="inline-flex w-fit max-w-full flex-wrap rounded-control border border-border bg-bg-subtle p-0.5"
          >
            {subtabs.map((route) => {
              const selected = route.href === active.href;
              return (
                <Link
                  key={route.href}
                  href={route.href}
                  aria-current={selected ? "page" : undefined}
                  className={`rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected ? "bg-bg-elev text-fg shadow-xs" : "text-fg-muted hover:text-fg"
                  }`}
                >
                  <AdminNavLabel>{labels.subtabs[route.view]}</AdminNavLabel>
                </Link>
              );
            })}
          </nav>
        )}
        <div className="grid min-w-0 gap-4">
          <h2 className="m-0 text-xs font-semibold uppercase tracking-[0.06em] text-fg-muted">
            {labels.question}
          </h2>
          {children}
        </div>
      </main>
    </div>
  );
}
