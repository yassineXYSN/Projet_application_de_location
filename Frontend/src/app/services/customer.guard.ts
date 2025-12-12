import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from './auth.service';
import { map, catchError } from 'rxjs/operators';
import { of } from 'rxjs';

/**
 * Customer Guard - Only allows customer role to access protected routes
 * Redirects admin/seller users away from customer pages (like booking)
 */
export const customerGuard: CanActivateFn = (route) => {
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
                    if (user && user.role === 'customer') {
                        return true;
                    }
                    // User is authenticated but not customer, redirect based on role
                    if (user) {
                        if (user.role === 'admin' || user.role === 'seller') {
                            console.warn('[CustomerGuard] Admin/seller cannot access customer pages, redirecting to dashboard');
                            return router.createUrlTree(['/dashboard']);
                        }
                        // Unknown role, redirect to home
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
    if (user && user.role === 'customer') {
        return true;
    }
    
    // User is authenticated but not customer, redirect based on role
    if (user && (user.role === 'admin' || user.role === 'seller')) {
        console.warn('[CustomerGuard] Admin/seller cannot access customer pages, redirecting to dashboard');
        return router.createUrlTree(['/dashboard']);
    }
    
    // Unknown role or no user, redirect to home
    return router.createUrlTree(['/']);
};
























