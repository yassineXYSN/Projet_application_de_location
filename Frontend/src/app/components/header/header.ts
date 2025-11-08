import { Component, type OnInit } from "@angular/core"
import { RouterLink } from "@angular/router"
import { CommonModule } from "@angular/common"
import { AuthService } from "../../services/auth.service"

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

  constructor(public auth: AuthService) {}

  ngOnInit() {
    // Don't restore session here - guards handle it
    // This prevents duplicate API calls and race conditions
  }

  // Legacy method removed; global service handles auth

  toggleDropdown() {
    this.showDropdown = !this.showDropdown
  }

  logout() {
    this.auth.logout().subscribe({
      complete: () => {
        this.showDropdown = false
      },
    })
  }
}
