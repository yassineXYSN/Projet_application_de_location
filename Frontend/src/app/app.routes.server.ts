import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'dashboard/**',
    renderMode: RenderMode.Server // Use server-side rendering instead of prerendering for dashboard
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
