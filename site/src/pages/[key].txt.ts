import type { APIRoute, GetStaticPaths } from 'astro';
import { INDEXNOW_KEY } from '../lib/indexnow.js';

// The IndexNow key file: its name and its whole content are the key, as the protocol asks.
export const getStaticPaths = (() => [{ params: { key: INDEXNOW_KEY } }]) satisfies GetStaticPaths;

export const GET: APIRoute = () => new Response(INDEXNOW_KEY, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
