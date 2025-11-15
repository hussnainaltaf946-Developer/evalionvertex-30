import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError, retry, timer } from 'rxjs';
import { NotificationService } from '../services/notification.service';
import { AuthService } from '../services/auth.service';

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1000;

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  // FIX: Explicitly type injected services to resolve type inference issues.
  const notificationService: NotificationService = inject(NotificationService);
  const authService: AuthService = inject(AuthService);

  return next(req).pipe(
    retry({
      count: MAX_RETRIES,
      delay: (error: HttpErrorResponse, retryCount) => {
        // Only retry idempotent GET requests on network errors or specific transient server errors (503, 504).
        if (req.method !== 'GET' || (error.status !== 0 && error.status !== 503 && error.status !== 504)) {
          return throwError(() => error);
        }
        
        // Use exponential backoff for the delay
        const delay = RETRY_DELAY_MS * Math.pow(2, retryCount - 1);
        console.log(`Attempt ${retryCount}: Retrying request in ${delay}ms due to error: ${error.status}`);
        return timer(delay);
      }
    }),
    catchError((error: HttpErrorResponse) => {
      let errorMessage: string;

      // Log the full error for debugging purposes
      console.error('HTTP Error Interceptor caught error after retries:', error.message, error); // Enhanced logging

      if (error.status === 0 || error.error instanceof ErrorEvent) {
        // This is a client-side or network error. Handle these gracefully.
        errorMessage = 'Network Error: Could not connect to the server. Please check your connection.';
      } else {
        // The backend returned an unsuccessful response code.
        // The response body may contain clues as to what went wrong.
        
        // Prioritize the specific error message from the backend API if available.
        errorMessage = error.error?.message;

        // Fallback to generic messages based on status code if no specific message is provided.
        if (!errorMessage) {
            switch (error.status) {
              case 401:
                errorMessage = 'Authentication failed. Please log in again.';
                break;
              case 403:
                errorMessage = 'Access Denied. You do not have permission for this action.';
                break;
              case 404:
                errorMessage = 'The requested resource was not found.';
                break;
              case 429:
                errorMessage = 'Too many requests have been made. Please try again later.';
                break;
              case 500:
              case 503:
              case 504:
                errorMessage = 'A server error occurred. Please try again later.';
                break;
              default:
                errorMessage = `An unexpected error occurred (Status: ${error.status}).`;
            }
        }
      }
      
      // Special handling for 401 Unauthorized to log out the user automatically
      if (error.status === 401) {
          authService.logout();
      }

      notificationService.showError(errorMessage);
      return throwError(() => error);
    })
  );
};
