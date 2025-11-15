import { ChangeDetectionStrategy, Component, computed, inject, signal, ViewChild, ElementRef, effect, OnDestroy, OnInit, Output, EventEmitter, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { GeminiService } from '../../services/gemini.service';
import { InterviewService, InterviewResult, InterviewSession } from '../../services/interview.service';
import { AuthService } from '../../services/auth.service';
import { HeaderComponent } from '../shared/header.component';
import { Subject, lastValueFrom, EMPTY } from 'rxjs';
import { debounceTime, takeUntil, finalize, filter, tap, switchMap, catchError } from 'rxjs/operators';
import { AiEvaluationService } from '../../services/ai-evaluation.service';
import { EvaluationResult, OverallEvaluation } from '../../services/gemini.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NotificationService } from '../../services/notification.service';
import { WebSocketService } from '../../services/websocket.service';
import { CanComponentDeactivate } from '../../guards/interview-in-progress.guard';

import * as monaco from 'monaco-editor';

declare global {
  interface Window {
    MonacoEnvironment?: {
      getWorker?(moduleId: string, label: string): Worker;
      getWorkerUrl?(moduleId: string, label: string): string;
    };
  }
}

type InterviewState = 'not-started' | 'resume-prompt' | 'permission-check' | 'camera-check' | 'get-ready' | 'preparing-question' | 'in-progress' | 'evaluating' | 'feedback-review' | 'completed' | 'error';
type EditorState = 'idle' | 'loading' | 'loaded' | 'failed';
type PermissionState = 'prompt' | 'granted' | 'denied';
type RecordingStatus = 'idle' | 'recording';
type QualityStatus = 'checking' | 'good' | 'low';
type AudioQualityStatus = 'checking' | 'good' | 'muted' | 'low';
type VideoQualityStatus = 'checking' | 'hd' | 'sd' | 'failed';

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

declare var webkitSpeechRecognition: {
  new(): SpeechRecognition;
};

declare interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onaudiostart: ((this: SpeechRecognition, ev: Event) => any) | null;
  onsoundstart: ((this: SpeechRecognition, ev: Event) => any) | null;
  onrecognize: ((this: SpeechRecognition, ev: Event) => any) | null;
  onsoundend: ((this: SpeechRecognition, ev: Event) => any) | null;
  onaudioend: ((this: SpeechRecognition, ev: Event) => any) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => any) | null;
  onnomatch: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => any) | null;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEvent) => any) | null;
  onstart: ((this: SpeechRecognition, ev: Event) => any) | null;
  onend: ((this: SpeechRecognition, ev: Event) => any) | null;
}

interface InterviewStateData {
  sessionId: string;
  currentQuestionIndex: number;
  timeRemaining: number;
  editorContent: string;
  sessionResults: Omit<InterviewResult, 'answeredOn'>[];
}


@Component({
  selector: 'app-interview',
  standalone: true,
  templateUrl: './interview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, HeaderComponent, TranslatePipe]
})
export class InterviewComponent implements OnDestroy, OnInit, AfterViewInit, CanComponentDeactivate {
  // FIX: Explicitly type injected services to resolve type inference issues.
  interviewService: InterviewService = inject(InterviewService);
  authService: AuthService = inject(AuthService);
  aiEvaluationService: AiEvaluationService = inject(AiEvaluationService);
  translationService: TranslationService = inject(TranslationService);
  private notificationService: NotificationService = inject(NotificationService);
  private webSocketService: WebSocketService = inject(WebSocketService);
  private geminiService: GeminiService = inject(GeminiService); // Inject GeminiService

  @Output() interviewComplete = new EventEmitter<string | null>();

  private _sessionId = signal<string | null>(null);
  sessionId = computed(() => this._sessionId());

  @ViewChild('videoPreview', { static: false }) videoPreview!: ElementRef<HTMLVideoElement>;
  @ViewChild('qualityCheckCanvas', { static: false }) qualityCheckCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('audioVisualizerCanvas', { static: false }) audioVisualizerCanvas!: ElementRef<HTMLCanvasElement>;

  private _editorContainer: ElementRef<HTMLDivElement> | undefined;
  @ViewChild('editorContainer', { static: false }) set editorContainerRef(ref: ElementRef<HTMLDivElement> | undefined) {
    this._editorContainer = ref;
    if (ref && this.state() === 'in-progress' && this.editorState() === 'idle') {
      this.initializeMonacoEditor(ref.nativeElement);
    } else if (!ref && (this.editor || this.editorState() !== 'idle')) {
      this.disposeMonacoEditor();
    }
  }

  // --- State Signals ---
  state = signal<InterviewState>('not-started');
  permissionState = signal<PermissionState>('prompt');
  recordingStatus = signal<RecordingStatus>('idle');
  errorMessage = signal<string | null>(null);
  isExitingQuestion = signal(false);
  isTranscribingAudio = signal(false); // New signal for audio transcription state

  // --- Interview Data ---
  questions = signal<string[]>([]);
  currentQuestionIndex = signal(0);
  currentQuestion = computed(() => this.questions()[this.currentQuestionIndex()]);
  progress = computed(() => ((this.currentQuestionIndex() + 1) / this.questions().length) * 100);

  // --- UI & Media Signals ---
  hasMultipleCameras = signal(false);
  facingMode = signal<'user' | 'environment'>('user');
  lightQuality = signal<QualityStatus>('checking');
  audioQuality = signal<AudioQualityStatus>('checking');
  videoQualityStatus = signal<VideoQualityStatus>('checking');
  countdown = signal(0);
  isListening = signal(false);

  // --- Timer Signals ---
  private readonly MAX_TIME = 180;
  maxTime = signal(this.MAX_TIME);
  timeRemaining = signal(this.MAX_TIME);
  private timerInterval: any;
  timerProgress = computed(() => 100 - (this.timeRemaining() / this.maxTime()) * 100);
  formattedTimeRemaining = computed(() => {
    const minutes = Math.floor(this.timeRemaining() / 60);
    const seconds = this.timeRemaining() % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  });

  // --- Real-time Feedback Signals (mocked for now, will be updated by AI) ---
  speakingPaceStatus = signal<'paused' | 'slow' | 'good' | 'fast'>('paused');
  speakingWpm = signal(0);
  clarityStatus = signal<'checking' | 'clear' | 'muffled'>('checking');
  fillerWordCount = signal(0);

  // --- Recording & Transcription ---
  private stream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  recordedBlob = signal<string | null>(null); // Base64 URL of the recorded audio/video
  private speechRecognition: SpeechRecognition | null = null;
  private finalTranscript = '';

  // --- Monaco Editor & AI Text Feedback ---
  private editor: monaco.editor.IStandaloneCodeEditor | null = null;
  editorState = signal<EditorState>('idle');
  editorContent = signal('');
  private editorContentChanged = new Subject<string>();
  aiFeedback = signal<EvaluationResult | null>(null);
  isAnalyzingText = signal<boolean>(false);
  private destroy$ = new Subject<void>();
  realtimeScore = signal<number | null>(null);
  isAnalyzingDraft = signal(false);
  isEditorFocused = signal(false);
  editorValidationState = signal<'ok' | 'warning' | 'error'>('ok');

  userAnswer = computed(() => this.editorContent().trim());

  // --- Evaluation Signals ---
  evaluationStatusMessage = signal(this.translationService.getTranslation('interview.preparingAnswer'));
  evaluationProgressSteps = signal<{ text: string; status: 'pending' | 'in-progress' | 'done', stepId: string }[]>([]);

  // --- Error State ---
  canRetry = signal(false);

  // --- Private properties ---
  private countdownInterval: any;
  private animationFrameId: any;
  private sessionResults: Omit<InterviewResult, 'answeredOn'>[] = [];
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  // --- Resume Functionality ---
  private isResuming = signal(false);
  private resumableState = signal<InterviewStateData | null>(null);
  private readonly INTERVIEW_STATE_KEY_PREFIX = 'evalion_interview_state_';
  private interviewStateKey = computed(() => {
      const userId = this.authService.currentUser()?.id;
      const sessionId = this._sessionId();
      if (!userId || !sessionId) return null;
      return `${this.INTERVIEW_STATE_KEY_PREFIX}${userId}_${sessionId}`;
  });

  constructor() {
    effect(() => {
      const state = this.state();
      if (state === 'get-ready') {
          this.startGetReadyCountdown(5);
      }
      if(state === 'in-progress') {
          this.startQuestionTimer();
      } else {
          this.stopQuestionTimer();
      }
      if(state !== 'get-ready' && this.countdownInterval) {
          clearInterval(this.countdownInterval);
      }
    });
    
    // Debounced subscription for saving state to localStorage to improve performance.
    this.editorContentChanged.pipe(
      debounceTime(750),
      takeUntil(this.destroy$)
    ).subscribe(content => {
      const key = this.interviewStateKey();
      if (!key) return;
      const state = this.state();
      if (['in-progress', 'get-ready', 'preparing-question', 'permission-check', 'camera-check'].includes(state)) {
        const stateToSave: InterviewStateData = {
          sessionId: this._sessionId()!,
          currentQuestionIndex: this.currentQuestionIndex(),
          timeRemaining: this.timeRemaining(),
          editorContent: content,
          sessionResults: this.sessionResults,
        };
        localStorage.setItem(key, JSON.stringify(stateToSave));
      }
    });

    // Separate, longer debounce for real-time AI draft analysis.
    this.editorContentChanged.pipe(
      debounceTime(1500),
      filter(content => this.state() === 'in-progress' && !this.aiFeedback() && content.trim().length > 50),
      tap(() => this.isAnalyzingDraft.set(true)),
      switchMap(content => 
        this.aiEvaluationService.evaluateDraft({
          question: this.currentQuestion(),
          answerText: content,
        }).pipe(
          catchError(err => {
            console.warn('Real-time draft evaluation failed:', err);
            return EMPTY;
          }),
          finalize(() => this.isAnalyzingDraft.set(false))
        )
      ),
      takeUntil(this.destroy$)
    ).subscribe({
      next: (result) => {
        this.realtimeScore.set(result.score);
      }
    });

    effect(() => {
      this.translationService.currentLanguage();
      if (this.state() === 'evaluating') {
        this.evaluationStatusMessage.set(this.translationService.getTranslation('interview.evaluatingSession'));
        this.initializeEvaluationSteps();
      } else if (this.state() === 'preparing-question') {
        this.evaluationStatusMessage.set(this.translationService.getTranslation('interview.preparingQuestion'));
      } else if (this.state() === 'not-started') {
        this.evaluationStatusMessage.set(this.translationService.getTranslation('interview.aiInterviewReadyText'));
      }
    });

    effect(() => {
        const key = this.interviewStateKey();
        const state = this.state();
        if (!key) return;
        // This effect now only handles REMOVING the state from localStorage. Saving is handled by a debounced subscription.
        if (state === 'completed' || state === 'error' || state === 'not-started') {
          localStorage.removeItem(key);
        }
    });
  }

  ngOnInit(): void {
    const activeQuestions = this.interviewService.activeQuestions();
    const activeTemplate = this.interviewService.activeTemplate();
    const user = this.authService.currentUser();

    if (activeQuestions.length === 0 || !activeTemplate || !user) {
        this.handleError(this.translationService.getTranslation('interview.noInterviewLoaded'));
        return;
    }

    const sessions = this.interviewService.sessions();
    const latestActiveSession = sessions.find(s =>
      s.userId === user.id &&
      s.templateId === activeTemplate.id &&
      !s.completedAt
    );

    if (latestActiveSession) {
        this._sessionId.set(latestActiveSession.id);
        this.questions.set(activeQuestions);

        const key = this.interviewStateKey();
        if (key) {
            try {
                const savedStateJSON = localStorage.getItem(key);
                if (savedStateJSON) {
                    const savedState: InterviewStateData = JSON.parse(savedStateJSON);
                    if (savedState.sessionId === latestActiveSession.id) {
                        this.resumableState.set(savedState);
                        this.state.set('resume-prompt');
                        this.connectWebSocket();
                        return;
                    } else {
                        localStorage.removeItem(key);
                    }
                }
            } catch (e) {
                console.error("Failed to parse saved interview state:", e);
                localStorage.removeItem(key);
            }
        }

        this.state.set('not-started');
        this.connectWebSocket();

    } else {
        this.handleError(this.translationService.getTranslation('interview.noActiveSession'));
    }
  }

  private connectWebSocket(): void {
    // Update condition to correctly check if the socket is not initialized or closed
    if (!this.webSocketService.socketInitialized || this.webSocketService.socketClosed) {
      this.webSocketService.connect();
    }
    this.listenForEvaluationResults();
  }

  private listenForEvaluationResults(): void {
    this.webSocketService.messages$.pipe(takeUntil(this.destroy$)).subscribe(message => {
        if (message.type === 'evaluationResult') {
            this.handleEvaluationResult(message.payload);
        } else if (message.type === 'overallEvaluationResult') {
            this.handleOverallEvaluationResult(message.payload);
        } else if (message.type === 'evaluationStatus') {
            this.updateEvaluationStep(message.payload.message, 'in-progress', message.payload.step);
        } else if (message.type === 'overallEvaluationStatus') {
            this.updateEvaluationStep(message.payload.message, 'in-progress', message.payload.step);
        } else if (message.type === 'evaluationError') {
            console.error('Received evaluation error from server:', message.payload);
            this.canRetry.set(true);
            this.handleError(message.payload.message || this.translationService.getTranslation('interview.evaluationFailedServer'));
        }
    });
  }

  ngAfterViewInit(): void {
    effect((onCleanup) => {
      if (this.state() === 'camera-check' && this.videoPreview) {
        this.initializeCamera();
      }

      if (this.state() === 'in-progress' && this.audioVisualizerCanvas?.nativeElement && this.stream) {
        this.setupAudioVisualizer();
        onCleanup(() => {
          if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
          }
          if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
          }
          this.source = null;
          this.analyser = null;
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.stopCamera();
    this.stopQuestionTimer();
    if (this.countdownInterval) clearInterval(this.countdownInterval);
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
    this.stopSpeechRecognition();
    this.disposeMonacoEditor();
    this.webSocketService.disconnect();
    this.destroy$.next();
    this.destroy$.complete();
  }

  public canDeactivate(): boolean {
    const unsafeStates: InterviewState[] = [
      'permission-check',
      'camera-check',
      'get-ready',
      'preparing-question',
      'in-progress',
      'evaluating',
    ];

    if (unsafeStates.includes(this.state())) {
      // Use window.confirm for a simple synchronous confirmation dialog.
      return window.confirm(
        this.translationService.getTranslation('interview.confirmLeave')
      );
    }
    
    // If in a safe state, allow navigation.
    return true;
  }

  // --- State Persistence ---
  resumeInterview(): void {
    const state = this.resumableState();
    if (!state) {
      this.startOver();
      return;
    }

    this.currentQuestionIndex.set(state.currentQuestionIndex);
    this.timeRemaining.set(state.timeRemaining);
    this.editorContent.set(state.editorContent);
    this.finalTranscript = state.editorContent;
    this.sessionResults = [...state.sessionResults];

    this.isResuming.set(true);
    this.state.set('permission-check');
  }

  startOver(): void {
    this.clearSavedState();
    this.resumableState.set(null);

    this.currentQuestionIndex.set(0);
    this.sessionResults = [];
    this.editorContent.set('');
    this.finalTranscript = '';
    this.aiFeedback.set(null);

    this.timeRemaining.set(this.MAX_TIME);
    this.startInterview();
  }

  private clearSavedState(): void {
    const key = this.interviewStateKey();
    if (key) {
        localStorage.removeItem(key);
    }
  }

  // --- UI Actions ---
  startInterview() {
    this.state.set('permission-check');
  }

  requestPermissionsAndInitMedia() {
    this.state.set('camera-check');
  }

  confirmCameraReady() {
    this.lightQuality.set('checking');
    this.audioQuality.set('checking');
    this.videoQualityStatus.set('checking');
    this.state.set('get-ready');
  }

  async checkPermissions(): Promise<void> {
    try {
        const camPerm = await navigator.permissions.query({ name: 'camera' as PermissionName });
        const micPerm = await navigator.permissions.query({ name: 'microphone' as PermissionName });

        if (camPerm.state === 'granted' && micPerm.state === 'granted') {
            this.permissionState.set('granted');
            this.state.set('camera-check');
        } else if (camPerm.state === 'denied' || micPerm.state === 'denied') {
             this.notificationService.showError(this.translationService.getTranslation('interview.permissionDeniedSuggestion'));
             this.permissionState.set('denied');
             this.handleError(this.translationService.getTranslation('interview.permissionDeniedSuggestion'));
        } else {
            this.permissionState.set('prompt');
            this.state.set('camera-check');
        }
    } catch (e) {
        console.warn('Permissions API not supported, proceeding to prompt.', e);
        this.notificationService.showInfo(this.translationService.getTranslation('interview.permissionApiUnsupported'));
        this.state.set('camera-check');
    }
  }

  async initializeCamera(switchDevice: boolean = false): Promise<void> {
    if (this.stream && !switchDevice) {
        this.runQualityChecks();
        return;
    }
    try {
        if(this.stream) this.stopCamera();

        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(d => d.kind === 'videoinput');
        this.hasMultipleCameras.set(videoDevices.length > 1);

        const constraints: MediaStreamConstraints = {
            video: {
                facingMode: this.facingMode(),
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: {
              echoCancellation: true,
              noiseSuppression: true
            }
        };

        this.stream = await navigator.mediaDevices.getUserMedia(constraints);
        this.permissionState.set('granted');
        if (this.videoPreview) {
            this.videoPreview.nativeElement.srcObject = this.stream;
            this.videoPreview.nativeElement.play();
        }
        this.runQualityChecks();
    } catch (err: any) {
        console.error("Error accessing camera/mic:", err);
        this.handleError(err.message || this.translationService.getTranslation('interview.deviceNotFound'));
        this.permissionState.set('denied');
    }
  }

  private stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
      if (this.videoPreview) {
        this.videoPreview.nativeElement.srcObject = null;
      }
    }
  }

  private runQualityChecks(): void {
    this.lightQuality.set('good');
    this.audioQuality.set('good');
    this.videoQualityStatus.set('hd');
  }

  toggleCameraFacingMode(): void {
    this.facingMode.update(current => current === 'user' ? 'environment' : 'user');
    this.initializeCamera(true);
  }

  startGetReadyCountdown(seconds: number): void {
    this.countdown.set(seconds);
    this.countdownInterval = setInterval(() => {
      this.countdown.update(c => c - 1);
      if (this.countdown() <= 0) {
        clearInterval(this.countdownInterval);
        this.state.set('preparing-question');
        setTimeout(() => this.goToNextQuestion(), 1500);
      }
    }, 1000);
  }

  goToNextQuestion(): void {
    this.stopQuestionTimer();
    this.resetQuestionState();

    if (this.currentQuestionIndex() < this.questions().length) {
        this.state.set('in-progress');
        if (this._editorContainer?.nativeElement && !this.editor) {
          this.initializeMonacoEditor(this._editorContainer.nativeElement);
        }
    } else {
        this.startOverallEvaluation();
    }
  }

  proceedToNextStep(): void {
    this.isExitingQuestion.set(true);
    setTimeout(() => {
        this.isExitingQuestion.set(false);
        this.currentQuestionIndex.update(i => i + 1);
        this.goToNextQuestion();
    }, 400); // Animation duration
  }

  private setupAudioVisualizer(): void {
    if (!this.stream || !this.audioVisualizerCanvas?.nativeElement) return;

    // Ensure previous context/analyser are stopped/closed
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.analyser = this.audioContext.createAnalyser();
    this.source = this.audioContext.createMediaStreamSource(this.stream);

    this.source.connect(this.analyser);
    this.analyser.fftSize = 256;
    const bufferLength = this.analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const canvas = this.audioVisualizerCanvas.nativeElement;
    const canvasCtx = canvas.getContext('2d');
    if (!canvasCtx) return;

    const draw = () => {
      this.animationFrameId = requestAnimationFrame(draw);

      this.analyser!.getByteFrequencyData(dataArray);

      canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
      canvasCtx.fillStyle = 'rgba(0, 0, 0, 0)';

      const barWidth = (canvas.width / bufferLength) * 2.5;
      let barHeight;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        barHeight = dataArray[i] / 2;
        canvasCtx.fillStyle = `rgb(34, 211, 238, ${0.5 + barHeight / 255 * 0.5})`;
        canvasCtx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);

        x += barWidth + 1;
      }

      const sum = dataArray.reduce((a, b) => a + b, 0);
      const average = sum / bufferLength;

      if (average < 5) {
          this.audioQuality.set('muted');
      } else if (average < 30) {
          this.audioQuality.set('low');
      } else {
          this.audioQuality.set('good');
      }
    };

    draw();
  }

  startRecording(): void {
    if (!this.stream) {
      this.notificationService.showError(this.translationService.getTranslation('interview.noCameraStream'));
      return;
    }

    this.recordedChunks = [];
    try {
      // Changed mimeType to audio/webm for easier transcription
      this.mediaRecorder = new MediaRecorder(this.stream, { mimeType: 'audio/webm' }); 
      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };
      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: 'audio/webm' });
        this.recordedChunks = [];
        
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onloadend = () => {
            this.recordedBlob.set(reader.result as string);
            // Optionally trigger server-side transcription here, or wait for Save & Proceed
        };
      };
      this.mediaRecorder.start();
      this.recordingStatus.set('recording');
      this.initSpeechRecognition();
    } catch (error) {
      console.error('Error starting media recorder:', error);
      this.notificationService.showError(this.translationService.getTranslation('interview.mediaRecorderFailed'));
    }
  }

  stopRecording(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
    this.recordingStatus.set('idle');
    this.stopSpeechRecognition();
  }

  skipQuestion(): void {
      const result: Omit<InterviewResult, 'answeredOn'> = {
          sessionId: this._sessionId()!,
          questionId: `q_${this.currentQuestionIndex()}`,
          questionText: this.currentQuestion(),
          transcript: this.userAnswer() || 'No answer provided.',
          videoUrl: this.recordedBlob() ?? undefined, // recordedBlob now holds audio base64, but field is videoUrl
          userName: this.authService.currentUserName()!,
          jobTitle: this.interviewService.activeTemplate()!.jobTitle,
          category: this.interviewService.activeTemplate()!.category,
          experienceLevel: this.interviewService.activeTemplate()!.experienceLevel,
          company: this.interviewService.activeTemplate()!.company,
          evaluation: { score: 0, feedback: 'No answer provided.', metrics: { accuracy: {score:0, explanation:''}, clarity: {score:0, explanation:''}, confidence: {score:0, explanation:''} } } as EvaluationResult,
      };
      this.sessionResults.push(result);
      this.proceedToNextStep();
  }

  async saveAndProceed(): Promise<void> {
    if (this.recordingStatus() === 'recording') {
        this.notificationService.showInfo(this.translationService.getTranslation('interview.stopRecordingBeforeProceeding'));
        return;
    }
    
    let currentAnswer = this.userAnswer();

    // Check if there's recorded audio and transcribe if text is empty or minimal
    if (this.recordedBlob() && (!currentAnswer || currentAnswer.length < 10)) {
      this.isTranscribingAudio.set(true);
      try {
        const transcribedText = await this.geminiService.transcribeAudio(this.recordedBlob()!);
        // Append transcribed text instead of overwriting, for a better UX
        const newContent = (this.editorContent() + ' ' + transcribedText).trim();
        this.editorContent.set(newContent);
        this.finalTranscript = newContent;
        this.editor?.setValue(newContent);
        currentAnswer = newContent.trim(); // Update currentAnswer with the new full text
        this.notificationService.showSuccess(this.translationService.getTranslation('interview.audioTranscribedSuccess'));
      } catch (transcriptionError: any) {
        console.error('Audio transcription failed:', transcriptionError);
        this.notificationService.showError(this.translationService.getTranslation('interview.audioTranscriptionFailed'));
      } finally {
        this.isTranscribingAudio.set(false);
      }
    }

    if (!currentAnswer && !this.recordedBlob()) {
        this.notificationService.showInfo(this.translationService.getTranslation('interview.noAnswerProvided'));
        return;
    }
    
    this.isAnalyzingText.set(true);
    this.stopQuestionTimer();
    this.realtimeScore.set(null);

    try {
        const questionText = this.currentQuestion();
        const sessionId = this._sessionId();
        const questionId = `q_${this.currentQuestionIndex()}`;

        if (!sessionId || !questionText || !currentAnswer) {
            throw new Error(this.translationService.getTranslation('interview.sessionDetailsNotFound'));
        }

        this.aiEvaluationService.evaluateAnswer({
            question: questionText,
            answerText: currentAnswer,
            interviewId: this.interviewService.activeTemplate()!.id,
            sessionId: sessionId,
            questionId: questionId,
            videoUrl: this.recordedBlob()
        }).pipe(takeUntil(this.destroy$)).subscribe({
          error: (err) => {
            console.error('Error during saveAndProceed evaluation call:', err);
            const errorMessage = err.message || this.translationService.getTranslation('interview.evaluationFailedServer');
            this.notificationService.showError(errorMessage);
            this.isAnalyzingText.set(false);
            this.startQuestionTimer();
          }
        });

    } catch (err: any) {
        console.error('Error during saveAndProceed:', err);
        this.notificationService.showError(err.message || this.translationService.getTranslation('interview.evaluationFailedServer'));
        this.isAnalyzingText.set(false);
        this.startQuestionTimer();
    }
  }

  private startOverallEvaluation(): void {
    this.state.set('evaluating');
    this.evaluationStatusMessage.set(this.translationService.getTranslation('interview.evaluatingSession'));
    this.initializeEvaluationSteps();

    this.aiEvaluationService.evaluateOverallSession(this.sessionResults as Omit<InterviewResult, 'answeredOn'>[]).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.updateEvaluationStep(this.translationService.getTranslation('interview.synthesizingPerformance'), 'in-progress', 'synthesizingPerformance');
      },
      error: (err) => {
        this.handleError(err.message || this.translationService.getTranslation('interview.evaluationFailedServer'));
      }
    });
  }

  private resetQuestionState(): void {
    this.stopSpeechRecognition();
    this.stopRecording();
    this.timeRemaining.set(this.MAX_TIME);
    this.editorContent.set('');
    this.finalTranscript = '';
    this.recordedBlob.set(null);
    this.recordedChunks = [];
    this.aiFeedback.set(null);
    this.isAnalyzingText.set(false);
    this.editor?.setValue('');
    this.disposeMonacoEditor();
    this.isTranscribingAudio.set(false);
    this.realtimeScore.set(null);
    this.isAnalyzingDraft.set(false);
    this.editorValidationState.set('ok');
  }

  private initSpeechRecognition(): void {
    if (!('SpeechRecognition' in window) && !('webkitSpeechRecognition' in window)) {
      this.notificationService.showError(this.translationService.getTranslation('interview.speechRecognitionServiceFailed'));
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || webkitSpeechRecognition;
    this.speechRecognition = new SpeechRecognition();
    this.speechRecognition.continuous = true;
    this.speechRecognition.interimResults = true;
    this.speechRecognition.lang = this.translationService.currentLanguage();

    let interimTranscript = '';

    this.speechRecognition.onstart = () => {
      this.isListening.set(true);
      this.notificationService.showInfo(this.translationService.getTranslation('interview.listeningStarted'));
    };

    this.speechRecognition.onresult = (event: SpeechRecognitionEvent) => {
      interimTranscript = '';
      
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          this.finalTranscript += transcript + ' ';
        } else {
          interimTranscript += transcript;
        }
      }
      const newContent = (this.finalTranscript + interimTranscript).trim();
      this.editorContent.set(newContent);
      this.editor?.setValue(newContent);
    };

    this.speechRecognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.error('Speech Recognition Error:', event.error, event.message);
      this.isListening.set(false);
      this.notificationService.showError(this.translationService.getTranslation('interview.speechRecognitionStopped', { error: event.error }));
      if (event.error === 'network') {
          this.notificationService.showError(this.translationService.getTranslation('interview.speechRecognitionNetworkError'));
      }
    };

    this.speechRecognition.onend = () => {
      this.isListening.set(false);
      this.notificationService.showInfo(this.translationService.getTranslation('interview.listeningStopped'));
      if (this.isResuming() && this.editorContent().length > 0) {
        this.editor?.setValue(this.editorContent());
        this.isResuming.set(false);
      }
    };

    this.speechRecognition.start();
  }

  private stopSpeechRecognition(): void {
    if (this.speechRecognition) {
      this.speechRecognition.stop();
      this.isListening.set(false);
      this.speechRecognition = null;
    }
  }

  private initializeMonacoEditor(container: HTMLDivElement): void {
    if (this.editor) {
      this.disposeMonacoEditor();
    }
    if (!container) {
      this.editorState.set('failed');
      return;
    }

    this.editorState.set('loading');

    try {
      // Enhance TypeScript experience with compiler options for better intellisense and type checking.
      monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ESNext,
        allowNonTsExtensions: true,
        moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
        module: monaco.languages.typescript.ModuleKind.CommonJS,
        noEmit: true,
        strict: true,
        allowJs: true,
      });

      this.editor = monaco.editor.create(container, {
        value: this.editorContent(),
        language: 'typescript',
        theme: 'vs-dark',
        wordWrap: 'on',
        minimap: { enabled: false },
        readOnly: false,
        automaticLayout: true,
        scrollBeyondLastLine: false,
        tabSize: 2,
        lineNumbers: 'on',
        fontFamily: 'Inter, sans-serif',
        fontSize: 14,
        padding: {
          top: 10,
          bottom: 10
        }
      });
      this.editorState.set('loaded');

      this.editor.onDidChangeModelContent(() => {
        const content = this.editor?.getValue() || '';
        this.editorContent.set(content);
        this.editorContentChanged.next(content);

        const model = this.editor?.getModel();
        if (model) {
            setTimeout(() => {
                if (!this.editor) return; // Editor might be disposed
                const markers = monaco.editor.getModelMarkers({ resource: model.uri });
                const hasErrors = markers.some(m => m.severity === monaco.MarkerSeverity.Error);
                if (hasErrors) {
                    this.editorValidationState.set('error');
                    return;
                }
                const hasWarnings = markers.some(m => m.severity === monaco.MarkerSeverity.Warning);
                if (hasWarnings) {
                    this.editorValidationState.set('warning');
                    return;
                }
                this.editorValidationState.set('ok');
            }, 500); // Debounce to allow TS worker to process
        }
      });

      this.editor.onDidFocusEditorWidget(() => {
        this.isEditorFocused.set(true);
      });
      this.editor.onDidBlurEditorWidget(() => {
        this.isEditorFocused.set(false);
      });

    } catch (e) {
      console.error('Error initializing Monaco editor:', e);
      this.editorState.set('failed');
      this.notificationService.showError('Failed to load code editor.');
    }
  }

  private disposeMonacoEditor(): void {
    if (this.editor) {
      this.editor.dispose();
      this.editor = null;
    }
    this.isEditorFocused.set(false);
    this.editorState.set('idle');
  }

  private startQuestionTimer(): void {
    if (this.timerInterval) clearInterval(this.timerInterval);

    this.timerInterval = setInterval(() => {
      this.timeRemaining.update(t => t > 0 ? t - 1 : 0);
      if (this.timeRemaining() === 0 && !this.aiFeedback()) {
        this.saveAndProceed();
      }
    }, 1000);
  }

  private stopQuestionTimer(): void {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.timerInterval = null;
  }

  private handleEvaluationResult(payload: EvaluationResult): void {
    this.aiFeedback.set(payload);

    // Fulfills the request to update realtimeScore with the final score from the AI.
    if (payload && typeof payload.score === 'number') {
        this.realtimeScore.set(payload.score);
    }

    const result: Omit<InterviewResult, 'answeredOn'> = {
        sessionId: this._sessionId()!,
        questionId: `q_${this.currentQuestionIndex()}`,
        questionText: this.currentQuestion(),
        transcript: this.userAnswer(),
        videoUrl: this.recordedBlob() ?? undefined, // This now holds audio data, name is misleading
        userName: this.authService.currentUserName()!,
        jobTitle: this.interviewService.activeTemplate()!.jobTitle,
        category: this.interviewService.activeTemplate()!.category,
        experienceLevel: this.interviewService.activeTemplate()!.experienceLevel,
        company: this.interviewService.activeTemplate()!.company,
        evaluation: payload,
    };
    this.sessionResults.push(result);

    this.isAnalyzingText.set(false); // Hide spinner, feedback will show now.
  }

  private handleOverallEvaluationResult(payload: OverallEvaluation): void {
    this.updateEvaluationStep(this.translationService.getTranslation('interview.synthesizingPerformance'), 'done', 'synthesizingPerformance');
    this.updateEvaluationStep(this.translationService.getTranslation('interview.savingResults'), 'in-progress', 'savingResults');

    const sessionId = this._sessionId()!;
    this.interviewService.completeInterviewSession(sessionId, payload)
        .then(() => {
            this.updateEvaluationStep(this.translationService.getTranslation('interview.savingResults'), 'done', 'savingResults');
            this.evaluationStatusMessage.set(this.translationService.getTranslation('interview.allDone'));
            this.clearSavedState();
            setTimeout(() => {
                this.state.set('completed');
            }, 1500);
        })
        .catch(err => {
            this.handleError(err.message || this.translationService.getTranslation('interview.evaluationFailedServer'));
        });
  }

  private initializeEvaluationSteps(): void {
    this.evaluationProgressSteps.set([
      { text: this.translationService.getTranslation('interview.preparingAnswer'), status: 'pending', stepId: 'preparingAnswer' },
      { text: this.translationService.getTranslation('interview.sendingToAi'), status: 'pending', stepId: 'sendingToAi' },
      { text: this.translationService.getTranslation('interview.processingFeedback'), status: 'pending', stepId: 'processingFeedback' },
      { text: this.translationService.getTranslation('interview.finalizingReport'), status: 'pending', stepId: 'finalizingReport' },
      { text: this.translationService.getTranslation('interview.synthesizingPerformance'), status: 'pending', stepId: 'synthesizingPerformance' },
      { text: this.translationService.getTranslation('interview.savingResults'), status: 'pending', stepId: 'savingResults' },
    ]);
  }

  private updateEvaluationStep(message: string, status: 'in-progress' | 'done', stepId: string): void {
    this.evaluationProgressSteps.update(steps =>
      steps.map(step => {
        if (step.stepId === stepId) { // Match by stepId, not just text
          return { ...step, status: status, text: message }; // Update message too if provided
        }
        return step;
      })
    );
    this.evaluationStatusMessage.set(message);
  }


  private handleError(message: string): void {
    this.errorMessage.set(message);
    this.state.set('error');
    this.canRetry.set(message.includes('permission') || message.includes('not found') || message.includes('server error') || message.includes('network error') || message.includes('evaluation') || message.includes('transcription'));
    this.stopCamera();
    this.stopQuestionTimer();
  }

  completeAndExit(): void {
    this.clearSavedState();
    this.interviewComplete.emit(this._sessionId());
  }

  getScoreColorClass(score: number): string {
    if (score >= 8) return 'text-emerald-400';
    if (score >= 5) return 'text-cyan-400';
    return 'text-purple-400';
  }

  getCombinedStrengths(feedback: EvaluationResult): string[] {
    if (!feedback?.metrics) return [];
    return [
      ...(feedback.metrics.accuracy?.strengths || []),
      ...(feedback.metrics.clarity?.strengths || []),
      ...(feedback.metrics.confidence?.strengths || [])
    ];
  }

  getCombinedImprovements(feedback: EvaluationResult): string[] {
    if (!feedback?.metrics) return [];
    return [
      ...(feedback.metrics.accuracy?.areasForImprovement || []),
      ...(feedback.metrics.clarity?.areasForImprovement || []),
      ...(feedback.metrics.confidence?.areasForImprovement || [])
    ];
  }
}