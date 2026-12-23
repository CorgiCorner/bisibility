import { RANK_MOVER_PERIODS } from "@/lib/queries/rank-mover-periods";
import { publicIdSchema } from "./openapi-public-id";
import { closedEnum, openEnum } from "./openapi-sdk-schema";

const date = { format: "date-time", type: "string" };
const count = { minimum: 0, type: "integer" };
const position = { type: ["integer", "null"] };

const record = (properties: Record<string, object>) => ({
  properties,
  required: Object.keys(properties),
  type: "object",
});

export const rankMoverSchemas = {
  RankMove: record({
    change: {
      description: "Places gained (positive) or lost. Null when the site entered or left.",
      type: ["integer", "null"],
    },
    country_code: { type: "string" },
    device: { enum: ["desktop", "mobile"], type: "string", ...openEnum("Device") },
    from_checked_at: date,
    from_position: position,
    keyword: { type: "string" },
    keyword_id: publicIdSchema("kw"),
    location: { type: "string" },
    location_key: { type: "string" },
    movement: {
      description:
        "entered: ranks now, absent before. left: ranked before, absent now. An absence counts only when the check read every result down to the depth of the known position.",
      enum: ["up", "down", "entered", "left"],
      type: "string",
      ...openEnum("RankMovement"),
    },
    to_checked_at: date,
    to_position: position,
  }),
  RankMovers: record({
    compared_count: {
      ...count,
      description: "Keywords with a usable check now and one from before the period.",
    },
    down_count: count,
    drops: { items: { $ref: "#/components/schemas/RankMove" }, type: "array" },
    gains: { items: { $ref: "#/components/schemas/RankMove" }, type: "array" },
    period_days: { type: "integer" },
    project_id: publicIdSchema("prj"),
    up_count: count,
  }),
};

type Bearer = (
  summary: string,
  operationId: string,
  schema: object,
  requestSchema?: object,
  parameters?: object[],
) => object;

const query = (name: string, description: string, schema: object) => ({
  description,
  in: "query",
  name,
  schema,
});

export function rankMoverPaths(bearer: Bearer, ref: (name: string) => object) {
  return {
    "/projects/{project_id}/rank-movers": {
      get: {
        ...bearer("List biggest rank moves", "listRankMovers", ref("RankMovers"), undefined, [
          query("period", "How many days back to compare with.", {
            default: "7",
            enum: [...RANK_MOVER_PERIODS],
            type: "string",
            ...closedEnum("RankMoverPeriod"),
          }),
          query("device", "Only keywords tracked on this device.", {
            enum: ["desktop", "mobile"],
            type: "string",
            ...closedEnum("RankMoverDeviceInput"),
          }),
          query("location_key", "Only keywords tracked in this location.", {
            maxLength: 200,
            minLength: 1,
            type: "string",
          }),
          query("limit", "Maximum number of gains and of drops.", {
            default: 10,
            maximum: 50,
            minimum: 1,
            type: "integer",
          }),
        ]),
        description:
          "Compares each keyword's newest completed check with its newest one from before the period (at most 35 days older). Largest moves first. Reads only stored checks.",
      },
    },
  };
}
