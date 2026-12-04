// Vercel Function: allowlisted, read-only proxy for public scientific databases without CORS.
import { handleProxy } from '../src/platform/proxyPolicy.js';

export function GET(request: Request): Promise<Response> {
  return handleProxy(request);
}
