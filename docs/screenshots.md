# Screenshots

This gallery shows the core Glean Sites flows users should expect after deploying the solution. The included screenshots intentionally focus on neutral setup and configuration states rather than real Glean result data.

## Included Gallery

| Flow | Screenshot | What it shows |
|------|------------|---------------|
| Create with AI | ![Create with AI prompt](images/create-with-ai-prompt.png) | A user describing a desired dashboard and choosing how many tiles to generate. |
| AI generation | ![AI generation loading state](images/create-with-ai-generating.png) | The intermediate state while Glean Sites selects visualizations and creates a dashboard plan. |
| Manual site creation | ![Manual site creation modal](images/create-manual-site.png) | The manual fallback for creating a named site without AI assistance. |
| Add element | ![New element modal](images/new-element-modal.png) | Element configuration, including instruction entry and supported data type selection. |
| Rendered Site | ![Rendered Customer 360 dashboard](images/rendered-customer-360-site.png) | A generated dashboard combining KPI cards, narrative analysis, and recommended next actions. |

## Screenshots Not Included

Some available screenshots were intentionally not committed because they showed realistic user names, customer/account names, or generated business content. For a customer-facing repository, prefer screenshots that are generic, synthetic, or heavily anonymized.

## Capture Guidance

Before publishing screenshots:

- Remove real employee names, customer names, email addresses, document titles, Slack channels, tickets, and URLs.
- Confirm the browser address bar uses a demo or customer-owned domain.
- Prefer seeded customer-neutral templates from `src/lib/templates.ts`.
- Put final images under `docs/images/` and link them from `README.md` or this page.
