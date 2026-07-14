// Low-level fetch helpers for the Azure DevOps REST API.
//
// Requests authenticate the way ADO's own web app does: when the MAIN-world hook
// has captured the SPA's bearer token (see token.ts / token-capture.ts) we send it
// as `Authorization` and omit cookies — this pins the correct identity/tenant, so
// Entra-token orgs and multi-account browsers don't 401 (TF400813). When no token
// has been captured we fall back to the browser's ADO session cookies
// (`credentials: 'include'`). Either way we send `X-TFS-FedAuthRedirect: Suppress`
// so an unauthenticated request returns a JSON/empty 401 instead of an auth-redirect
// HTML page (which would otherwise fail JSON parsing in confusing ways).

import { getAdoToken } from './token';

export class AdoApiError extends Error {
    readonly status: number;
    readonly body: string;

    constructor(status: number, body: string) {
        super(`ADO API error ${status}: ${body}`);
        this.name = 'AdoApiError';
        this.status = status;
        this.body = body;
    }
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RequestOptions {
    json?: unknown;
    body?: BodyInit;
    contentType?: string;
}

function buildInit(method: HttpMethod, options: RequestOptions): RequestInit {
    const headers = new Headers({ 'X-TFS-FedAuthRedirect': 'Suppress' });
    const token = getAdoToken();
    // Prefer the captured bearer token (omitting cookies, like the SPA) so the
    // request resolves to the right identity; otherwise fall back to cookie auth.
    const init: RequestInit = {
        method,
        credentials: token ? 'omit' : 'include',
        headers,
    };

    if (token) {
        headers.set('Authorization', token);
    }

    if (options.json !== undefined) {
        headers.set('Content-Type', 'application/json');
        init.body = JSON.stringify(options.json);
    } else if (options.body !== undefined) {
        if (options.contentType) {
            headers.set('Content-Type', options.contentType);
        }
        init.body = options.body;
    }

    return init;
}

async function request(
    method: HttpMethod,
    url: string,
    options: RequestOptions = {},
): Promise<Response> {
    const response = await fetch(url, buildInit(method, options));
    if (!response.ok) {
        let body = '';
        try {
            body = await response.text();
        } catch {
            body = '';
        }
        throw new AdoApiError(response.status, body);
    }
    return response;
}

export async function adoGetJson<T>(url: string): Promise<T> {
    const response = await request('GET', url);
    return response.json() as Promise<T>;
}

export async function adoGetText(url: string): Promise<string> {
    const response = await request('GET', url);
    return response.text();
}

export async function adoGetBlob(url: string): Promise<Blob> {
    const response = await request('GET', url);
    return response.blob();
}

export async function adoSendJson<T>(
    method: HttpMethod,
    url: string,
    json?: unknown,
): Promise<T> {
    const response = await request(method, url, { json });
    return response.json() as Promise<T>;
}

export async function adoSendVoid(
    method: HttpMethod,
    url: string,
    json?: unknown,
): Promise<void> {
    await request(method, url, json === undefined ? {} : { json });
}

export async function adoPostBinary<T>(
    url: string,
    body: BodyInit,
    contentType = 'application/octet-stream',
): Promise<T> {
    const response = await request('POST', url, { body, contentType });
    return response.json() as Promise<T>;
}
