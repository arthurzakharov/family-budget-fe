import type { ComponentType, SVGProps } from "react";
import { Link, Outlet, type LinkProps } from "@tanstack/react-router";
import { ChartAreaStacked, ChartLine, Receipt, Vault, Wallet } from "@gravity-ui/icons";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useTheme } from "@client/context/theme";
import { UserAvatar } from "@client/components/UserAvatar";
import { RatesUpdater } from "@client/context/currency";
import { useShownPages, type PageId } from "@client/context/pageLayout";
import logoLight from "@client/assets/logos/familienbudget-light.svg";
import logoDark from "@client/assets/logos/familienbudget-dark.svg";

type NavItem = {
  to: NonNullable<LinkProps["to"]>;
  label: TranslationKey;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

// The menu has the pages in the user's order, without those they hid (see `pageLayout`).
export const navItems: Record<PageId, NavItem> = {
  crypto: { to: "/crypto", label: "nav.crypto", icon: ChartLine },
  deposit: { to: "/deposit", label: "nav.deposit", icon: Vault },
  etf: { to: "/etf", label: "nav.etf", icon: ChartAreaStacked },
  moneyFlow: { to: "/money-flow", label: "nav.moneyFlow", icon: Receipt },
  budget: { to: "/budget", label: "nav.budget", icon: Wallet },
};

const linkClass =
  "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 md:px-4 text-base font-medium text-muted outline-none transition-colors duration-500 hover:bg-default hover:text-foreground focus-visible:bg-default focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-focus";
const activeClass = "!bg-accent !text-accent-foreground";

export function Layout() {
  const { t } = useI18n();
  const user = useCurrentUser();
  const { theme } = useTheme();
  // Also fetches the user's page layouts on start, so the money pages open with them.
  const pages = useShownPages();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-separator bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-[78rem] items-center gap-4 px-4 py-3">
          <Link to="/" className="flex shrink-0 items-center" aria-label={t("auth.welcome")}>
            <img src={theme === "dark" ? logoDark : logoLight} alt="" className="size-14" />
          </Link>

          <nav className="-mx-1 -my-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 py-1">
            {pages
              .map(page => navItems[page])
              .map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className={linkClass}
                  activeProps={{ className: activeClass }}
                  activeOptions={{ exact: to === "/" }}
                >
                  <Icon className="size-5 shrink-0" />
                  <span className="sr-only md:not-sr-only">{t(label)}</span>
                </Link>
              ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {/* Settings open from the user's avatar. */}
            <Link
              to="/settings"
              className="flex items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus [&[data-status=active]_.avatar]:ring-2 [&[data-status=active]_.avatar]:ring-accent"
              aria-label={`${t("nav.settings")}: ${user.name}`}
            >
              <UserAvatar user={user} className="avatar" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto min-w-0 max-w-[78rem] px-4 py-6 sm:py-8">
        <RatesUpdater />
        <Outlet />
      </main>
    </div>
  );
}
