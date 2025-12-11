import { Injectable } from '@angular/core';

// This interface should ideally be in a shared models file,
// but is duplicated here for simplicity.
export interface BookingForm {
	fullName: string;
	email: string;
	phone: string;
	pickupDateTime: Date | null;
	returnDateTime: Date | null;
	pickupLocation: string;
	dropoffLocation: string;
}

@Injectable({
  providedIn: 'root'
})
export class BookingStateService {
  private bookingState: Partial<BookingForm> | null = null;

  saveState(state: Partial<BookingForm>): void {
    console.log('Saving booking state:', state);
    this.bookingState = state;
  }

  loadState(): Partial<BookingForm> | null {
    const state = this.bookingState;
    console.log('Loading booking state:', state);
    this.clearState(); // Clear state after loading to prevent reuse
    return state;
  }

  clearState(): void {
    this.bookingState = null;
  }
}
