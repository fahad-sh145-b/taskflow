const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const initTelemetry = () => {
    const licenseKey = (process.env.NEW_RELIC_LICENSE_KEY || '').trim();

    if (!licenseKey) {
        return {
            enabled: false,
            flushTelemetry: () => {}
        };
    }

    const { trace } = require('@opentelemetry/api');
    const { NodeSDK } = require('@opentelemetry/sdk-node');
    const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
    const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
    const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
    const { MongooseInstrumentation } = require('@opentelemetry/instrumentation-mongoose');
    const { waitUntil } = require('@vercel/functions');

    const isEu = (process.env.NEW_RELIC_REGION || '').trim().toLowerCase() === 'eu';
    const otlpUrl =
        process.env.NEW_RELIC_OTLP_ENDPOINT ||
        (isEu ? 'https://otlp.eu01.nr-data.net/v1/traces' : 'https://otlp.nr-data.net/v1/traces');

    const serviceName =
        process.env.NEW_RELIC_APP_NAME ||
        process.env.OTEL_SERVICE_NAME ||
        'taskflow-backend';

    const sdk = new NodeSDK({
        serviceName,
        traceExporter: new OTLPTraceExporter({
            url: otlpUrl,
            headers: {
                'api-key': licenseKey
            }
        }),
        instrumentations: [
            new HttpInstrumentation({
                ignoreIncomingRequestHook: (req) =>
                    req.url === '/health' || req.url === '/api/health'
            }),
            new ExpressInstrumentation(),
            new MongooseInstrumentation()
        ]
    });

    sdk.start();
    console.log(`✅ [Telemetry] New Relic OpenTelemetry APM enabled for "${serviceName}"`);

    /**
     * Flushes pending OpenTelemetry spans before Vercel freezes the serverless container.
     */
    const flushTelemetry = () => {
        const tracerProvider = trace.getTracerProvider();
        const delegate =
            (typeof tracerProvider.getDelegate === 'function' && tracerProvider.getDelegate()) ||
            sdk._tracerProvider;

        if (delegate && typeof delegate.forceFlush === 'function') {
            const flushPromise = delegate.forceFlush().catch((err) => {
                console.warn('⚠️ [Telemetry] Span flush error:', err.message);
            });
            try {
                waitUntil(flushPromise);
            } catch (_) {
                // Outside Vercel runtime, flush runs asynchronously on its own
            }
        }
    };

    return {
        enabled: true,
        flushTelemetry
    };
};

module.exports = initTelemetry();
