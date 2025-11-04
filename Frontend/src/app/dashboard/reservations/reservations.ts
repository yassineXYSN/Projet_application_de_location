import { Component, signal, Input, Output, EventEmitter, OnInit, computed } from "@angular/core"
import { CommonModule } from "@angular/common"
import  { AuthService } from "../../services/auth.service"
import  { ReservationsService } from "../../services/reservations.service"
import  { ToastService } from "../../services/toast.service"
import type { Reservation } from "../../services/dashboard.service"
import  { CarsService } from "../../services/cars.service"

@Component({
  selector: "app-reservations",
  standalone: true,
  imports: [CommonModule],
  templateUrl: "./reservations.html",
  styleUrls: ["./reservations.css"],
})
export class ReservationsComponent implements OnInit {
  @Input() reservations: Reservation[] = []
  @Output() reservationsChanged = new EventEmitter<void>()
  @Output() openCarDetails = new EventEmitter<any>()
  @Output() openUserProfile = new EventEmitter<any>()

  // View & Filter State
  viewMode = signal<"calendar" | "list">("calendar")
  searchQuery = signal("")
  statusFilter = signal<string | null>(null)
  calendarMonth = signal(new Date().getMonth())
  calendarYear = signal(new Date().getFullYear())
  brandsMap = signal<Map<string, string>>(new Map())
  weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

  // Computed statistics
  statsData = computed(() => {
    const total = this.reservations.length
    const pending = this.reservations.filter((r) => r.status === "pending").length
    const confirmed = this.reservations.filter((r) => r.status === "confirmed").length
    const canceled = this.reservations.filter((r) => r.status === "canceled").length
    return { total, pending, confirmed, canceled }
  })

  // Filtered list of reservations
  filteredReservations = computed(() => {
    let filtered = [...this.reservations]

    // Search filter
    const query = this.searchQuery().toLowerCase()
    if (query) {
      filtered = filtered.filter(
        (res) =>
          this.getCarDisplay(res.car).toLowerCase().includes(query) ||
          (res.customer?.name || "").toLowerCase().includes(query),
      )
    }

    // Status filter
    if (this.statusFilter()) {
      filtered = filtered.filter((res) => res.status === this.statusFilter())
    }

    // Sort by start date descending
    filtered.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
    return filtered
  })

  constructor(
    private auth: AuthService,
    private reservationsService: ReservationsService,
    private toastService: ToastService,
    private carsService: CarsService,
  ) {}

  ngOnInit(): void {
    this.carsService.getBrands().subscribe((brands) => {
      const newMap = new Map<string, string>()
      for (const brand of brands) {
        newMap.set(brand._id, brand.name)
      }
      this.brandsMap.set(newMap)
    })
  }

  updateReservationStatus(reservationId: string, status: string) {
    this.reservationsService.updateReservationStatus(reservationId, status).subscribe(() => {
      this.reservationsChanged.emit()
      this.toastService.success(`Reservation ${status}`)
    })
  }

  getCalendarDays() {
    const firstDay = new Date(this.calendarYear(), this.calendarMonth(), 1)
    const lastDay = new Date(this.calendarYear(), this.calendarMonth() + 1, 0)
    const days = []
    for (let i = 0; i < firstDay.getDay(); i++) {
      days.push(null)
    }
    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push(i)
    }
    return days
  }

  prevMonth() {
    if (this.calendarMonth() === 0) {
      this.calendarMonth.set(11)
      this.calendarYear.set(this.calendarYear() - 1)
    } else {
      this.calendarMonth.set(this.calendarMonth() - 1)
    }
  }

  nextMonth() {
    if (this.calendarMonth() === 11) {
      this.calendarMonth.set(0)
      this.calendarYear.set(this.calendarYear() + 1)
    } else {
      this.calendarMonth.set(this.calendarMonth() + 1)
    }
  }

  getMonthLabel() {
    return new Date(this.calendarYear(), this.calendarMonth(), 1).toLocaleString("default", {
      month: "long",
      year: "numeric",
    })
  }

  getReservationsForDay(day: number | null): Reservation[] {
    if (!day) return []
    const date = new Date(this.calendarYear(), this.calendarMonth(), day)
    return this.reservations.filter((res) => {
      const startDate = new Date(res.start_date)
      const endDate = new Date(res.end_date)
      startDate.setHours(0, 0, 0, 0)
      endDate.setHours(0, 0, 0, 0)
      date.setHours(0, 0, 0, 0)
      return date >= startDate && date <= endDate
    })
  }

  getStatusClass(status: string): string {
    if (status === "canceled") {
      return "canceled"
    }
    return status
  }

  getStatusLabel(status: string): string {
    return status.charAt(0).toUpperCase() + status.slice(1)
  }

  isObjectId(s: string): boolean {
    return /^[0-9a-fA-F]{24}$/.test(s || "")
  }

  getCarDisplay(car: any): string {
    if (!car || typeof car !== "object") {
      return "Car details unavailable"
    }

    let brand = car.brand || ""
    if (this.isObjectId(brand)) {
      brand = this.brandsMap().get(brand) || ""
    }

    const model = car.model || ""
    const color = car.color ? ` (${car.color})` : ""

    const displayText = `${brand} ${model}${color}`.trim()
    return displayText || "Car details unavailable"
  }

  formatDateRange(startDate: string, endDate: string): string {
    const start = new Date(startDate)
    const end = new Date(endDate)
    return `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`
  }

  getDayCount(startDate: string, endDate: string): number {
    const start = new Date(startDate)
    const end = new Date(endDate)
    return Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  }

  clearFilters() {
    this.searchQuery.set("")
    this.statusFilter.set(null)
  }

  toggleViewMode(mode: "calendar" | "list") {
    this.viewMode.set(mode)
  }
}
