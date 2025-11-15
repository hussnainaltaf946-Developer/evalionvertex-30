import { Injectable, signal } from '@angular/core';

export interface Notification {
  id: number;
  message: string;
  type: 'error' | 'success' | 'info';
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  notifications = signal<Notification[]>([]);
  private idCounter = 0;

  private addNotification(message: string, type: Notification['type']): void {
    const id = this.idCounter++;
    this.notifications.update(current => [...current, { id, message, type }]);

    // Auto-dismiss after 7 seconds
    setTimeout(() => this.removeNotification(id), 7000);
  }

  showError(message: string): void {
    this.addNotification(message, 'error');
  }

  showSuccess(message: string): void {
    this.addNotification(message, 'success');
  }

  showInfo(message: string): void {
    this.addNotification(message, 'info');
  }

  removeNotification(id: number): void {
    this.notifications.update(current => current.filter(n => n.id !== id));
  }
}