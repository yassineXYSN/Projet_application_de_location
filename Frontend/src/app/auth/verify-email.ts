import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Component({
    selector: 'app-verify-email',
    standalone: true,
    imports: [CommonModule, RouterLink],
    templateUrl: './verify-email.html',
    styleUrl: './verify-email.css'
})
export class VerifyEmailComponent {
    status: 'idle' | 'verifying' | 'success' | 'error' = 'idle';
    message = '';

    constructor(private route: ActivatedRoute, private auth: AuthService) {
        const tokenParam = this.route.snapshot.queryParamMap.get('token');
        const linkParam = this.route.snapshot.queryParamMap.get('link');
        const errorParam = this.route.snapshot.queryParamMap.get('error');

        if (errorParam) {
            this.status = 'error';
            this.message = 'Invalid or expired verification link.';
            return;
        }

        let token = tokenParam || '';
        if (!token && linkParam) {
            try {
                const u = new URL(linkParam);
                token = u.searchParams.get('token') || '';
            } catch {}
        }

        if (token) {
            this.status = 'verifying';
            this.auth.verifyEmail(token).subscribe({
                next: (res) => {
                    this.status = 'success';
                    this.message = res.detail || 'Email verified';
                },
                error: () => {
                    this.status = 'error';
                    this.message = 'Invalid or expired verification link.';
                }
            });
        } else {
            this.status = 'error';
            this.message = 'Missing verification token.';
        }
    }
}


