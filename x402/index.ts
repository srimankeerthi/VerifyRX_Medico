/**
 * X402 Hackathon Starter Kit - Main Server
 *
 * This server demonstrates how to build payment-protected API endpoints
 * using the x402 protocol on Algorand TestNet.
 *
 * TEAM QUICK START:
 * 1. Import handlers from ./handlers/ directory
 * 2. Enable endpoints in endpoints.config.ts
 * 3. Register routes below
 * 4. Start server: npm start
 * 5. Test: curl http://localhost:4021/your-endpoint
 */

import { config } from 'dotenv';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { paymentMiddleware } from '@x402/hono';
import { x402ResourceServer, HTTPFacilitatorClient } from '@x402/core/server';
import type { ResourceServerExtension } from '@x402/core/types';
import { ExactAvmScheme } from '@x402/avm/exact/server';
import { ALGORAND_TESTNET_CAIP2 } from '@x402/avm';
import { bazaarResourceServerExtension } from '@x402-avm/extensions';

// Import handler functions
// Import handler functions


// ✅ VerifyRX Handler
import { handleMedicineVerification } from './medicine-verification';

// Import endpoint configuration
import createPaymentConfig, { EndpointConfig, ALGORAND_TESTNET_CAIP2_FULL } from './endpoints.config';


// Load environment variables
config();
// ════════════════════════════════════════════════════════════════════
// CONFIGURATION & SETUP
// ════════════════════════════════════════════════════════════════════

const avmAddress = process.env.AVM_ADDRESS;
const facilitatorUrl = process.env.FACILITATOR_URL;
const port = parseInt(process.env.PORT || '4021', 10);

// Validate required environment
if (!avmAddress || !facilitatorUrl) {
  console.error(
    '❌ Missing required environment variables:\n' +
    '   - AVM_ADDRESS (your Algorand wallet receiving payments)\n' +
    '   - FACILITATOR_URL (x402 facilitator service)'
  );
  process.exit(1);
}

console.log('\n' + '═'.repeat(60));
console.log('VerifyRX x402 Resource Server (Algorand TestNet)');
console.log('═'.repeat(60));
console.log('Configuration:');
console.log(`  Receiver Address: ${avmAddress}`);
console.log(`  Facilitator: ${facilitatorUrl}`);
console.log(`  Port: ${port}`);
console.log('═'.repeat(60) + '\n');

// Initialize x402 Resource Server
const facilitatorClient = new HTTPFacilitatorClient({ url: facilitatorUrl });
const x402Server = new x402ResourceServer(facilitatorClient)
  .register(ALGORAND_TESTNET_CAIP2_FULL, new ExactAvmScheme())
  .register(ALGORAND_TESTNET_CAIP2, new ExactAvmScheme())
  .registerExtension(bazaarResourceServerExtension as unknown as ResourceServerExtension);

// Create Hono app
const app = new Hono();

// ════════════════════════════════════════════════════════════════════
// MIDDLEWARE STACK
// ════════════════════════════════════════════════════════════════════

/**
 * CORS Middleware - MUST be first!
 *
 * Handles browser preflight requests and exposes payment headers
 * x402 requires wildcard CORS to expose Payment-Signature headers
 */
app.use('*', async (c, next) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PUT, DELETE, HEAD',
    'Access-Control-Allow-Headers': '*', // Critical for x402
    'Access-Control-Expose-Headers': '*', // Critical for x402
    'Access-Control-Max-Age': '86400',
  };

  // Handle OPTIONS preflight
  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  // Add headers to response
  Object.entries(corsHeaders).forEach(([key, value]) => {
    c.header(key, value);
  });

  await next();
});

/**
 * Logging Middleware
 *
 * Logs all requests for debugging and monitoring
 */
app.use('*', async (c, next) => {
  const timestamp = new Date().toISOString();
  console.log(`\n[${timestamp}] ${c.req.method.toUpperCase()} ${c.req.path}`);

  // Log headers (useful for debugging)
  if (c.req.header('payment-signature')) {
    console.log('  ✓ Payment-Signature header detected');
  }

  await next();
  console.log(`  Response: ${c.res.status}`);
});

/**
 * X402 Payment Middleware
 *
 * Applies payment protection to configured endpoints
 * Intercepts requests and enforces x402 protocol
 */
const paymentConfig: EndpointConfig = createPaymentConfig(avmAddress);
console.log('📋 Registered Payment-Protected Endpoints:');
Object.entries(paymentConfig).forEach(([route, config]) => {
  const price = config.accepts[0]?.price || 'unknown';
  console.log(`   ${route} - ${price} USDC - ${config.description}`);
});
console.log();

app.use(paymentMiddleware(paymentConfig as any, x402Server));

// ════════════════════════════════════════════════════════════════════
// ROUTE HANDLERS - Payment-Protected Endpoints
// ════════════════════════════════════════════════════════════════════

/**
 * These handlers are only called AFTER payment is verified
 * by the x402 middleware
 */

// Example 1: Weather Data - Pay $0.005




// ===========================================
// VerifyRX Medicine Verification Endpoint
// ===========================================

app.post(
  '/medicine-verify',
  handleMedicineVerification
);

/**
 * Demo / no-funds path — same verification handler, not in payment config
 * (no HTTP 402). Used when X402_DEMO_MODE=1 for local UI testing.
 */
app.post('/medicine-verify-demo', handleMedicineVerification);


// Example 2: Analytics - Uncomment to enable
// app.get('/analytics', handleAnalyticsRequest);
// app.post('/analytics/report', handleAnalyticsReportRequest);

// Example 3: AI Analysis - Uncomment to enable
// app.post('/ai-analysis', handleAIAnalysisRequest);
// app.post('/ai-analysis/batch', handleAIAnalysisBatchRequest);

// Example 4: Creator Content - Uncomment to enable
// app.get('/exclusive-content/:id', handleCreatorContentRequest);
// app.get('/creators/:wallet/content', handleCreatorContentListRequest);
// app.post('/creators/publish', handleCreatorPublishRequest);
// app.get('/creators/:wallet/earnings', handleCreatorEarningsRequest);

// ════════════════════════════════════════════════════════════════════
// PUBLIC ENDPOINTS - No payment required
// ════════════════════════════════════════════════════════════════════

/**
 * Health check - Use this to verify server is running
 * No payment required
 */
app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'verifyrx-x402',
    protocol: 'x402',
    network: 'Algorand TestNet',
    uptime: process.uptime(),
  });
});

/**
 * Info endpoint - Shows configured endpoints
 * Helpful for debugging and integration
 */
app.get('/info', (c) => {
  return c.json({
    service: 'verifyrx-x402',
    version: '1.0.0',
    protocol: 'x402',
    network: 'Algorand TestNet',
    receiver: avmAddress,
    endpoints: Object.keys(paymentConfig),
    documentation: 'See DEPLOY.md — POST /medicine-verify requires USDC payment',
  });
});

/**
 * Meme Styles endpoint - Shows available styles and themes
 * Public endpoint - no payment required
 */

// ════════════════════════════════════════════════════════════════════
// ERROR HANDLING
// ════════════════════════════════════════════════════════════════════

/**
 * 404 Handler
 *
 * Called when no route matches
 */
app.notFound((c) => {
  return c.json(
    {
      error: 'Endpoint not found',
      path: c.req.path,
      hint: 'Try GET /health or GET /info for diagnostics',
    },
    404
  );
});

// ════════════════════════════════════════════════════════════════════
// SERVER STARTUP
// ════════════════════════════════════════════════════════════════════

serve({ fetch: app.fetch, port }, () => {
  console.log('\n✅ x402 Resource Server is running!\n');
  console.log('═'.repeat(60));
  console.log('Endpoints:');
  console.log(`  API:     http://localhost:${port}`);
  console.log(`  Health:  http://localhost:${port}/health`);
  console.log(`  Info:    http://localhost:${port}/info`);
  console.log('═'.repeat(60));
  console.log('\n📚 QUICK COMMANDS:\n');
  console.log('Test health endpoint (no payment):');
  console.log(`  curl http://localhost:${port}/health\n`);
  console.log('Test payment endpoint (expects HTTP 402 without payment):');
  console.log(
    `  curl -i -X POST http://localhost:${port}/medicine-verify -H 'Content-Type: application/json' -d '{"name":"Paracetamol"}'\n`
  );
  console.log('Paid path: POST Express /api/x402/medicine-verify (server-side payer)');
  console.log('\n' + '═'.repeat(60) + '\n');
});