import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from './auth.service';
import { map, catchError } from 'rxjs/operators';
import { of } from 'rxjs';

/**
 * Admin Guard - Only allows admin and seller roles to access protected routes
 * Redirects customers and unauthenticated users away from admin pages
 */
export const adminGuard: CanActivateFn = (route) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const platformId = inject(PLATFORM_ID);
    
    const routePath = '/' + route.url.map(u => u.path).join('/');
    
    // If not in browser (SSR), allow access and let client-side handle it
    if (!isPlatformBrowser(platformId)) {
        return true;
    }
    
    // Client-side check
    // First check if user is authenticated
    if (!auth.isAuthenticated()) {
        // Check if token exists in storage
        const hasToken = auth.hasTokenInStorage();
        
        if (hasToken) {
            // Try to restore session first
            return auth.restoreSession().pipe(
                map((user) => {
                    if (user && (user.role === 'admin' || user.role === 'seller')) {
                        return true;
                    }
                    // User is authenticated but not admin/seller, redirect to home
                    if (user) {
                        console.warn('[AdminGuard] User is not admin/seller, redirecting to home');
                        return router.createUrlTree(['/']);
                    }
                    // No valid session, redirect to login
                    return router.createUrlTree(['/login'], { queryParams: { returnUrl: routePath } });
                }),
                catchError(() => {
                    return of(router.createUrlTree(['/login'], { queryParams: { returnUrl: routePath } }));
                })
            );
        }
        
        // No token found, redirect to login
        return router.createUrlTree(['/login'], { queryParams: { returnUrl: routePath } });
    }
    
    // User is authenticated, check role
    const user = auth.user();
    if (user && (user.role === 'admin' || user.role === 'seller')) {
        return true;
    }
    
    // User is authenticated but not admin/seller, redirect to home
    console.warn('[AdminGuard] User is not admin/seller, redirecting to home');
    return router.createUrlTree(['/']);
};
























