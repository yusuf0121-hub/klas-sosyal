import { handleKlasWebGeneration } from '../src/server/klas-web-generation';

type VercelRequestLike = {
  method?: string;
  headers?: { authorization?: string | string[] };
  body?: unknown;
};

type VercelResponseLike = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
};

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const authorization = typeof req.headers?.authorization === 'string' ? req.headers.authorization : undefined;
  const result = await handleKlasWebGeneration(authorization, req.body);
  return res.status(result.status).json(result.body);
}
