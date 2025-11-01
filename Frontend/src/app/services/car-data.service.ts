import { Injectable } from '@angular/core';

export interface NormalizedCar {
	id: number;
	brand: string;
	model: string;
	image: string;
	pricePerDay: number;
	isAvailable: boolean;
}

@Injectable({ providedIn: 'root' })
export class CarDataService {
	// Centralize car lookup with a normalized shape used by booking
	getCarById(id: number): NormalizedCar | undefined {
		const catalogueCars: Array<any> = [
			{ id: 1, brand: 'Toyota', model: 'Corolla', price: 45, image: '/aboutus/CarFleet.jpg' },
			{ id: 2, brand: 'Honda', model: 'CR-V', price: 75, image: '/aboutus/CarFleet.jpg' },
			{ id: 3, brand: 'Ford', model: 'Focus', price: 55, image: '/aboutus/CarFleet.jpg' },
			{ id: 4, brand: 'BMW', model: '3 Series', price: 150, image: '/aboutus/CarFleet.jpg' },
			{ id: 5, brand: 'Mercedes-Benz', model: 'C-Class', price: 175, image: '/aboutus/CarFleet.jpg' },
			{ id: 6, brand: 'Toyota', model: 'RAV4', price: 70, image: '/aboutus/CarFleet.jpg' },
			{ id: 7, brand: 'Nissan', model: 'Altima', price: 50, image: '/aboutus/CarFleet.jpg' },
			{ id: 8, brand: 'Hyundai', model: 'Elantra', price: 48, image: '/aboutus/CarFleet.jpg' },
			{ id: 9, brand: 'Audi', model: 'A4', price: 165, image: '/aboutus/CarFleet.jpg' },
			{ id: 10, brand: 'Jeep', model: 'Wrangler', price: 85, image: '/aboutus/CarFleet.jpg' },
			{ id: 11, brand: 'Volkswagen', model: 'Golf', price: 52, image: '/aboutus/CarFleet.jpg' },
			{ id: 12, brand: 'Kia', model: 'Optima', price: 58, image: '/aboutus/CarFleet.jpg' }
		];

		const detailCars: Array<any> = [
			{ id: 1, brand: 'Toyota', model: 'Corolla', price_per_day: 45, image: '/aboutus/CarFleet.jpg', is_available: true },
			{ id: 2, brand: 'Honda', model: 'CR-V', price_per_day: 75, image: '/aboutus/CarFleet.jpg', is_available: true },
			{ id: 3, brand: 'BMW', model: '3 Series', price_per_day: 150, image: '/aboutus/CarFleet.jpg', is_available: true }
		];

		const foundCatalogue = catalogueCars.find(c => c.id === id);
		if (foundCatalogue) {
			return {
				id: foundCatalogue.id,
				brand: foundCatalogue.brand,
				model: foundCatalogue.model,
				image: foundCatalogue.image,
				pricePerDay: foundCatalogue.price,
				isAvailable: true
			};
		}

		const foundDetail = detailCars.find(c => c.id === id);
		if (foundDetail) {
			return {
				id: foundDetail.id,
				brand: foundDetail.brand,
				model: foundDetail.model,
				image: foundDetail.image,
				pricePerDay: foundDetail.price_per_day,
				isAvailable: !!foundDetail.is_available
			};
		}

		return undefined;
	}
}


