// MAIN-world hook that captures the Azure DevOps SPA's bearer token.
//
// Installed at document_start (before ADO's own bundle runs) so it wraps `fetch`
// in time to observe the `Authorization: Bearer <token>` header ADO attaches to
// its `_apis` requests. Each fresh token is relayed to the isolated content script
// via postMessage. See token.ts for why the extension needs this.

import { ADO_TOKEN_MESSAGE } from './token';

// The narrow slice of `window` the hook touches — kept minimal so the capture
// logic is unit-testable with a plain fake object.
export interface AdoTokenCaptureTarget {
    fetch: typeof fetch;
    location: { origin: string };
    postMessage: (message: unknown, targetOrigin: string) => void;
}

/**
 * The `Authorization` value to relay, but only for a Bearer-authenticated `_apis`
 * request — the tokens ADO issues for its REST API. Returns null otherwise.
 */
export function bearerForApiRequest(
    authorization: string | null | undefined,
    url: string,
): string | null {
    if (!authorization || !/^Bearer\s+\S/i.test(authorization)) {
        return null;
    }
    return url.includes('/_apis/') ? authorization : null;
}

/** Read the `Authorization` header out of any of fetch's `HeadersInit` shapes. */
export function readAuthorizationHeader(headers: HeadersInit | undefined): string | null {
    if (!headers) {
        return null;
    }
    if (headers instanceof Headers) {
        return headers.get('Authorization');
    }
    if (Array.isArray(headers)) {
        const match = headers.find(([name]) => name.toLowerCase() === 'authorization');
        return match ? match[1] : null;
    }
    for (const [name, value] of Object.entries(headers)) {
        if (name.toLowerCase() === 'authorization') {
            return value;
        }
    }
    return null;
}

function requestUrl(input: RequestInfo | URL): string {
    if (typeof input === 'string') {
        return input;
    }
    if (input instanceof URL) {
        return input.href;
    }
    if (input instanceof Request) {
        return input.url;
    }
    return '';
}

/**
 * Wrap `target.fetch` to relay the bearer token ADO attaches to its own `_apis`
 * requests. Deduplicates so an unchanged token isn't re-posted. Capturing never
 * interferes with (or throws out of) the page's own fetch.
 */
export function installAdoTokenCapture(target: AdoTokenCaptureTarget): void {
    let lastRelayed = '';
    const relay = (authorization: string | null | undefined, url: string): void => {
        const token = bearerForApiRequest(authorization, url);
        if (!token || token === lastRelayed) {
            return;
        }
        lastRelayed = token;
        target.postMessage({ type: ADO_TOKEN_MESSAGE, token }, target.location.origin);
    };

    const originalFetch = target.fetch;
    target.fetch = function (
        this: unknown,
        input: RequestInfo | URL,
        init?: RequestInit,
    ): Promise<Response> {
        try {
            let authorization = readAuthorizationHeader(init?.headers);
            if (!authorization && input instanceof Request) {
                authorization = input.headers.get('Authorization');
            }
            relay(authorization, requestUrl(input));
        } catch {
            // Never let token capture break the page's fetch.
        }
        return originalFetch.call(this, input as RequestInfo, init);
    } as typeof fetch;
}
