import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-signup-step2',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './signup-step2.html',
  styleUrls: ['./signup-step2.css']
})
export class SignupStep2Component implements OnInit {
  formData = {
    national_id: '',
    national_id_type: 'national_id' as 'national_id' | 'passport',
    national_id_front_image: null as string | null,
    national_id_back_image: null as string | null
  };
  isSubmitting = false;
  private bookingCarId: string | null = null;

  constructor(
    private authService: AuthService,
    private toastService: ToastService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.bookingCarId = this.route.snapshot.queryParamMap.get('fromBooking');
  }

  onFileChange(event: any, type: 'front' | 'back'): void {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (type === 'front') {
          this.formData.national_id_front_image = reader.result as string;
        } else {
          this.formData.national_id_back_image = reader.result as string;
        }
      };
      reader.readAsDataURL(file);
    }
  }

  onSubmit(): void {
    console.log('onSubmit method called.'); // DEBUG
    console.log('Form data:', this.formData); // DEBUG

    if (!this.formData.national_id || !this.formData.national_id_type) {
      console.log('Validation failed: national_id or national_id_type is missing.'); // DEBUG
      this.toastService.error('Please fill in all required fields.');
      return;
    }

    this.isSubmitting = true;
    console.log('Submitting... isSubmitting set to true.'); // DEBUG
    
    this.authService.updateProfile(this.formData).subscribe({
      next: (response) => { // DEBUG
        console.log('Profile update successful:', response); // DEBUG
        this.toastService.success('Profile updated successfully!');
        if (this.bookingCarId) {
          // Redirect back to the booking page
          this.router.navigate(['/booking', this.bookingCarId]);
        } else {
          // Default redirect to home
          this.router.navigate(['/home']); 
        }
      },
      error: (err) => {
        console.error('Profile update failed:', err); // DEBUG
        this.isSubmitting = false;
        this.toastService.error(err?.error?.detail || 'Failed to update profile.');
      },
      complete: () => {
        console.log('Submission complete. isSubmitting set to false.'); // DEBUG
        this.isSubmitting = false;
      }
    });
  }
}