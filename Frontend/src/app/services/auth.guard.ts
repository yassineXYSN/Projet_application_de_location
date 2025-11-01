import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from './auth.service';
import { map, catchError, switchMap } from 'rxjs/operators';
import { of, timer, Observable } from 'rxjs';
import { UrlTree } from '@angular/router';

export const authGuard: CanActivateFn = (route) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const platformId = inject(PLATFORM_ID);
    
    const routePath = '/' + route.url.map(u => u.path).join('/');
    console.log('[AuthGuard] Checking route:', routePath);
    console.log('[AuthGuard] isPlatformBrowser:', isPlatformBrowser(platformId));
    
    // If not in browser (SSR), allow access and let client-side handle it
    // The guard will re-run on the client side after hydration
    if (!isPlatformBrowser(platformId)) {
        console.log('[AuthGuard] Running on server, allowing access (will re-check on client)');
        return true;
    }
    
    // Client-side check
    // If already authenticated, allow access immediately
    if (auth.isAuthenticated()) {
        console.log('[AuthGuard] User already authenticated, allowing access');
        return true;
    }
    
    // Check if token exists in storage
    const hasToken = auth.hasTokenInStorage();
    console.log('[AuthGuard] hasTokenInStorage returned:', hasToken);
    console.log('[AuthGuard] Direct localStorage check:', typeof localStorage !== 'undefined' ? localStorage.getItem('auth_token')?.substring(0, 20) : 'localStorage undefined');
    
    if (hasToken) {
        console.log('[AuthGuard] Token found in storage, restoring session...');
        return auth.restoreSession().pipe(
            map((user) => {
                console.log('[AuthGuard] Session restoration completed, user:', user ? user.email : 'null');
                if (user) {
                    console.log('[AuthGuard] User restored successfully, allowing access');
                    return true;
                }
                console.warn('[AuthGuard] Session restoration returned null, redirecting to login');
                return router.createUrlTree(['/login'], { queryParams: { returnUrl: routePath } });
            }),
            catchError((err) => {
                console.error('[AuthGuard] Session restoration failed:', err);
                return of(router.createUrlTree(['/login'], { queryParams: { returnUrl: routePath } }));
            })
        );
    }
    
    // No token found
    console.log('[AuthGuard] No token found in storage, redirecting to login');
    return router.createUrlTree(['/login'], { queryParams: { returnUrl: routePath } });
};


