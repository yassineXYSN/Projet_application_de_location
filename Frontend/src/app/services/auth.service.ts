import { Injectable, computed, signal } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, tap, switchMap, catchError, of, throwError, map } from 'rxjs';

export interface AuthUser {
	id: string;
	name: string;
	email: string;
	role?: string;
	avatar?: string;
}

export interface TokenResponse {
	access_token: string;
	token_type: string;
}

export interface PublicUser {
    _id: string;
    first_name?: string | null;
    last_name?: string | null;
    company_name?: string | null;
    email: string;
    role: string;
    phone_number?: string | null;
    address?: string | null;
    profile_picture?: string | null;
    // National ID fields (for customers)
    national_id?: string | null;
    national_id_type?: 'passport' | 'national_id' | null;
    national_id_front_image?: string | null;
    national_id_back_image?: string | null;
}

export interface SignupResponse {
	token: TokenResponse;
	user: PublicUser;
    verification_url?: string;
}

export interface VerifyResponse {
    detail: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
	private readonly currentUserSignal = signal<AuthUser | null>(null);
	private readonly tokenKey = 'auth_token';
	private readonly API_BASE = 'http://localhost:8000';
	private restoreSessionInProgress = false;
	private restoreSessionPromise: Observable<PublicUser | null> | null = null;
	
	// Track if we've attempted to restore session on this page load
	private hasAttemptedRestore = false;

	readonly user = this.currentUserSignal.asReadonly();
	readonly isAuthenticated = computed(() => !!this.currentUserSignal());

	// Simulate initial auth status (replace with real API later)
    initializeWithSample(authenticated: boolean = true): void { /* removed sample usage */ }

	constructor(private http: HttpClient) {}

	setUser(user: AuthUser): void {
		this.currentUserSignal.set(user);
	}

	clearUser(): void {
		this.currentUserSignal.set(null);
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem(this.tokenKey);
            }
        } catch (error) {
            console.error('[AuthService] clearUser: Error clearing token:', error);
        }
	}

	private storeToken(token: string, remember: boolean): void {
		try {
			if (typeof localStorage === 'undefined') {
				return;
			}
			// Always store token in localStorage to persist across page refreshes
			localStorage.setItem(this.tokenKey, token);
		} catch (error) {
			console.error('Error storing token:', error);
		}
	}

    private hasStorage(): boolean {
        try {
            if (typeof localStorage === 'undefined') {
                return false;
            }
            // Test if localStorage is actually accessible (not just defined)
            const test = '__localStorage_test__';
            localStorage.setItem(test, test);
            localStorage.removeItem(test);
            return true;
        } catch {
            return false;
        }
    }

	private getToken(): string | null {
		try {
			// Check if we're in browser environment
			if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
				// Silently return null during SSR - don't log as error
				return null;
			}
			const token = localStorage.getItem(this.tokenKey);
			if (token) {
				console.log('[AuthService] getToken: Token found, length:', token.length);
			} else {
				console.log('[AuthService] getToken: No token found in localStorage');
			}
			return token;
		} catch (error) {
			console.error('[AuthService] getToken: Error accessing localStorage:', error);
			return null;
		}
	}

    getMe(): Observable<PublicUser> {
        const token = this.getToken();
        if (!token) {
            console.error('[AuthService] getMe: No token available');
            throw new Error('No token');
        }
        console.log('[AuthService] getMe: Making request to /auth/me with token');
        const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
        return this.http.get<PublicUser>(`${this.API_BASE}/auth/me`, { headers }).pipe(
            catchError((err) => {
                console.error('[AuthService] getMe: Request failed:', err);
                console.error('[AuthService] getMe: Error details:', {
                    status: err?.status,
                    message: err?.message,
                    error: err?.error,
                    url: err?.url
                });
                return throwError(() => err);
            })
        );
    }

    restoreSession(): Observable<PublicUser | null> {
        // If already authenticated, return immediately with current user data
        if (this.isAuthenticated()) {
            const user = this.currentUserSignal();
            if (user) {
                console.log('[AuthService] restoreSession: Already authenticated, returning cached user');
                return of({
                    _id: user.id,
                    first_name: user.name.split(' ')[0] || user.name,
                    last_name: user.name.split(' ').slice(1).join(' ') || '',
                    email: user.email,
                    role: user.role || 'customer'
                });
            }
        }

        // If restore session is already in progress, return the same observable
        if (this.restoreSessionInProgress && this.restoreSessionPromise) {
            console.log('[AuthService] restoreSession: Already in progress, returning existing observable');
            return this.restoreSessionPromise;
        }

        const token = this.getToken();
        if (!token) {
            console.log('[AuthService] restoreSession: No token found');
            return of(null);
        }

        console.log('[AuthService] restoreSession: Token found, fetching user profile...');
        this.restoreSessionInProgress = true;
        this.hasAttemptedRestore = true;
        
        this.restoreSessionPromise = this.getMe().pipe(
            tap((u) => {
                console.log('[AuthService] restoreSession: User profile fetched successfully:', u.email);
                // Build display name based on user role
                let displayName = '';
                if (u.role === 'seller' && u.company_name) {
                    displayName = u.company_name;
                } else if (u.first_name || u.last_name) {
                    displayName = `${u.first_name || ''} ${u.last_name || ''}`.trim();
                }
                // Fallback to email username if no name available
                if (!displayName) {
                    displayName = u.email.split('@')[0] || 'User';
                }
                this.setUser({ id: u._id, name: displayName, email: u.email, role: u.role });
                console.log('[AuthService] restoreSession: User set in signal');
                console.log('[AuthService] restoreSession: isAuthenticated() after setUser:', this.isAuthenticated());
                this.restoreSessionInProgress = false;
                this.restoreSessionPromise = null;
            }),
            catchError((err) => {
                console.error('[AuthService] restoreSession: Failed to restore session:', err);
                console.error('[AuthService] restoreSession: Error details:', {
                    status: err?.status,
                    message: err?.message,
                    error: err?.error
                });
                // Clear invalid token
                this.clearUser();
                this.restoreSessionInProgress = false;
                this.restoreSessionPromise = null;
                return of(null);
            })
        );

        return this.restoreSessionPromise;
    }
    
    // Synchronous check if token exists in storage
    hasTokenInStorage(): boolean {
        // Ensure we're in browser environment
        if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
            return false;
        }
        try {
            const token = localStorage.getItem(this.tokenKey);
            return !!token;
        } catch {
            return false;
        }
    }

    verifyEmail(token: string) : Observable<VerifyResponse> {
        return this.http.get<VerifyResponse>(`${this.API_BASE}/auth/verify-email`, { params: { token } });
    }

	signup(payload: {
		first_name: string;
		last_name: string;
		birth_date: string; // YYYY-MM-DD
		national_id: string;
		national_id_type: 'passport' | 'national_id';
		national_id_front_image?: string | null;
		national_id_back_image?: string | null;
		address: string;
		phone_number: string;
		email: string;
		password: string;
	}, remember: boolean): Observable<SignupResponse> {
		return this.http.post<SignupResponse>(`${this.API_BASE}/auth/signup`, payload).pipe(
			tap((res) => {
				this.storeToken(res.token.access_token, remember);
				// Build display name based on user role (signup only creates customers)
				const fullName = `${res.user.first_name || ''} ${res.user.last_name || ''}`.trim() || res.user.email.split('@')[0];
				this.setUser({ id: res.user._id, name: fullName, email: res.user.email, role: res.user.role });
			})
		);
	}

	login(email: string, password: string, remember: boolean): Observable<PublicUser> {
		const body = new HttpParams()
			.set('username', email)
			.set('password', password);
		const headers = new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' });
		
		return this.http.post<TokenResponse>(`${this.API_BASE}/auth/login`, body.toString(), { headers }).pipe(
			switchMap((res) => {
				// Store token first
				this.storeToken(res.access_token, remember);
				
				// Set minimal user info immediately
				this.setUser({ id: 'self', name: email, email });
				
				// Fetch full user profile using the token directly from response
				// This avoids timing issues with localStorage
				const authHeaders = new HttpHeaders({ Authorization: `Bearer ${res.access_token}` });
				return this.http.get<PublicUser>(`${this.API_BASE}/auth/me`, { headers: authHeaders }).pipe(
					tap((user) => {
						// Build display name based on user role
						let displayName = '';
						if (user.role === 'seller' && user.company_name) {
							displayName = user.company_name;
						} else if (user.first_name || user.last_name) {
							displayName = `${user.first_name || ''} ${user.last_name || ''}`.trim();
						}
						// Fallback to email username if no name available
						if (!displayName) {
							displayName = user.email.split('@')[0] || 'User';
						}
						this.setUser({ id: user._id, name: displayName, email: user.email, role: user.role });
					}),
					catchError((err) => {
						// Silently fail - user is already set with minimal info
						console.warn('Failed to fetch user profile after login:', err);
						// Return a minimal user object with default role
						const minimalUser: PublicUser = {
							_id: 'self',
							first_name: email.split('@')[0],
							last_name: '',
							email: email,
							role: 'customer'
						};
						return of(minimalUser);
					})
				);
			}),
			catchError((err) => {
				console.error('Auth service login error:', err);
				console.error('Auth service error details:', {
					status: err?.status,
					statusText: err?.statusText,
					error: err?.error,
					message: err?.message,
					url: err?.url,
					headers: err?.headers
				});
				// Log the full error response if available
				if (err?.error) {
					console.error('Error response body:', JSON.stringify(err.error, null, 2));
				}
				// Ensure errors are properly propagated with all error details
				return throwError(() => err);
			})
		);
	}

	logout(): Observable<{ detail: string }> {
		return this.http.post<{ detail: string }>(`${this.API_BASE}/auth/logout`, {}).pipe(
			tap(() => this.clearUser())
		);
	}

	updateProfile(profileData: {
		first_name?: string;
		last_name?: string;
		company_name?: string;
		address?: string;
		phone_number?: string;
		profile_picture?: string;
		national_id?: string;
		national_id_type?: 'passport' | 'national_id';
		national_id_front_image?: string | null; // Allow null
		national_id_back_image?: string | null; // Allow null
	}): Observable<PublicUser> {
		const token = this.getToken();
		if (!token) {
			throw new Error('No token available');
		}
		const headers = new HttpHeaders({ 
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json'
		});
		return this.http.patch<PublicUser>(`${this.API_BASE}/auth/me`, profileData, { headers }).pipe(
			tap((user) => {
				// Update the user in the signal
				let displayName = '';
				if (user.role === 'seller' && user.company_name) {
					displayName = user.company_name;
				} else if (user.first_name || user.last_name) {
					displayName = `${user.first_name || ''} ${user.last_name || ''}`.trim();
				}
				if (!displayName) {
					displayName = user.email.split('@')[0] || 'User';
				}
				this.setUser({ id: user._id, name: displayName, email: user.email, role: user.role });
			})
		);
	}

	changePassword(currentPassword: string, newPassword: string): Observable<{ detail: string }> {
		const token = this.getToken();
		if (!token) {
			throw new Error('No token available');
		}
		const headers = new HttpHeaders({ 
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json'
		});
		return this.http.post<{ detail: string }>(`${this.API_BASE}/auth/change-password`, {
			current_password: currentPassword,
			new_password: newPassword
		}, { headers });
	}

	/**
	 * Get Google OAuth authorization URL
	 */
	getGoogleAuthUrl(): Observable<{ auth_url: string }> {
		return this.http.get<{ auth_url: string }>(`${this.API_BASE}/auth/google/authorize`);
	}

	/**
	 * Authenticate with Google ID token
	 */
	authenticateWithGoogle(idToken: string): Observable<TokenResponse & { is_new_user?: boolean }> {
		return this.http.post<TokenResponse & { is_new_user?: boolean }>(
			`${this.API_BASE}/auth/google/callback`,
			{ id_token: idToken },
			{ headers: new HttpHeaders({ 'Content-Type': 'application/json' }) }
		).pipe(
			tap((response) => {
				if (response.access_token) {
					this.storeToken(response.access_token, true);
					// Fetch user data after authentication
					this.getMe().subscribe({
						next: (user) => {
							let displayName = '';
							if (user.role === 'seller' && user.company_name) {
								displayName = user.company_name;
							} else if (user.first_name || user.last_name) {
								displayName = `${user.first_name || ''} ${user.last_name || ''}`.trim();
							}
							if (!displayName) {
								displayName = user.email.split('@')[0] || 'User';
							}
							this.setUser({ 
								id: user._id, 
								name: displayName, 
								email: user.email, 
								role: user.role 
							});
						}
					});
				}
			})
		);
	}

    /**
     * Stores an access token and then fetches the user's profile.
     * Used when an access token is directly obtained (e.g., from OAuth callback query params).
     * @param accessToken The access token to store.
     * @returns An Observable of the PublicUser.
     */
    loginWithAccessToken(accessToken: string): Observable<PublicUser> {
        this.storeToken(accessToken, true); // Store the token
        return this.getMe().pipe( // Then fetch the user
            tap((user) => {
                let displayName = '';
                if (user.role === 'seller' && user.company_name) {
                    displayName = user.company_name;
                } else if (user.first_name || user.last_name) {
                    displayName = `${user.first_name || ''} ${user.last_name || ''}`.trim();
                }
                if (!displayName) {
                    displayName = user.email.split('@')[0] || 'User';
                }
                this.setUser({ 
                    id: user._id, 
                    name: displayName, 
                    email: user.email, 
                    role: user.role 
                });
            })
        );
    }
}


