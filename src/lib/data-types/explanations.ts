import type { DataType } from '@/lib/types/data-types';

export const dataTypeExplanations: Record<DataType, string> = {
  metric: `One key metric. "value" is a formatted string (e.g. "$1.98M", "Closed Won"). Only include "trend" and "change" if confirmed by data.`,

  free_text: `Return markdown. Use headings, bold for key data, bullet points. Be specific with names, dates, numbers.`,

  table: `Table with column headers and data rows. Rows must match column count. Use YYYY-MM-DD for dates. Use [text](url) for links.`,

  numbered_list: `Ordered list. Each item has text and optional "subtext". Include "url" if available.`,

  bulleted_list: `Unordered list. Each item has text and optional "subtext". Include "url" if available.`,

  tiled_list: `Grid of tiles. "label" should be 2-4 words, "value" should be concise. Colors: #10B981 positive, #F59E0B neutral, #EF4444 negative, #343CED informational.`,

  bar_graph: `Bar chart with category labels and numeric values. Sort by value or natural ordering.`,

  pie_chart: `Pie chart with segment labels and numeric values that sum logically.`,

  line_graph: `Line graph with one or more series. Each series has a name and (x, y) points. Order x chronologically if time-based.`,

  document_list: `List of documents with id, name, url, source app, source color hex, and updatedAt (YYYY-MM-DD).`,

  ticket_list: `List of tickets with ID, title, url, status, priority, assignee name, and assignee initials. Include "ticketSource" field.`,

  activity_feed: `Timeline of recent activity. Each item has id, user, action, target, url, source, and ISO 8601 timestamp. Most recent first.`,

  people_grid: `Grid of people with id, name, role (real job title), email, initials, and color hex.`,

  glean_agent: '',
};

export const dataTypeJsonExamples: Record<DataType, string> = {
  metric: `{
  "type": "metric",
  "value": "$1,980,000",
  "label": "Annual Recurring Revenue",
  "trend": "up",
  "change": "+15% YoY",
  "description": "Based on latest Salesforce opportunity",
  "sources": [{"title": "[Salesforce] Acme Corp Renewal", "url": "https://..."}]
}`,

  free_text: `{
  "type": "free_text",
  "content": "Markdown-formatted text content here...",
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  table: `{
  "type": "table",
  "columns": ["Name", "Status", "Link"],
  "rows": [
    ["Project Alpha", "Active", "[View doc](https://docs.example.com/alpha)"],
    ["Project Beta", "Completed", "[View doc](https://docs.example.com/beta)"]
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  numbered_list: `{
  "type": "numbered_list",
  "items": [
    {"text": "First item", "subtext": "Optional detail", "url": "https://source.example.com/item1"},
    {"text": "Second item"}
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  bulleted_list: `{
  "type": "bulleted_list",
  "items": [
    {"text": "Item text", "subtext": "Optional detail", "url": "https://source.example.com/item"}
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  tiled_list: `{
  "type": "tiled_list",
  "tiles": [
    {"label": "Tile Name", "value": "Key info or metric", "color": "#343CED", "url": "https://source.example.com/tile"}
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  bar_graph: `{
  "type": "bar_graph",
  "xAxis": "X Axis Label",
  "yAxis": "Y Axis Label",
  "data": [
    {"label": "Category A", "value": 42},
    {"label": "Category B", "value": 28}
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  pie_chart: `{
  "type": "pie_chart",
  "data": [
    {"label": "Segment A", "value": 42},
    {"label": "Segment B", "value": 28}
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  line_graph: `{
  "type": "line_graph",
  "xAxis": "X Axis Label",
  "yAxis": "Y Axis Label",
  "series": [
    {
      "name": "Series A",
      "data": [{"x": "Jan", "y": 10}, {"x": "Feb", "y": 20}]
    }
  ],
  "sources": [{"title": "Source Title", "url": "https://..."}]
}`,

  document_list: `{
  "type": "document_list",
  "documents": [
    {"id": "1", "name": "Q4 Account Review", "url": "https://docs.google.com/doc/...", "source": "Google Docs", "sourceColor": "#4285F4", "updatedAt": "2026-01-15"},
    {"id": "2", "name": "Partnership Agreement", "url": "https://confluence.example.com/...", "source": "Confluence", "sourceColor": "#172B4D", "updatedAt": "2025-12-20"}
  ],
  "sources": [{"title": "[Google Docs] Q4 Account Review", "url": "https://..."}]
}`,

  ticket_list: `{
  "type": "ticket_list",
  "tickets": [
    {"id": "SUP-1234", "title": "SSO integration failing for new users", "url": "https://jira.example.com/browse/SUP-1234", "status": "Open", "priority": "P1 Critical", "assignee": "Jane Smith", "assigneeInitials": "JS"},
    {"id": "SUP-1235", "title": "Dashboard export timeout", "url": "https://jira.example.com/browse/SUP-1235", "status": "In Progress", "priority": "P2 High", "assignee": "Bob Lee", "assigneeInitials": "BL"}
  ],
  "ticketSource": "Jira",
  "sources": [{"title": "[Jira] SUP-1234", "url": "https://..."}]
}`,

  activity_feed: `{
  "type": "activity_feed",
  "items": [
    {"id": 1, "user": "Jane Smith", "action": "commented on", "target": "Q4 Deal Review", "url": "https://slack.com/...", "source": "Slack", "timestamp": "2026-02-08T14:30:00Z"},
    {"id": 2, "user": "Bob Lee", "action": "updated", "target": "Partnership Proposal", "url": "https://docs.google.com/...", "source": "Google Docs", "timestamp": "2026-02-07T10:15:00Z"}
  ],
  "sources": [{"title": "[Slack] #account-team", "url": "https://..."}]
}`,

  people_grid: `{
  "type": "people_grid",
  "people": [
    {"id": 1, "name": "Jane Smith", "role": "Account Executive", "email": "jane.smith@example.com", "initials": "JS", "color": "#343CED"},
    {"id": 2, "name": "Bob Lee", "role": "Solutions Engineer", "email": "bob.lee@example.com", "initials": "BL", "color": "#059669"}
  ],
  "sources": [{"title": "[Salesforce] Acme Corp Account Team", "url": "https://..."}]
}`,
  glean_agent: '',
};
