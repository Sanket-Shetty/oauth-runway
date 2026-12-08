/**
 * Live, credential-free checks an agent can run against a provider.
 *
 * None of these create anything or send secrets. They answer:
 *  - Does the documented authorize endpoint exist and speak OAuth?
 *  - Does the provider publish OAuth/OIDC discovery metadata (PKCE methods, endpoints)?
 *  - Is a docs / console URL alive, and does it sit behind a login wall?
 */

export type ProbeResult = {
  name: string;
  method: string;
  result: string;
  status: "pass" | "fail" | "inconclusive";
  date: string;
};

const UA = "oauth-runway-probe/1.0 (+https://github.com/Sanket-Shetty/oauth-runway)";
const today = () => new Date().toISOString().slice(0, 10);

async function timedFetch(url: string, init: RequestInit = {}, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { "user-agent": UA, accept: "text/html,application/json;q=0.9,*/*;q=0.8", ...(init.headers || {}) },
    });
  } finally {
    clearTimeout(t);
  }
}

function snippet(text: string, n = 220) {
  return text.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
}

const OAUTH_ERROR_HINTS = [
  "client_id", "invalid_client", "invalid_request", "unauthorized_client", "redirect_uri",
  "redirect uri", "application", "app not found", "oauth", "error=", "authorization",
];

/**
 * Hit the authorize endpoint with a fake client_id. A real OAuth server answers
 * with a recognisable error (or a redirect to a login page that carries the
 * params); a wrong URL usually 404s.
 */
export async function probeAuthorize(authorizeUrl: string, scope?: string): Promise<ProbeResult> {
  const u = new URL(authorizeUrl);
  u.searchParams.set("client_id", "oauth-runway-probe-invalid");
  u.searchParams.set("redirect_uri", "https://example.com/oauth/callback");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", "probe");
  if (scope) u.searchParams.set("scope", scope);
  const method = `GET ${u.toString()} (fake client_id, redirects not followed)`;
  try {
    const res = await timedFetch(u.toString(), { redirect: "manual" });
    const loc = res.headers.get("location");
    let body = "";
    try { body = await res.text(); } catch { /* ignore */ }
    const text = (snippet(body) + " " + (loc || "")).toLowerCase();
    const looksOauth = OAUTH_ERROR_HINTS.some((h) => text.includes(h));
    let status: ProbeResult["status"] = "inconclusive";
    if (res.status === 404 || res.status >= 500) status = "fail";
    else if (looksOauth || (res.status >= 300 && res.status < 400 && loc)) status = "pass";
    const result = `HTTP ${res.status}` +
      (loc ? `; redirects to ${loc.slice(0, 180)}` : "") +
      (body ? `; body: "${snippet(body, 160)}"` : "") +
      (status === "pass" ? " → endpoint is live and handles OAuth requests" :
        status === "fail" ? " → endpoint missing or erroring; documented URL may be wrong" :
          " → reachable but response did not clearly identify an OAuth server");
    return { name: "Authorize endpoint responds", method, result, status, date: today() };
  } catch (e) {
    return { name: "Authorize endpoint responds", method, result: `Request failed: ${(e as Error).message}`, status: "inconclusive", date: today() };
  }
}

/** Look for RFC 8414 / OIDC discovery documents on the given origins. */
export async function probeDiscovery(origins: string[]): Promise<ProbeResult> {
  const tried: string[] = [];
  for (const origin of origins) {
    for (const path of ["/.well-known/openid-configuration", "/.well-known/oauth-authorization-server"]) {
      const url = origin.replace(/\/$/, "") + path;
      tried.push(url);
      try {
        const res = await timedFetch(url, { headers: { accept: "application/json" } }, 8000);
        if (!res.ok) continue;
        const j = await res.json().catch(() => null);
        if (!j || !j.authorization_endpoint) continue;
        const pkce = j.code_challenge_methods_supported ? `PKCE methods: ${j.code_challenge_methods_supported.join(", ")}` : "PKCE methods not advertised";
        const scopes = Array.isArray(j.scopes_supported) ? `; ${j.scopes_supported.length} scopes advertised` : "";
        return {
          name: "OAuth discovery metadata",
          method: `GET ${url}`,
          result: `Found. authorization_endpoint=${j.authorization_endpoint}; token_endpoint=${j.token_endpoint}; ${pkce}${scopes}`,
          status: "pass",
          date: today(),
        };
      } catch { /* try next */ }
    }
  }
  return {
    name: "OAuth discovery metadata",
    method: `GET ${tried.join(", ")}`,
    result: "No discovery document found. Endpoints and PKCE support must come from docs, not metadata.",
    status: "inconclusive",
    date: today(),
  };
}

/** Is a page alive, and does it bounce an anonymous visitor to a login page? */
export async function probePage(url: string, label: string): Promise<ProbeResult> {
  try {
    const res = await timedFetch(url, { redirect: "follow" });
    const final = res.url;
    const body = await res.text().catch(() => "");
    const lower = (final + " " + snippet(body, 2000)).toLowerCase();
    const loginWall = /(sign ?in|log ?in|signin|login|accounts\.|auth0|sso)/.test(new URL(final).pathname + new URL(final).host) ||
      /(sign in to continue|log in to continue|please sign in)/.test(lower);
    const status: ProbeResult["status"] = res.ok ? "pass" : res.status === 404 ? "fail" : "inconclusive";
    return {
      name: `${label} reachable`,
      method: `GET ${url}`,
      result: `HTTP ${res.status}${final !== url ? `, landed on ${final.slice(0, 160)}` : ""}${loginWall ? " — requires sign-in (agent cannot proceed past this without you)" : ""}`,
      status,
      date: today(),
    };
  } catch (e) {
    return { name: `${label} reachable`, method: `GET ${url}`, result: `Request failed: ${(e as Error).message}`, status: "inconclusive", date: today() };
  }
}

/**
 * Call an API endpoint with no credentials. A real API refuses with 401/403 and often names its
 * login method (WWW-Authenticate: Bearer / Basic), which tells us how a product must sign in.
 */
export async function probeApi(url: string): Promise<ProbeResult> {
  const method = `GET ${url} (no credentials)`;
  try {
    const res = await timedFetch(url, { redirect: "manual", headers: { accept: "application/json" } });
    const www = res.headers.get("www-authenticate");
    const type = res.headers.get("content-type") || "";
    const body = await res.text().catch(() => "");
    const looksJson = /json/.test(type) || /^\s*[{[]/.test(body);
    const authHint = www ? ` WWW-Authenticate: ${www.slice(0, 120)}.` : "";
    const msg = looksJson ? ` Body: ${snippet(body, 160)}` : "";
    let status: ProbeResult["status"] = "inconclusive";
    let verdict = "";
    if (res.status === 401 || res.status === 403) {
      status = "pass";
      verdict = "The API is live and requires credentials.";
    } else if (res.status === 404) {
      status = "fail";
      verdict = "Not found: this is probably not the API base URL.";
    } else if (res.ok && looksJson) {
      status = "pass";
      verdict = "The API answered without credentials (public endpoint).";
    } else {
      verdict = res.status >= 300 && res.status < 400 ? `Redirected to ${res.headers.get("location")?.slice(0, 120) ?? "another page"}.` : "Answer does not look like an API.";
    }
    return { name: "API answers without credentials?", method, result: `HTTP ${res.status}. ${verdict}${authHint}${msg}`, status, date: today() };
  } catch (e) {
    return { name: "API answers without credentials?", method, result: `Request failed: ${(e as Error).message}`, status: "inconclusive", date: today() };
  }
}
