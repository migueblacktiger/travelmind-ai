import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, of, timeout } from 'rxjs';
import { environment } from '../environments/environment';

interface Destination {
  id: number; _id?: string; name: string; region: string; category: string;
  description: string; image: string; duration: string; tag: string; emoji: string;
}
interface ChatMessage {
  role: 'assistant' | 'user'; text: string; sources?: string[];
  evidence?: Array<{ titulo?: string; fragmento?: string; score?: number; rerank_score?: number; estrategia?: string; citada?: boolean }>;
  meta?: string;
}
interface HistoryItem { pregunta: string; fecha: string; endpoint: string; }
interface SchemaCollection { coleccion: string; indices: string[]; validator: unknown; }
interface SearchChunk {
  _id: string; chunk_index: number; estrategia_chunking: string; chunk_texto: string;
  n_tokens?: number; score?: number; idioma?: string; categoria?: string;
  documento?: { titulo?: string; region?: string; categoria?: string }; imagen?: string;
}
interface ImageResult { url: string; descripcion?: string; etiquetas?: string[]; score?: number; documento?: { titulo?: string; region?: string; categoria?: string }; }

@Component({
  selector: 'app-root', standalone: true, imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html', changeDetection: ChangeDetectionStrategy.Eager,
 styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  activeCategory = 'Todos'; searchTerm = ''; chatInput = ''; chatLoading = false;
  mobileMenuOpen = false; savedIds = new Set<number>(); selectedDestination: Destination | null = null;
  backendReady = false; backendNote = 'Conectando con MongoDB…';
  lastSearchOp = ''; labTab: 'esquema' | 'historial' | 'chunks' | 'metricas' | 'experimentos' = 'esquema';
  schemaCollections: SchemaCollection[] = []; historyUser = ''; historyEmail = '';
  historyItems: HistoryItem[] = []; chunkCount = 0; chunkStrategy = 'sentence-aware';
  categories = ['Todos', 'Naturaleza', 'Cultura', 'Aventura', 'Playa', 'Ciudad', 'Gastronomía'];
  destinations: Destination[] = [];
  messages: ChatMessage[] = [{ role: 'assistant', text: '¡Hola, viajero! Soy tu copiloto para descubrir Colombia 🇨🇴. Cuéntame qué te gustaría vivir y te ayudaré a encontrar el destino ideal.' }];
  /** Preguntas con datos puntuales en el corpus (eval E07, E05, E08): el RAG recupera contexto suficiente. */
  chatSuggestions = [
    { icon: '🥾', label: 'Caminata a Ciudad Perdida', pregunta: '¿Cuánto dura la caminata a Ciudad Perdida y es obligatorio ir con guía?' },
    { icon: '🐋', label: 'Ballenas en el Pacífico', pregunta: '¿En qué meses se pueden observar ballenas jorobadas en el Pacífico colombiano?' },
    { icon: '⛪', label: 'Catedral de Sal de Zipaquirá', pregunta: '¿Qué es la Catedral de Sal de Zipaquirá y a qué distancia queda de Bogotá?' }
  ];

  // Controles del pipeline RAG y búsqueda semántica
  ragStrategy = 'sentence-aware'; ragCategory = 'Todos'; ragLanguage: 'es' | 'en' = 'es'; ragK = 6;
  searchMode: 'vectorial' | 'texto' = 'vectorial';
  semanticQuery = ''; semanticLoading = false; semanticResults: SearchChunk[] = []; semanticOperation = '';
  semanticNotice = '';
  // Búsqueda multimodal CLIP
  imageQuery = ''; imageFile: File | null = null; imagePreview = ''; imageResults: ImageResult[] = [];
  imageLoading = false; imageMode = 'texto-imagen'; imageNotice = '';
  // Observabilidad y experimento
  chunkStats: any[] = []; documentStats: any[] = []; experiments: any[] = [];
  chunks: any[] = []; chunkFilter = 'sentence-aware'; users: any[] = [];
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.checkHealth(); this.loadDestinations(); this.loadEsquema(); this.loadUsers();
    this.loadHistorial(); this.loadChunks(); this.loadStats(); this.loadExperiments();
  }
  ngOnDestroy(): void { if (this.searchTimer) clearTimeout(this.searchTimer); if (this.imagePreview) URL.revokeObjectURL(this.imagePreview); }
  get filteredDestinations(): Destination[] { return this.destinations; }

  setCategory(category: string): void { this.activeCategory = category; this.searchDestinations(); }
  setLabTab(tab: 'esquema' | 'historial' | 'chunks' | 'metricas' | 'experimentos'): void {
    this.labTab = tab;
    if (tab === 'historial') this.loadHistorial();
    if (tab === 'chunks') this.loadChunks();
    if (tab === 'esquema') this.loadEsquema();
    if (tab === 'metricas') this.loadStats();
    if (tab === 'experimentos') this.loadExperiments();
  }
  onSearchChange(value: string): void {
    this.searchTerm = value; if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.searchDestinations(), 280);
  }
  toggleSaved(id: number): void { const next = new Set(this.savedIds); next.has(id) ? next.delete(id) : next.add(id); this.savedIds = next; }
  exploreDestination(destination: Destination): void {
    this.selectedDestination = destination; this.chatInput = `Recomiéndame un plan para visitar ${destination.name}.`;
    this.scrollTo('asistente');
  }
  askSuggestion(question: string): void { this.chatInput = question; this.sendMessage(); }

  sendMessage(): void {
    const question = this.chatInput.trim(); if (!question || this.chatLoading) return;
    this.messages = [...this.messages, { role: 'user', text: question }]; this.chatInput = ''; this.chatLoading = true;
    const body = this.ragFilters({
      pregunta: question,
      k: this.ragK,
      conversation: this.messages.slice(-6).map((m) => ({ role: m.role, text: m.text }))
    });
    this.http.post<any>(`${environment.apiUrl}/rag`, body, { headers: this.userHeaders() })
      .pipe(timeout(35000), catchError((error) => of({ __error: this.errorMessage(error) })), finalize(() => this.chatLoading = false))
      .subscribe((response) => {
        if (response?.__error) {
          this.messages = [...this.messages, { role: 'assistant', text: `No fue posible completar la consulta: ${response.__error}` }]; return;
        }
        const answer = response?.respuesta ?? 'La API respondió sin incluir el campo «respuesta».';
        const sources = Array.isArray(response?.fuentes) ? response.fuentes.map((s: any) => s.titulo || s.slug || 'Documento recuperado') : [];
        this.messages = [...this.messages, {
          role: 'assistant', text: answer, sources,
          evidence: Array.isArray(response?.fuentes) ? response.fuentes : [],
          meta: `${response?.modo || 'RAG'} · ${response?.modelo || 'modelo no informado'} · ${response?.estrategia || this.ragStrategy}`
        }];
        this.loadHistorial();
      });
  }

  runSemanticSearch(): void {
    const query = this.semanticQuery.trim(); if (!query || this.semanticLoading) return;
    this.semanticLoading = true; this.semanticNotice = ''; this.semanticResults = [];
    this.http.post<any>(`${environment.apiUrl}/search`, this.ragFilters({ query, modo: this.searchMode, k: this.ragK }), { headers: this.userHeaders() })
      .pipe(timeout(30000), catchError((e) => of({ __error: this.errorMessage(e) })), finalize(() => this.semanticLoading = false))
      .subscribe((data) => {
        if (data?.__error) { this.semanticNotice = data.__error; return; }
        this.semanticResults = data?.resultados || []; this.semanticOperation = data?.operacion || '';
        this.semanticNotice = data?.aviso || `${data?.total ?? this.semanticResults.length} fragmentos recuperados · ${data?.modelo || 'búsqueda textual'}`;
        this.loadHistorial();
      });
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement; const file = input.files?.[0] || null;
    if (this.imagePreview) URL.revokeObjectURL(this.imagePreview);
    this.imageFile = file; this.imageResults = []; this.imageNotice = '';
    if (file) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        this.imageFile = null; this.imageNotice = 'Selecciona una imagen JPEG, PNG o WebP de máximo 5 MB.'; input.value = ''; return;
      }
      this.imagePreview = URL.createObjectURL(file);
    } else this.imagePreview = '';
  }
  runImageSearch(): void {
    if ((!this.imageFile && !this.imageQuery.trim()) || this.imageLoading) return;
    const form = new FormData(); form.append('k', String(this.ragK));
    if (this.imageFile) form.append('imagen', this.imageFile); else form.append('query', this.imageQuery.trim());
    this.imageLoading = true; this.imageResults = []; this.imageNotice = '';
    this.http.post<any>(`${environment.apiUrl}/search/imagen`, form, { headers: this.userHeaders() })
      .pipe(timeout(45000), catchError((e) => of({ __error: this.errorMessage(e) })), finalize(() => this.imageLoading = false))
      .subscribe((data) => {
        if (data?.__error) { this.imageNotice = data.__error; return; }
        this.imageMode = data?.modo || ''; this.imageResults = data?.resultados || [];
        this.imageNotice = data?.aviso || `${data?.total ?? this.imageResults.length} imágenes similares · ${data?.modelo || 'CLIP'}`;
        this.loadHistorial();
      });
  }

  resetFilters(): void { this.searchTerm = ''; this.activeCategory = 'Todos'; this.searchDestinations(); }
  scrollTo(id: string): void { this.mobileMenuOpen = false; document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }
  trackById(_: number, destination: Destination): number { return destination.id; }
  changeChunkFilter(strategy: string): void { this.chunkFilter = strategy; this.loadChunks(); }
  selectHistoryUser(email: string): void { this.historyEmail = email; this.loadHistorial(); }

  private ragFilters(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { estrategia: this.ragStrategy, idioma: this.ragLanguage, categoria: this.ragCategory, ...extra };
  }
  private userHeaders(): Record<string, string> { return this.historyEmail ? { 'X-User-Email': this.historyEmail } : {}; }
  private errorMessage(error: any): string {
    if (error?.status === 0) return 'No hay conexión con la API. Comprueba que el backend esté activo en el puerto 3000.';
    return error?.error?.error || error?.error?.detalle || error?.message || 'Error inesperado al consultar la API.';
  }
  private checkHealth(): void {
    this.http.get<any>(`${environment.apiUrl}/health`).pipe(timeout(8000), catchError(() => of(null))).subscribe((health) => {
      this.backendReady = !!(health?.ok && health.mongodb);
      const c = health?.colecciones || {};
      if (!this.backendReady) this.backendNote = 'Backend no disponible · Inicia la API en el puerto 3000';
      else if (!c.chunks) this.backendNote = `MongoDB conectado · ${c.documentos ?? 0} documentos, pero 0 chunks: ejecuta «npm run build:chunks -- --estrategia all» en backend/ para activar el RAG`;
      else this.backendNote = `MongoDB conectado · ${c.documentos ?? 0} documentos · ${c.chunks} chunks · ${c.imagenes ?? 0} imágenes`;
    });
  }
  private loadDestinations(): void {
    this.http.get<any>(`${environment.apiUrl}/destinos`).pipe(timeout(10000), catchError(() => of(null))).subscribe((data) => {
      if (data?.destinos) this.destinations = data.destinos;
    });
  }
  // El catálogo usa /destinos/buscar (no /search, que devuelve chunks vectoriales).
  private searchDestinations(): void {
    const body = { query: this.searchTerm.trim(), categoria: this.activeCategory, idioma: 'es', soloCatalogo: true };
    this.http.post<any>(`${environment.apiUrl}/destinos/buscar`, body).pipe(timeout(10000), catchError(() => of(null))).subscribe((data) => {
      if (data?.resultados) { this.destinations = data.resultados; this.lastSearchOp = data.operacion || ''; }
    });
  }
  private loadEsquema(): void {
    this.http.get<any>(`${environment.apiUrl}/esquema`).pipe(timeout(8000), catchError(() => of(null))).subscribe((data) => { if (data?.colecciones) this.schemaCollections = data.colecciones; });
  }
  private loadUsers(): void {
    this.http.get<any>(`${environment.apiUrl}/usuarios`).pipe(timeout(8000), catchError(() => of(null))).subscribe((data) => {
      this.users = data?.usuarios || [];
      if (!this.historyEmail && this.users.length) this.historyEmail = this.users[0].correo;
      if (this.historyEmail) this.loadHistorial();
    });
  }
  private loadHistorial(): void {
    if (!this.historyEmail) return;
    this.http.get<any>(`${environment.apiUrl}/usuarios/${encodeURIComponent(this.historyEmail)}/historial`).pipe(timeout(8000), catchError(() => of(null))).subscribe((data) => {
      if (data?.historial_consultas) { this.historyUser = data.nombre; this.historyItems = data.historial_consultas.slice().reverse(); }
    });
  }
  private loadChunks(): void {
    const params = this.chunkFilter === 'todas' ? new HttpParams() : new HttpParams().set('estrategia', this.chunkFilter);
    this.http.get<any>(`${environment.apiUrl}/chunks`, { params }).pipe(timeout(10000), catchError(() => of(null))).subscribe((data) => {
      if (typeof data?.total === 'number') { this.chunkCount = data.total; this.chunks = data.chunks || []; }
    });
  }
  private loadStats(): void {
    this.http.get<any>(`${environment.apiUrl}/stats/chunks`).pipe(timeout(10000), catchError(() => of(null))).subscribe((data) => this.chunkStats = data?.estrategias || []);
    this.http.get<any>(`${environment.apiUrl}/stats/documentos`).pipe(timeout(10000), catchError(() => of(null))).subscribe((data) => this.documentStats = data?.grupos || []);
  }
  private loadExperiments(): void {
    this.http.get<any>(`${environment.apiUrl}/experimentos`).pipe(timeout(10000), catchError(() => of(null))).subscribe((data) => this.experiments = data?.experimentos || []);
  }
}
