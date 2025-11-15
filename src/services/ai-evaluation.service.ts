import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize } from 'rxjs';
import { EvaluationResult, OverallEvaluation } from './gemini.service';
import { LoadingService } from './loading.service';
import { InterviewResult } from './interview.service';

export interface EvaluationRequest {
  question: string;
  answerText: string;
  interviewId: string; // Or some identifier for the session/template
  sessionId: string; // FIX: Added sessionId
  questionId: string; // FIX: Added questionId
  videoUrl?: string | null;
}

export interface DraftEvaluationRequest {
  question: string;
  answerText: string;
}

@Injectable({
  providedIn: 'root'
})
export class AiEvaluationService {
  // FIX: Explicitly type injected services to resolve type inference issues.
  private http: HttpClient = inject(HttpClient);
  private loadingService: LoadingService = inject(LoadingService);
  private apiUrl = '/api/ai'; // Using relative path for proxy

  evaluateAnswer(data: EvaluationRequest): Observable<void> {
    // This is now a fire-and-forget request. The backend will respond with 202 Accepted.
    // The result will be pushed via WebSocket.
    this.loadingService.show();
    return this.http.post<void>(`${this.apiUrl}/evaluate-answer`, data).pipe(
      finalize(() => this.loadingService.hide())
    );
  }
  
  evaluateDraft(data: DraftEvaluationRequest): Observable<{ score: number }> {
    return this.http.post<{ score: number }>(`${this.apiUrl}/evaluate-draft`, data);
  }

  evaluateOverallSession(results: Omit<InterviewResult, 'answeredOn'>[]): Observable<void> {
    // This is also a fire-and-forget request.
    this.loadingService.show();
    return this.http.post<void>(`${this.apiUrl}/evaluate-session`, { results }).pipe(
      finalize(() => this.loadingService.hide())
    );
  }
}
