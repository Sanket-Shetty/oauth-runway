// Plain-English wording for how an app connects, shared by the guide page, the home page and the
// method page, so the site explains coverage the same way everywhere.
import type { Guide } from "./schema";

export type AuthType = Guide["access"]["authType"];
export type Route = Guide["composio"]["route"];
export type ToolkitStatus = Guide["composio"]["toolkit"];

export const AUTH_LABEL: Record<AuthType, string> = {
  oauth2: "Users click “Allow” (OAuth)",
  api_key: "Users paste an API key",
  basic: "Username and password",
  no_api: "No public API",
  unknown: "Not confirmed",
};

export const TOOLKIT_LABEL: Record<ToolkitStatus, string> = {
  listed: "Supported by Composio",
  not_listed: "Not on Composio yet",
  unknown: "Couldn’t check Composio",
};

export const ROUTE: Record<Route, { title: string; text: string; tone: "easy" | "moderate" | "hard" | "gated" | "neutral" }> = {
  managed_oauth: { title: "Ready on Composio", text: "Users click Connect and approve. Nothing to register to get started.", tone: "easy" },
  own_oauth_app: { title: "Register your own app first", text: "Create an app with the provider, then add its keys to Composio.", tone: "moderate" },
  user_api_key: { title: "Users paste a key", text: "No app to register. Each user creates an API key in the app’s settings.", tone: "easy" },
  custom_toolkit: { title: "Add the app to Composio yourself", text: "Connect the app’s MCP server, or write small tools that call its API.", tone: "hard" },
  no_api_workaround: { title: "No direct connection", text: "The app has no public API. Only workarounds, such as webhooks, Zapier or exports.", tone: "gated" },
  unknown: { title: "Route not confirmed", text: "Check the steps below and the Evidence tab.", tone: "neutral" },
};

/** Connection facts for a guide, with sensible values for guides saved before these fields existed. */
export function connectionOf(g: Guide): { authType: AuthType; toolkit: ToolkitStatus; route: Route; plain: string; mcpServer: string | null; toolkitUrl: string | null } {
  const authType = g.access?.authType ?? "oauth2";
  const toolkit = g.composio.toolkit ?? "unknown";
  let route = g.composio.route ?? "unknown";
  if (route === "unknown") {
    if (g.composio.managedAuth === "available") route = "managed_oauth";
    else if (authType === "oauth2") route = "own_oauth_app";
    else if (authType === "api_key" || authType === "basic") route = "user_api_key";
    else if (authType === "no_api") route = "no_api_workaround";
  }
  return { authType, toolkit, route, plain: g.access?.plain || ROUTE[route].text, mcpServer: g.access?.mcpServer ?? null, toolkitUrl: g.composio.toolkitUrl ?? null };
}

/**
 * What the live agent is for, shown on the home and method pages. Its main job is apps Composio
 * does not support yet; the other three cases are covered too, more briefly.
 */
export const COVERAGE_MAIN = {
  title: "Apps Composio doesn’t support yet",
  text: "This is what the agent is built for. It checks Composio’s app list live. If the app isn’t there, it works out how to add the app to Composio yourself, and writes the steps.",
  gets: [
    "How the app signs users in: OAuth, an API key, or a password",
    "Whether the app has an MCP server you can plug in",
    "The steps to add it to Composio as your own toolkit",
    "Which approvals you need, and how long they take",
  ],
};

export const COVERAGE: { title: string; text: string; tone: "easy" | "moderate" | "hard" | "gated" }[] = [
  {
    title: "Apps Composio already supports",
    text: "The quick path: whether you need your own app, which permissions trigger a review, and how long approval takes.",
    tone: "easy",
  },
  {
    title: "Apps that use API keys, not OAuth",
    text: "No app to register. The guide shows where each user creates their key and which permissions to give it.",
    tone: "easy",
  },
  {
    title: "Apps with no public API",
    text: "The agent says so plainly and lists the workarounds (webhooks, Zapier, exports). No guide can create an API that doesn’t exist.",
    tone: "gated",
  },
];
