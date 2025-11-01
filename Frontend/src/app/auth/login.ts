import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { finalize } from 'rxjs/operators';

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

    constructor(private auth: AuthService, private router: Router, private route: ActivatedRoute) {}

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
                    this.error = 'Network error. Please check your connection.';
                } else if (err?.status === 500) {
                    this.error = errorMessage || 'Server error. Please try again later.';
                } else {
                    this.error = errorMessage || 'Login failed. Please try again.';
                }
            }
        });
    }

}


