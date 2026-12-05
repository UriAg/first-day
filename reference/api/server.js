// Minimal Lumen API: enough endpoints for the reference situations. No dependencies.
const http = require('node:http');

const products = [
  { id: 117, name: 'Lámpara de escritorio', price: 18999 },
  { id: 204, name: 'Taza térmica', price: 7499 },
];

const log = (msg) => console.log(`[Nest] 1  - ${new Date().toISOString()}     LOG ${msg}`);

http
  .createServer((req, res) => {
    const started = Date.now();
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
      if (req.url !== '/health')
        log(`[HTTP] ${req.method} ${req.url} ${status} ${Date.now() - started}ms`);
    };
    if (req.url === '/health') return send(200, { status: 'ok' });
    if (req.url === '/api/products' || req.url === '/products') return send(200, products);
    if (req.url === '/checkout' || req.url === '/api/checkout') {
      if (!process.env.PAYMENT_API_KEY) {
        console.error(
          `[Nest] 1  - ${new Date().toISOString()}   ERROR [CheckoutService] PAYMENT_API_KEY is not set`,
        );
        return send(500, { statusCode: 500, message: 'Internal server error' });
      }
      return send(201, { order: 13173, status: 'paid' });
    }
    return send(404, { statusCode: 404, message: 'Not Found' });
  })
  .listen(3000, () => log('[NestApplication] Nest application successfully started'));
