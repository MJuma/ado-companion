import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    ADO_TOKEN_MESSAGE,
    getAdoToken,
    isAdoTokenMessage,
    setAdoToken,
    startAdoTokenListener,
} from './token';

afterEach(() => {
    setAdoToken(null);
});

describe('getAdoToken / setAdoToken', () => {
    it('defaults to null', () => {
        expect(getAdoToken()).toBeNull();
    });

    it('stores and clears the token', () => {
        setAdoToken('Bearer abc');
        expect(getAdoToken()).toBe('Bearer abc');
        setAdoToken(null);
        expect(getAdoToken()).toBeNull();
    });
});

describe('isAdoTokenMessage', () => {
    it('accepts a well-formed relay message', () => {
        expect(isAdoTokenMessage({ type: ADO_TOKEN_MESSAGE, token: 'Bearer x' })).toBe(true);
    });

    it('rejects non-objects and wrong shapes', () => {
        expect(isAdoTokenMessage(null)).toBe(false);
        expect(isAdoTokenMessage('Bearer x')).toBe(false);
        expect(isAdoTokenMessage({ type: 'other', token: 'x' })).toBe(false);
        expect(isAdoTokenMessage({ type: ADO_TOKEN_MESSAGE })).toBe(false);
        expect(isAdoTokenMessage({ type: ADO_TOKEN_MESSAGE, token: 42 })).toBe(false);
    });
});

interface FakeWindow {
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
}

function fakeWindow(): { win: FakeWindow; fire: (event: unknown) => void } {
    let handler: ((event: unknown) => void) | undefined;
    const win: FakeWindow = {
        addEventListener: vi.fn((_type: string, fn: (event: unknown) => void) => {
            handler = fn;
        }),
        removeEventListener: vi.fn(),
    };
    return {
        win,
        fire: (event: unknown) => handler?.(event),
    };
}

describe('startAdoTokenListener', () => {
    it('stores tokens relayed from the same window', () => {
        const { win, fire } = fakeWindow();
        startAdoTokenListener(win as unknown as Window);

        fire({ source: win, data: { type: ADO_TOKEN_MESSAGE, token: 'Bearer relayed' } });

        expect(getAdoToken()).toBe('Bearer relayed');
    });

    it('ignores messages from other sources', () => {
        const { win, fire } = fakeWindow();
        startAdoTokenListener(win as unknown as Window);

        fire({ source: {}, data: { type: ADO_TOKEN_MESSAGE, token: 'Bearer other' } });

        expect(getAdoToken()).toBeNull();
    });

    it('ignores unrelated messages', () => {
        const { win, fire } = fakeWindow();
        startAdoTokenListener(win as unknown as Window);

        fire({ source: win, data: { type: 'something-else' } });

        expect(getAdoToken()).toBeNull();
    });

    it('unsubscribes on cleanup', () => {
        const { win } = fakeWindow();
        const stop = startAdoTokenListener(win as unknown as Window);

        stop();

        expect(win.removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
    });
});
