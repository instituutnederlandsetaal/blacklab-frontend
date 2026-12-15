# Customization API boundaries

- [`external/`](./external/) is the browser-facing API for corpus customization scripts.
  - [`external-api.ts`](./external/external-api.ts) defines the public types and globals. Start with `BlackLabFrontendCustomizationApi` for the methods on `frontend`.
  - `browser-api.ts` implements the `window.frontend` facade.
  - `legacy.ts` implements the legacy callback API.
  - `search-form-configuration-api.ts` and `search-form-customization-api.ts` construct the public callback API objects and adapt their calls to application data.
  - `search-form-legacy-adapter.ts` translates legacy form settings through the modern configuration contract.
- [`internal/`](./internal/) is the frontend-facing customization API.
  - `internal-api.ts` invokes registered callbacks through the external adapters, and resolves their output for application consumers.
  - `customizations-injection.ts` provides the configured instance to Vue components through `useCustomizations()`.
- [`shared/`](./shared/) contains form contracts and helpers used by both form construction and external callback adapters.
- Standard search-form construction lives with the search feature in `pages/search/model/form/search-form-system.ts` and consumes the internal customization API.
- [`registry.ts`](./registry.ts) is the boundary between external registrations and internal behavior resolution.

## Building the declarations

Define new script APIs in [`external/external-api.ts`](./external/external-api.ts). Use `import type` to reuse frontend types and `export type` there to make them available to script authors by name. A type used in a signature stays private unless the entry point exports it. Keep app-specific module augmentations with the plugins that install them.

From `src/frontend`, run `npm run build:customization-api` or the regular `npm run build`. TypeScript emits declarations into `tmp-types/`. Rolldown resolves `@/` in that directory and combines the declarations into `dist/customization-api/index.d.ts`. Vue is the only external import.

The deployed app serves the file at `/js/customization-api/index.d.ts` under its context URL. Run `npm run test:customization-api` to check JavaScript and TypeScript consumers against both the file and the installable release package.
