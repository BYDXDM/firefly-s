import type { NextRequest } from 'next/server';

/**
 * 构造 API 路由处理器的伪 NextRequest：
 * 真实 Request（提供 json()/headers）+ 伪造 nextUrl（searchParams），
 * 不经 Next.js 内部，也不发任何真实请求。
 */
export function makeReq(
  url: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): NextRequest {
  const headers = new Headers(init.headers);
  let body: BodyInit | undefined;
  if (init.body !== undefined) {
    body = typeof init.body === 'string' ? init.body : JSON.stringify(init.body);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  }
  const req = new Request(url, { method: init.method ?? 'GET', headers, body });
  return Object.assign(req, { nextUrl: new URL(url) }) as unknown as NextRequest;
}
