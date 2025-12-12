import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { map, catchError } from 'rxjs/operators';
import { of } from 'rxjs';

/**
 * Super Admin Guard - Only allows super admin to access protected routes
 */
export const superAdminGuard: CanActivateFn = (route) => {
    const router = inject(Router);
    const platformId = inject(PLATFORM_ID);
    
    const routePath = '/' + route.url.map(u => u.path).join('/');
    
    // If not in browser (SSR), allow access and let client-side handle it
    if (!isPlatformBrowser(platformId)) {
        return true;
    }
    
    // Client-side check
    let token: string | null = null;
    try {
        if (typeof localStorage !== 'undefined') {
            token = localStorage.getItem('super_admin_token');
        }
    } catch {
        token = null;
    }
    
    if (!token) {
        return router.createUrlTree(['/super-admin/login'], { queryParams: { returnUrl: routePath } });
    }
    
    // Token exists, allow access
    return true;
};





















