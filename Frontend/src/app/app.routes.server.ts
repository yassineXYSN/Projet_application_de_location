import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Dynamic parameterized routes should render on-demand (not prerender)
  {
    path: 'car-detail/**',
    renderMode: RenderMode.Server
  },
  {
    path: 'booking/**',
    renderMode: RenderMode.Server
  },
  {
    path: 'dashboard/**',
    renderMode: RenderMode.Server // Use server-side rendering instead of prerendering for dashboard
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
