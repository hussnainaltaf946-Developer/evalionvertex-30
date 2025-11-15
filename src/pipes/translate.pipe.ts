import { Pipe, PipeTransform, inject, ChangeDetectorRef } from '@angular/core';
import { TranslationService } from '../services/translation.service';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

@Pipe({
  name: 'translate',
  standalone: true,
  pure: false // Important for reactivity, as translations can change
})
export class TranslatePipe implements PipeTransform {
  // FIX: Explicitly type injected services to resolve type inference issues.
  private translationService: TranslationService = inject(TranslationService);
  private cdr: ChangeDetectorRef = inject(ChangeDetectorRef);

  constructor() {
    // Subscribe to language changes to re-render components using this pipe
    toObservable(this.translationService.currentLanguage).pipe(takeUntilDestroyed()).subscribe(() => {
      this.cdr.markForCheck();
    });
    // Also subscribe to the translations themselves to handle async loading
    toObservable(this.translationService.translations).pipe(takeUntilDestroyed()).subscribe(() => {
      this.cdr.markForCheck();
    });
  }

  transform(key: string, params?: { [key: string]: string | number }): string {
    // Always get the latest translation from the service.
    // The `pure: false` flag and constructor subscriptions handle re-evaluation.
    return this.translationService.getTranslation(key, params);
  }
}
