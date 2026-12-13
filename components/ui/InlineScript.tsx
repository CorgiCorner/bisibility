"use client";

import Script from "next/script";
import { useSyncExternalStore } from "react";

type InlineScriptProps = {
  html: string;
  id: string;
};

const subscribe = () => () => {};

export function InlineScript({ html, id }: Readonly<InlineScriptProps>) {
  const includeDuringServerOrHydration = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  if (!includeDuringServerOrHydration) return null;
  return (
    <Script id={id} strategy="beforeInteractive">
      {html}
    </Script>
  );
}
