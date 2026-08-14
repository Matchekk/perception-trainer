/* global URL, Headers, Response, Request */

const worker = {
  async fetch(request, env) {
    const withAbsoluteSocialImage = async (response) => {
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('text/html')) {
        return response;
      }

      const origin = new URL(request.url).origin;
      const html = (await response.text()).replaceAll('__SITE_ORIGIN__', origin);
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return new Response(html, { status: response.status, statusText: response.statusText, headers });
    };

    const response = await env.ASSETS.fetch(request);

    if (response.status !== 404 || request.method !== 'GET') {
      return withAbsoluteSocialImage(response);
    }

    const accept = request.headers.get('accept') ?? '';
    if (!accept.includes('text/html')) {
      return response;
    }

    const fallbackUrl = new URL('/index.html', request.url);
    const fallback = await env.ASSETS.fetch(new Request(fallbackUrl, request));
    return withAbsoluteSocialImage(fallback);
  }
};

export default worker;
