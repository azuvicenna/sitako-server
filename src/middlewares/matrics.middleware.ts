import { Request, Response, NextFunction } from 'express';
import client from 'prom-client';

export const register = new client.Registry();

client.collectDefaultMetrics({ register });

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Durasi pemrosesan HTTP request dalam detik',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

const httpRequestTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total request HTTP yang masuk',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

/**
 * Mengambil template route (mis. /users/:id) agar label metrik Prometheus
 * terhindar dari high cardinality pada path dinamis atau 404 scanner.
 */
function resolveRoute(req: Request): string {
  if (req.route?.path) {
    return `${req.baseUrl || ''}${req.route.path}`;
  }
  return 'unmatched_route';
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const stopTimer = httpRequestDuration.startTimer();

  res.on('finish', () => {
    const labels = {
      method: req.method,
      route: resolveRoute(req),
      status_code: String(res.statusCode),
    };

    stopTimer(labels);
    httpRequestTotal.inc(labels);
  });

  next();
}

export async function metricsHandler(_req: Request, res: Response): Promise<void> {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (err) {
    res.status(500).end();
  }
}
