import { Component, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AiHelperService, CarMapping } from '../services/ai-helper.service';
import { CarsService, Car } from '../services/cars.service';
import { environment } from '../../environments/environment';
import { catchError, finalize, switchMap } from 'rxjs/operators';
import { of, forkJoin } from 'rxjs';

interface ChatMessage {
  text: string;
  isBot: boolean;
  timestamp: Date;
  carRecommendations?: CarRecommendation[];
}

interface CarRecommendation {
  car_id: number;
  reason: string;
  car?: Car;
  mongo_id?: string;
}

@Component({
  selector: 'app-ai-helper',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-helper.html',
  styleUrl: './ai-helper.css',
})
export class AiHelper implements OnInit, OnDestroy, AfterViewChecked {
  @ViewChild('chatWindow') chatWindow!: ElementRef;
  @ViewChild('messageInput') messageInput!: ElementRef;

  messages: ChatMessage[] = [];
  userMessage: string = '';
  isLoading: boolean = false;
  isInitializing: boolean = true;
  private shouldScrollToBottom: boolean = false;
  private carsMapping: CarMapping[] = [];

  constructor(
    private aiHelperService: AiHelperService,
    private carsService: CarsService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.initializeChat();
  }

  ngOnDestroy(): void {
    // Cleanup if needed
  }

  ngAfterViewChecked(): void {
    if (this.shouldScrollToBottom) {
      this.scrollToBottom();
      this.shouldScrollToBottom = false;
    }
  }

  private initializeChat(): void {
    this.isInitializing = true;

    // Add initial bot message
    this.messages.push({
      text: "Hello! I'm Samsar. How can I help you find the perfect car today? You can ask me about:\n• Car recommendations based on your needs\n• Pricing and availability\n• Features and specifications\n• Booking assistance",
      isBot: true,
      timestamp: new Date()
    });

    // Initialize session ID immediately
    this.aiHelperService.getSessionId();

    // Load cars mapping for car recommendations
    this.loadCarsMapping();

    // Export cars to AI memory (non-blocking - allow user to type)
    this.aiHelperService.exportCars().pipe(
      catchError((error) => {
        console.error('Error exporting cars to AI:', error);
        // Continue even if export fails - user can still chat
        setTimeout(() => {
          this.isInitializing = false;
          this.cdr.detectChanges();
        }, 0);
        return of(null);
      })
    ).subscribe({
      next: (response) => {
        if (response?.success) {
          console.log(`Successfully loaded ${response.cars_count} cars into AI memory`);
        }
        setTimeout(() => {
          this.isInitializing = false;
          this.cdr.detectChanges();
        }, 0);
      },
      error: (error) => {
        console.error('Error exporting cars:', error);
        setTimeout(() => {
          this.isInitializing = false;
          this.cdr.detectChanges();
        }, 0);
      },
      complete: () => {
        // Ensure isInitializing is set to false even if no response
        setTimeout(() => {
          this.isInitializing = false;
          this.cdr.detectChanges();
        }, 0);
      }
    });
  }

  private loadCarsMapping(): void {
    this.aiHelperService.getCarsMapping().pipe(
      catchError((error) => {
        console.error('Error loading cars mapping:', error);
        return of({ success: false, mapping: [] });
      })
    ).subscribe((response) => {
      if (response.success) {
        this.carsMapping = response.mapping;
        console.log('Loaded cars mapping:', this.carsMapping.length, 'cars');
      }
    });
  }

  private parseCarRecommendations(responseText: string): CarRecommendation[] | null {
    try {
      let cleanedText = responseText.trim();

      // Extract output field if present
      if (cleanedText.includes('"output"') || cleanedText.includes("'output'")) {
        try {
          const parsed = JSON.parse(cleanedText);
          if (parsed.output) {
            cleanedText = typeof parsed.output === 'string' ? parsed.output : JSON.stringify(parsed.output);
          }
        } catch {
          // Try regex extraction
          const outputMatch = cleanedText.match(/["']output["']\s*:\s*["'](.+?)["']/);
          if (outputMatch) {
            cleanedText = outputMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
          }
        }
      }

      // Fix unquoted keys in JSON (car_id and reason)
      // Replace {car_id: with {"car_id":
      cleanedText = cleanedText.replace(/([{,]\s*)(car_id|reason)\s*:/g, '$1"$2":');

      // Try to find JSON array in the text
      const arrayMatch = cleanedText.match(/\[.*\]/s);
      if (!arrayMatch) {
        return null;
      }

      let arrayText = arrayMatch[0];

      // Try to parse as JSON array
      let recommendations: any[] = [];
      try {
        recommendations = JSON.parse(arrayText);
      } catch (parseError) {
        // If parsing fails, try to manually extract car_id and reason
        console.warn('JSON parse failed, trying manual extraction:', parseError);
        const carMatches = arrayText.matchAll(/\{\s*"car_id"\s*:\s*(\d+)\s*,\s*"reason"\s*:\s*"([^"]+)"\s*\}/g);
        recommendations = Array.from(carMatches).map(match => ({
          car_id: parseInt(match[1]),
          reason: match[2]
        }));
      }

      // Validate and convert to CarRecommendation format
      if (Array.isArray(recommendations) && recommendations.length > 0) {
        return recommendations.map((rec: any) => ({
          car_id: rec.car_id || rec.carId || (typeof rec.car_id === 'string' ? parseInt(rec.car_id) : 0),
          reason: rec.reason || rec.Reason || ''
        })).filter((rec: CarRecommendation) => rec.car_id > 0 && rec.reason);
      }
    } catch (error) {
      console.error('Error parsing car recommendations:', error);
      console.error('Response text:', responseText);
    }
    return null;
  }

  private loadCarDetails(recommendations: CarRecommendation[]): void {
    // Get MongoDB IDs for the recommended cars
    const carIds = recommendations
      .map(rec => {
        const mapping = this.carsMapping.find(m => m.car_id === rec.car_id);
        return mapping ? mapping.mongo_id : null;
      })
      .filter(id => id !== null) as string[];

    if (carIds.length === 0) {
      return;
    }

    // Load car details for all recommended cars
    const carObservables = carIds.map(id =>
      this.carsService.getCarById(id).pipe(
        catchError(() => of(null))
      )
    );

    forkJoin(carObservables).subscribe((cars) => {
      cars.forEach((car, index) => {
        if (car && recommendations[index]) {
          // Sanitize car images
          if (car.pictures) {
            car.pictures = car.pictures.map(p => this.getImageUrl(p));
          }
          // Also check deprecated 'image' field if it exists
          if (car.image) {
            car.image = this.getImageUrl(car.image);
          }

          recommendations[index].car = car;
          recommendations[index].mongo_id = car._id;
        }
      });
      this.cdr.detectChanges();
    });
  }

  private getImageUrl(imagePath: string): string {
    if (!imagePath) return '';
    if (imagePath.startsWith('data:') || imagePath.startsWith('http') || imagePath.startsWith('/')) {
      return imagePath;
    }
    return `${environment.apiUrl}/${imagePath}`;
  }

  viewCarDetails(mongoId: string): void {
    if (mongoId) {
      // Open car details in a new tab to preserve the conversation
      // Construct the full URL using the current origin and the route path
      const url = `${window.location.origin}/car-detail/${mongoId}`;
      window.open(url, '_blank');
    }
  }

  sendMessage(): void {
    if (!this.userMessage.trim() || this.isLoading || this.isInitializing) {
      return;
    }

    const messageText = this.userMessage.trim();
    this.userMessage = '';

    // Add user message to chat
    this.messages.push({
      text: messageText,
      isBot: false,
      timestamp: new Date()
    });

    this.shouldScrollToBottom = true;
    this.isLoading = true;

    // Send message to AI
    this.aiHelperService.sendMessage(messageText).pipe(
      catchError((error) => {
        console.error('Error sending message to AI:', error);
        console.error('Error details:', error);
        return of({
          success: false,
          response: 'Sorry, I encountered an error. Please try again later.'
        });
      }),
      finalize(() => {
        setTimeout(() => {
          this.isLoading = false;
          this.cdr.detectChanges();
        }, 0);
      })
    ).subscribe((response) => {
      console.log('AI Response received:', response);

      let botResponse = '';
      let carRecommendations: CarRecommendation[] | null = null;

      if (response && response.success !== false) {
        const responseData = response.response || response;

        // Handle different response formats from the webhook
        let responseText = '';
        if (typeof responseData === 'string') {
          responseText = responseData;
        } else if (responseData?.message) {
          responseText = responseData.message;
        } else if (responseData?.text) {
          responseText = responseData.text;
        } else if (responseData?.response) {
          responseText = responseData.response;
        } else if (responseData?.answer) {
          responseText = responseData.answer;
        } else if (responseData?.output) {
          // Handle output field (backend should extract this, but handle it here too)
          if (typeof responseData.output === 'string') {
            responseText = responseData.output;
          } else {
            responseText = JSON.stringify(responseData.output);
          }
        } else if (Array.isArray(responseData) && responseData.length > 0) {
          // If it's an array, check if first item has 'output' field
          const firstItem = responseData[0];
          if (firstItem && typeof firstItem === 'object' && 'output' in firstItem) {
            responseText = typeof firstItem.output === 'string' ? firstItem.output : JSON.stringify(firstItem.output);
          } else {
            responseText = typeof firstItem === 'string' ? firstItem : JSON.stringify(firstItem);
          }
        } else if (typeof responseData === 'object') {
          // Try to find any string value in the object
          const stringValues = Object.values(responseData).filter(v => typeof v === 'string' && v.length > 0);
          if (stringValues.length > 0) {
            responseText = stringValues[0] as string;
          } else {
            responseText = JSON.stringify(responseData);
          }
        } else {
          responseText = String(responseData);
        }

        console.log('Extracted response text:', responseText);

        // Try to parse car recommendations
        carRecommendations = this.parseCarRecommendations(responseText);

        if (carRecommendations && carRecommendations.length > 0) {
          console.log('Found car recommendations:', carRecommendations);
          // Show a friendly message instead of the raw JSON
          botResponse = 'Here are some car recommendations for you:';
          // Load car details
          this.loadCarDetails(carRecommendations);
        } else {
          // Remove "output:" prefix and JSON wrapper if present
          botResponse = responseText
            .replace(/^\{?"output":\s*"?/i, '')
            .replace(/"?\}$/, '')
            .replace(/^\[/, '')
            .replace(/\]$/, '')
            .trim();

          // If it still looks like JSON, try to clean it up
          if (botResponse.startsWith('{') || botResponse.startsWith('[')) {
            try {
              const parsed = JSON.parse(botResponse);
              if (typeof parsed === 'string') {
                botResponse = parsed;
              } else if (parsed.message || parsed.text || parsed.response) {
                botResponse = parsed.message || parsed.text || parsed.response;
              }
            } catch {
              // Keep the cleaned text as is
            }
          }
        }
      } else {
        botResponse = 'Sorry, I encountered an error. Please try again later.';
      }

      // Always add bot response to chat (even if empty, to clear loading)
      setTimeout(() => {
        const message: ChatMessage = {
          text: botResponse.trim() || 'I received your message.',
          isBot: true,
          timestamp: new Date()
        };

        if (carRecommendations && carRecommendations.length > 0) {
          message.carRecommendations = carRecommendations;
        }

        this.messages.push(message);
        this.shouldScrollToBottom = true;
        this.cdr.detectChanges();
      }, 0);
    });
  }

  sendQuickQuestion(question: string): void {
    this.userMessage = question;
    this.sendMessage();
  }

  onKeyPress(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  private scrollToBottom(): void {
    try {
      if (this.chatWindow?.nativeElement) {
        const element = this.chatWindow.nativeElement;
        element.scrollTop = element.scrollHeight;
      }
    } catch (error) {
      console.error('Error scrolling to bottom:', error);
    }
  }
}

