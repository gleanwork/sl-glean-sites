/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GLEAN_INSTANCE?: string;
  readonly VITE_GLEAN_BACKEND_HOST?: string;
  readonly VITE_GLEAN_APP_DOMAIN: string;
  readonly VITE_GLEAN_OAUTH_CLIENT_ID?: string;
  readonly VITE_GLEAN_OAUTH_AUTHORIZE_URL?: string;
  readonly VITE_GLEAN_OAUTH_TOKEN_URL?: string;
  readonly VITE_GLEAN_OAUTH_REDIRECT_URI?: string;
  readonly VITE_AGENT_API_BASE?: string;
  readonly VITE_TABLE_AGENT_ID?: string;
  readonly VITE_METRIC_AGENT_ID?: string;
  readonly VITE_FREE_TEXT_AGENT_ID?: string;
  readonly VITE_NUMBERED_LIST_AGENT_ID?: string;
  readonly VITE_BULLETED_LIST_AGENT_ID?: string;
  readonly VITE_TILED_LIST_AGENT_ID?: string;
  readonly VITE_BAR_GRAPH_AGENT_ID?: string;
  readonly VITE_PIE_CHART_AGENT_ID?: string;
  readonly VITE_LINE_GRAPH_AGENT_ID?: string;
  readonly VITE_DOCUMENT_LIST_AGENT_ID?: string;
  readonly VITE_TICKET_LIST_AGENT_ID?: string;
  readonly VITE_ACTIVITY_FEED_AGENT_ID?: string;
  readonly VITE_PEOPLE_GRID_AGENT_ID?: string;
  readonly VITE_AI_ELEMENT_BUILDER_AGENT_ID?: string;
  readonly VITE_AI_SITE_BUILDER_AGENT_ID?: string;
  readonly VITE_DEV_USER_ID?: string;
  readonly VITE_DEV_USER_EMAIL?: string;
  readonly VITE_DEV_USER_NAME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
