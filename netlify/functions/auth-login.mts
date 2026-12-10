import { handleLoginRequest } from '../../server/core';

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Método não permitido.' }, { status: 405 });
  }

  try {
    const body = (await req.json()) as { password?: string };
    const clientIp =
      req.headers.get('x-nf-client-connection-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'netlify';
    const result = handleLoginRequest(body?.password, clientIp);
    const headers: Record<string, string> = {};
    if (result.retryAfterSeconds) {
      headers['Retry-After'] = String(result.retryAfterSeconds);
    }
    return Response.json(result.body, { status: result.status, headers });
  } catch {
    return Response.json({ error: 'Requisição inválida.' }, { status: 400 });
  }
};
