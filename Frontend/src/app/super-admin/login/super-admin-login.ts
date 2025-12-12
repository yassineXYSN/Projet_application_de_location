import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { SuperAdminService } from '../../services/super-admin.service';
import { ToastService } from '../../services/toast.service';
import { catchError, of } from 'rxjs';

@Component({
  selector: 'app-super-admin-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './super-admin-login.html',
  styleUrl: './super-admin-login.css'
})
export class SuperAdminLoginComponent implements OnInit {
  loginForm: FormGroup;
  loading = false;
  returnUrl: string | null = null;

  constructor(
    private fb: FormBuilder,
    private superAdminService: SuperAdminService,
    private router: Router,
    private route: ActivatedRoute,
    private toastService: ToastService
  ) {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required]]
    });
  }

  ngOnInit(): void {
    this.returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/super-admin';
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      return;
    }

    this.loading = true;
    const { email, password } = this.loginForm.value;

    this.superAdminService.login({ email, password }).pipe(
      catchError(error => {
        this.loading = false;
        const message = error?.error?.detail || 'Invalid email or password';
        this.toastService.error(message);
        return of(null);
      })
    ).subscribe(response => {
      this.loading = false;
      if (response) {
        // Store token
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('super_admin_token', response.access_token);
        }
        this.toastService.success('Login successful');
        this.router.navigate([this.returnUrl || '/super-admin']);
      }
    });
  }
}





















