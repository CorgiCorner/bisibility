import { OssPageLoading } from "@/components/admin/redesign/OssPageLoading";
import { renderAdminLoadingExtension } from "@/components/shell/AdminLoadingExtension";
import { AdminRouteFrame } from "./AdminRouteFrame";

export function AdminPageLoading({ view }: { view: string }) {
  const extensionContent = renderAdminLoadingExtension(view);
  return (
    <AdminRouteFrame view={view} loading>
      <OssPageLoading view={view}>{extensionContent}</OssPageLoading>
    </AdminRouteFrame>
  );
}
