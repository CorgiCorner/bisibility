"use client";

import { settingsCardNaturalFrameClassName } from "@/components/settings/shell/settings-layout";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  deleteProjectDataCache,
  readProjectDataCache,
  saveProjectDataCache,
} from "@/lib/actions/project-data-cache";
import { reuseWindowLabel } from "@/lib/project-data-cache/duration";
import {
  cacheSettingsSchema,
  type DataCachePage,
  ttlOptions,
} from "@/lib/project-data-cache/schema";
import { cn } from "@/lib/ui/cn";
import { zodResolver } from "@hookform/resolvers/zod";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

type Data = z.infer<typeof cacheSettingsSchema>;
type Props = {
  projectId: string;
  canEdit: boolean;
  initial: { ttlSeconds: number | null; page: DataCachePage } | null;
};

export function DataCacheSettings({ projectId, canEdit, initial }: Props) {
  const t = useTranslations("projectSettingsAdvanced.dataCache");
  const format = useFormatter();
  const [page, setPage] = useState<DataCachePage>(
    initial?.page ?? { entries: [], cursor: "0", available: false },
  );
  const [loaded, setLoaded] = useState(initial !== null);
  const [showEntries, setShowEntries] = useState(initial === null || !initial.page.available);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<
    "saved" | "error" | "loadError" | "conflict" | "busy" | null
  >(null);
  const form = useForm<Data>({
    resolver: zodResolver(cacheSettingsSchema),
    defaultValues: {
      projectId,
      ttlSeconds: initial?.ttlSeconds ?? null,
      expectedTtlSeconds: initial?.ttlSeconds ?? null,
    },
  });

  function load(cursor = "0") {
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await readProjectDataCache({ projectId, cursor });
        setPage(result.page);
        setLoaded(true);
        form.reset({
          projectId,
          ttlSeconds: result.ttlSeconds,
          expectedTtlSeconds: result.ttlSeconds,
        });
      } catch {
        setMessage("loadError");
      }
    });
  }

  function save(data: Data) {
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await saveProjectDataCache(data);
        setMessage(result.kind === "saved" ? "saved" : "conflict");
        if (result.kind === "saved") {
          form.reset({ ...data, expectedTtlSeconds: result.ttlSeconds });
          setPage((await readProjectDataCache({ projectId })).page);
        }
      } catch {
        setMessage("error");
      }
    });
  }

  function remove(token: string) {
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await deleteProjectDataCache({ projectId, token });
        if (result.kind === "removed")
          setPage((current) => ({
            ...current,
            entries: current.entries.filter((entry) => entry.token !== token),
          }));
        else setMessage(result.kind === "busy" ? "busy" : "error");
      } catch {
        setMessage("error");
      }
    });
  }

  return (
    <Card
      aria-labelledby="data-cache-title"
      className={cn(
        settingsCardNaturalFrameClassName,
        "scroll-mt-6 flex flex-col gap-4.5 p-[18px_20px]",
      )}
      data-advanced-card="data-cache"
      data-settings-card=""
      data-settings-card-frame="settled"
      id="data-cache"
      role="region"
      size="lg"
      tabIndex={-1}
    >
      <div>
        <div className="flex items-center gap-1.5">
          <SectionTitle id="data-cache-title">{t("title")}</SectionTitle>
          <InfoTooltip text={t("help")} />
        </div>
        <p className="mt-1 max-w-[600px] text-[12.5px] leading-[1.55] text-fg-muted">
          {t("description")}
        </p>
      </div>
      <form onSubmit={form.handleSubmit(save)} className="flex flex-wrap items-center gap-2.5">
        <Controller
          name="ttlSeconds"
          control={form.control}
          render={({ field }) => (
            <MenuSelect
              size="toolbar"
              ariaLabel={t("lifetime")}
              leadingLabel={t("lifetime")}
              disabled={!canEdit || !loaded || pending}
              value={field.value === null ? "default" : String(field.value)}
              onChange={(value) => field.onChange(value === "default" ? null : Number(value))}
              options={[
                { value: "default", label: t("default") },
                ...ttlOptions.map((seconds) => ({
                  value: String(seconds),
                  label: reuseWindowLabel(seconds, t),
                })),
              ]}
            />
          )}
        />
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={!canEdit || !loaded || pending || !form.formState.isDirty}
        >
          {t("save")}
        </Button>
      </form>
      {!canEdit ? <p className="m-0 text-xs text-fg-muted">{t("readOnly")}</p> : null}
      {message ? (
        <p role={message === "saved" ? "status" : "alert"} className="m-0 text-xs text-fg-muted">
          {t(message)}
        </p>
      ) : null}
      <div className="border-t border-border pt-3.5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            aria-expanded={showEntries}
            onClick={() => setShowEntries((current) => !current)}
            className="inline-flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-sm font-medium text-fg hover:text-fg/80"
          >
            <CaretDown
              aria-hidden
              size={13}
              weight="regular"
              className={cn(
                "text-fg-muted transition-transform duration-150",
                showEntries && "rotate-180",
              )}
            />
            <span>{t("list")}</span>
            {page.entries.length > 0 ? (
              <span className="rounded-pill bg-bg-sunken px-1.5 py-0.5 text-[11px] font-normal tabular-nums text-fg-muted">
                {page.cursor !== "0" ? `${page.entries.length}+` : page.entries.length}
              </span>
            ) : null}
          </button>
          {showEntries ? (
            <Tooltip content={t("refreshHelp")} semantics="description">
              <Button size="sm" variant="outline" onClick={() => load()} disabled={pending}>
                {t(page.available ? "refresh" : "retry")}
              </Button>
            </Tooltip>
          ) : null}
        </div>
        {showEntries ? (
          <div className="mt-3 grid gap-3">
            {!page.available ? (
              <p role="status" className="m-0 text-xs text-fg-muted">
                {t(page.entries.length ? "partial" : "unavailable")}
              </p>
            ) : null}
            {page.available && page.entries.length === 0 ? (
              <p className="m-0 text-xs text-fg-muted">{t("empty")}</p>
            ) : null}
            {page.entries.length ? (
              <ul className="m-0 list-none divide-y divide-border-soft rounded-md border border-border-soft p-0">
                {page.entries.map((entry) => (
                  <li
                    key={entry.token}
                    className="flex min-w-0 items-center justify-between gap-3 p-3"
                  >
                    <div className="min-w-0">
                      <p className="m-0 break-words text-sm">
                        {entry.keyword ?? t(`module.${entry.module}`)}
                      </p>
                      <p className="m-0 text-xs text-fg-muted">
                        {t(`module.${entry.module}`)}
                        {entry.module === "keyword_research"
                          ? ` · ${t(`source.${entry.source}`)}`
                          : ""}
                        {entry.provider ? ` · ${entry.provider}` : ""}
                        {entry.country ? ` · ${entry.country}` : ""}
                        {entry.language ? ` / ${entry.language}` : ""}
                      </p>
                      <p className="m-0 text-xs text-fg-muted">
                        {t("expires", {
                          date: format.dateTime(new Date(entry.expiresAt), {
                            dateStyle: "short",
                            timeStyle: "short",
                          }),
                        })}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canEdit || !loaded || pending}
                      onClick={() => remove(entry.token)}
                      aria-label={`${t("delete")}: ${entry.keyword ?? t(`module.${entry.module}`)}`}
                    >
                      {t("delete")}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {page.cursor !== "0" ? (
              <div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => load(page.cursor)}
                >
                  {t("next")}
                </Button>
              </div>
            ) : null}
            <p className="m-0 text-xs text-fg-muted">{t("notice")}</p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
