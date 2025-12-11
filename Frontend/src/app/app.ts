import { Component, signal, computed, OnInit } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { Header } from './components/header/header';
import { Footer } from './components/footer/footer';
import { ToastComponent } from './components/toast/toast.component';
import { CommonModule } from '@angular/common';
import { filter } from 'rxjs/operators';
import { AuthService } from './services/auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, Footer, Header, ToastComponent, CommonModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  protected readonly title = signal('Frontend');
  protected readonly currentUrl = signal<string>('');
  protected readonly showHeaderFooter = computed(() => {
    const url = this.currentUrl();
    // Hide header/footer for dashboard and super-admin routes
    return !url.startsWith('/dashboard') && !url.startsWith('/super-admin');
  });

  constructor(
    private router: Router,
    private auth: AuthService
  ) {
    // Track current route
    this.router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe((event: any) => {
        this.currentUrl.set(event.url);
      });
    
    // Set initial URL
    this.currentUrl.set(this.router.url);
  }

  ngOnInit() {
    // Restore session on initial load
    // The restoreSession method in AuthService is idempotent, so it's safe to call here.
    // It will only make an API call if a token exists and a session is not already restored.
    this.auth.restoreSession().subscribe();
  }
}
