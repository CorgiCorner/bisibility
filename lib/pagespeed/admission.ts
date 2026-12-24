/** The answer to "may this check send one more request?" when the key is not the project's own. */
export type PageSpeedAdmission = "allowed" | "included_project_limit" | "included_unavailable";

/** A key supplied by the deployment. Every request must be admitted before it is sent. */
export type HostedPageSpeedAccess = {
  /** May wait for its turn when the shared quota is busy. */
  acquire: () => Promise<PageSpeedAdmission>;
  key: string;
};
