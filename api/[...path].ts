import { getServerlessApp } from '../server.ts';

export default function handler(req: any, res: any) {
  if (typeof req.url === 'string' && !req.url.startsWith('/api')) {
    const rawPath = req.query?.path;
    const joinedPath = Array.isArray(rawPath) ? rawPath.join('/') : typeof rawPath === 'string' ? rawPath : '';
    req.url = joinedPath ? `/api/${joinedPath}` : `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
  }
  const app = getServerlessApp();
  return app(req, res);
}
