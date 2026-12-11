"use client";

import { createContext, type ReactNode, useContext } from "react";

export type FirstCheckOfferContextValue = {
  /** True when the account has an active free first-check offer in onboarding. */
  active: boolean;
  /** True when the current onboarding project domain is verified. */
  domainVerified: boolean;
  /** Maximum keyword rows included in the free first check. */
  maxKeywords: number;
  /** Pre-rendered offer surface for the final onboarding step, or null before a project exists. */
  slot: ReactNode;
  /** Pre-rendered DNS verification card for onboarding step 2, or null before a project exists. */
  verifySlot: ReactNode;
};

const DEFAULT_OFFER_CONTEXT: FirstCheckOfferContextValue = {
  active: false,
  domainVerified: false,
  maxKeywords: 25,
  slot: null,
  verifySlot: null,
};

const FirstCheckOfferContext = createContext<FirstCheckOfferContextValue>(DEFAULT_OFFER_CONTEXT);

export function FirstCheckOfferProvider({
  active = true,
  children,
  domainVerified = false,
  maxKeywords = 25,
  slot = null,
  verifySlot = null,
}: Readonly<{
  active?: boolean;
  children: ReactNode;
  domainVerified?: boolean;
  maxKeywords?: number;
  slot?: ReactNode;
  verifySlot?: ReactNode;
}>) {
  return (
    <FirstCheckOfferContext.Provider
      value={{ active, domainVerified, maxKeywords, slot, verifySlot }}
    >
      {children}
    </FirstCheckOfferContext.Provider>
  );
}

export function useFirstCheckOffer(): FirstCheckOfferContextValue {
  return useContext(FirstCheckOfferContext);
}

export function useFirstCheckOfferSlot(): ReactNode {
  return useContext(FirstCheckOfferContext).slot;
}

export function useFirstCheckVerifySlot(): ReactNode {
  return useContext(FirstCheckOfferContext).verifySlot;
}
