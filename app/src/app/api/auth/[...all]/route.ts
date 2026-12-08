import { toNextJsHandler } from 'better-auth/next-js';

import { getAuth } from '@/core/auth';
import { getAllConfigs } from '@/modules/config/service';

async function getHandler() {
  // Merged env + DB configs so env-fallback credentials (e.g. GOOGLE_CLIENT_ID)
  // reach the auth instance; DB rows still override env.
  const configs = await getAllConfigs();
  const auth = getAuth(configs);
  return toNextJsHandler(auth.handler);
}

export async function GET(req: Request) {
  const handler = await getHandler();
  return handler.GET(req);
}

export async function POST(req: Request) {
  const handler = await getHandler();
  return handler.POST(req);
}
