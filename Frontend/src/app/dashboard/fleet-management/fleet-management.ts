import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CarsService, Car } from '../../services/cars.service';
import { signal } from '@angular/core';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-fleet-management',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './fleet-management.html',
  styleUrl: './fleet-management.css'
})
export class FleetManagementComponent {
  @Input() fleetCars: Car[] = [];
  @Input() fleetLoading = signal(false);
  @Input() availabilityUpdatingIds: ReturnType<typeof signal<Set<string>>> = signal(new Set<string>());
  @Output() addCarRequest = new EventEmitter<void>();
  @Output() viewCarDetailsRequest = new EventEmitter<string>();
  @Output() toggleAvailabilityRequest = new EventEmitter<Car>();

  constructor(private carsService: CarsService) { }

  openAddCarModal(): void {
    this.addCarRequest.emit();
  }

  viewCarDetails(carId: string): void {
    this.viewCarDetailsRequest.emit(carId);
  }

  toggleCarAvailability(car: Car): void {
    this.toggleAvailabilityRequest.emit(car);
  }

  getImageUrl(imagePath: string): string {
    if (!imagePath) return '/aboutus/CarFleet.jpg';
    if (imagePath.startsWith('data:') || imagePath.startsWith('http') || imagePath.startsWith('/')) {
      return imagePath;
    }
    return `${environment.apiUrl}/${imagePath}`;
  }
}