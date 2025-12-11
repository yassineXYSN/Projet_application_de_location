import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { finalize, catchError } from 'rxjs/operators';
import { of } from 'rxjs';

// Stronger nominal typing for National ID (8 digits, Tunisia format)
type NationalId = string & { __brand: 'NationalId' };

@Component({
    selector: 'app-signup',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink],
    templateUrl: './signup.html',
    styleUrl: './signup.css'
})
export class SignupComponent {
    firstName = '';
    lastName = '';
    birthDate = '';
    nationalId = '';
    nationalIdType: 'national_id' | 'passport' = 'national_id';
    frontIdImageFile: File | null = null;
    backIdImageFile: File | null = null;
    frontIdImageName = '';
    backIdImageName = '';
    address = '';
    phoneNumber = '';
    email = '';
    password = '';
    confirmPassword = '';
    error = '';
    isLoading = false;
    rememberMe = false;
    agreeToTerms = false;

    // Removed preferred pickup location per request

    constructor(private auth: AuthService, private router: Router) {}

    private isValidNationalId(value: string): value is NationalId {
        return /^\d{8}$/.test(value);
    }

    private isValidPassport(value: string): boolean {
        return /^[A-Za-z0-9]{6,12}$/.test(value);
    }

    onNationalIdInput(event: Event) {
        const target = event.target as HTMLInputElement;
        const raw = target.value || '';
        if (this.nationalIdType === 'national_id') {
            const digitsOnly = raw.replace(/\D+/g, '').slice(0, 8);
            this.nationalId = digitsOnly;
            target.value = digitsOnly;
        } else {
            const normalized = raw.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
            this.nationalId = normalized;
            target.value = normalized;
        }
    }

    onFrontIdImageChange(event: Event) {
        const input = event.target as HTMLInputElement;
        const file = input.files && input.files[0] ? input.files[0] : null;
        this.frontIdImageFile = file;
        this.frontIdImageName = file ? file.name : '';
    }

    onBackIdImageChange(event: Event) {
        const input = event.target as HTMLInputElement;
        const file = input.files && input.files[0] ? input.files[0] : null;
        this.backIdImageFile = file;
        this.backIdImageName = file ? file.name : '';
    }

    submit() {
        this.error = '';
        if (this.isLoading) { return; }

        if (!this.firstName || !this.lastName || !this.birthDate || !this.nationalId || !this.address || !this.phoneNumber || !this.email || !this.password || !this.confirmPassword) {
            this.error = 'Please fill all required fields';
            return;
        }

        if (this.nationalIdType === 'national_id') {
            if (!this.isValidNationalId(this.nationalId)) {
                this.error = 'National ID must be exactly 8 digits';
                return;
            }
        } else {
            if (!this.isValidPassport(this.nationalId)) {
                this.error = 'Passport must be 6–12 letters/numbers';
                return;
            }
        }

        if (this.password !== this.confirmPassword) {
            this.error = 'Passwords do not match';
            return;
        }

        if (!this.agreeToTerms) {
            this.error = 'You must agree to the license agreement to continue';
            return;
        }

        this.isLoading = true;
        this.auth
            .signup(
                {
                    first_name: this.firstName,
                    last_name: this.lastName,
                    birth_date: this.birthDate, // YYYY-MM-DD from input
                    national_id: this.nationalId,
                    national_id_type: this.nationalIdType,
                    national_id_front_image: this.frontIdImageName || null,
                    national_id_back_image: this.backIdImageName || null,
                    address: this.address,
                    phone_number: this.phoneNumber,
                    email: this.email,
                    password: this.password
                },
                this.rememberMe
            )
            .pipe(finalize(() => { this.isLoading = false; }))
            .subscribe({
                next: (res) => {
                    // Prefer passing token directly if present in URL param
                    const url = (res as any)?.verification_url || '';
                    let token = '';
                    try {
                        const u = new URL(url);
                        token = u.searchParams.get('token') || '';
                    } catch {}
                    if (token) {
                        this.router.navigate(['/verify-email'], { queryParams: { token } });
                    } else {
                        this.router.navigate(['/verify-email'], { queryParams: { link: url } });
                    }
                },
                error: (err) => {
                    console.error('Signup error:', err);
                    // Extract error message from backend response
                    let errorMessage = 'Signup failed';
                    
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
                    if (err?.status === 409) {
                        this.error = errorMessage || 'Email already registered. Please login or use another email.';
                    } else if (err?.status === 422) {
                        this.error = errorMessage || 'Invalid input. Please check your information.';
                    } else if (err?.status === 0) {
                        this.error = 'Network error. Please check your connection.';
                    } else if (err?.status === 500) {
                        this.error = errorMessage || 'Server error. Please try again later.';
                    } else {
                        this.error = errorMessage || 'Signup failed. Please try again.';
                    }
                }
            });
    }

    signUpWithGoogle() {
        if (this.isLoading) { return; }
        this.isLoading = true;
        this.error = '';

        // Get Google OAuth URL from backend and redirect
        this.auth.getGoogleAuthUrl().pipe(
            catchError((err) => {
                const errorDetail = err?.error?.detail || err?.message || 'Failed to initialize Google sign-up';
                if (errorDetail.includes('not configured') || errorDetail.includes('GOOGLE_CLIENT_ID')) {
                    this.error = 'Google sign-up is not configured on the server. Please use email and password to sign up.';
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


