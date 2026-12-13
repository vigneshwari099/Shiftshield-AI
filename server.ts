import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachGeminiLiveWebSocketServer } from './server/ai/geminiLiveGateway';
import { validateProductionSecurityConfig } from './server/auth/authService';
import { ShiftShieldDatabase } from './server/db';
import { ConfigurableEnterpriseKnowledgeAdapter } from './server/knowledge/enterpriseRepository';
import { createApiRouter } from './server/routes/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function startServer(): Promise<void> {
  const app = express();
  const startedAtMs = Date.now();
  const port = Number(process.env.PORT || 3000);
  const host = '0.0.0.0';
  const isProduction = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const db = new ShiftShieldDatabase();
  validateProductionSecurityConfig(db.hasLiveAdmin());
  const knowledgeProvider = new ConfigurableEnterpriseKnowledgeAdapter(db);
  app.use('/api', createApiRouter(db, startedAtMs, knowledgeProvider));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.status(503).send('Production frontend build not found. Run npm run build first.');
      });
    }
  }

  const server = app.listen(port, host, () => {
    console.log(
      `[ShiftShield AI] Listening on http://${host}:${port} (${isProduction ? 'production' : 'development'}) | SQLite: ${db.dbPath}`
    );
  });

  const liveWss = attachGeminiLiveWebSocketServer(server, db, knowledgeProvider);

  const shutdown = () => {
    liveWss.close();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[ShiftShield AI] Failed to start server:', err);
  process.exit(1);
});
