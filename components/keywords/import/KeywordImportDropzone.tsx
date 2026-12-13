"use client";

import {
  decodeKeywordImportCsv,
  LEGACY_XLS_IMPORT_MESSAGE,
} from "@/lib/keywords/import-csv-parser";
import { FileCsvIcon as FileCsv } from "@phosphor-icons/react/dist/csr/FileCsv";
import { FileXlsIcon as FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { UploadSimpleIcon as UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useTranslations } from "next-intl";
import { useState } from "react";

const importAccept = [
  ".csv",
  ".tsv",
  ".txt",
  ".xlsx",
  "text/csv",
  "text/tab-separated-values",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
].join(",");

const workbookTypes = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

type KeywordImportDropzoneProps = {
  onCsvTextChange: (value: string, file: File) => void;
  onCsvFileError: (message: string) => void;
  onUnsupportedFile: () => void;
  onWorkbookFileChange: (file: File) => void;
  parsedCount: number;
  selectedFileName?: string | null;
};

function fileKind(file: File) {
  if (
    /\.(csv|tsv|txt)$/i.test(file.name) ||
    file.type === "text/csv" ||
    file.type === "text/tab-separated-values" ||
    file.type === "text/plain"
  )
    return "csv";
  if (/\.xls$/i.test(file.name)) return "legacy-workbook";
  if (/\.xlsx$/i.test(file.name) || workbookTypes.has(file.type)) return "workbook";
  return null;
}

export function KeywordImportDropzone({
  onCsvTextChange,
  onCsvFileError,
  onUnsupportedFile,
  onWorkbookFileChange,
  parsedCount,
  selectedFileName,
}: Readonly<KeywordImportDropzoneProps>) {
  const t = useTranslations("projectRankTracker.keywordImport.csvWizard.dropzone");
  const [isDragging, setIsDragging] = useState(false);
  async function handleFile(file: File) {
    const kind = fileKind(file);
    if (kind === "csv") {
      try {
        onCsvTextChange(decodeKeywordImportCsv(await file.arrayBuffer()), file);
      } catch (error) {
        onCsvFileError(error instanceof Error ? error.message : t("readError"));
      }
      return;
    }
    if (kind === "workbook") {
      onWorkbookFileChange(file);
      return;
    }
    if (kind === "legacy-workbook") {
      onCsvFileError(LEGACY_XLS_IMPORT_MESSAGE);
      return;
    }
    onUnsupportedFile();
  }

  function handleDragEnter(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragOver(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLLabelElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragging(false);
  }

  async function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) await handleFile(file);
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file) await handleFile(file);
    input.value = "";
  }

  const Icon = selectedFileName?.match(/\.xlsx$/i) ? FileXls : FileCsv;
  let status = t("accept");
  if (selectedFileName) status = selectedFileName;
  else if (parsedCount > 0) status = t("parsed", { count: parsedCount });

  return (
    <label
      className={`flex cursor-pointer flex-col items-center gap-2 rounded-card border border-dashed px-4 py-8 text-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-solid ${
        isDragging
          ? "border-accent bg-accent-soft/40"
          : "border-border-control bg-transparent hover:border-border-control-hover"
      }`}
      data-dragging={isDragging || undefined}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={(event) => void handleDrop(event)}
    >
      <span className="grid h-10 w-10 place-items-center rounded-control bg-accent-soft text-accent-solid">
        {selectedFileName ? (
          <Icon size={22} weight="regular" />
        ) : (
          <UploadSimple weight="regular" size={23} />
        )}
      </span>
      <span className="text-[13.5px] font-semibold text-fg">{t("drop")}</span>
      <span className="text-[11.5px] text-fg-muted">{status}</span>
      <span className="max-w-[360px] text-[11.5px] leading-[1.5] text-fg-muted">
        {t("inMemory")}
      </span>
      <input
        accept={importAccept}
        className="sr-only"
        onChange={(event) => void handleFileChange(event)}
        type="file"
      />
    </label>
  );
}
