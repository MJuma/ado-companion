import { describe, expect, it, vi } from 'vitest';

import { ADO_TOKEN_MESSAGE } from './token';
import {
    bearerForApiRequest,
    installAdoTokenCapture,
    readAuthorizationHeader,
} from './token-capture';
import type { AdoTokenCaptureTarget } from './token-capture';

describe('bearerForApiRequest', () => {
    it('returns the value for a Bearer-authed _apis request', () => {
        const auth = 'Bearer eyJabc';
        expect(bearerForApiRequest(auth, 'https://dev.azure.com/o/_apis/git/x')).toBe(auth);
    });

    it('ignores non-Bearer or missing authorization', () => {
        expect(bearerForApiRequest(null, 'https://dev.azure.com/o/_apis/x')).toBeNull();
        expect(bearerForApiRequest('', 'https://dev.azure.com/o/_apis/x')).toBeNull();
        expect(bearerForApiRequest('Basic abc', 'https://dev.azure.com/o/_apis/x')).toBeNull();
        expect(bearerForApiRequest('Bearer', 'https://dev.azure.com/o/_apis/x')).toBeNull();
    });

    it('ignores requests that are not to the REST API', () => {
        expect(bearerForApiRequest('Bearer x', 'https://dev.azure.com/o/_git/repo')).toBeNull();
    });
});

describe('readAuthorizationHeader', () => {
    it('reads from a Headers instance', () => {
        const headers = new Headers({ Authorization: 'Bearer h' });
        expect(readAuthorizationHeader(headers)).toBe('Bearer h');
    });

    it('reads from an array of tuples (case-insensitive)', () => {
        expect(readAuthorizationHeader([['authorization', 'Bearer a']])).toBe('Bearer a');
    });

    it('reads from a record (case-insensitive)', () => {
        expect(readAuthorizationHeader({ Authorization: 'Bearer r' })).toBe('Bearer r');
    });

    it('returns null when absent or undefined', () => {
        expect(readAuthorizationHeader(undefined)).toBeNull();
        expect(readAuthorizationHeader({ 'X-Other': 'y' })).toBeNull();
        expect(readAuthorizationHeader([['x-other', 'y']])).toBeNull();
    });
});

function fakeTarget(): { target: AdoTokenCaptureTarget; original: ReturnType<typeof vi.fn> } {
    const original = vi.fn(() => Promise.resolve(new Response('ok')));
    const target: AdoTokenCaptureTarget = {
        fetch: original as unknown as typeof fetch,
        location: { origin: 'https://dev.azure.com' },
        postMessage: vi.fn(),
    };
    return { target, original };
}

describe('installAdoTokenCapture', () => {
    it('relays the bearer token from an _apis fetch', () => {
        const { target } = fakeTarget();
        installAdoTokenCapture(target);

        void target.fetch('https://dev.azure.com/o/_apis/git/threads', {
            headers: { Authorization: 'Bearer captured' },
        });

        expect(target.postMessage).toHaveBeenCalledWith(
            { type: ADO_TOKEN_MESSAGE, token: 'Bearer captured' },
            'https://dev.azure.com',
        );
    });

    it('reads the token from a Request input', () => {
        const { target } = fakeTarget();
        installAdoTokenCapture(target);

        const request = new Request('https://dev.azure.com/o/_apis/git/pr', {
            headers: { Authorization: 'Bearer req' },
        });
        void target.fetch(request);

        expect(target.postMessage).toHaveBeenCalledWith(
            { type: ADO_TOKEN_MESSAGE, token: 'Bearer req' },
            'https://dev.azure.com',
        );
    });

    it('deduplicates an unchanged token', () => {
        const { target } = fakeTarget();
        installAdoTokenCapture(target);

        const init = { headers: { Authorization: 'Bearer same' } };
        void target.fetch('https://dev.azure.com/o/_apis/a', init);
        void target.fetch('https://dev.azure.com/o/_apis/b', init);

        expect(target.postMessage).toHaveBeenCalledTimes(1);
    });

    it('reads the request URL from a URL input', () => {
        const { target } = fakeTarget();
        installAdoTokenCapture(target);

        void target.fetch(new URL('https://dev.azure.com/o/_apis/git/x'), {
            headers: { Authorization: 'Bearer url' },
        });

        expect(target.postMessage).toHaveBeenCalledWith(
            { type: ADO_TOKEN_MESSAGE, token: 'Bearer url' },
            'https://dev.azure.com',
        );
    });

    it('treats an unrecognized input shape as a non-api request', async () => {
        const { target, original } = fakeTarget();
        installAdoTokenCapture(target);

        await target.fetch({} as unknown as RequestInfo, {
            headers: { Authorization: 'Bearer x' },
        });

        expect(target.postMessage).not.toHaveBeenCalled();
        expect(original).toHaveBeenCalledOnce();
    });

    it('does not relay for non-api requests', () => {
        const { target } = fakeTarget();
        installAdoTokenCapture(target);

        void target.fetch('https://dev.azure.com/o/_git/repo', {
            headers: { Authorization: 'Bearer nope' },
        });

        expect(target.postMessage).not.toHaveBeenCalled();
    });

    it('forwards the call to the original fetch and returns its result', async () => {
        const { target, original } = fakeTarget();
        installAdoTokenCapture(target);

        const result = await target.fetch('https://dev.azure.com/o/_apis/x');

        expect(original).toHaveBeenCalledWith('https://dev.azure.com/o/_apis/x', undefined);
        expect(result).toBeInstanceOf(Response);
    });

    it('never throws out of the wrapped fetch when header parsing fails', async () => {
        const { target, original } = fakeTarget();
        installAdoTokenCapture(target);

        // A headers object whose enumeration throws must not break the page's fetch.
        const hostileHeaders = new Proxy(
            {},
            {
                ownKeys() {
                    throw new Error('boom');
                },
            },
        ) as HeadersInit;

        await expect(
            target.fetch('https://dev.azure.com/o/_apis/x', { headers: hostileHeaders }),
        ).resolves.toBeInstanceOf(Response);
        expect(original).toHaveBeenCalledOnce();
        expect(target.postMessage).not.toHaveBeenCalled();
    });
});
