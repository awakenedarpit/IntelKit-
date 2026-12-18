import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return response;

  const path = request.nextUrl.pathname;
  const isAuthPage = path === '/login' || path === '/signup';
  const isPublicPage =
    isAuthPage ||
    path === '/' ||
    path === '/reset-password' ||
    path === '/privacy' ||
    path === '/terms' ||
    path === '/cookies';
  const isAuthRoute = path.startsWith('/auth/');
  const isApi = path.startsWith('/api');

  const hasSupabaseCookie = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (!hasSupabaseCookie) {
    if (!isPublicPage && !isAuthRoute && !isApi) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('next', `${path}${request.nextUrl.search}`);
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();

  if (!user && !isPublicPage && !isAuthRoute && !isApi) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', `${path}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isAuthPage) {
    const next = request.nextUrl.searchParams.get('next');
    const target =
      next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
        ? next
        : '/';
    return NextResponse.redirect(new URL(target, request.url));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|og-image.*\\.png|robots\\.txt|sitemap\\.xml|brand/).*)'],
};
