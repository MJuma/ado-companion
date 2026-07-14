import { defineContentScript } from 'wxt/utils/define-content-script';

import { installAdoTokenCapture } from '../lib/ado/token-capture';

// Runs in the page's MAIN world at document_start (before Azure DevOps' own bundle
// executes) so it can wrap `fetch` and observe the bearer token ADO attaches to
// its `_apis` requests. The token is relayed to the isolated content-script host,
// which authenticates the extension's own REST calls with it — matching the
// identity/tenant the SPA uses so multi-account/Entra-token orgs don't 401.
// See src/lib/ado/token.ts and src/lib/ado/token-capture.ts.
export default defineContentScript({
    matches: ['https://dev.azure.com/*', 'https://*.visualstudio.com/*'],
    world: 'MAIN',
    runAt: 'document_start',
    main() {
        installAdoTokenCapture(window);
    },
});
