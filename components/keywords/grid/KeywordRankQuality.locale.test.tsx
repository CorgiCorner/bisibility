import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import { renderWithFeatureMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import enImport from "@/messages/core/en/project-rank-tracker-keyword-import.json";
import enShared from "@/messages/core/en/shared.json";
import esImport from "@/messages/core/es-ES/project-rank-tracker-keyword-import.json";
import esShared from "@/messages/core/es-ES/shared.json";
import jaImport from "@/messages/core/ja/project-rank-tracker-keyword-import.json";
import jaShared from "@/messages/core/ja/shared.json";
import plImport from "@/messages/core/pl/project-rank-tracker-keyword-import.json";
import plShared from "@/messages/core/pl/shared.json";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeywordRankValue } from "./KeywordRankValue";
import { currentScopeUnavailableRow } from "./keyword-rank-quality.test-fixture";

const locales = [
  {
    locale: "en" as const,
    messages: mergeMessageCatalogs(enImport, enShared),
    unknown: "Current position unknown",
    scope: "Current tracking settings unavailable",
  },
  {
    locale: "es-ES" as const,
    messages: mergeMessageCatalogs(esImport, esShared),
    unknown: "Posición actual desconocida",
    scope: "La configuración de seguimiento actual no está disponible",
  },
  {
    locale: "ja" as const,
    messages: mergeMessageCatalogs(jaImport, jaShared),
    unknown: "現在の順位は不明",
    scope: "現在のトラッキング設定を取得できません",
  },
  {
    locale: "pl" as const,
    messages: mergeMessageCatalogs(plImport, plShared),
    unknown: "Bieżąca pozycja nieznana",
    scope: "Bieżące ustawienia monitorowania są niedostępne",
  },
];

describe("rank quality catalog integration", () => {
  it.each(locales)(
    "uses the real $locale catalogs for unknown current scope",
    ({ locale, messages, unknown, scope }) => {
      render(<KeywordRankValue row={currentScopeUnavailableRow()} />, { locale, messages });
      expect(screen.getByText(unknown)).toBeInTheDocument();
      expect(screen.getByText(scope)).toBeInTheDocument();
      expect(screen.queryByText(/grid\.quality\./)).not.toBeInTheDocument();
      expect(screen.queryByText("#101")).not.toBeInTheDocument();
    },
  );
});
