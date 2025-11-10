import { Routes } from '@angular/router';
import { Home } from './home/home';
import { About } from './about/about';
import { Catalogue } from './catalogue/catalogue';
import { AiHelper } from './ai-helper/ai-helper';
import { CarDetailComponent } from './car-detail/car-detail.component';
import { BookingComponent } from './booking/booking';
import { LoginComponent } from './auth/login';
import { SignupComponent } from './auth/signup';
import { SignupStep2Component } from './auth/signup-step2/signup-step2';
import { VerifyEmailComponent } from './auth/verify-email';
import { GoogleCallbackComponent } from './auth/google-callback';
import { DashboardComponent } from './dashboard/dashboard';
import { authGuard } from './services/auth.guard';
import { guestGuard } from './services/guest.guard';

export const routes: Routes = [
  { path: '', component: Home, pathMatch: 'full' },
  { path: 'home', component: Home },
  { path: 'about', component: About },
  { path: 'catalogue', component: Catalogue },
  { path: 'ai-helper', component: AiHelper },
  { path: 'car-detail/:id', component: CarDetailComponent },
  { path: 'booking/:id', component: BookingComponent, canActivate: [authGuard] },
  { path: 'dashboard', component: DashboardComponent, canActivate: [authGuard] },
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: 'signup', component: SignupComponent, canActivate: [guestGuard] },
  { path: 'signup-step2', component: SignupStep2Component, canActivate: [authGuard] },
  { path: 'verify-email', component: VerifyEmailComponent },
  { path: 'auth/google/success', component: GoogleCallbackComponent },
  { path: '**', redirectTo: '' }
];
