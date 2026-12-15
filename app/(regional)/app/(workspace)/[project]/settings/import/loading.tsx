import { CloudImportSettingsLoading } from "@/components/cloud/CloudImportLoading";
import { PageContent } from "@/components/shell/PageContent";

export default function SettingsImportLoading() {
  return (
    <PageContent variant="form">
      <CloudImportSettingsLoading />
    </PageContent>
  );
}
