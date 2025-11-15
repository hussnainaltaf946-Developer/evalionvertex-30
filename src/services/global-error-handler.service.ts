import { ErrorHandler, Injectable, NgZone, inject } from '@angular/core';
import { NotificationService } from './notification.service';
import { HttpErrorResponse } from '@angular/common/http';

@Injectable()
export class GlobalErrorHandlerService implements ErrorHandler {
  // FIX: Explicitly type injected services to resolve type inference issues.
  private notificationService: NotificationService = inject(NotificationService);
  private zone: NgZone = inject(NgZone);

  handleError(error: any): void {
    // Log the actual error to the console for developers
    console.error('Unhandled Error:', error);

    // If the error is an HttpErrorResponse, it was likely already handled by the interceptor.
    // We log it but avoid showing a duplicate notification unless it's a very specific case
    // we want to handle differently here. For now, we'll assume the interceptor is sufficient.
    if (error instanceof HttpErrorResponse) {
      console.warn('HttpErrorResponse caught by GlobalErrorHandler. Was it expected?');
      return; // Exit to prevent duplicate notifications
    }

    // For non-HTTP errors, extract a user-friendly message.
    const message = error.rejection?.message || error.message || 'An unexpected client-side error occurred.';
    
    // Ensure the notification runs within Angular's zone to trigger change detection
    this.zone.run(() => {
        this.notificationService.showError(`Application Error: ${message}`);
    });
  }
}
