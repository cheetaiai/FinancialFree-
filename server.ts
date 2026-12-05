import http from 'http';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import app from './server/app';

dotenv.config();

const PORT = 3000;

async function startServer() {
  const httpServer = http.createServer(app);
  const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
  if (!enableHmr) {
    process.env.DISABLE_HMR = 'true';
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: enableHmr ? undefined : false,
        hmr: enableHmr ? { server: httpServer } : false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(expressStaticFallback(distPath));
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop any existing process on port ${PORT} and retry.`);
      process.exit(1);
    }
    console.error('Server error:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FinancialFree server running on http://localhost:${PORT}`);
  });
}

function expressStaticFallback(distPath: string) {
  return (req: any, res: any, next: any) => {
    // If request is for an API route that wasn't matched, send 404 json
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: `API route ${req.method} ${req.path} not found` });
    }
    express.static(distPath)(req, res, () => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  };
}

startServer();

