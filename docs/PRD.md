# Glean Sites — Product Requirements Document

> **Note:** This PRD is a historical planning document from the early design phase.
> The actual implementation differs significantly from what is described here:
> the stack is **Vite + React + React Router** (not Next.js), the backend uses
> **AWS Lambda + API Gateway** (not Next.js API routes), and the data type list
> has expanded to 14 types (no kanban). Refer to the root `README.md` and
> `docs/deployment-guide.md` for current architecture and setup.

**Version:** 0.1.0 (Draft)
**Date:** February 6, 2026
**Status:** Historical — see note above

---

## 1. Executive Summary

**Glean Sites** is a standalone web application built on top of **Glean** as a platform. It enables enterprise users to create, customize, and share dynamic **Sites** — interactive dashboards composed of visual elements (tables, kanban boards, charts, tiles, etc.) whose data is pulled in real-time from Glean's permission-aware enterprise knowledge base.

Unlike Glean's native app (`app.glean.com`), Glean Sites provides a **visual, layout-driven experience** where users compose structured queries, and the platform transforms Glean's AI responses into rich, typed visualizations. Each Site is a reusable template: when shared, colleagues see the same layout and instructions, but the **data populates uniquely per user** based on their Glean access permissions and enterprise context.

---

## 2. Problem Statement

Enterprise knowledge is scattered across dozens of tools. Glean already aggregates and searches this knowledge — but consuming it requires conversational prompting and reading text responses. There is no way to:

- **Compose** a multi-faceted enterprise data view on a single page
- **Visualize** Glean's knowledge in structured formats (kanban, charts, tables)
- **Templatize** useful queries so teams can reuse them with different parameters
- **Share** a layout where each person sees their own permission-scoped data

Glean Sites solves this by turning Glean into a **visual data platform**.

---

## 3. Target Users

| Persona | Use Case |
|---|---|
| **Team Lead / Manager** | Build a Site showing team OKR status (kanban), upcoming deadlines (table), and key docs (tiles). Share with the team. |
| **Sales Rep** | Run a "Customer 360" Site with `[[customer name]]` variable — pulls account notes, recent emails, open tickets into one view. |
| **Engineer** | Create a Site tracking open PRs (table), on-call schedule (list), and deployment status (tiles). |
| **Executive** | Use a published "Company Pulse" Site with org-wide metrics, key updates, and cross-team visibility. |
| **Anyone** | Browse published demo Sites on the landing page and fork them for personal use. |

---

## 4. Core Concepts

### 4.1 Sites
A **Site** is a single-page layout composed of up to **20 elements**. Each Site has:
- A name and optional description
- A set of **variables** (with optional defaults)
- An ordered collection of **elements** arranged on a grid
- Metadata: author, created/updated timestamps, published status

### 4.2 Elements
An **Element** is a single visual unit within a Site. Each element has:
- An **instruction** (the prompt/query sent to Glean)
- A **data type** (how the result is rendered — e.g., table, kanban, chart)
- A **data type explanation** (natural language formatting guidance, concatenated into the prompt)
- Optional **custom configuration** per data type (e.g., column names for tables, axis labels for charts)
- **Dimensions** (width, height) on the grid
- **Position** (x, y) on the grid — draggable
- An individual **refresh** capability
- Ability to be **copied** between Sites

### 4.3 Variables
Variables use the `[[ ]]` syntax (e.g., `[[customer name]]`, `[[department]]`, `[[date range]]`).
- Declared at the Site level with optional default values
- Substituted into element instructions before prompts are sent to Glean
- The same variable can appear in multiple elements' instructions
- When a user runs a Site (especially a published one), they are prompted to fill in all variables at the start

### 4.4 Data Types
Each data type defines:
- **Allowed configuration values** (specific to the type)
- A **natural language explanation** section (appended to the prompt so the LLM knows how to format its response)
- A **JSON schema** for the expected response structure
- A **parser** to extract structured data from Glean's response
- A **renderer** (React component) for visualization

**Supported Data Types:**

| Data Type | Configuration | Visualization |
|---|---|---|
| **Free Text** | None | Markdown-rendered rich text |
| **Table** | Column names, sortable flag | Structured data table with headers |
| **Kanban** | Column/category names | Cards organized in draggable columns |
| **Numbered List** | None | Ordered list items |
| **Bulleted List** | None | Unordered list items |
| **Tiled List** (Squared) | Tile label field | Grid of named square tiles |
| **Bar Graph** | X-axis name, Y-axis name | Vertical/horizontal bar chart |
| **Pie Chart** | Max values, value/label names | Pie/donut chart with legend |
| **Line Graph** | X-axis name, Y-axis name | Line chart with data points |

### 4.5 Publishing & Sharing
- Sites can be **Published** — making them discoverable by other users
- Publishing shares the **instructions and layout**, NOT the data
- When another user runs a published Site, Glean retrieves **their** data (permission-aware)
- Users can **fork** a published Site into their own collection to customize
- The landing page features curated **demo dashboards** showcasing various use cases

---

## 5. User Flows

### 5.1 Create a New Site
```
Landing Page → "New Site" button
    → Site Builder (empty canvas)
    → Add elements via "Add Element" panel:
        1. Write instruction (prompt text)
        2. Select data type from dropdown
        3. Configure data type specifics (if applicable)
        4. Optionally add [[ ]] variables in the instruction
    → Variables auto-detected and listed at the top
    → Drag/resize elements on the grid
    → Save Site
```

### 5.2 Run a Site
```
My Sites → Select a Site
    → If variables exist: Variable input form appears first
        → Fill in values (or use defaults)
        → Click "Run"
    → All elements execute their prompts concurrently
    → Loading states per element
    → Results render in their respective data type visualizations
    → User can refresh individual elements or all at once
```

### 5.3 Auto-Generate a Site
```
Landing Page → "Generate Site" (or magic wand)
    → User provides a free-form instruction + optional data type hint
    → Glean determines:
        - The ideal instruction breakdown
        - The best data type for each piece
        - Relevant variables
    → A full Site is generated with multiple elements
    → User reviews, edits, saves, or discards
```

### 5.4 Publish & Share
```
My Sites → Site → "Publish" button
    → Site becomes discoverable in the "Published Sites" gallery
    → Other users can:
        → Run it (with their own data)
        → Fork it (copy to their collection for editing)
```

### 5.5 Embedded Glean Chat
```
Any page in Glean Sites
    → Floating chat icon (Glean WebSDK)
    → Opens Glean Assistant overlay
    → Users can ask ad-hoc questions
    → Context-aware to the current Site (stretch goal)
```

---

## 6. Technical Architecture

### 6.1 High-Level Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                    COMMAND CENTER (Next.js)                   │
│                                                              │
│  ┌────────────────────────────────────────────────────────┐  │
│  │                    FRONTEND (React)                     │  │
│  │  ┌──────────┐ ┌──────────┐ ┌────────┐ ┌────────────┐  │  │
│  │  │  Landing  │ │  Site    │ │  Site  │ │  Published │  │  │
│  │  │  Page     │ │  Builder │ │ Viewer │ │  Gallery   │  │  │
│  │  └──────────┘ └──────────┘ └────────┘ └────────────┘  │  │
│  │                      │                                  │  │
│  │  ┌───────────────────┴───────────────────────────────┐  │  │
│  │  │            Element Renderers (9 types)             │  │  │
│  │  │  FreeText │ Table │ Kanban │ Lists │ Charts │ Tiles│  │  │
│  │  └───────────────────────────────────────────────────┘  │  │
│  │                      │                                  │  │
│  │  ┌───────────────────┴──────────┐  ┌────────────────┐  │  │
│  │  │  State Management (Zustand)  │  │ Glean WebSDK   │  │  │
│  │  │  - Site state                │  │ (Chat Widget)  │  │  │
│  │  │  - Element state             │  │                │  │  │
│  │  │  - Variable state            │  └────────────────┘  │  │
│  │  └──────────────────────────────┘                       │  │
│  └─────────────────────┬──────────────────────────────────┘  │
│                        │ HTTP                                 │
│  ┌─────────────────────┴──────────────────────────────────┐  │
│  │               BACKEND (historical plan)                 │  │
│  │                                                         │  │
│  │  ┌─────────────────┐  ┌──────────────────────────────┐  │  │
│  │  │  /api/glean/    │  │  /api/sites/                 │  │  │
│  │  │  chat           │  │  CRUD operations             │  │  │
│  │  │                 │  │  Publish/Unpublish           │  │  │
│  │  │  - Prompt       │  │  Fork                        │  │  │
│  │  │    assembly     │  │                              │  │  │
│  │  │  - Variable     │  │  Storage:                    │  │  │
│  │  │    substitution │  │  Phase 1: localStorage (FE)  │  │  │
│  │  │  - Response     │  │  Phase 2: DynamoDB (AWS)     │  │  │
│  │  │    parsing      │  │                              │  │  │
│  │  └────────┬────────┘  └──────────────────────────────┘  │  │
│  │           │                                              │  │
│  └───────────┼──────────────────────────────────────────────┘  │
│              │                                                │
└──────────────┼────────────────────────────────────────────────┘
               │ HTTPS (Chat API)
┌──────────────┴────────────────────────────────────────────────┐
│                    GLEAN PLATFORM                              │
│                                                                │
│  ┌──────────────────┐  ┌──────────────────────────────────┐   │
│  │  Glean Assistant  │  │  Enterprise Knowledge Base        │   │
│  │  (Chat API)       │  │  - Docs, wikis, tickets          │   │
│  │                   │  │  - Emails, messages               │   │
│  │  Permission-aware │  │  - Code repos                     │   │
│  │  Per-user scoping │  │  - 100+ data sources              │   │
│  └──────────────────┘  └──────────────────────────────────┘   │
└────────────────────────────────────────────────────────────────┘
```

### 6.2 Technology Stack

| Layer | Technology | Rationale |
|---|---|---|
| **Framework** | Next.js 15 (App Router) | SSR for landing/SEO, API routes for backend, excellent React DX |
| **Language** | TypeScript (strict) | Type safety across the full stack — critical for data type schemas |
| **Styling** | Tailwind CSS 4 + shadcn/ui | Rapid development, consistent design system, accessible components |
| **State** | Zustand | Lightweight, minimal boilerplate, excellent for complex dashboard state |
| **Grid Layout** | react-grid-layout | Dashboard-style drag-and-resize, responsive breakpoints, battle-tested |
| **Charts** | Recharts | React-native charting, clean API, supports bar/pie/line |
| **Rich Text** | react-markdown + remark-gfm | Render Glean's markdown responses with GFM table support |
| **Kanban** | @dnd-kit/core | Modern drag-and-drop, accessible, composable |
| **Glean API** | @gleanwork/api-client | Official TypeScript SDK for Chat API calls |
| **Glean Chat UI** | Glean WebSDK | Embedded chat widget via `window.EmbeddedSearch.renderChat()` |
| **Storage (Phase 1)** | localStorage + Zustand persist | Zero-infrastructure local development |
| **Storage (Phase 2)** | AWS DynamoDB | Serverless, scalable, schema-flexible document store |
| **Auth (Phase 2)** | AWS Cognito + Glean SSO | Enterprise SSO, maps to Glean user identity |
| **Hosting (Phase 2)** | AWS (Amplify or ECS) | Production deployment target |
| **Package Manager** | pnpm | Fast, disk-efficient, strict dependency resolution |
| **Testing** | Vitest + React Testing Library | Fast unit tests, component testing |

### 6.3 Glean Integration Strategy

**Dual transport: MCP for Chat, REST for Search**

The application uses two transports to communicate with Glean, both routed through a same-origin reverse proxy (`/glean-api/*` — Vite in dev, CloudFront in prod) because Glean does not return CORS headers.

**Chat-backed elements → MCP (`@modelcontextprotocol/sdk`)**

Chat requests use the Model Context Protocol via `StreamableHTTPClientTransport` running in the browser. The browser-side MCP client connects to `/glean-api/mcp/default` (proxied to Glean's MCP endpoint). This was chosen over the REST Chat API (`POST /rest/api/v1/chat`) because:
- The REST Chat API enforces ~0.5 req/s per user token — unusable for sites with 10+ elements running concurrently
- The MCP endpoint supports parallel tool calls with 2-5s latency per element
- The MCP SDK's `StreamableHTTPClientTransport` uses standard `fetch` + SSE, which works in browsers when routed through a same-origin proxy

The MCP client is a singleton per token with a 10-minute TTL, managed in `src/lib/glean/mcp-client.ts`.

**Search-backed elements → REST API**

Search, autocomplete, and people queries use Glean's REST API directly (`POST /glean-api/rest/api/v1/search`). The Search API does not have the same rate-limit constraints as Chat.

**Authentication flow:**
1. User authenticates to Glean Sites (Phase 1: API token config; Phase 2: Cognito/SSO + Glean OAuth)
2. Each API call includes the user's Glean token (must have `chat`, `search`, and `mcp` scopes)
3. Glean enforces permission-aware data access per user

**Prompt engineering approach (see Section 7 for details):**
- Each element's instruction is wrapped in a structured prompt template
- Data type specifications and formatting rules are injected
- Variables are substituted before sending
- Response format is enforced via JSON schema instructions
- Parsing extracts structured data from Glean's response

### 6.4 Glean WebSDK Integration

The Glean WebSDK provides an embedded chat widget on every page:

```html
<script defer src="https://{GLEAN_APP_DOMAIN}/embedded-search-latest.min.js"></script>
```

```javascript
window.EmbeddedSearch.renderChat(containerElement, {
  // Optional: applicationId for a custom agent
});
```

This gives users an always-available Glean Assistant overlay for ad-hoc questions, separate from the structured Site elements.

---

## 7. Prompt Engineering System

This is the **core differentiator** of Glean Sites. The system must achieve high determinism from the general Glean Assistant by constructing precise, structured prompts.

### 7.1 Prompt Template Structure

Every element prompt follows this template:

```
You are a data retrieval and formatting assistant integrated into an enterprise
dashboard system. Retrieve relevant enterprise data and return it in EXACTLY the
specified format.

## USER REQUEST
{element_instruction}

## OUTPUT FORMAT: {data_type_name}
{data_type_natural_language_explanation}

{custom_data_type_explanation_if_provided}

## RESPONSE RULES
1. Return ONLY valid JSON matching the schema below — no markdown fences,
   no commentary, no explanations outside the JSON structure.
2. If you cannot find relevant data, return the JSON structure with an empty
   data array and a "message" field explaining what was not found.
3. Populate data from the user's accessible enterprise knowledge.
4. Be concise in text values. Prefer factual data over summaries.

## JSON SCHEMA
{json_schema_for_data_type}
```

### 7.2 Data Type Schemas

Each data type has a strict JSON schema that Glean is instructed to follow:

**Free Text:**
```json
{
  "type": "free_text",
  "content": "Markdown-formatted text content here...",
  "sources": [{"title": "...", "url": "..."}]
}
```

**Table:**
```json
{
  "type": "table",
  "columns": ["Column A", "Column B", "Column C"],
  "rows": [
    ["value1", "value2", "value3"],
    ["value4", "value5", "value6"]
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

**Kanban:**
```json
{
  "type": "kanban",
  "columns": [
    {
      "name": "Column Name",
      "cards": [
        {"title": "Card title", "description": "Brief description", "metadata": "optional"}
      ]
    }
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

**Numbered List / Bulleted List:**
```json
{
  "type": "numbered_list" | "bulleted_list",
  "items": [
    {"text": "Item text", "subtext": "Optional detail"}
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

**Tiled List:**
```json
{
  "type": "tiled_list",
  "tiles": [
    {"label": "Tile Name", "value": "Key info or metric", "color": "optional hex"}
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

**Bar Graph:**
```json
{
  "type": "bar_graph",
  "xAxis": "X Axis Label",
  "yAxis": "Y Axis Label",
  "data": [
    {"label": "Category", "value": 42}
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

**Pie Chart:**
```json
{
  "type": "pie_chart",
  "data": [
    {"label": "Segment", "value": 42}
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

**Line Graph:**
```json
{
  "type": "line_graph",
  "xAxis": "X Axis Label",
  "yAxis": "Y Axis Label",
  "series": [
    {
      "name": "Series Name",
      "data": [{"x": "Jan", "y": 10}, {"x": "Feb", "y": 20}]
    }
  ],
  "sources": [{"title": "...", "url": "..."}]
}
```

### 7.3 Response Parsing Strategy

Because LLM responses are not 100% deterministic, the parser must be resilient:

1. **JSON extraction:** Strip markdown code fences if present, find the first `{` to last `}` 
2. **Schema validation:** Validate against the expected data type schema using Zod
3. **Graceful degradation:** If JSON parsing fails, attempt to render as free text with an error indicator
4. **Retry logic:** If the response is malformed, retry once with a more explicit formatting instruction appended
5. **Source attribution:** Extract `sources` array for citation display

### 7.4 Auto-Generation Prompt

When a user provides a free-form instruction and asks for auto-generation:

```
You are a dashboard designer. Given the user's request, design a dashboard layout.

USER REQUEST: {user_instruction}

AVAILABLE DATA TYPES: free_text, table, kanban, numbered_list, bulleted_list,
tiled_list, bar_graph, pie_chart, line_graph

RESPOND with a JSON array of elements, each with:
- "instruction": the specific data query for this element
- "data_type": one of the available types
- "data_type_config": any configuration for the chosen type
- "suggested_width": 1-4 (grid columns)
- "suggested_height": 1-3 (grid rows)

Design 3-8 elements that together create a comprehensive view of the user's request.
Vary the data types for visual diversity. Identify any [[variables]] that would
make this dashboard reusable.
```

---

## 8. Data Model

### 8.1 Site

```typescript
interface Site {
  id: string;                    // UUID
  name: string;
  description?: string;
  variables: Variable[];
  elements: Element[];
  layout: LayoutItem[];          // react-grid-layout positions
  author: {
    id: string;
    name: string;
  };
  published: boolean;
  publishedAt?: string;          // ISO timestamp
  createdAt: string;
  updatedAt: string;
  forkedFrom?: string;           // Original Site ID if forked
}
```

### 8.2 Element

```typescript
interface Element {
  id: string;                    // UUID
  instruction: string;           // The prompt text (may contain [[variables]])
  dataType: DataType;
  dataTypeConfig: DataTypeConfig; // Type-specific configuration
  customExplanation?: string;    // User's custom data type explanation
  lastResult?: ElementResult;    // Cached last run result
  lastRunAt?: string;
}
```

### 8.3 Variable

```typescript
interface Variable {
  id: string;
  name: string;                  // e.g., "customer name" (without brackets)
  defaultValue?: string;
  description?: string;          // Hint text for the input form
}
```

### 8.4 Data Type Enums and Configs

```typescript
type DataType =
  | 'free_text'
  | 'table'
  | 'kanban'
  | 'numbered_list'
  | 'bulleted_list'
  | 'tiled_list'
  | 'bar_graph'
  | 'pie_chart'
  | 'line_graph';

type DataTypeConfig =
  | FreeTextConfig
  | TableConfig
  | KanbanConfig
  | ListConfig
  | TiledListConfig
  | BarGraphConfig
  | PieChartConfig
  | LineGraphConfig;

interface TableConfig {
  columns?: string[];            // User-defined column names
  sortable?: boolean;
}

interface KanbanConfig {
  columnNames?: string[];        // Category/column names
}

interface BarGraphConfig {
  xAxisLabel?: string;
  yAxisLabel?: string;
  orientation?: 'vertical' | 'horizontal';
}

interface PieChartConfig {
  maxSlices?: number;
  showLegend?: boolean;
}

interface LineGraphConfig {
  xAxisLabel?: string;
  yAxisLabel?: string;
}

// ... etc.
```

### 8.5 Element Result

```typescript
interface ElementResult {
  success: boolean;
  data: any;                     // Parsed JSON matching the data type schema
  rawResponse: string;           // Original Glean response (for debugging)
  sources: Source[];
  error?: string;
  timestamp: string;
}

interface Source {
  title: string;
  url: string;
}
```

---

## 9. UI/UX Design Principles

### 9.1 Design Language
- **Clean and modern** — think Notion meets Grafana
- **Dark mode first** with light mode support (enterprise users increasingly prefer dark)
- **Card-based elements** with subtle borders and shadows
- **Generous whitespace** — not cramped, each element breathes
- **Consistent loading states** — skeleton loaders per element, not a global spinner

### 9.2 Layout
- **Landing page:** Hero section, demo Sites gallery, "Create New Site" CTA
- **Site Builder:** Full-screen canvas with left sidebar for element configuration
- **Site Viewer:** Full-screen grid with floating toolbar (refresh all, edit, share)
- **My Sites:** Card grid showing all saved Sites with preview thumbnails

### 9.3 Interaction Patterns
- **Drag-and-drop** element positioning (react-grid-layout)
- **Resize handles** on each element
- **Inline editing** of element instructions (click to edit)
- **Data type dropdown** with visual previews of each type
- **Variable auto-detection** from `[[ ]]` syntax in instructions
- **Element-level refresh** button (circular arrow icon)
- **Copy element** via context menu or button (copies to clipboard for cross-Site pasting)
- **Keyboard shortcuts** for power users (Cmd+S to save, Cmd+R to refresh all)

### 9.4 Responsive Behavior
- **Desktop-first** (primary use case is at-desk enterprise work)
- **react-grid-layout** responsive breakpoints for tablet
- Mobile: read-only stacked view (not a build surface)

---

## 10. Project Phases

### Phase 1: Local MVP (Current Focus)
**Goal:** Fully functional local application demonstrating the core concept.

- [ ] Project scaffolding (Next.js 15, Tailwind, shadcn/ui, TypeScript)
- [ ] Data type system (schemas, parsers, renderers for all 9 types)
- [ ] Prompt engineering engine (template assembly, variable substitution)
- [ ] Glean Chat API integration via TypeScript SDK
- [ ] Site Builder UI with drag-and-drop grid
- [ ] Site Viewer with concurrent element execution
- [ ] Variable system (auto-detection, input form, substitution)
- [ ] localStorage persistence for Sites
- [ ] Individual element refresh
- [ ] Copy/paste elements between Sites
- [ ] Landing page with demo Sites
- [ ] Glean WebSDK chat widget integration
- [ ] Basic error handling and retry logic

**Auth approach (Phase 1):** Single user, Glean API token stored in `.env.local`

### Phase 2: Multi-User & Publishing
**Goal:** Enable sharing and collaboration.

- [ ] User authentication (Glean SSO or API token-based)
- [ ] Server-side storage (DynamoDB)
- [ ] Publish/Unpublish flow
- [ ] Published Sites gallery
- [ ] Fork a published Site
- [ ] Per-user data isolation (Glean handles this via permissions)
- [ ] Site versioning

### Phase 3: Cloud Deployment
**Goal:** Production-ready AWS hosting.

- [ ] AWS infrastructure (Amplify or ECS + CloudFront)
- [ ] DynamoDB tables provisioned
- [ ] Cognito authentication
- [ ] CDN for static assets
- [ ] Monitoring and logging (CloudWatch)
- [ ] Rate limiting and usage tracking

### Phase 4: Advanced Features
- [ ] Auto-generate entire Sites from a single instruction
- [ ] Element-to-element linking (output of one feeds into another)
- [ ] Scheduled refresh (auto-refresh Sites on a timer)
- [ ] Export to PDF / image
- [ ] Collaborative editing (real-time cursors)
- [ ] Custom data type plugins

---

## 11. File Structure

```
command-center/
├── .cursor/
│   └── rules/
│       └── command-center.mdc           # Project rules & memory
├── docs/
│   └── PRD.md                           # This document
├── public/
│   └── demos/                           # Demo Site JSON definitions
├── src/
│   ├── app/                             # Next.js App Router
│   │   ├── layout.tsx                   # Root layout (dark mode, fonts, WebSDK script)
│   │   ├── page.tsx                     # Landing page
│   │   ├── sites/
│   │   │   ├── page.tsx                 # My Sites list
│   │   │   ├── new/
│   │   │   │   └── page.tsx             # New Site (empty builder)
│   │   │   └── [id]/
│   │   │       ├── page.tsx             # Site Viewer (run mode)
│   │   │       └── edit/
│   │   │           └── page.tsx         # Site Builder (edit mode)
│   │   ├── gallery/
│   │   │   └── page.tsx                 # Published Sites gallery
│   │   └── api/
│   │       └── glean/
│   │           └── chat/
│   │               └── route.ts         # Glean Chat API proxy
│   ├── components/
│   │   ├── ui/                          # shadcn/ui primitives
│   │   ├── layout/
│   │   │   ├── Header.tsx
│   │   │   ├── Footer.tsx
│   │   │   └── GleanChatWidget.tsx      # WebSDK chat overlay
│   │   ├── site/
│   │   │   ├── SiteBuilder.tsx          # Build/edit mode canvas
│   │   │   ├── SiteViewer.tsx           # Run mode canvas
│   │   │   ├── SiteCard.tsx             # Site preview card (for lists)
│   │   │   ├── ElementCard.tsx          # Element wrapper (drag, resize, refresh)
│   │   │   ├── ElementEditor.tsx        # Element config panel
│   │   │   ├── VariableForm.tsx         # Variable input at Site run
│   │   │   └── DataTypeSelector.tsx     # Data type dropdown with previews
│   │   └── elements/                    # One renderer per data type
│   │       ├── FreeTextRenderer.tsx
│   │       ├── TableRenderer.tsx
│   │       ├── KanbanRenderer.tsx
│   │       ├── NumberedListRenderer.tsx
│   │       ├── BulletedListRenderer.tsx
│   │       ├── TiledListRenderer.tsx
│   │       ├── BarGraphRenderer.tsx
│   │       ├── PieChartRenderer.tsx
│   │       ├── LineGraphRenderer.tsx
│   │       └── index.ts                 # Registry: dataType → Component
│   ├── lib/
│   │   ├── glean/
│   │   │   ├── client.ts               # Glean API client wrapper
│   │   │   ├── prompts.ts              # Prompt template assembly
│   │   │   └── parsers.ts              # Response JSON extraction + validation
│   │   ├── data-types/
│   │   │   ├── registry.ts             # Data type definitions + schemas
│   │   │   ├── schemas.ts              # Zod schemas per data type
│   │   │   └── explanations.ts         # Natural language explanations per type
│   │   ├── store/
│   │   │   ├── site-store.ts           # Current Site state (Zustand)
│   │   │   └── app-store.ts            # Global app state (Zustand)
│   │   ├── types/
│   │   │   ├── site.ts                 # Site, Element, Variable interfaces
│   │   │   ├── data-types.ts           # DataType enum, configs, results
│   │   │   └── glean.ts                # Glean API request/response types
│   │   └── utils/
│   │       ├── variables.ts            # [[ ]] detection and substitution
│   │       ├── storage.ts              # Persistence abstraction layer
│   │       └── id.ts                   # UUID generation
│   └── styles/
│       └── globals.css                  # Tailwind base + custom styles
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── tailwind.config.ts
├── next.config.ts
├── .env.local.example                   # Template for env vars
└── README.md
```

---

## 12. Key Technical Decisions

### 12.1 Why Next.js over Vite SPA
- **SSR** for the landing page and gallery (SEO, performance)
- **API Routes** for Glean API proxy (keeps tokens server-side)
- **File-based routing** maps cleanly to the app's page structure
- **Streaming SSR** for progressive loading of heavy pages
- Vite SPA would require a separate backend service

### 12.2 Why Zustand over Redux/Context
- Minimal boilerplate for complex nested state (Sites → Elements → Results)
- Built-in `persist` middleware for localStorage
- Selective subscriptions prevent unnecessary re-renders in the grid
- No Provider wrapper needed

### 12.3 Why react-grid-layout
- Purpose-built for dashboard grids with drag and resize
- Supports responsive breakpoints
- Persists layout as serializable JSON (easy to save)
- Battle-tested (used by Grafana, Apache Superset)

### 12.4 Why Recharts over D3/Chart.js
- First-class React components (declarative, composable)
- Supports all three chart types needed (bar, pie, line)
- Responsive by default
- Lower learning curve than D3 for this scope

### 12.5 Why localStorage (Phase 1)
- Zero-infrastructure — instant local development
- Zustand's `persist` middleware makes this trivial
- Easy to swap for DynamoDB later via the storage abstraction layer
- Sites export/import as JSON for backup and sharing

---

## 13. Non-Functional Requirements

| Requirement | Target |
|---|---|
| **Element load time** | < 5s per element (Glean API response time is the bottleneck) |
| **Concurrent elements** | Run all elements in parallel (up to 20) |
| **Grid responsiveness** | Smooth 60fps drag and resize |
| **Persistence** | Sites auto-save on every change (debounced) |
| **Error resilience** | Individual element failures don't break the Site |
| **Accessibility** | WCAG 2.1 AA (keyboard navigation, screen reader labels) |
| **Browser support** | Chrome, Firefox, Safari, Edge (latest 2 versions) |

---

## 14. Open Questions

> These require discussion before or during implementation.

1. **Example repo access:** The `smkauf2/glean-tile` repository returned a 404. Can it be cloned locally or shared via another method?

2. **Glean authentication for Phase 1:** Should the app use a single API token (configured in `.env.local`) or should there be a simple token input in the UI so different users can test with their own tokens?

3. **Rate limiting:** What are the Glean Chat API rate limits? Should we implement client-side queuing if a Site has 20 elements executing simultaneously?

4. **Response format reliability:** How reliably does Glean Assistant return valid JSON when instructed? Should we invest heavily in fallback parsing, or is prompt engineering sufficient for > 95% success?

5. **Data type extensibility:** Should the data type system be plugin-based from the start (allowing future custom types), or is the fixed set of 9 sufficient for Phase 1?

6. **WebSDK auth:** Does the Glean WebSDK embedded chat require separate authentication, or can it inherit from the same API token?

7. **Streaming vs. blocking:** Should element results stream in (partial rendering as Glean responds) or wait for the full response before rendering?

8. **Site auto-generation scope:** Is the "auto-generate entire Site" feature a Phase 1 requirement, or can it wait for Phase 2/4?

---

## 15. Success Metrics

| Metric | Phase 1 Target |
|---|---|
| A user can create, save, and run a Site with 5+ elements | ✓ |
| All 9 data types render correctly from Glean data | ✓ |
| Variables work across elements in a single Site | ✓ |
| Elements can be refreshed individually | ✓ |
| Published Sites show different data per user (Phase 2) | — |
| Landing page with 3+ demo Sites | ✓ |
| Glean WebSDK chat widget functional | ✓ |

---

*This is a living document. It will be updated as decisions are made and the project evolves.*
