(() => {
    const win = window as Window & { __amoAudioInterceptorInstalled?: boolean };
    if (win.__amoAudioInterceptorInstalled) return;
    win.__amoAudioInterceptorInstalled = true;

    let isArmed = false;

    window.addEventListener('message', (event: MessageEvent) => {
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data?.source === 'AMO_AUDIO_BRIDGE_ARM') {
            isArmed = Boolean(event.data.armed);
        }
    });

    const origFetch = window.fetch;

    window.fetch = async function (...args: Parameters<typeof fetch>): Promise<Response> {
        const response = await origFetch.apply(this, args);
        if (!isArmed) return response;

        const url =
            typeof args[0] === 'string'
                ? args[0]
                : args[0] instanceof Request
                    ? args[0].url
                    : String(args[0] ?? '');

        if (url.includes('/v1/crupload')) {
            window.postMessage(
                {
                    source: 'AMO_AUDIO_INTERCEPTOR',
                    event: 'uploaded',
                    ok: response.ok,
                    status: response.status
                },
                window.location.origin
            );
        }

        if (url.includes('/async/folif') && response.body) {
            const clone = response.clone();
            void readStreamAndPost(clone.body!);
        }

        return response;
    };

    async function readStreamAndPost(body: ReadableStream<Uint8Array>): Promise<void> {
        try {
            const reader = body.getReader();
            const decoder = new TextDecoder('utf-8');
            let rawHtml = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                rawHtml += decoder.decode(value, { stream: true });
            }

            rawHtml += decoder.decode();
            window.postMessage(
                {
                    source: 'AMO_AUDIO_INTERCEPTOR',
                    event: 'folif',
                    rawHtml
                },
                window.location.origin
            );
        } catch (err) {
            window.postMessage(
                {
                    source: 'AMO_AUDIO_INTERCEPTOR',
                    event: 'error',
                    error: (err as Error).message
                },
                window.location.origin
            );
        }
    }
})();
