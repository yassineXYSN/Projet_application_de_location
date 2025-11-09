import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { catchError, finalize, of } from 'rxjs';

@Component({
    selector: 'app-google-callback',
    standalone: true,
    imports: [CommonModule],
    template: `
        <div class="callback-container">
            <div class="callback-content">
                <div *ngIf="loading" class="loading">
                    <i class="fas fa-spinner fa-spin"></i>
                    <p>Completing sign-in...</p>
                </div>
                <div *ngIf="error" class="error">
                    <i class="fas fa-exclamation-circle"></i>
                    <p>{{ error }}</p>
                    <button (click)="goToLogin()" class="btn-primary">Go to Login</button>
                </div>
            </div>
        </div>
    `,
    styles: [`
        .callback-container {
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            background: linear-gradient(135deg, #0f1419 0%, #1a1f2e 50%, #0f1419 100%);
        }
        .callback-content {
            text-align: center;
            color: #f7f7f7;
        }
        .loading i, .error i {
            font-size: 3rem;
            margin-bottom: 1rem;
            display: block;
        }
        .loading i {
            color: #68c2d9;
        }
        .error i {
            color: #d92a2a;
        }
        .btn-primary {
            margin-top: 1rem;
            padding: 0.75rem 1.5rem;
            background: linear-gradient(135deg, #68c2d9 0%, #4a9eff 100%);
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-weight: 600;
        }
    `]
})
export class GoogleCallbackComponent implements OnInit {
    loading = true;
    error: string | null = null;

    constructor(
        private route: ActivatedRoute,
        private router: Router,
        private auth: AuthService
    ) {}

    ngOnInit() {
        // Get token from query params
        this.route.queryParams.subscribe(params => {
            const token = params['token'];
            const error = params['error'];

            if (error) {
                this.handleError(error);
                return;
            }

            if (token) {
                this.handleToken(token);
            } else {
                this.handleError('no_token');
            }
        });
    }

    private handleToken(token: string) {
        // Use AuthService to store token and fetch user data
        this.auth.loginWithAccessToken(token).pipe(
            catchError((err) => {
                this.error = 'Failed to load user data';
                return of(null);
            }),
            finalize(() => {
                this.loading = false;
            })
        ).subscribe({
            next: (user) => {
                if (user) {
                    // User is already set in auth service by loginWithAccessToken
                    // Redirect based on role
                    if (user.role === 'seller' || user.role === 'admin') {
                        this.router.navigate(['/dashboard']);
                    } else {
                        this.router.navigate(['/']);
                    }
                } else {
                    this.error = 'Failed to authenticate';
                }
            }
        });
    }

    private handleError(errorCode: string) {
        this.loading = false;
        const errorMessages: { [key: string]: string } = {
            'google_not_configured': 'Google sign-in is not configured on the server',
            'no_code': 'Authorization code not received',
            'token_exchange_failed': 'Failed to exchange authorization code',
            'no_id_token': 'ID token not received',
            'invalid_token': 'Invalid authentication token',
            'token_mismatch': 'Token verification failed',
            'no_email': 'Email not provided by Google',
            'google_auth_failed': 'Google authentication failed',
            'no_token': 'Authentication token not found'
        };
        this.error = errorMessages[errorCode] || 'An error occurred during Google sign-in';
    }

    goToLogin() {
        this.router.navigate(['/login']);
    }
}

