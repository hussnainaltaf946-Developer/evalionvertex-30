import { Injectable, inject, OnDestroy } from '@angular/core';
import { AuthService } from './auth.service';
import { webSocket, WebSocketSubject, WebSocketSubjectConfig } from 'rxjs/webSocket';
import { Subject, tap, catchError, EMPTY, retry, timer } from 'rxjs';
import { NotificationService } from './notification.service';

@Injectable({ providedIn: 'root' })
export class WebSocketService implements OnDestroy {
  // FIX: Explicitly type injected services to resolve type inference issues.
  private authService: AuthService = inject(AuthService);
  private notificationService: NotificationService = inject(NotificationService);
  // Make socket$ public
  public socket$?: WebSocketSubject<any>;
  private messagesSubject = new Subject<any>();

  public messages$ = this.messagesSubject.asObservable();
  private reconnecting = false;

  get socketInitialized(): boolean {
    return !!this.socket$;
  }

  get socketClosed(): boolean {
    return this.socket$ ? this.socket$.closed : true;
  }

  public connect(): void {
    const token = this.authService.getToken();
    if (!token) {
      console.error('WebSocket: No auth token found.');
      return;
    }

    if (this.socket$ && !this.socket$.closed) {
      return; // Already connected
    }

    const protocol = window.location.protocol === 'https' ? 'wss' : 'ws';
    // In AI Studio, the host is the proxy, so we don't need to specify a port.
    const host = window.location.host; 
    
    const config: WebSocketSubjectConfig<any> = {
        url: `${protocol}://${host}/?token=${token}`,
        openObserver: {
            next: () => {
                console.log('WebSocket connection established.');
                if (this.reconnecting) {
                    this.notificationService.showSuccess('Real-time connection restored.');
                    this.reconnecting = false;
                }
            }
        },
        closeObserver: {
            next: (closeEvent) => {
                console.warn('WebSocket connection closed.', closeEvent);
                // The retry logic will handle reconnection attempts.
            }
        }
    };
    
    this.socket$ = webSocket(config);
    
    const MAX_RETRIES = 5;
    const INITIAL_RETRY_DELAY = 1000;

    this.socket$.pipe(
      tap({
        error: (error) => {
          console.error('WebSocket error:', error);
          if (!this.reconnecting) {
            this.notificationService.showInfo('Real-time connection lost. Attempting to reconnect...');
            this.reconnecting = true;
          }
        },
      }),
      retry({
        count: MAX_RETRIES,
        delay: (error, retryCount) => {
          const delayTime = INITIAL_RETRY_DELAY * Math.pow(2, retryCount - 1);
          console.log(`WebSocket: connection attempt ${retryCount} failed. Retrying in ${delayTime}ms...`);
          return timer(delayTime);
        }
      }),
      catchError(error => {
        console.error(`WebSocket: failed after ${MAX_RETRIES} retries. Giving up.`, error);
        this.notificationService.showError('Real-time features are unavailable. Please refresh the page to try again.');
        this.reconnecting = false;
        return EMPTY;
      })
    ).subscribe(message => this.messagesSubject.next(message));
  }

  public disconnect(): void {
    if (this.socket$) {
      this.socket$.complete();
      this.socket$ = undefined;
    }
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
