// Loading Azure DevOps image bytes (doc images, LFS-resolved) for an `<img>`.
//
// An `<img src>` pointing at an ADO items URL loads with the browser's ambient
// cookies. On Entra-token / multi-account orgs that cookie resolves to the wrong
// identity (see http.ts / token.ts), so the image 401s just like the REST calls.
// When a bearer token has been captured we therefore fetch the bytes ourselves
// (token auth, cookies omitted) and hand back an object URL; otherwise we keep the
// original URL for direct cookie-authed loading — so orgs on the old cookie-only
// flow are unaffected.

import { adoGetBlob } from './http';
import { getAdoToken } from './token';

export interface LoadedImage {
    /** The value to assign to `img.src`. */
    src: string;
    /** Releases the object URL when the image is no longer needed (no-op for a passthrough URL). */
    revoke: () => void;
}

const noop = (): void => {};

/**
 * Resolve an ADO image URL to a value an `<img>` can load. With a captured bearer
 * token, fetch the bytes and return an object URL (the caller must `revoke()` it);
 * otherwise return the URL unchanged for cookie-authed loading.
 */
export async function loadAdoImage(url: string): Promise<LoadedImage> {
    if (!getAdoToken()) {
        return { src: url, revoke: noop };
    }
    const blob = await adoGetBlob(url);
    const objectUrl = URL.createObjectURL(blob);
    return {
        src: objectUrl,
        revoke: () => {
            URL.revokeObjectURL(objectUrl);
        },
    };
}
