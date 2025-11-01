import { Component } from "@angular/core"
import { Router, RouterLink } from "@angular/router"
import { AuthService } from "../services/auth.service"
import { CommonModule } from "@angular/common"
import { FormsModule } from "@angular/forms"

@Component({
  selector: "app-home",
  standalone: true,
  imports: [RouterLink, CommonModule, FormsModule],
  templateUrl: "./home.html",
  styleUrl: "./home.css",
})
export class Home {
  bestCars = [
    { id: 1, image: "/aboutus/CarFleet.jpg", label: "Toyota Corolla" },
    { id: 2, image: "/aboutus/CarFleet.jpg", label: "Honda CR-V" },
    { id: 4, image: "/aboutus/CarFleet.jpg", label: "BMW 3 Series" }
  ]

  monthlyOffers = [
    { id: 9, image: "/aboutus/CarFleet.jpg", title: "Audi A4", discount: "-10%" },
    { id: 6, image: "/aboutus/CarFleet.jpg", title: "Toyota RAV4", discount: "-12%" },
    { id: 10, image: "/aboutus/CarFleet.jpg", title: "Jeep Wrangler", discount: "-8%" },
    { id: 5, image: "/aboutus/CarFleet.jpg", title: "Mercedes C-Class", discount: "-15%" }
  ]

  reviews = [
    { name: "Amine", text: "Great service and clean cars!", rating: 5 },
    { name: "Salma", text: "Easy booking and fair prices.", rating: 4 },
    { name: "Youssef", text: "Pickup and drop-off were smooth.", rating: 5 }
  ]

  // Quick reservation model
  selectedCarId: number = 1
  pickupDate = ""
  returnDate = ""

  constructor(private router: Router, private auth: AuthService) {}

  goToCar(id: number): void {
    this.router.navigate(["/car-detail", id])
  }

  quickReserve(): void {
    if (!this.selectedCarId) return
    if (!this.auth.isAuthenticated()) {
      const returnUrl = '/booking/' + this.selectedCarId
      this.router.navigate(["/login"], { queryParams: { returnUrl } })
      return
    }
    this.router.navigate(["/booking", this.selectedCarId])
  }

  scrollReviews(direction: number) {
    const slider = document.querySelector(".reviews-slider") as HTMLElement
    if (slider) {
      const scrollAmount = 340
      slider.scrollBy({
        left: direction * scrollAmount,
        behavior: "smooth",
      })
    }
  }
}
