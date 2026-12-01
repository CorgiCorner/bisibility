export type JsonObject = Record<string, unknown>;

export type McpToolDefinition = {
  _meta?: JsonObject;
  annotations: {
    destructiveHint: boolean;
    openWorldHint: boolean;
    readOnlyHint: boolean;
  };
  description: string;
  execution: {
    taskSupport: "forbidden";
  };
  inputSchema: JsonObject;
  name: string;
  outputSchema?: JsonObject;
  title: string;
};
