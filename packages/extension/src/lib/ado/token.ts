// Reusing the Azure DevOps SPA's bearer token for the extension's own REST calls.
//
// Some ADO orgs (those with `__useEntraToken`) authenticate `_apis` requests with
// an Entra `Authorization: Bearer` token and NO cookie. The extension historically
// relied on the ambient dev.azure.com session cookie, which — in a browser signed
// into multiple accounts — resolves to the WRONG identity, so ADO returns
// `401 TF400813 … is not authorized to access this resource` even though the user
// can view the PR (the SPA authenticates with the correct-identity bearer token).
//
// We mirror the SPA: a MAIN-world hook (see token-capture.ts) observes the token
// ADO already attaches to its own requests and posts it to the isolated content
// script, which stores it here; `http.ts` then sends it on the extension's calls.

/** postMessage `type` used to relay a captured token from the MAIN → isolated world. */
export const ADO_TOKEN_MESSAGE = 'ado-companion:ado-token';

interface AdoTokenMessage {
    type: typeof ADO_TOKEN_MESSAGE;
    /** The full `Authorization` header value, e.g. `Bearer eyJ…`. */
    token: string;
}

let currentToken: string | null = null;

/** The most recently captured ADO bearer token (full `Authorization` value), or null. */
export function getAdoToken(): string | null {
    return currentToken;
}

/** Overwrite the stored token; pass null to clear it. */
export function setAdoToken(token: string | null): void {
    currentToken = token;
}

/** Narrow an arbitrary postMessage payload to a token relay message. */
export function isAdoTokenMessage(data: unknown): data is AdoTokenMessage {
    if (typeof data !== 'object' || data === null) {
        return false;
    }
    const message = data as Partial<AdoTokenMessage>;
    return message.type === ADO_TOKEN_MESSAGE && typeof message.token === 'string';
}

/**
 * Listen for tokens relayed by the MAIN-world capture hook and keep the latest.
 * Only accepts messages the window posted to itself (ignores cross-frame chatter).
 * Returns an unsubscribe function.
 */
export function startAdoTokenListener(target: Window = window): () => void {
    const handler = (event: MessageEvent): void => {
        if (event.source !== target) {
            return;
        }
        if (isAdoTokenMessage(event.data)) {
            setAdoToken(event.data.token);
        }
    };
    target.addEventListener('message', handler);
    return () => {
        target.removeEventListener('message', handler);
    };
}
