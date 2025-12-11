import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { finalize, catchError } from 'rxjs/operators';
import { of } from 'rxjs';

@Component({
    selector: 'app-login',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink],
    templateUrl: './login.html',
    styleUrl: './login.css'
})
export class LoginComponent {
    email = '';
    password = '';
    error = '';
    isLoading = false;
    rememberMe = false;

    constructor(private auth: AuthService, private router: Router, private route: ActivatedRoute) {
        // Check for Google OAuth errors in query params
        this.route.queryParams.subscribe(params => {
            const error = params['error'];
            if (error) {
                const errorMessages: { [key: string]: string } = {
                    'google_not_configured': 'Google sign-in is not configured',
                    'no_code': 'Authorization failed',
                    'token_exchange_failed': 'Failed to complete authentication',
                    'no_id_token': 'Authentication token not received',
                    'invalid_token': 'Invalid authentication token',
                    'token_mismatch': 'Token verification failed',
                    'no_email': 'Email not provided by Google',
                    'google_auth_failed': 'Google authentication failed'
                };
                this.error = errorMessages[error] || 'Google sign-in failed. Please try again.';
            }
        });
    }

    submit() {
        if (this.isLoading) { return; }
        if (!this.email || !this.password) {
            this.error = 'Please enter email and password';
            return;
        }
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '/';
        this.isLoading = true;
        this.auth.login(this.email, this.password, this.rememberMe)
            .pipe(finalize(() => { this.isLoading = false; }))
            .subscribe({
            next: (user) => {
                // Check user role and redirect accordingly
                if (user.role === 'seller' || user.role === 'admin') {
                    this.router.navigateByUrl('/dashboard');
                } else {
                    this.router.navigateByUrl(returnUrl);
                }
            },
            error: (err) => {
                console.error('Login error:', err);
                console.error('Login error details:', {
                    status: err?.status,
                    statusText: err?.statusText,
                    error: err?.error,
                    message: err?.message,
                    url: err?.url
                });
                
                // Extract error message from backend response
                let errorMessage = 'Login failed';
                
                if (err?.error) {
                    // Try different possible error response formats
                    if (typeof err.error === 'string') {
                        errorMessage = err.error;
                    } else if (err.error.detail) {
                        errorMessage = err.error.detail;
                    } else if (err.error.message) {
                        errorMessage = err.error.message;
                    } else if (Array.isArray(err.error.errors)) {
                        // Handle validation errors
                        errorMessage = err.error.errors.map((e: any) => e.msg || e.message).join('; ');
                    }
                }
                
                // Handle specific status codes
                if (err?.status === 401) {
                    this.error = errorMessage || 'Invalid email or password.';
                } else if (err?.status === 403) {
                    this.error = errorMessage || 'Access denied.';
                } else if (err?.status === 422) {
                    this.error = errorMessage || 'Invalid input. Please check your information.';
                } else if (err?.status === 0) {
                    this.error = 'Network error. Please check your connection and ensure the backend server is running.';
                } else if (err?.status === 500) {
                    this.error = errorMessage || 'Server error. Please try again later.';
                } else {
                    this.error = errorMessage || `Login failed (Status: ${err?.status || 'unknown'}). Please try again.`;
                }
            }
        });
    }

    signInWithGoogle() {
        if (this.isLoading) { return; }
        this.isLoading = true;
        this.error = '';

        // Get Google OAuth URL from backend and redirect
        this.auth.getGoogleAuthUrl().pipe(
            catchError((err) => {
                const errorDetail = err?.error?.detail || err?.message || 'Failed to initialize Google sign-in';
                if (errorDetail.includes('not configured') || errorDetail.includes('GOOGLE_CLIENT_ID')) {
                    this.error = 'Google sign-in is not configured on the server. Please use email and password to sign in.';
                } else {
                    this.error = errorDetail;
                }
                this.isLoading = false;
                return of(null);
            })
        ).subscribe({
            next: (response) => {
                if (response?.auth_url) {
                    window.location.href = response.auth_url;
                } else {
                    this.isLoading = false;
                    this.error = 'Failed to get Google authorization URL';
                }
            }
        });
    }
}


