import { getServerlessApp } from '../server.ts';

export default function handler(req: any, res: any) {
  try {
    if (typeof req.url === 'string' && !req.url.startsWith('/api')) {
      const rawPath = req.query?.path;
      const joinedPath = Array.isArray(rawPath) ? rawPath.join('/') : typeof rawPath === 'string' ? rawPath : '';
      req.url = joinedPath ? `/api/${joinedPath}` : `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
    }
    const app = getServerlessApp();
    return app(req, res);
  } catch (err: any) {
    console.error('Serverless index handler error:', err);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (!res.headersSent) {
      res.status(500).json({ error: err?.message || 'Internal server error' });
    }
  }
}

