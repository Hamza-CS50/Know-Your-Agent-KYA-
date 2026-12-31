import express, { type Express } from 'express';
import helmet from 'helmet';
import { loadConfig, type AppConfig } from './config.ts';
import { KyaDatabase } from './db/database.ts';
import { errorHandler } from './core/errors.ts';
import { requestContext } from './middleware/requestContext.ts';
import { buildServices, createApiRouter, type KyaServices } from './routes/apiRouter.ts';

export interface KyaServerInstance {
  app: Express;
  db: KyaDatabase;
  config: AppConfig;
  services: KyaServices;
}

export function createServerApp(overrides: Partial<AppConfig> = {}): KyaServerInstance {
  const config = loadConfig(overrides);
  const db = new KyaDatabase(config.dbPath);
  const services = buildServices(db, config);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers (frameguard & CSP disabled to permit AI Studio iframe & Vite dev module graph)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: false,
    }),
  );

  // Explicit CORS allowlist (never wildcard on authenticated routes)
  app.use((req, res, next) => {
    const origin = req.header('origin');
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-Requested-With, X-Request-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS' && req.path.startsWith('/api/')) {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(requestContext);
  app.use(express.json({ limit: '3mb' }));

  app.use(createApiRouter(db, config, services));
  app.use(errorHandler);

  return { app, db, config, services };
}
