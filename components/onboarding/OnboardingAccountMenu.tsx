"use client";

import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { authClient } from "@/lib/auth/client";
import { notifyAuthenticatedSessionEnd } from "@/lib/auth/session-end";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { SignOutIcon } from "@phosphor-icons/react/dist/csr/SignOut";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

/** The compact header keeps account actions separate from the task in progress. */
export function OnboardingAccountMenu({
  avatarSrc,
  email,
  initials,
  settings,
}: Readonly<{
  avatarSrc: string | null;
  email: string;
  initials: string;
  settings?: { href: string; label: string };
}>) {
  const account = useTranslations("shell.userMenu");
  const t = useTranslations("onboarding");
  const menuId = useId();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = Boolean(anchor);

  async function signOut() {
    if (pending) return;
    setFailed(false);
    setPending(true);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setFailed(true);
        setPending(false);
        return;
      }
    } catch {
      setFailed(true);
      setPending(false);
      return;
    }
    notifyAuthenticatedSessionEnd();
    window.location.assign("/login");
  }

  return (
    <>
      <Button
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={account("accountMenu")}
        className="min-w-0 max-w-1/2 font-medium"
        data-analytics-block
        disabled={pending}
        onClick={(event) => setAnchor(open ? null : event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setAnchor(event.currentTarget);
        }}
        size="input"
        variant="ghost"
      >
        <Avatar
          alt=""
          initials={initials}
          src={avatarSrc}
          className="size-7 shrink-0 rounded-full bg-fg/10 text-xs font-semibold leading-none text-fg"
        />
        <span
          className="min-w-0 truncate text-ui-body font-medium leading-none text-fg-muted max-sm:hidden"
          title={email}
        >
          {email}
        </span>
        <CaretDownIcon weight="regular" aria-hidden size={14} className="shrink-0 text-fg-muted" />
      </Button>
      <Menu
        id={menuId}
        align="end"
        anchorEl={anchor}
        contentProps={{ className: "w-64 max-w-[calc(100vw-2rem)]" }}
        listProps={{ "aria-label": account("accountMenu") }}
        onClose={() => setAnchor(null)}
        open={open}
        sideOffset={6}
      >
        {email ? (
          <div
            data-analytics-block
            className="mx-3 mb-1 border-b border-border py-3 text-ui-body text-fg-muted wrap-anywhere"
          >
            {email}
          </div>
        ) : null}
        {settings ? (
          <MenuItem
            component="a"
            href={settings.href}
            disabled={pending}
            leadingIcon={<GearSixIcon weight="regular" size={17} />}
          >
            {settings.label}
          </MenuItem>
        ) : null}
        <MenuItem
          aria-busy={pending}
          disabled={pending}
          leadingIcon={<SignOutIcon weight="regular" size={17} />}
          onSelect={() => void signOut()}
        >
          {t("logout")}
        </MenuItem>
        {failed ? (
          <p role="alert" className="m-0 px-3 py-2 text-ui-body text-red-text">
            {account("signOutError")}
          </p>
        ) : null}
      </Menu>
    </>
  );
}
