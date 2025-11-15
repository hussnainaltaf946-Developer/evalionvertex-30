import { Injectable, signal, computed } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class LoadingService {
  private loadingCounter = signal(0);
  loadingMessage = signal<string | null>(null);

  /**
   * A computed signal that is true if any loading process is active.
   */
  isLoading = computed(() => this.loadingCounter() > 0);

  /**
   * Shows the loading indicator. Call this before starting an async operation.
   * @param message An optional message to display under the spinner.
   */
  show(message: string | null = null): void {
    this.loadingCounter.update(c => c + 1);
    if (message) {
      this.loadingMessage.set(message);
    }
  }

  /**
   * Hides the loading indicator. Call this after an async operation completes.
   */
  hide(): void {
    this.loadingCounter.update(c => {
      const newCount = c > 0 ? c - 1 : 0;
      if (newCount === 0) {
        // Reset the message when all loading operations are complete
        this.loadingMessage.set(null);
      }
      return newCount;
    });
  }
}
