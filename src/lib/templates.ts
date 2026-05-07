import type { SiteElement, SiteLayoutItem, Variable } from '@/lib/types/site';

// ─── Template Definition ─────────────────────────────────────────────────────
// Templates are static, read-only reference data. They are never stored in the
// Zustand store. When a user clicks "Use Template", a new Site is created as a
// copy with a fresh ID.

export interface Template {
  id: string;
  /** Stable DynamoDB UUID — used when seeding templates as real Sites */
  siteId: string;
  name: string;
  description: string;
  variables: Variable[];
  elements: SiteElement[];
  layout: SiteLayoutItem[];
}

// ─── 1. Customer 360 ─────────────────────────────────────────────────────────

const customer360: Template = {
  id: 'tpl-customer-360',
  siteId: 'b7d4a43a-4f14-4c46-b2ac-1fc90623d0ea',
  name: 'Customer 360',
  description: 'Comprehensive view of [[customer name]] across all enterprise touchpoints — CRM, support, sales engagement, Gong calls, documents, and team. Includes AI-synthesized health signals and prescriptive next-best-actions.',
  variables: [
    { id: 'v-cust', name: 'customer name', defaultValue: '', description: 'The customer or account name to look up' },
  ],
  elements: [
    // ── Row 0: KPI Metrics Bar ──────────────────────────────────────────────
    {
      id: 'c360-arr',
      title: 'ARR',
      instruction: 'What is the current ARR (Annual Recurring Revenue) from [[customer name]]? Search CRM opportunities for [[customer name]]. Only report your company\'s subscription revenue from this customer, not [[customer name]]\'s own company revenue.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value should be a dollar amount like "$1,500,000". If multiple amounts found, prefer the one labeled "ARR". Set trend to "up" only if growth is confirmed.',
    },
    {
      id: 'c360-stage',
      title: 'Deal Stage',
      instruction: 'What is the current deal stage for [[customer name]]\'s subscription in your CRM? Prioritize renewal opportunities over historical ones.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value should be the exact Salesforce stage name (e.g. "Closed Won", "Negotiation"). Include opportunity name in description.',
    },
    {
      id: 'c360-renewal',
      title: 'Renewal Date',
      instruction: 'When does [[customer name]]\'s Glean contract renew? Search Salesforce for renewal or subscription end date.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value should be YYYY-MM-DD. Include days remaining in description (e.g. "198 days remaining").',
    },
    {
      id: 'c360-deployment',
      title: 'Deployment & Growth',
      instruction: 'How many people are using Glean at [[customer name]]? Search Salesforce, deployment docs, CS notes, and Slack for user/seat counts. Also find [[customer name]]\'s total employee count for upsell context. Note: Salesforce "Seats" field is often 0 — cross-check other sources.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value should be user count (e.g. "3,200 users"). Description should compare to total company size (e.g. "3,200 of 185,000 employees"). Use "N/A" only if no source has a count.',
    },
    // ── Row 1: Account Overview + Next Best Actions ──────────────────────
    {
      id: 'c360-overview',
      title: 'Account Overview',
      instruction: 'Executive briefing on [[customer name]] as a Glean customer. Cover: industry, Glean products, contract value (Glean revenue only), competitors, risks, expansion opportunities, and recent sentiment.',
      dataType: 'free_text',
      dataTypeConfig: { type: 'free_text' },
      customExplanation: 'Include these 7 sections (use "No data found" if empty): ## Account Overview, ## Products & Deployment, ## Relationship Timeline (emphasize recent 6 months), ## Conversation Sentiment (past 90 days — name specific calls), ## Competitive Landscape (name competitors specifically), ## Risks & Action Items, ## Strategic Opportunities. Link to sources where possible.',
    },
    {
      id: 'c360-actions',
      title: 'Next Best Action',
      instruction: 'What are the 3-5 most important actions for the account team to take right now for [[customer name]]? Cross-reference: renewal timeline, open support tickets, call sentiment, Slack escalations, stakeholder engagement recency, and competitive mentions. Be specific — name people, tickets, and meetings.',
      dataType: 'numbered_list',
      dataTypeConfig: { type: 'numbered_list' },
      customExplanation: 'Each "text" should be a prescriptive action starting with a verb (e.g. "Schedule QBR with..."). "subtext" should explain why with evidence. "url" should link to source. Actions must span at least 3 categories: relationship, pipeline, support, competitive, strategic. Max 5 items.',
    },
    // ── Row 2: Health Pulse + Stakeholders ────────────────────────────────
    {
      id: 'c360-health-pulse',
      title: 'Account Health Pulse',
      instruction: 'Assess 6 health dimensions for [[customer name]]\'s account. Rate each as Healthy/Watch/Critical with evidence: (1) Engagement Recency — last meaningful interaction, (2) Support Health — open P1/P2 tickets, (3) Renewal Risk — time to renewal + churn signals, (4) Expansion Signals — deployment or usage expansion mentions, (5) Executive Alignment — last exec-to-exec interaction, (6) Competitive Threat — competitor mentions.',
      dataType: 'tiled_list',
      dataTypeConfig: { type: 'tiled_list' },
      customExplanation: 'Return exactly 6 tiles in order: "Engagement Recency", "Support Health", "Renewal Risk", "Expansion Signals", "Executive Alignment", "Competitive Threat". Value should be status + evidence (e.g. "Healthy — last call 3 days ago"). Colors: #10B981 Healthy, #F59E0B Watch, #EF4444 Critical. If no evidence, rate as "Watch" with "Insufficient data".',
    },
    {
      id: 'c360-stakeholders',
      title: 'Key Stakeholders',
      instruction: 'Who are the key stakeholders for [[customer name]]? Include both customer-side contacts and internal team members.',
      dataType: 'table',
      dataTypeConfig: { type: 'table', columns: ['Name', 'Title', 'Side', 'Role', 'Last Seen'] },
      customExplanation: '"Side" is "Customer" or "Internal". "Role" is their deal role (e.g. "Champion", "Account Owner"). "Last Seen" is YYYY-MM-DD. Use [Name](url) links where possible. Order customer contacts first.',
    },
    // ── Row 3: Risks + Engagement Trend + Pipeline Chart ────────────────────
    {
      id: 'c360-risks',
      title: 'Key Risks & Watch Items',
      instruction: 'What are the key risks and watch items for [[customer name]]? Look for open issues, negative sentiment, competitive mentions, and stale relationships.',
      dataType: 'bulleted_list',
      dataTypeConfig: { type: 'bulleted_list' },
      customExplanation: 'Each item: concise risk statement. Subtext: cite source. URL: link to ticket/thread. Order by severity. If none found, return "No active risks identified."',
    },
    {
      id: 'c360-engagement-trend',
      title: 'Engagement Trend',
      instruction: 'Chart recent engagement for [[customer name]]. Count interactions per month for the past 3 months.',
      dataType: 'line_graph',
      dataTypeConfig: { type: 'line_graph', xAxisLabel: 'Month', yAxisLabel: 'Touchpoints' },
      customExplanation: 'Single series "Touchpoints". y = integer count. Include months with 0 touchpoints. Only count items actually found.',
    },
    {
      id: 'c360-pipeline-chart',
      title: 'Pipeline by Stage',
      instruction: 'Search Salesforce opportunities for [[customer name]] and group by stage. Sum the dollar value per stage. Include open and recently closed (past 6 months).',
      dataType: 'pie_chart',
      dataTypeConfig: { type: 'pie_chart', maxSlices: 8 },
      customExplanation: 'Segment labels = Salesforce stage names. Values = dollar amounts as numbers (e.g. 137000 not "$137K"). Order by value descending.',
    },
    // ── Row 4: Open Opportunities + Recent Engagement ───────────────────────
    {
      id: 'c360-opportunities',
      title: 'Open Opportunities',
      instruction: 'List all Salesforce opportunities for [[customer name]], including open and recently closed (past 6 months). Show name, stage, amount, close date, and owner.',
      dataType: 'table',
      dataTypeConfig: { type: 'table', columns: ['Opportunity', 'Stage', 'Amount', 'Close Date', 'Owner'] },
      customExplanation: 'Use [Opportunity Name](url) links. Amount as dollar format. Close Date as YYYY-MM-DD. Order by close date descending.',
    },
    {
      id: 'c360-engagement',
      title: 'Recent Engagement',
      instruction: 'Most recent interactions about [[customer name]] in the past 90 days. Search Slack, calendar, email, Salesforce, and Gong. Only include interactions specifically about [[customer name]].',
      dataType: 'table',
      dataTypeConfig: { type: 'table', columns: ['Date', 'Type', 'Summary', 'Key People'] },
      customExplanation: 'Date as YYYY-MM-DD. Type: Meeting/Slack/Email/Call/Gong/Update. Summary as [description](url) link. Key People: 1-3 real names. Order by most recent first.',
    },
    // ── Row 4: Calls + Tickets + Documents ──────────────────────────────────
    {
      id: 'c360-calls',
      title: 'Recent Calls',
      instruction: '[[customer name]]',
      dataType: 'document_list',
      dataTypeConfig: { type: 'document_list', app: 'gong' },
    },
    {
      id: 'c360-tickets',
      title: 'Open Tickets',
      instruction: '[[customer name]]',
      dataType: 'ticket_list',
      dataTypeConfig: { type: 'ticket_list', app: 'jira' },
    },
    {
      id: 'c360-docs',
      title: 'Key Documents',
      instruction: '[[customer name]]',
      dataType: 'document_list',
      dataTypeConfig: { type: 'document_list' },
    },
    {
      id: 'c360-ticket-chart',
      title: 'Support Tickets by Priority',
      instruction: 'Search Jira for open tickets related to [[customer name]]. Count tickets by priority level.',
      dataType: 'bar_graph',
      dataTypeConfig: { type: 'bar_graph', xAxisLabel: 'Priority', yAxisLabel: 'Open Tickets' },
      customExplanation: 'Return 4 bars: "P1 Critical", "P2 High", "P3 Medium", "P4 Low". Values are integer counts. Use 0 for empty priorities.',
    },
    // ── Row 6: Recent Activity ───────────────────────────────────────────────
    {
      id: 'c360-activity',
      title: 'Recent Activity',
      instruction: '[[customer name]]',
      dataType: 'activity_feed',
      dataTypeConfig: { type: 'activity_feed' },
    },
    // ── Row 7: Team & Contacts ──────────────────────────────────────────────
    {
      id: 'c360-people',
      title: 'Account Team',
      instruction: '[[customer name]] account team',
      dataType: 'people_grid',
      dataTypeConfig: { type: 'people_grid' },
    },
  ],
  layout: [
    // Row 0: KPI metrics bar
    { i: 'c360-arr', x: 0, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'c360-stage', x: 3, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'c360-renewal', x: 6, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'c360-deployment', x: 9, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    // Row 1: Account Overview + Next Best Actions
    { i: 'c360-overview', x: 0, y: 2, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'c360-actions', x: 7, y: 2, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 2: Health Pulse + Stakeholders
    { i: 'c360-health-pulse', x: 0, y: 7, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'c360-stakeholders', x: 7, y: 7, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 3: Risks + Engagement Trend + Pipeline Chart (analytics row)
    { i: 'c360-risks', x: 0, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'c360-engagement-trend', x: 4, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'c360-pipeline-chart', x: 8, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    // Row 4: Open opportunities + engagement
    { i: 'c360-opportunities', x: 0, y: 17, w: 6, h: 5, minW: 4, minH: 3 },
    { i: 'c360-engagement', x: 6, y: 17, w: 6, h: 5, minW: 4, minH: 3 },
    // Row 5: Calls + tickets + ticket chart + documents
    { i: 'c360-calls', x: 0, y: 22, w: 3, h: 5, minW: 3, minH: 3 },
    { i: 'c360-tickets', x: 3, y: 22, w: 3, h: 5, minW: 3, minH: 3 },
    { i: 'c360-ticket-chart', x: 6, y: 22, w: 3, h: 5, minW: 3, minH: 3 },
    { i: 'c360-docs', x: 9, y: 22, w: 3, h: 5, minW: 3, minH: 3 },
    // Row 6: Recent activity (full width)
    { i: 'c360-activity', x: 0, y: 27, w: 12, h: 5, minW: 6, minH: 3 },
    // Row 7: Team & contacts (full width)
    { i: 'c360-people', x: 0, y: 32, w: 12, h: 4, minW: 6, minH: 3 },
  ],
};

// ─── 2. Engineering Sprint Board ──────────────────────────────────────────────

const engineeringSprint: Template = {
  id: 'tpl-engineering-sprint',
  siteId: 'be3d5817-39d1-48ac-979f-5d10a5a8a716',
  name: 'Engineering Sprint Board',
  description: 'Real-time view of [[team or project]]\'s current engineering sprint — open tickets, blockers, priorities, status distribution, PR activity, and team health.',
  variables: [
    { id: 'v-team', name: 'team or project', defaultValue: '', description: 'Team name, project, or Jira board (e.g., "Platform", "Search", "Agent Framework")' },
  ],
  elements: [
    // ── Row 0: KPI Metrics ──────────────────────────────────────────────────
    {
      id: 'sprint-open-count',
      title: 'Open Tickets',
      instruction: 'How many Jira tickets are currently open for [[team or project]]? Count tickets not in Done/Closed state.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value should be a plain integer (e.g. "14"). Include status breakdown in description (e.g. "5 In Progress, 3 In Review, 6 To Do").',
    },
    {
      id: 'sprint-blocked-count',
      title: 'Blocked',
      instruction: 'How many Jira tickets for [[team or project]] are currently blocked? Search for "Blocked" status, blocker labels, or flags.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value is a plain integer. Include ticket IDs in description if count > 0.',
    },
    {
      id: 'sprint-recent-closed',
      title: 'Closed This Sprint',
      instruction: 'How many Jira tickets for [[team or project]] were closed or resolved in the past 2 weeks?',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value is a plain integer. Set trend "up" if more than previous sprint.',
    },
    // ── Row 1: Sprint Health + Burndown ──────────────────────────────────────
    {
      id: 'sprint-health',
      title: 'Sprint Health',
      instruction: 'Sprint health indicators for [[team or project]]: Velocity (completed vs previous sprint), Scope Changes, At-Risk Items (in progress 5+ days), Blocked, Review Queue, Sprint Progress (% done).',
      dataType: 'tiled_list',
      dataTypeConfig: { type: 'tiled_list' },
      customExplanation: 'Tiles: "Velocity", "Scope Changes", "At Risk", "Blocked", "In Review", "Progress". Values: number or short status. Colors: #10B981 healthy, #F59E0B warning, #EF4444 critical.',
    },
    {
      id: 'sprint-burndown',
      title: 'Sprint Completion',
      instruction: 'Search Jira for current sprint tickets for [[team or project]]. Break down by status: Done, In Progress, In Review, To Do.',
      dataType: 'pie_chart',
      dataTypeConfig: { type: 'pie_chart', maxSlices: 4 },
      customExplanation: 'Segments: "Done", "In Progress", "In Review", "To Do". Values are integer ticket counts. Group custom statuses into these 4 categories.',
    },
    // ── Row 2: Tickets + Overview ───────────────────────────────────────────
    {
      id: 'sprint-tickets',
      title: 'Sprint Tickets',
      instruction: 'Open Jira tickets for [[team or project]], prioritizing current sprint. Show blocked and in-progress tickets first.',
      dataType: 'ticket_list',
      dataTypeConfig: { type: 'ticket_list', app: 'jira' },
      customExplanation: 'Order: blocked first, then in-progress, then to-do.',
    },
    {
      id: 'sprint-overview',
      title: 'Sprint Overview',
      instruction: 'Sprint overview for [[team or project]]. Cover sprint goals, progress, risks, and key discussions.',
      dataType: 'free_text',
      dataTypeConfig: { type: 'free_text' },
      customExplanation: 'Sections: ## Sprint Goals, ## Progress Highlights (cite ticket IDs), ## Risks & Blockers, ## Key Discussions. Be specific with IDs and dates.',
    },
    // ── Row 3: Blockers + Priorities + Status Chart ─────────────────────────
    {
      id: 'sprint-blockers',
      title: 'Blockers & Risks',
      instruction: 'Current blockers, risks, and escalations for [[team or project]]. Search Jira blocked tickets, Slack threads about blocks/dependencies, and escalation channels.',
      dataType: 'numbered_list',
      dataTypeConfig: { type: 'numbered_list' },
      customExplanation: 'Order by severity. "text": blocker with ticket ID. "subtext": assignee and next step. "url": link to source. If none: "No active blockers."',
    },
    {
      id: 'sprint-priorities',
      title: 'Sprint Priorities',
      instruction: 'Current sprint priorities for [[team or project]]. Search sprint planning docs, OKRs, Slack team channels, and Jira epics/sprint goals.',
      dataType: 'bulleted_list',
      dataTypeConfig: { type: 'bulleted_list' },
      customExplanation: '"text": the priority. "subtext": source and status (e.g. "From sprint planning — 3/5 tickets complete"). "url": link to source doc or epic.',
    },
    {
      id: 'sprint-status-chart',
      title: 'Tickets by Status',
      instruction: 'Count [[team or project]] Jira tickets by status: To Do, In Progress, In Review, Done (past 2 weeks only for Done). Group custom statuses into these categories.',
      dataType: 'bar_graph',
      dataTypeConfig: { type: 'bar_graph', xAxisLabel: 'Status', yAxisLabel: 'Ticket Count' },
      customExplanation: '4 bars: "To Do", "In Progress", "In Review", "Done (2wk)". Values are integer counts. Include 0 for empty statuses.',
    },
    // ── Row 4: PR Activity + Sprint Schedule + Docs ─────────────────────────
    {
      id: 'sprint-pr-activity',
      title: 'PR Activity (2 Weeks)',
      instruction: 'GitHub PR activity for [[team or project]] over the past 2 weeks. Count PRs opened and merged per workday.',
      dataType: 'line_graph',
      dataTypeConfig: { type: 'line_graph', xAxisLabel: 'Day', yAxisLabel: 'PRs / Commits' },
      customExplanation: 'Two series: "PRs Merged" and "PRs Opened". x = date (e.g. "Feb 10"), y = count. Include all 10 workdays, use y=0 for empty days.',
    },
    {
      id: 'sprint-schedule',
      title: 'Sprint Ceremonies',
      instruction: 'Recurring meetings for [[team or project]]: standups, sprint planning, reviews, retros. Search calendar and Slack for scheduled ceremonies.',
      dataType: 'table',
      dataTypeConfig: { type: 'table', columns: ['Ceremony', 'When', 'Duration', 'Cadence'] },
      customExplanation: 'When: next occurrence. Cadence: Daily/Bi-weekly/Per sprint. Sort by day of week.',
    },
    {
      id: 'sprint-docs',
      title: 'Team Documents',
      instruction: '[[team or project]] engineering design docs RFCs sprint retros',
      dataType: 'document_list',
      dataTypeConfig: { type: 'document_list' },
    },
    // ── Row 5: Activity + Team ──────────────────────────────────────────────
    {
      id: 'sprint-activity',
      title: 'Recent Activity',
      instruction: '[[team or project]]',
      dataType: 'activity_feed',
      dataTypeConfig: { type: 'activity_feed' },
    },
    {
      id: 'sprint-people',
      title: 'Team Members',
      instruction: 'Who are the members of [[team or project]]? Search Jira assignees, Slack channels, and meeting attendees.',
      dataType: 'people_grid',
      dataTypeConfig: { type: 'people_grid' },
      customExplanation: '"role" must be actual job title from directory, not a Jira role. Order by activity level.',
    },
  ],
  layout: [
    // Row 0: KPI metrics bar
    { i: 'sprint-open-count', x: 0, y: 0, w: 4, h: 2, minW: 3, minH: 2 },
    { i: 'sprint-blocked-count', x: 4, y: 0, w: 4, h: 2, minW: 3, minH: 2 },
    { i: 'sprint-recent-closed', x: 8, y: 0, w: 4, h: 2, minW: 3, minH: 2 },
    // Row 1: Sprint Health + Burndown
    { i: 'sprint-health', x: 0, y: 2, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'sprint-burndown', x: 7, y: 2, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 2: Tickets + Overview
    { i: 'sprint-tickets', x: 0, y: 7, w: 6, h: 5, minW: 4, minH: 4 },
    { i: 'sprint-overview', x: 6, y: 7, w: 6, h: 5, minW: 4, minH: 3 },
    // Row 3: Blockers + Priorities + Status Chart
    { i: 'sprint-blockers', x: 0, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'sprint-priorities', x: 4, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'sprint-status-chart', x: 8, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    // Row 4: PR Activity + Schedule + Docs
    { i: 'sprint-pr-activity', x: 0, y: 17, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'sprint-schedule', x: 4, y: 17, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'sprint-docs', x: 8, y: 17, w: 4, h: 5, minW: 3, minH: 3 },
    // Row 5: Activity + Team
    { i: 'sprint-activity', x: 0, y: 22, w: 7, h: 5, minW: 3, minH: 3 },
    { i: 'sprint-people', x: 7, y: 22, w: 5, h: 5, minW: 3, minH: 3 },
  ],
};

// ─── 3. My Week at a Glance ──────────────────────────────────────────────────

const myWeek: Template = {
  id: 'tpl-my-week',
  siteId: '42c7dbbc-d016-4512-88ee-9e206b98d922',
  name: 'My Week at a Glance',
  description: 'Personal productivity dashboard — your recent docs, conversations, action items, tickets, collaborators, and focus areas. No variables needed, runs for you.',
  variables: [],
  elements: [
    // ── Row 0: KPI Metrics ──────────────────────────────────────────────────
    {
      id: 'week-meetings-count',
      title: 'Meetings This Week',
      instruction: 'How many calendar meetings do I have this week? Exclude all-day events, OOO, PTO, vacation, focus time, lunch blocks, and "busy" calendar holds. Only count actual meetings with other people.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value is a plain integer. Include breakdown of internal vs external meetings in description if possible (e.g. "4 internal, 5 external").',
    },
    {
      id: 'week-docs-count',
      title: 'Docs Edited',
      instruction: 'My document activity this week — documents I created or edited in the past 7 days.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value is a plain integer count of documents. Mention the most notable doc in description.',
    },
    {
      id: 'week-emails-count',
      title: 'Emails Sent',
      instruction: 'My email activity this week.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value is a plain integer count of emails sent or replied to. Note the most active thread topic in description.',
    },
    // ── Row 1: Summary + Meeting Types Chart ────────────────────────────────
    {
      id: 'week-summary',
      title: 'Weekly Summary',
      instruction: 'Summarize my week. Prioritize Slack, Google Drive, email, and Jira activity over calendar. Synthesize into themes, not a chronological event list.',
      dataType: 'free_text',
      dataTypeConfig: { type: 'free_text' },
      customExplanation: 'Sections: ## Key Focus Areas (3-5 themes), ## Notable Contributions (specific outputs with sources), ## Upcoming (commitments/deadlines). Keep to 200-300 words.',
    },
    {
      id: 'week-meeting-types',
      title: 'Meeting Types This Week',
      instruction: 'Categorize my calendar meetings this week into types: 1:1, Team Sync, Customer/External, Cross-Functional, Interview, Other. Count per category. Exclude all-day events, OOO, PTO, vacation, focus time, lunch blocks, and "busy" calendar holds.',
      dataType: 'pie_chart',
      dataTypeConfig: { type: 'pie_chart', maxSlices: 6 },
      customExplanation: 'Segment labels = meeting type, values = integer counts. Omit categories with 0.',
    },
    // ── Row 2: My Activity + Next Best Actions ────────────────────────────
    {
      id: 'week-activity',
      title: 'My Activity',
      instruction: 'my recent activity from the past week',
      dataType: 'activity_feed',
      dataTypeConfig: { type: 'activity_feed' },
    },
    {
      id: 'week-next-actions',
      title: 'Next Best Actions',
      instruction: 'What are the 3-5 most important things I should do right now? Check: unanswered emails, stale Jira tickets, Slack threads waiting on me, upcoming deadlines, and follow-ups I committed to.',
      dataType: 'numbered_list',
      dataTypeConfig: { type: 'numbered_list' },
      customExplanation: '"text": prescriptive action with a verb (e.g. "Reply to..."). "subtext": why it\'s urgent with evidence. "url": link to source. Prioritize by deadline, then blocking others, then external contacts. Max 5.',
    },
    // ── Row 3: Action Items + Highlights + Productivity ─────────────────────
    {
      id: 'week-action-items',
      title: 'Action Items',
      instruction: 'My pending action items and commitments. Search Slack mentions, meeting notes, emails, open Jira tickets, and Google Docs with unresolved comments.',
      dataType: 'numbered_list',
      dataTypeConfig: { type: 'numbered_list' },
      customExplanation: 'Order by urgency (deadlines first). "text": the task. "subtext": source and date. "url": link to source.',
    },
    {
      id: 'week-highlights',
      title: 'Key Accomplishments',
      instruction: 'What did I accomplish this week? Search Jira tickets closed, docs published, emails with deliverables, Slack updates, and PRs merged.',
      dataType: 'bulleted_list',
      dataTypeConfig: { type: 'bulleted_list' },
      customExplanation: '"text": the accomplishment. "subtext": context and impact. "url": link to artifact.',
    },
    {
      id: 'week-productivity',
      title: 'Week at a Glance',
      instruction: 'Productivity tiles for my week. Count: emails sent, Slack threads, docs edited, meetings, Jira tickets updated, and code reviews. Past 7 days only.',
      dataType: 'tiled_list',
      dataTypeConfig: { type: 'tiled_list' },
      customExplanation: 'Tiles: "Emails Sent", "Slack Threads", "Docs Edited", "Meetings", "Tickets Updated", "Code Reviews". Values are counts. Colors: #343CED communication, #10B981 output, #F59E0B collaboration.',
    },
    // ── Row 3: Tickets + Upcoming ───────────────────────────────────────────
    {
      id: 'week-tickets',
      title: 'My Open Tickets',
      instruction: 'All Jira tickets currently assigned to me that are open, in progress, or in review.',
      dataType: 'ticket_list',
      dataTypeConfig: { type: 'ticket_list', app: 'jira' },
      customExplanation: 'Order by last updated (most recent first).',
    },
    {
      id: 'week-upcoming',
      title: 'Upcoming Meetings & Deadlines',
      instruction: 'My upcoming meetings and deadlines for the next 5 business days. Search calendar, Jira due dates, and Slack/email for deadlines.',
      dataType: 'table',
      dataTypeConfig: { type: 'table', columns: ['What', 'When', 'Type', 'With/From'] },
      customExplanation: 'Type: "Meeting", "Deadline", or "Due Date". Sort chronologically.',
    },
    // ── Row 4: Activity Trend + Source Mix ───────────────────────────────────
    {
      id: 'week-activity-trend',
      title: 'Daily Activity (This Week)',
      instruction: 'Count my total activities per workday this week.',
      dataType: 'line_graph',
      dataTypeConfig: { type: 'line_graph', xAxisLabel: 'Day', yAxisLabel: 'Activities' },
      customExplanation: 'One series "Activity". x = weekday (e.g. "Mon"), y = total count. Include days up to today, use y=0 for empty days.',
    },
    {
      id: 'week-source-mix',
      title: 'Activity by App',
      instruction: 'Break down my activity this week by app: Slack, Gmail, Google Drive, Jira, Calendar, GitHub. Count activities per app.',
      dataType: 'bar_graph',
      dataTypeConfig: { type: 'bar_graph', xAxisLabel: 'App', yAxisLabel: 'Activity Count' },
      customExplanation: 'Bars = app names, values = counts. Order most active to least. Omit apps with 0 activity.',
    },
    // ── Row 6: Docs + Collaborators ────────────────────────────────────────
    {
      id: 'week-docs',
      title: 'My Documents',
      instruction: 'my recent documents from the past 7 days',
      dataType: 'document_list',
      dataTypeConfig: { type: 'document_list' },
    },
    {
      id: 'week-collaborators',
      title: 'Top Collaborators',
      instruction: 'Who did I interact with most this week? Search meetings, emails, Slack, PR reviews, and Jira tickets.',
      dataType: 'people_grid',
      dataTypeConfig: { type: 'people_grid' },
      customExplanation: '"role" must be actual job title from directory. Order by interaction frequency.',
    },
  ],
  layout: [
    // Row 0: KPI metrics bar
    { i: 'week-meetings-count', x: 0, y: 0, w: 4, h: 2, minW: 3, minH: 2 },
    { i: 'week-docs-count', x: 4, y: 0, w: 4, h: 2, minW: 3, minH: 2 },
    { i: 'week-emails-count', x: 8, y: 0, w: 4, h: 2, minW: 3, minH: 2 },
    // Row 1: Summary + Meeting Types
    { i: 'week-summary', x: 0, y: 2, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'week-meeting-types', x: 7, y: 2, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 2: My Activity + Next Best Actions
    { i: 'week-activity', x: 0, y: 7, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'week-next-actions', x: 7, y: 7, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 3: Action Items + Highlights + Productivity
    { i: 'week-action-items', x: 0, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'week-highlights', x: 4, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'week-productivity', x: 8, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    // Row 4: Tickets + Upcoming
    { i: 'week-tickets', x: 0, y: 17, w: 6, h: 5, minW: 4, minH: 3 },
    { i: 'week-upcoming', x: 6, y: 17, w: 6, h: 5, minW: 4, minH: 3 },
    // Row 5: Activity Trend + Source Mix
    { i: 'week-activity-trend', x: 0, y: 22, w: 6, h: 5, minW: 4, minH: 3 },
    { i: 'week-source-mix', x: 6, y: 22, w: 6, h: 5, minW: 4, minH: 3 },
    // Row 6: Docs + Collaborators
    { i: 'week-docs', x: 0, y: 27, w: 6, h: 5, minW: 3, minH: 3 },
    { i: 'week-collaborators', x: 6, y: 27, w: 6, h: 5, minW: 3, minH: 3 },
  ],
};

// ─── 4. Company Pulse ─────────────────────────────────────────────────────────

const companyPulse: Template = {
  id: 'tpl-company-pulse',
  siteId: '5b73afe8-8707-473f-b26c-e482907fc625',
  name: 'Company Pulse',
  description: 'Organization-wide dashboard showing ARR, headcount, launches, escalations, pipeline, hiring, and team activity across the entire company.',
  variables: [],
  elements: [
    // ── Row 0: KPI Metrics ──────────────────────────────────────────────────
    {
      id: 'pulse-arr',
      title: 'ARR',
      instruction: 'What is the company\'s current ARR? Search the most recent revenue dashboards, board materials, finance updates, and all-hands presentations.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value as formatted dollar amount (e.g. "$255M"). Include source and date in description. Use the most recent figure found.',
    },
    {
      id: 'pulse-headcount',
      title: 'Headcount',
      instruction: 'What is the company\'s current headcount? Search all-hands slides, board materials, company announcements, and the people directory.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value as integer (e.g. "2,400"). Include source in description.',
    },
    {
      id: 'pulse-customer-count',
      title: 'Customers',
      instruction: 'How many customers does the company have? Search board materials, all-hands presentations, and company announcements for customer metrics.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Report best available metric with qualifier (e.g. "53 ($1M+ ARR)", "950 customers"). Include source in description.',
    },
    {
      id: 'pulse-waumau',
      title: 'WAU/MAU',
      instruction: 'What is the company\'s latest WAU/MAU adoption ratio? Search recent product, growth, and company metrics updates for the company-wide WAU/MAU percentage. This is the ratio of Weekly Active Users to Monthly Active Users across all users or customers.',
      dataType: 'metric',
      dataTypeConfig: { type: 'metric' },
      customExplanation: 'Value should be a percentage (e.g. "75%"). Include the source presentation name and date in description. If an OKR target exists, mention it in description (e.g. "Target: 85%").',
    },
    // ── Row 1: Company Summary + Key Metrics Tiles ──────────────────────────
    {
      id: 'pulse-summary',
      title: 'Company State of the Union',
      instruction: 'Provide me a Company State of the Union which should include the most current, high-level company status items. Find this by searching the most recent company all-hands deck, GTM all-hands deck, R&D all-hands deck, board materials, company announcements, and more. Deduplicate any repetitive points. Cover items like business performance, product milestones, strategic priorities, and wins. If anything is critical and not covered in these topics, include it as appropriate.',
      dataType: 'free_text',
      dataTypeConfig: { type: 'free_text' },
      customExplanation: 'Sections: ## Business Performance, ## Product Milestones, ## Strategic Priorities, ## Notable Wins. Keep to 200-300 words. Cite sources.',
    },
    {
      id: 'pulse-key-metrics',
      title: 'Key Metrics from Board Deck',
      instruction: 'Extract key company KPIs from the most recent board materials and all-hands presentations: ARR, customer count, MAUs, headcount, NRR, etc.',
      dataType: 'tiled_list',
      dataTypeConfig: { type: 'tiled_list' },
      customExplanation: 'Label = metric name, value = exact number with trend if available. Colors: #10B981 positive, #EF4444 concerning, #343CED neutral. Only include confirmed metrics.',
    },
    // ── Row 2: Launches + Hot Topics ────────────────────────────────────────
    {
      id: 'pulse-launches',
      title: 'Recent Launches & Announcements',
      instruction: 'Search launch announcements and internal product update channels, then provide a list of the most recent product launches, feature launches, and company-wide announcements from the last 90 days.',
      dataType: 'tiled_list',
      dataTypeConfig: { type: 'tiled_list' },
      customExplanation: 'Label = feature/announcement name. Value = one-line description with date. Colors: #343CED product, #10B981 engineering, #F59E0B GTM, #8B5CF6 internal.',
    },
    {
      id: 'pulse-hot-topics',
      title: 'Hot Topics',
      instruction: 'Most actively discussed topics across the company this week. Search high-activity Slack threads, popular docs, and cross-team meeting topics. Focus on substantive work topics.',
      dataType: 'bulleted_list',
      dataTypeConfig: { type: 'bulleted_list' },
      customExplanation: 'Order by activity level. "text": topic name. "subtext": channels/teams involved. "url": link to primary thread/doc.',
    },
    // ── Row 3: Escalations + Team Updates + Pipeline ────────────────────────
    {
      id: 'pulse-escalations',
      title: 'Active Escalations',
      instruction: 'Active escalations, outages, and high-priority incidents across the company. Search Slack for "escalation"/"incident"/"P0"/"P1", Jira P1/P2 tickets, and support queues.',
      dataType: 'numbered_list',
      dataTypeConfig: { type: 'numbered_list' },
      customExplanation: 'Order by severity. "text": issue description. "subtext": status and owner. "url": link to source. If none: "No active critical escalations."',
    },
    {
      id: 'pulse-team-updates',
      title: 'Recent Team Updates',
      instruction: 'Notable updates from different teams in the past 2 weeks. Search team Slack channels, weekly updates, and status reports.',
      dataType: 'bulleted_list',
      dataTypeConfig: { type: 'bulleted_list' },
      customExplanation: '"text": "Team Name: Update summary". "subtext": context. "url": link to source. Cover different teams.',
    },
    {
      id: 'pulse-pipeline',
      title: 'Pipeline by Segment',
      instruction: 'Sales pipeline by segment or deal size. Search the most recent board materials and QBR documents for pipeline breakdowns.',
      dataType: 'bar_graph',
      dataTypeConfig: { type: 'bar_graph', xAxisLabel: 'Segment', yAxisLabel: 'Pipeline Value ($M)' },
      customExplanation: 'Bars = pipeline segments (e.g. "Strategic", "Enterprise"). Values = dollar amounts in millions. Order largest to smallest. Use exact numbers from source.',
    },
    // ── Row 4: Deal Trend + Dept Breakdown + P1/P2 Tickets ──────────────────
    {
      id: 'pulse-deal-trend',
      title: 'ARR Growth Trend',
      instruction: 'ARR over the past several quarters. Search board materials, all-hands slides, and company announcements for quarterly ARR figures.',
      dataType: 'line_graph',
      dataTypeConfig: { type: 'line_graph', xAxisLabel: 'Quarter', yAxisLabel: 'ARR ($M)' },
      customExplanation: 'One series "ARR". x = quarter (e.g. "Q1 FY25"), y = ARR in millions. Only include figures actually found — do not interpolate.',
    },
    {
      id: 'pulse-dept-breakdown',
      title: 'Headcount by Department',
      instruction: 'Employee headcount by department. Search people directory or HR documents for department breakdowns.',
      dataType: 'pie_chart',
      dataTypeConfig: { type: 'pie_chart', maxSlices: 10 },
      customExplanation: 'Segment = department name, value = integer employee count. Omit departments with fewer than 3 people.',
    },
    {
      id: 'pulse-ticket-overview',
      title: 'Critical Tickets (P1/P2)',
      instruction: 'All open P1/P2 Jira tickets across the company.',
      dataType: 'ticket_list',
      dataTypeConfig: { type: 'ticket_list', app: 'jira' },
      customExplanation: 'Order by priority (P1 first), then by creation date (oldest first). If no P1/P2 found, show P3.',
    },
    // ── Row 5: Open Roles + Company Docs ────────────────────────────────────
    {
      id: 'pulse-open-roles',
      title: 'Open Roles',
      instruction: 'Currently open job positions. Search ATS data, hiring channels, careers pages, and hiring plans.',
      dataType: 'table',
      dataTypeConfig: { type: 'table', columns: ['Role', 'Team', 'Location', 'Posted'] },
      customExplanation: 'Sort by team to group related roles. Posted: date or "Recently".',
    },
    {
      id: 'pulse-docs',
      title: 'Recent Company-Wide Documents',
      instruction: 'recent all-hands presentations, board materials, company announcements, and policy updates',
      dataType: 'document_list',
      dataTypeConfig: { type: 'document_list' },
    },
    // ── Row 6: Activity + Leadership ────────────────────────────────────────
    {
      id: 'pulse-activity',
      title: 'Company Activity',
      instruction: 'company-wide announcements and updates',
      dataType: 'activity_feed',
      dataTypeConfig: { type: 'activity_feed' },
    },
    {
      id: 'pulse-leadership',
      title: 'Leadership Team',
      instruction: 'Company executives and leadership team (C-suite, VPs, Directors). Search the people directory.',
      dataType: 'people_grid',
      dataTypeConfig: { type: 'people_grid' },
      customExplanation: '"role" must be actual title from directory. Order by seniority: C-suite, SVPs, VPs, Directors.',
    },
  ],
  layout: [
    // Row 0: KPI metrics bar
    { i: 'pulse-arr', x: 0, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'pulse-headcount', x: 3, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'pulse-customer-count', x: 6, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'pulse-waumau', x: 9, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
    // Row 1: Summary + Key Metrics
    { i: 'pulse-summary', x: 0, y: 2, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'pulse-key-metrics', x: 7, y: 2, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 2: Launches + Hot Topics
    { i: 'pulse-launches', x: 0, y: 7, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'pulse-hot-topics', x: 7, y: 7, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 3: Escalations + Team Updates + Pipeline
    { i: 'pulse-escalations', x: 0, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'pulse-team-updates', x: 4, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'pulse-pipeline', x: 8, y: 12, w: 4, h: 5, minW: 3, minH: 3 },
    // Row 4: Deal Trend + Dept Breakdown + Tickets
    { i: 'pulse-deal-trend', x: 0, y: 17, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'pulse-dept-breakdown', x: 4, y: 17, w: 4, h: 5, minW: 3, minH: 3 },
    { i: 'pulse-ticket-overview', x: 8, y: 17, w: 4, h: 5, minW: 3, minH: 3 },
    // Row 5: Open Roles + Docs
    { i: 'pulse-open-roles', x: 0, y: 22, w: 7, h: 5, minW: 4, minH: 3 },
    { i: 'pulse-docs', x: 7, y: 22, w: 5, h: 5, minW: 3, minH: 3 },
    // Row 6: Activity + Leadership
    { i: 'pulse-activity', x: 0, y: 27, w: 7, h: 5, minW: 3, minH: 3 },
    { i: 'pulse-leadership', x: 7, y: 27, w: 5, h: 5, minW: 3, minH: 3 },
  ],
};

// ─── Export ───────────────────────────────────────────────────────────────────

export const templates: Template[] = [
  customer360,
  engineeringSprint,
  myWeek,
  companyPulse,
];

export const templateIds = new Set(templates.map((t) => t.id));
export const templateSiteIds = new Set(templates.map((t) => t.siteId));

/** Look up a template by code ID (e.g., 'tpl-customer-360') */
export function getTemplate(id: string): Template | undefined {
  return templates.find((t) => t.id === id);
}

/** Look up a template by its stable DynamoDB siteId */
export function getTemplateBySiteId(siteId: string): Template | undefined {
  return templates.find((t) => t.siteId === siteId);
}
