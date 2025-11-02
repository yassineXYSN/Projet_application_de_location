import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from './auth.service';
import { map, catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { UrlTree } from '@angular/router';

/**
 * Guest Guard - Prevents authenticated users from accessing guest-only pages (login, signup)
 * If user is authenticated, redirects them to home page or dashboard
 */
export const guestGuard: CanActivateFn = (route) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const platformId = inject(PLATFORM_ID);
    
    const routePath = '/' + route.url.map(u => u.path).join('/');
    
    // If not in browser (SSR), allow access and let client-side handle it
    if (!isPlatformBrowser(platformId)) {
        return true;
    }
    
    // Client-side check
    // If already authenticated, redirect away from auth pages
    if (auth.isAuthenticated()) {
        const user = auth.user();
        // Redirect sellers/admins to dashboard, others to home
        if (user?.role === 'seller' || user?.role === 'admin') {
            return router.createUrlTree(['/dashboard']);
        }
        return router.createUrlTree(['/']);
    }
    
    // Check if token exists in storage and try to restore session
    const hasToken = auth.hasTokenInStorage();
    
    if (hasToken) {
        // Try to restore session first
        return auth.restoreSession().pipe(
            map((user) => {
                if (user) {
                    // User successfully authenticated, redirect away
                    if (user.role === 'seller' || user.role === 'admin') {
                        return router.createUrlTree(['/dashboard']);
                    }
                    return router.createUrlTree(['/']);
                }
                // No valid session, allow access to auth pages
                return true;
            }),
            catchError(() => {
                // Session restoration failed, allow access to auth pages
                return of(true);
            })
        );
    }
    
    // No token found, allow access to auth pages
    return true;
};

