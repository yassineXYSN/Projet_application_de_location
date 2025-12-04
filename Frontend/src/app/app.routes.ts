import { Routes } from '@angular/router';
import { Home } from './home/home';
import { About } from './about/about';
import { Catalogue } from './catalogue/catalogue';
import { AiHelper } from './ai-helper/ai-helper';
import { CarDetailComponent } from './car-detail/car-detail.component';
import { BookingComponent } from './booking/booking';
import { QuickBookingComponent } from './quick-booking/quick-booking';
import { LoginComponent } from './auth/login';
import { SignupComponent } from './auth/signup';
import { SignupStep2Component } from './auth/signup-step2/signup-step2';
import { VerifyEmailComponent } from './auth/verify-email';
import { GoogleCallbackComponent } from './auth/google-callback';
import { DashboardComponent } from './dashboard/dashboard';
import { AdminCarDetailComponent } from './dashboard/admin-car-detail/admin-car-detail.component';
import { UserProfileComponent } from './dashboard/user-profile/user-profile.component';
import { UserProfileComponent as CustomerProfileComponent } from './user-profile/user-profile';
import { UserSettingsComponent } from './user-settings/user-settings';
import { MyReservationsComponent } from './my-reservations/my-reservations';
import { SuperAdminLoginComponent } from './super-admin/login/super-admin-login';
import { SuperAdminDashboardComponent } from './super-admin/dashboard/super-admin-dashboard';
import { authGuard } from './services/auth.guard';
import { guestGuard } from './services/guest.guard';
import { adminGuard } from './services/admin.guard';
import { customerGuard } from './services/customer.guard';
import { superAdminGuard } from './services/super-admin.guard';

export const routes: Routes = [
  { path: '', component: Home, pathMatch: 'full' },
  { path: 'home', component: Home },
  { path: 'about', component: About },
  { path: 'catalogue', component: Catalogue },
  { path: 'ai-helper', component: AiHelper },
  { path: 'car-detail/:id', component: CarDetailComponent },
  { path: 'quick-booking', component: QuickBookingComponent },
  // Customer-only pages - only customers can access booking
  { path: 'booking/:id', component: BookingComponent, canActivate: [customerGuard] },
  // Customer profile page
  { path: 'profile', component: CustomerProfileComponent, canActivate: [customerGuard] },
  // My Reservations page - accessible to customers
  { path: 'my-reservations', component: MyReservationsComponent, canActivate: [customerGuard] },
  // Settings page - accessible to all authenticated users
  { path: 'settings', component: UserSettingsComponent, canActivate: [authGuard] },
  // Admin/Seller-only pages - only admin/seller can access dashboard
  { path: 'dashboard', component: DashboardComponent, canActivate: [adminGuard] },
  { path: 'dashboard/cars/:id', component: AdminCarDetailComponent, canActivate: [adminGuard] },
  { path: 'dashboard/users/:id', component: UserProfileComponent, canActivate: [adminGuard] },
  // Auth pages - require guest status
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: 'signup', component: SignupComponent, canActivate: [guestGuard] },
  // Signup step 2 requires authentication (any role)
  { path: 'signup-step2', component: SignupStep2Component, canActivate: [authGuard] },
  { path: 'verify-email', component: VerifyEmailComponent },
  { path: 'auth/google/success', component: GoogleCallbackComponent },
  // Super Admin pages
  { path: 'super-admin/login', component: SuperAdminLoginComponent },
  { path: 'super-admin', component: SuperAdminDashboardComponent, canActivate: [superAdminGuard] },
  { path: '**', redirectTo: '' }
];
