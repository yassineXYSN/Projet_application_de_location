import { Component, signal, Input, Output, EventEmitter, OnInit, OnChanges, computed, ViewChild, AfterViewInit, WritableSignal } from "@angular/core"
import { CommonModule } from "@angular/common"
import { Router } from "@angular/router"
import { AuthService } from "../../services/auth.service"
import { ReservationsService } from "../../services/reservations.service"
import { ToastService } from "../../services/toast.service"
import type { Reservation } from "../../services/dashboard.service"
import { CarsService } from "../../services/cars.service"
import { FullCalendarModule } from '@fullcalendar/angular'
import { CalendarOptions, EventInput, EventClickArg } from '@fullcalendar/core'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'

@Component({
  selector: "app-reservations",
  standalone: true,
  imports: [CommonModule, FullCalendarModule],
  templateUrl: "./reservations.html",
  styleUrls: ["./reservations.css"],
})
export class ReservationsComponent implements OnInit, OnChanges, AfterViewInit {
  @Input() reservations: Reservation[] = []
  @Output() reservationsChanged = new EventEmitter<void>()
  @Output() openCarDetails = new EventEmitter<Reservation>()
  @Output() openUserProfile = new EventEmitter<Reservation>()

  // View State
  viewMode = signal<"calendar" | "list">("calendar")
  brandsMap = signal<Map<string, string>>(new Map())
  updatingReservations = signal<Set<string>>(new Set())
  deletingReservations = signal<Set<string>>(new Set())

  // Internal reactive state for reservations
  reservationsSignal: WritableSignal<Reservation[]> = signal([])

  // FullCalendar configuration
  calendarOptions = signal<CalendarOptions>({
    plugins: [dayGridPlugin, interactionPlugin],
    initialView: 'dayGridMonth',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,dayGridWeek'
    },
    events: [],
    eventClick: this.handleEventClick.bind(this),
    height: 'auto',
    contentHeight: 'auto',
    aspectRatio: 1.8,
    eventDisplay: 'block',
    displayEventTime: false,
    eventClassNames: (arg) => {
      const reservation = this.reservationsSignal().find(r => r._id === arg.event.id)
      if (reservation) {
        return ['fc-event-' + reservation.status]
      }
      return []
    }
  })

  // Computed statistics
  statsData = computed(() => {
    const currentReservations = this.reservationsSignal()
    const total = currentReservations.length
    const pending = currentReservations.filter((r) => r.status === "pending").length
    const confirmed = currentReservations.filter((r) => r.status === "confirmed").length
    const canceled = currentReservations.filter((r) => r.status === "canceled").length
    console.log('[DEBUG] statsData computed - total:', total, 'pending:', pending, 'confirmed:', confirmed, 'canceled:', canceled)
    return { total, pending, confirmed, canceled }
  })

  filteredReservations = computed(() => {
    console.log('[DEBUG] filteredReservations computed - this.reservationsSignal:', this.reservationsSignal());
    console.log('[DEBUG] filteredReservations computed - length:', this.reservationsSignal()?.length || 0);
    const filtered = [...this.reservationsSignal()]
    // Sort by start date descending
    filtered.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
    console.log('[DEBUG] filteredReservations computed - filtered length:', filtered.length);
    return filtered
  })

  constructor(
    private auth: AuthService,
    private reservationsService: ReservationsService,
    private toastService: ToastService,
    private carsService: CarsService,
    private router: Router,
  ) { }

  ngOnInit(): void {
    console.log('[DEBUG] ReservationsComponent ngOnInit');
    console.log('[DEBUG] Initial reservations input:', this.reservations);
    console.log('[DEBUG] Initial reservations length:', this.reservations?.length || 0);

    this.carsService.getBrands().subscribe((brands) => {
      const newMap = new Map<string, string>()
      for (const brand of brands) {
        newMap.set(brand._id, brand.name)
      }
      this.brandsMap.set(newMap)
      this.updateCalendarEvents()
    })
  }

  ngAfterViewInit(): void {
    this.updateCalendarEvents()
  }

  ngOnChanges(changes: any): void {
    if (changes['reservations']) {
      console.log('[DEBUG] ReservationsComponent: reservations input changed');
      console.log('[DEBUG] New reservations value:', changes['reservations'].currentValue);
      console.log('[DEBUG] Number of reservations:', changes['reservations'].currentValue?.length || 0);
      console.log('[DEBUG] Previous reservations:', changes['reservations'].previousValue?.length || 0);

      // Update the signal when input changes
      if (this.reservations) {
        this.reservationsSignal.set(this.reservations)
      }
    }
    this.updateCalendarEvents()
  }

  updateCalendarEvents(): void {
    const currentReservations = this.reservationsSignal()
    console.log('[DEBUG] updateCalendarEvents called with reservations:', currentReservations)
    console.log('[DEBUG] Number of reservations:', currentReservations?.length || 0)

    const events: EventInput[] = []

    for (const res of currentReservations) {
      console.log('[DEBUG] Processing reservation for calendar:', {
        id: res._id,
        status: res.status,
        start_date: res.start_date,
        end_date: res.end_date,
        car: res.car
      })

      const startDate = this.normalizeDate(res.start_date)
      const endDate = this.normalizeDate(res.end_date)

      if (!startDate) {
        console.warn('[DEBUG] Skipping reservation due to invalid start date:', res._id)
        continue
      }

      events.push({
        id: res._id,
        title: this.getCarDisplay(res.car) + ' - ' + (res.customer?.name || 'N/A'),
        start: startDate,
        end: this.getEndDateForCalendar(endDate || startDate),
        backgroundColor: this.getEventColor(res.status),
        borderColor: this.getEventBorderColor(res.status),
        extendedProps: {
          reservation: res
        }
      })
    }

    console.log('[DEBUG] Calendar events created:', events.length)
    if (events.length > 0) {
      console.log('[DEBUG] First event:', events[0])
    }

    this.calendarOptions.update(options => ({
      ...options,
      events: events
    }))
  }

  normalizeDate(dateValue: string | undefined | null): string | null {
    if (!dateValue) {
      return null
    }
    const date = new Date(dateValue)
    if (isNaN(date.getTime())) {
      return null
    }
    return date.toISOString().split('T')[0]
  }

  getEndDateForCalendar(endDate: string | undefined | null): string {
    if (!endDate) {
      return ''
    }
    // FullCalendar uses exclusive end dates, so add one day
    const date = new Date(endDate)
    if (isNaN(date.getTime())) {
      return endDate
    }
    date.setDate(date.getDate() + 1)
    return date.toISOString().split('T')[0]
  }

  getEventColor(status: string): string {
    switch (status) {
      case 'confirmed':
        return 'rgba(16, 185, 129, 0.15)'
      case 'pending':
        return 'rgba(245, 158, 11, 0.15)'
      case 'canceled':
        return 'rgba(239, 68, 68, 0.15)'
      default:
        return 'rgba(96, 165, 250, 0.15)'
    }
  }

  getEventBorderColor(status: string): string {
    switch (status) {
      case 'confirmed':
        return '#10b981'
      case 'pending':
        return '#f59e0b'
      case 'canceled':
        return '#ef4444'
      default:
        return '#60a5fa'
    }
  }

  handleEventClick(arg: EventClickArg): void {
    const reservation = arg.event.extendedProps['reservation'] as Reservation
    if (reservation) {
      // You can add custom logic here, like opening a modal with reservation details
      this.toastService.success(`Clicked on reservation: ${this.getCarDisplay(reservation.car)}`)
    }
  }

  canOpenCarDetails(reservation: Reservation): boolean {
    return !!(reservation.car?._id || reservation.car_id)
  }

  canOpenUserProfile(reservation: Reservation): boolean {
    return !!reservation.user_id
  }

  handleCarDetails(reservation: Reservation): void {
    if (!this.canOpenCarDetails(reservation)) {
      this.toastService.error('Car details are not available for this reservation')
      return
    }
    const carId = reservation.car?._id || reservation.car_id
    if (!carId) {
      this.toastService.error('Car identifier missing for this reservation')
      return
    }
    this.openCarDetails.emit(reservation)
    this.router.navigate(['/dashboard/cars', carId])
  }

  handleUserProfile(reservation: Reservation): void {
    if (!this.canOpenUserProfile(reservation)) {
      this.toastService.error('User details are not available for this reservation')
      return
    }
    const userId = reservation.user_id || reservation.customer?._id
    if (!userId) {
      this.toastService.error('User identifier missing for this reservation')
      return
    }
    this.openUserProfile.emit(reservation)
    this.router.navigate(['/dashboard/users', userId])
  }

  updateReservationStatus(reservationId: string, status: string) {
    console.log('[DEBUG] updateReservationStatus called:', { reservationId, status })

    if (!reservationId) {
      console.error('[DEBUG] Reservation ID is missing')
      this.toastService.error('Reservation ID is missing')
      return
    }

    // Check if already updating this reservation
    if (this.updatingReservations().has(reservationId)) {
      console.log('[DEBUG] Reservation update already in progress')
      return
    }

    // Find the reservation
    const reservation = this.reservationsSignal().find(r => r._id === reservationId)
    if (!reservation) {
      console.error('[DEBUG] Reservation not found')
      this.toastService.error('Reservation not found')
      return
    }

    // Check if reservation is already in the target status
    if (reservation.status === status) {
      console.log('[DEBUG] Reservation already has this status')
      return
    }

    // Only allow updating pending reservations - REMOVED to allow transitions
    // if (reservation.status !== 'pending') {
    //   console.log('[DEBUG] Can only update pending reservations')
    //   this.toastService.error('Only pending reservations can be updated')
    //   return
    // }

    // Add to updating set
    this.updatingReservations.update(updating => new Set(updating).add(reservationId))

    this.reservationsService.updateReservationStatus(reservationId, status).subscribe({
      next: (response) => {
        console.log('[DEBUG] Reservation status updated successfully:', response)

        // Remove from updating set
        this.updatingReservations.update(updating => {
          const newSet = new Set(updating)
          newSet.delete(reservationId)
          return newSet
        })

        // Immediately update local reservations signal for instant UI feedback
        this.reservationsSignal.update(reservations => {
          const index = reservations.findIndex(r => r._id === reservationId)
          if (index !== -1) {
            const updatedReservation: Reservation = {
              ...reservations[index],
              status: status as 'pending' | 'confirmed' | 'canceled' | 'completed'
            }
            const newReservations = [
              ...reservations.slice(0, index),
              updatedReservation,
              ...reservations.slice(index + 1)
            ]
            console.log('[DEBUG] Updated local reservation signal immediately')
            return newReservations
          }
          return reservations
        })

        // Update calendar events immediately
        this.updateCalendarEvents()

        // Show success message
        const statusLabel = status === 'confirmed' ? 'accepted' : status === 'canceled' ? 'refused' : status
        this.toastService.success(`Reservation ${statusLabel} successfully`)

        // Emit event to parent to refresh data from server (for statistics and data consistency)
        this.reservationsChanged.emit()
      },
      error: (error) => {
        console.error('[DEBUG] Error updating reservation status:', error)
        console.error('[DEBUG] Error details:', {
          status: error?.status,
          statusText: error?.statusText,
          message: error?.message,
          error: error?.error
        })

        // Remove from updating set on error
        this.updatingReservations.update(updating => {
          const newSet = new Set(updating)
          newSet.delete(reservationId)
          return newSet
        })

        const errorMessage = error?.error?.detail || error?.error?.message || error?.message || 'Failed to update reservation status'
        this.toastService.error(errorMessage)
      }
    })
  }

  isUpdating(reservationId: string): boolean {
    return this.updatingReservations().has(reservationId)
  }

  isDeleting(reservationId: string): boolean {
    return this.deletingReservations().has(reservationId)
  }

  deleteReservation(reservationId: string): void {
    console.log('[DEBUG] deleteReservation called:', { reservationId })

    if (!reservationId) {
      console.error('[DEBUG] Reservation ID is missing')
      this.toastService.error('Reservation ID is missing')
      return
    }

    // Check if already deleting this reservation
    if (this.deletingReservations().has(reservationId)) {
      console.log('[DEBUG] Reservation deletion already in progress')
      return
    }

    // Find the reservation
    const reservation = this.reservationsSignal().find(r => r._id === reservationId)
    if (!reservation) {
      console.error('[DEBUG] Reservation not found')
      this.toastService.error('Reservation not found')
      return
    }

    // Only allow deleting canceled reservations - REMOVED to allow deleting any reservation
    // if (reservation.status !== 'canceled') {
    //   console.log('[DEBUG] Can only delete canceled reservations')
    //   this.toastService.error('Only canceled reservations can be deleted')
    //   return
    // }

    // Check if reservation is pending
    if (reservation.status === 'pending') {
      console.log('[DEBUG] Cannot delete pending reservations')
      this.toastService.error('Pending reservations cannot be deleted')
      return
    }

    // Confirm deletion
    if (!confirm('Are you sure you want to permanently delete this reservation?')) {
      return
    }

    // Add to deleting set
    this.deletingReservations.update(deleting => new Set(deleting).add(reservationId))

    this.reservationsService.deleteReservation(reservationId).subscribe({
      next: (response) => {
        console.log('[DEBUG] Reservation deleted successfully:', response)

        // Remove from deleting set
        this.deletingReservations.update(deleting => {
          const newSet = new Set(deleting)
          newSet.delete(reservationId)
          return newSet
        })

        // Immediately remove reservation from local signal for instant UI feedback
        this.reservationsSignal.update(reservations => {
          const index = reservations.findIndex(r => r._id === reservationId)
          if (index !== -1) {
            const newReservations = [
              ...reservations.slice(0, index),
              ...reservations.slice(index + 1)
            ]
            console.log('[DEBUG] Removed reservation from local signal immediately')
            return newReservations
          }
          return reservations
        })

        // Update calendar events immediately
        this.updateCalendarEvents()

        // Show success message
        this.toastService.success('Reservation deleted successfully')

        // Emit event to parent to refresh data from server (for statistics and data consistency)
        this.reservationsChanged.emit()
      },
      error: (error) => {
        console.error('[DEBUG] Error deleting reservation:', error)
        console.error('[DEBUG] Error details:', {
          status: error?.status,
          statusText: error?.statusText,
          message: error?.message,
          error: error?.error
        })

        // Remove from deleting set on error
        this.deletingReservations.update(deleting => {
          const newSet = new Set(deleting)
          newSet.delete(reservationId)
          return newSet
        })

        const errorMessage = error?.error?.detail || error?.error?.message || error?.message || 'Failed to delete reservation'
        this.toastService.error(errorMessage)
      }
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
    const start = this.parseDateOnly(startDate)
    const end = this.parseDateOnly(endDate)

    if (!start || !end) {
      return 0
    }

    const diffMs = end.getTime() - start.getTime()
    const diffDays = diffMs / (1000 * 60 * 60 * 24)
    return Math.max(0, Math.round(diffDays))
  }

  private parseDateOnly(dateString: string | undefined | null): Date | null {
    if (!dateString) {
      return null
    }

    // If the string already contains time information, rely on Date parsing
    if (dateString.includes('T')) {
      const parsed = new Date(dateString)
      return isNaN(parsed.getTime()) ? null : parsed
    }

    const parts = dateString.split('-').map(Number)
    if (parts.length !== 3 || parts.some(isNaN)) {
      return null
    }

    const [year, month, day] = parts
    return new Date(Date.UTC(year, month - 1, day))
  }

  toggleViewMode(mode: "calendar" | "list") {
    this.viewMode.set(mode)
  }

  /**
   * Check if a confirmed reservation can be canceled
   * Returns false if the reservation is confirmed and its start date has passed
   */
  canCancelReservation(reservation: Reservation): boolean {
    // Only check for confirmed reservations
    if (reservation.status !== 'confirmed') {
      return true
    }

    // Check if start date has passed
    if (!reservation.start_date) {
      return true // If no start date, allow cancel (shouldn't happen but safety check)
    }

    const startDate = new Date(reservation.start_date)
    const today = new Date()
    
    // Reset time to midnight for date-only comparison
    today.setHours(0, 0, 0, 0)
    startDate.setHours(0, 0, 0, 0)

    // If start date is today or in the past, cannot cancel
    return startDate > today
  }

  /**
   * Get the reason why a reservation cannot be canceled
   */
  getCancelDisabledReason(reservation: Reservation): string {
    if (reservation.status !== 'confirmed') {
      return ''
    }

    if (!reservation.start_date) {
      return ''
    }

    const startDate = new Date(reservation.start_date)
    const today = new Date()
    
    today.setHours(0, 0, 0, 0)
    startDate.setHours(0, 0, 0, 0)

    if (startDate <= today) {
      return 'Cannot cancel: rental period has already started'
    }

    return ''
  }
}