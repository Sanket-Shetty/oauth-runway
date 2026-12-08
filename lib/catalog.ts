/**
 * The target library: 100 OAuth apps agent builders ask for most.
 * `managed` mirrors Composio's managed OAuth directory
 * (https://docs.composio.dev/toolkits/managed-auth, read 2026-12-08):
 * true  = Composio provides a shared OAuth app for at least one auth method
 * false = "requires own app" — the developer must register an OAuth app.
 * Apps with a curated guide are listed in data/guides; any other entry can be
 * generated live by the agent.
 */
export type CatalogEntry = { name: string; slug: string; website: string; category: string; managed: boolean };

const raw: [string, string, string, boolean][] = [
  // name, website, category, managed
  ["GitHub", "github.com", "Developer tools", true],
  ["Slack", "slack.com", "Communication", true],
  ["Gmail (Google Workspace)", "gmail.com", "Email", true],
  ["Microsoft Outlook (Microsoft Graph)", "outlook.com", "Email", true],
  ["Shopify", "shopify.com", "Commerce", false],
  ["X (Twitter)", "x.com", "Social", false],
  ["LinkedIn", "linkedin.com", "Social", true],
  ["Salesforce", "salesforce.com", "CRM", true],
  ["Google Calendar", "calendar.google.com", "Productivity", true],
  ["Google Drive", "drive.google.com", "Files", true],
  ["Google Sheets", "sheets.google.com", "Productivity", true],
  ["Google Docs", "docs.google.com", "Productivity", true],
  ["Google Ads", "ads.google.com", "Marketing", true],
  ["Google Analytics", "analytics.google.com", "Analytics", true],
  ["YouTube", "youtube.com", "Social", true],
  ["Microsoft Teams", "teams.microsoft.com", "Communication", true],
  ["OneDrive", "onedrive.live.com", "Files", true],
  ["SharePoint", "sharepoint.com", "Files", true],
  ["Excel (Microsoft 365)", "office.com", "Productivity", true],
  ["Dynamics 365", "dynamics.microsoft.com", "CRM", true],
  ["HubSpot", "hubspot.com", "CRM", true],
  ["Notion", "notion.so", "Productivity", true],
  ["Jira", "atlassian.com/software/jira", "Project management", true],
  ["Confluence", "atlassian.com/software/confluence", "Knowledge", true],
  ["Linear", "linear.app", "Project management", true],
  ["Asana", "asana.com", "Project management", true],
  ["Trello", "trello.com", "Project management", true],
  ["Monday.com", "monday.com", "Project management", true],
  ["ClickUp", "clickup.com", "Project management", true],
  ["Airtable", "airtable.com", "Database", true],
  ["Dropbox", "dropbox.com", "Files", true],
  ["Box", "box.com", "Files", true],
  ["Zoom", "zoom.us", "Meetings", true],
  ["Calendly", "calendly.com", "Scheduling", true],
  ["Cal.com", "cal.com", "Scheduling", true],
  ["Discord", "discord.com", "Communication", true],
  ["Intercom", "intercom.com", "Support", true],
  ["Zendesk", "zendesk.com", "Support", true],
  ["Gorgias", "gorgias.com", "Support", true],
  ["Stripe", "stripe.com", "Payments", true],
  ["Square", "squareup.com", "Payments", true],
  ["QuickBooks", "quickbooks.intuit.com", "Accounting", true],
  ["FreshBooks", "freshbooks.com", "Accounting", true],
  ["Mailchimp", "mailchimp.com", "Marketing", true],
  ["Facebook Pages", "facebook.com", "Social", true],
  ["Instagram", "instagram.com", "Social", true],
  ["Meta Ads", "facebook.com/business", "Marketing", true],
  ["WhatsApp Business", "whatsapp.com", "Communication", true],
  ["Reddit", "reddit.com", "Social", true],
  ["Pinterest", "pinterest.com", "Social", true],
  ["TikTok Ads", "ads.tiktok.com", "Marketing", true],
  ["Figma", "figma.com", "Design", true],
  ["Canva", "canva.com", "Design", true],
  ["Miro", "miro.com", "Design", true],
  ["Attio", "attio.com", "CRM", true],
  ["Gong", "gong.io", "Sales", true],
  ["Greenhouse", "greenhouse.io", "Recruiting", true],
  ["Typeform", "typeform.com", "Forms", true],
  ["Todoist", "todoist.com", "Productivity", true],
  ["Bitbucket", "bitbucket.org", "Developer tools", true],
  ["GitLab", "gitlab.com", "Developer tools", true],
  ["Sentry", "sentry.io", "Developer tools", true],
  ["PagerDuty", "pagerduty.com", "Developer tools", true],
  ["Supabase", "supabase.com", "Developer tools", true],
  ["Webex", "webex.com", "Meetings", true],
  ["Zoho CRM", "zoho.com/crm", "CRM", true],
  ["Zoho Mail", "zoho.com/mail", "Email", true],
  ["Wrike", "wrike.com", "Project management", true],
  ["Basecamp", "basecamp.com", "Project management", true],
  ["Contentful", "contentful.com", "CMS", true],
  ["Eventbrite", "eventbrite.com", "Events", true],
  ["Twitch", "twitch.tv", "Social", true],
  // Require your own OAuth app on Composio
  ["Pipedrive", "pipedrive.com", "CRM", false],
  ["Xero", "xero.com", "Accounting", false],
  ["DocuSign", "docusign.com", "E-signature", false],
  ["PayPal", "paypal.com", "Payments", false],
  ["Spotify", "spotify.com", "Media", false],
  ["Webflow", "webflow.com", "CMS", false],
  ["Wix", "wix.com", "CMS", false],
  ["Squarespace", "squarespace.com", "CMS", false],
  ["WordPress.com", "wordpress.com", "CMS", false],
  ["BigCommerce", "bigcommerce.com", "Commerce", false],
  ["eBay", "ebay.com", "Commerce", false],
  ["Klaviyo", "klaviyo.com", "Marketing", false],
  ["Constant Contact", "constantcontact.com", "Marketing", false],
  ["Brevo", "brevo.com", "Marketing", false],
  ["LinkedIn Ads", "business.linkedin.com", "Marketing", false],
  ["Microsoft Advertising", "ads.microsoft.com", "Marketing", false],
  ["Snapchat", "snapchat.com", "Social", false],
  ["TikTok", "tiktok.com", "Social", false],
  ["Threads", "threads.net", "Social", false],
  ["Front", "front.com", "Support", false],
  ["Help Scout", "helpscout.com", "Support", false],
  ["ServiceNow", "servicenow.com", "IT service management", false],
  ["NetSuite", "netsuite.com", "ERP", false],
  ["Workday", "workday.com", "HR", false],
  ["Gusto", "gusto.com", "HR", false],
  ["Deel", "deel.com", "HR", false],
  ["Smartsheet", "smartsheet.com", "Project management", false],
  ["Vercel", "vercel.com", "Developer tools", false],
  ["Azure DevOps", "dev.azure.com", "Developer tools", false],
];

export function slugify(s: string) {
  return s.toLowerCase().replace(/\(.*?\)/g, "").replace(/\.com\b/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const SLUG_OVERRIDES: Record<string, string> = {
  "Gmail (Google Workspace)": "gmail",
  "Microsoft Outlook (Microsoft Graph)": "outlook",
  "X (Twitter)": "x-twitter",
};

export const CATALOG: CatalogEntry[] = raw.map(([name, website, category, managed]) => ({
  name,
  slug: SLUG_OVERRIDES[name] ?? slugify(name),
  website,
  category,
  managed,
}));

/** Names from Composio's managed directory, used by the live agent to answer "is there managed auth?" */
export const COMPOSIO_MANAGED = new Set(
  `Aircall, Airtable, Apaleo, Asana, Attio, Basecamp, Bitbucket, Blackbaud, Boldsign, Box, Cal, Calendly, Canva, Capsule CRM, ClickUp, Confluence, Contentful, Crowdin, Dart, Daytona, Dialpad, Discord, Discord Bot, Dropbox, Dub, Dynamics 365, Eventbrite, Excel, Exist, Facebook, Fathom, Figma, Freeagent, FreshBooks, GitHub, GitLab, Gmail, Gong, Google Ads, Google AdSense, Google Analytics, Google BigQuery, Google Business Profile, Google Calendar, Google Classroom, Google Docs, Google Drive, Google Maps, Google Meet, Google Photos, Google Search Console, Google Sheets, Google Slides, Google Super, Google Tasks, Gorgias, Greenhouse, Gumroad, Harvest, HubSpot, Hugging Face, Instagram, Intercom, Jira, Kit, Linear, LinkedIn, Linkhut, Mailchimp, Meta Ads, Microsoft 365, Microsoft Bookings, Microsoft Fabric, Microsoft OneNote, Microsoft Planner, Microsoft Power Bi, Microsoft PowerPoint, Microsoft Teams, Microsoft To Do, Microsoft Word, Miro, Monday, Moneybird, Mural, NotebookLM, Notion, Omnisend, OneDrive, Outlook, PagerDuty, Pinterest, Pinterest Ads, Prisma, Productboard, Pushbullet, QuickBooks, Reddit, Reddit Ads, Resend, Roam, Salesforce, Sentry, Servicem8, SharePoint, Shippo, Slack, Slackbot, Splitwise, Square, Stack Exchange, Stripe, Supabase, Ticketmaster, Ticktick, TikTok Ads, Timely, Todoist, Trello, Twitch, Typeform, WakaTime, Webex, WhatsApp, Wrike, Yandex, YNAB, YouTube, Zendesk, Zeplin, Zoho, Zoho Bigin, Zoho Books, Zoho Desk, Zoho Inventory, Zoho Invoice, Zoho Mail, Zoho Sign, Zoho WorkDrive, Zoom`
    .split(",").map((s) => s.trim().toLowerCase()),
);

export function composioManagedStatus(appName: string): "available" | "not_available" | "unknown" {
  const n = appName.toLowerCase().replace(/\(.*?\)/g, "").replace(/\.(com|io|app|so|co)$/, "").trim();
  if (COMPOSIO_MANAGED.has(n)) return "available";
  // fuzzy: first word match for multi-word names like "HubSpot CRM"
  for (const m of COMPOSIO_MANAGED) if (n === m || n.startsWith(m + " ")) return "available";
  return "unknown";
}
