# Contributing to Glean Sites

Thanks for contributing to Glean Sites. This repository is a TypeScript, Vite, AWS Lambda, and CDK application intended for customer-deployable Solutions Library use.

## Development Setup

1. Install dependencies from the repository root:

   ```bash
   pnpm install
   ```

2. Copy local environment defaults and fill in your own Glean instance:

   ```bash
   cp .env.local.example .env.local
   ```

3. Start local development:

   ```bash
   pnpm dev
   ```

4. In a second terminal, start the local API wrapper if you need backend routes:

   ```bash
   cd api
   pnpm dev
   ```

## Required Checks

Run these before opening a pull request:

```bash
pnpm lint
pnpm tsc --noEmit
pnpm --filter glean-sites-api typecheck
pnpm --filter glean-sites-infra build
pnpm build
pnpm test
```

## Deployment Notes

Infrastructure is managed with AWS CDK in `infra/`. First-time deployments require an AWS account bootstrapped in `us-east-1`; see `docs/deployment-guide.md` for the full walkthrough.

Do not commit real `.env.local`, `.env.deploy`, `.env.production`, tokens, OAuth client secrets, customer data, identity maps, or generated test result files.

## Pull Requests

Keep changes focused and include:

- A short summary of the user-visible or operational impact.
- The validation commands you ran.
- Any deployment or migration notes.

## License

This project is licensed under the MIT License. See `LICENSE`.

By contributing, you agree that your contribution is your original work or that you have the right to submit it under this project's license. Please follow the `CODE_OF_CONDUCT.md`.

