import { Component, type OnInit, signal, effect, computed } from "@angular/core"
import { RouterLink } from "@angular/router"
import { CommonModule } from "@angular/common"
import { AuthService, PublicUser } from "../../services/auth.service"
import { catchError, of } from "rxjs"

interface User {
  id: string
  name: string
  email: string
  avatar?: string
}

@Component({
  selector: "app-header",
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: "./header.html",
  styleUrl: "./header.css",
})
export class Header implements OnInit {
  // Use global auth service
  showDropdown = false
  userProfile = signal<PublicUser | null>(null)
  private loadingProfile = false
  
  // Computed signal for profile picture - ensures reactivity
  profilePicture = computed(() => {
    const profile = this.userProfile()
    console.log('[Header] profilePicture computed - profile:', profile ? 'exists' : 'null')
    if (!profile) {
      console.log('[Header] profilePicture computed - no profile, returning null')
      return null
    }
    const picture = profile.profile_picture
    console.log('[Header] profilePicture computed - picture value:', picture ? (typeof picture === 'string' ? picture.substring(0, 50) + '...' : String(picture)) : 'null/undefined')
    if (!picture) {
      console.log('[Header] profilePicture computed - no picture, returning null')
      return null
    }
    const result = typeof picture === 'string' && picture.trim() !== '' ? picture : null
    console.log('[Header] profilePicture computed - final result:', result ? result.substring(0, 50) + '...' : 'null')
    return result
  })

  constructor(public auth: AuthService) {
    // Watch for auth changes using effect
    effect(() => {
      const user = this.auth.user()
      if (user && this.auth.isAuthenticated()) {
        // Load profile when user is authenticated
        // Use setTimeout to avoid running during effect initialization
        setTimeout(() => {
          this.loadUserProfile()
        }, 0)
      } else {
        // Clear profile when user logs out
        this.userProfile.set(null)
        this.loadingProfile = false
      }
    })
  }

  ngOnInit() {
    // Load user profile to get profile picture on init
    if (this.auth.isAuthenticated()) {
      // Add a small delay to ensure auth service has finished initializing
      setTimeout(() => {
        this.loadUserProfile()
      }, 200)
    }
  }

  loadUserProfile() {
    // Don't load if already loading or if not authenticated
    if (this.loadingProfile || !this.auth.isAuthenticated()) {
      return
    }
    
    this.loadingProfile = true
    
    this.auth.getMe().pipe(
      catchError((err) => {
        console.warn('[Header] Failed to load user profile:', err)
        this.loadingProfile = false
        return of(null)
      })
    ).subscribe({
      next: (profile) => {
        this.loadingProfile = false
        if (profile) {
          console.log('[Header] User profile loaded:', {
            email: profile.email,
            hasProfilePicture: !!profile.profile_picture,
            profilePicture: profile.profile_picture ? profile.profile_picture.substring(0, 50) + '...' : null
          })
          this.userProfile.set(profile)
          // Force change detection by logging the computed value
          console.log('[Header] After setting profile, profilePicture() =', this.profilePicture())
        } else {
          console.warn('[Header] No profile returned')
        }
      }
    })
  }

  getUserProfilePicture(): string | null {
    return this.profilePicture()
  }

  onProfilePictureError(event: Event): void {
    const img = event.target as HTMLImageElement
    console.warn('[Header] Profile picture failed to load:', img.src)
    img.style.display = 'none'
    // Don't clear the profile picture immediately - might be a temporary network issue
    // The span with initials will show because the image is hidden
  }

  getUserInitials(): string {
    const user = this.auth.user()
    if (!user || !user.name) return 'U'
    const names = user.name.split(' ')
    if (names.length >= 2) {
      return (names[0][0] + names[1][0]).toUpperCase()
    }
    return names[0][0].toUpperCase()
  }

  toggleDropdown() {
    this.showDropdown = !this.showDropdown
  }

  logout() {
    this.auth.logout().subscribe({
      complete: () => {
        this.showDropdown = false
        this.userProfile.set(null)
      },
    })
  }
}
