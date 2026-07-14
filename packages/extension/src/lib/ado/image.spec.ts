import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadAdoImage } from './image';
import { setAdoToken } from './token';

const fetchMock = vi.fn();

beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    setAdoToken(null);
});

afterEach(() => {
    vi.unstubAllGlobals();
    setAdoToken(null);
});

const IMAGE_URL = 'https://dev.azure.com/o/_apis/git/repositories/r/items?download=true';

describe('loadAdoImage', () => {
    it('returns the URL unchanged (no fetch) when no token is captured', async () => {
        const result = await loadAdoImage(IMAGE_URL);

        expect(result.src).toBe(IMAGE_URL);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(() => result.revoke()).not.toThrow();
    });

    it('fetches the bytes with the token and returns a revocable object URL', async () => {
        setAdoToken('Bearer x');
        const blob = new Blob(['img']);
        fetchMock.mockResolvedValue({
            ok: true,
            status: 200,
            blob: () => Promise.resolve(blob),
        } as unknown as Response);
        const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
        const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

        const result = await loadAdoImage(IMAGE_URL);

        expect(fetchMock).toHaveBeenCalledOnce();
        expect(createSpy).toHaveBeenCalledWith(blob);
        expect(result.src).toBe('blob:mock');

        result.revoke();
        expect(revokeSpy).toHaveBeenCalledWith('blob:mock');

        createSpy.mockRestore();
        revokeSpy.mockRestore();
    });
});
