import { Injectable, signal, effect, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap, catchError, of, lastValueFrom, EMPTY, finalize } from 'rxjs';
import { OverallEvaluation, EvaluationResult } from './gemini.service';
import { User } from './auth.service';
import { NotificationService } from './notification.service';
import { LoadingService } from './loading.service';

export type InterviewTemplateType = 'technical' | 'behavioral' | 'situational' | 'general';
export type SessionStatus = 'pending' | 'approved' | 'rejected';

export interface InterviewTemplate {
  id: string; // From backend _id
  jobTitle: string;
  category: string;
  experienceLevel: string;
  questions: string[];
  createdAt: string; // ISO string date
  type: InterviewTemplateType;
  company?: string;
  authorId?: string; // string from ObjectId
  authorName?: string;
}

export interface InterviewResult {
  sessionId: string;
  questionId: string; // Can be a client-side generated ID for order
  questionText: string;
  transcript: string;
  evaluation: EvaluationResult;
  answeredOn: string; // ISO string date
  userName: string;
  jobTitle: string;
  category: string;
  experienceLevel: string;
  company?: string;
  videoUrl?: string; // Data URL for the recorded video (optional)
}

export interface InterviewSession {
    id: string; // From backend _id
    title: string;
    userId: string; // string from ObjectId
    userName: string;
    templateId: string; // string from ObjectId
    jobTitle: string; // Redundant but useful for quick access/filtering
    company?: string;
    status: SessionStatus;
    overallScore?: number;
    startedAt: string; // ISO string date
    completedAt?: string; // ISO string date
    overallFeedback?: string;
    overallStrengths?: string[];
    overallAreasForImprovement?: string[];
    results: InterviewResult[]; // Embedded results
}

@Injectable({
  providedIn: 'root'
})
export class InterviewService {
  // FIX: Explicitly type injected services to resolve type inference issues.
  private http: HttpClient = inject(HttpClient);
  private notificationService: NotificationService = inject(NotificationService);
  private loadingService: LoadingService = inject(LoadingService);

  private interviewsApiUrl = '/api/interviews';
  private sessionsApiUrl = '/api/sessions';

  // These signals now represent the real-time state fetched from the backend
  interviewTemplates = signal<InterviewTemplate[]>([]);
  sessions = signal<InterviewSession[]>([]);
  results = signal<InterviewResult[]>([]); // Still kept for potential broader usage, though sessions embed results

  activeQuestions = signal<string[]>([]);
  activeTemplate = signal<InterviewTemplate | null>(null);

  isFocusMode = signal<boolean>(false);

  constructor() {
    // Initial data load from backend
    this.fetchInterviewTemplates();
    this.fetchInterviewSessions();
  }

  // --- Template Management (Backend-driven) ---
  fetchInterviewTemplates(): void {
    this.loadingService.show();
    this.http.get<InterviewTemplate[]>(this.interviewsApiUrl).pipe(
      tap(templates => this.interviewTemplates.set(templates)),
      catchError(error => {
        this.notificationService.showError('Could not load interview templates from server.');
        console.error('Failed to fetch templates:', error);
        return of([]); 
      }),
      finalize(() => this.loadingService.hide())
    ).subscribe();
  }

  addInterviewTemplate(templateData: Omit<InterviewTemplate, 'id' | 'createdAt' | 'authorId' | 'authorName'>, author: User): void {
    const newTemplatePayload = {
      ...templateData,
      authorId: author.id,
      authorName: author.name,
    };
    this.loadingService.show();
    this.http.post<InterviewTemplate>(this.interviewsApiUrl, newTemplatePayload).pipe(
      tap(savedTemplate => {
        if (savedTemplate) { // Ensure savedTemplate is not undefined
          this.interviewTemplates.update(templates => [...templates, savedTemplate]);
          this.notificationService.showSuccess('Interview template created successfully!');
        }
      }),
      catchError(error => {
        this.notificationService.showError(error.error?.message || 'Failed to save template to server.');
        console.error('Error creating template:', error);
        return EMPTY; 
      }),
      finalize(() => this.loadingService.hide())
    ).subscribe();
  }

  deleteInterviewTemplate(templateId: string): void {
    this.loadingService.show();
    this.http.delete(`${this.interviewsApiUrl}/${templateId}`).pipe(
      tap(() => {
        this.interviewTemplates.update(templates => templates.filter(t => t.id !== templateId));
        this.notificationService.showSuccess('Interview template deleted successfully!');
      }),
      catchError(error => {
        this.notificationService.showError(error.error?.message || 'Failed to delete template from server.');
        console.error('Error deleting template:', error);
        return of(null); 
      }),
      finalize(() => this.loadingService.hide())
    ).subscribe();
  }

  // --- Session Management (Backend-driven) ---
  fetchInterviewSessions(): void {
    this.loadingService.show();
    this.http.get<InterviewSession[]>(this.sessionsApiUrl).pipe(
      tap(sessions => this.sessions.set(sessions)),
      catchError(error => {
        this.notificationService.showError('Could not load interview sessions from server.');
        console.error('Failed to fetch sessions:', error);
        return of([]); 
      }),
      finalize(() => this.loadingService.hide())
    ).subscribe();
  }

  async startInterviewSession(templateId: string, user: User, title: string): Promise<string | null> {
    const template = this.interviewTemplates().find(t => t.id === templateId);
    if (!template || template.questions.length === 0) {
      this.activeQuestions.set([]);
      this.activeTemplate.set(null);
      this.notificationService.showError('Cannot start session: Template not found or has no questions.');
      return null;
    }

    const newSessionPayload = {
      templateId: template.id,
      title,
      userId: user.id,
      userName: user.name,
      jobTitle: template.jobTitle,
      company: template.company || user.company,
      questions: template.questions,
    };

    this.loadingService.show();
    try {
      const createdSession = await lastValueFrom(
        this.http.post<InterviewSession>(this.sessionsApiUrl, newSessionPayload)
      );
      this.sessions.update(sessions => [...sessions, createdSession]);
      this.activeQuestions.set(template.questions);
      this.activeTemplate.set(template);
      return createdSession.id;
    } catch (error: any) {
      this.notificationService.showError(error.error?.message || 'Failed to start interview session.');
      console.error('Error starting session:', error);
      return null;
    } finally {
      this.loadingService.hide();
    }
  }

  async completeInterviewSession(sessionId: string, overallEvaluation: OverallEvaluation): Promise<void> {
    const sessionToUpdate = this.sessions().find(s => s.id === sessionId);
    if (!sessionToUpdate) {
        this.notificationService.showError("Session not found for completion.");
        console.error("Session not found for completion:", sessionId);
        return;
    }

    const completionPayload = {
        overallFeedback: overallEvaluation.overallFeedback,
        overallStrengths: overallEvaluation.strengths,
        overallAreasForImprovement: overallEvaluation.areasForImprovement,
    };

    this.loadingService.show();
    try {
        const updatedSession = await lastValueFrom(
            this.http.put<any>(`${this.sessionsApiUrl}/${sessionId}/complete`, completionPayload)
        );
        this.sessions.update(sessions => sessions.map(s => s.id === sessionId ? updatedSession.session : s));
        this.activeQuestions.set([]);
        this.activeTemplate.set(null);
        this.notificationService.showSuccess('Interview session completed and results saved!');
        this.fetchInterviewSessions();
    } catch (error: any) {
        this.notificationService.showError(error.error?.message || 'Failed to complete interview session.');
        console.error('Error completing session:', error);
    } finally {
      this.loadingService.hide();
    }
  }

  async updateSessionStatus(sessionId: string, newStatus: SessionStatus): Promise<void> {
    this.loadingService.show();
    try {
      const updatedSessionResponse = await lastValueFrom(
        this.http.patch<any>(`${this.sessionsApiUrl}/${sessionId}/status`, { status: newStatus })
      );
      this.sessions.update(sessions => sessions.map(s =>
        s.id === sessionId ? updatedSessionResponse.session : s
      ));
      this.notificationService.showSuccess(`Session status updated to ${newStatus}!`);
    } catch (error: any) {
      this.notificationService.showError(error.error?.message || 'Failed to update session status.');
      console.error('Error updating session status:', error);
      throw error;
    } finally {
      this.loadingService.hide();
    }
  }
}