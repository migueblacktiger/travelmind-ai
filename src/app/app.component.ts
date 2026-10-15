import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, of, timeout } from 'rxjs';
import { environment } from '../environments/environment';

interface Destination {
  id: number;
  name: string;
  region: string;
  category: string;
  description: string;
  image: string;
  duration: string;
  tag: string;
  emoji: string;
}

interface ChatMessage {
  role: 'assistant' | 'user';
  text: string;
  sources?: string[];
}

interface HistoryItem {
  pregunta: string;
  fecha: string;
  endpoint: string;
}

interface SchemaCollection {
  coleccion: string;
  indices: string[];
  validator: unknown;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit {
  activeCategory = 'Todos';
  searchTerm = '';
  chatInput = '';
  chatLoading = false;
  mobileMenuOpen = false;
  savedIds = new Set<number>();
  selectedDestination: Destination | null = null;
  backendReady = false;
  backendNote = 'Conectando con MongoDB…';
  fechaDesde = '';
  fechaHasta = '';
  lastSearchOp = '';
  labTab: 'esquema' | 'historial' | 'chunks' = 'esquema';
  schemaCollections: SchemaCollection[] = [];
  historyUser = '';
  historyEmail = 'ana@travelmind.test';
  historyItems: HistoryItem[] = [];
  chunkCount = 0;
  chunkStrategy = 'sentence-aware';
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  categories = ['Todos', 'Naturaleza', 'Cultura', 'Aventura', 'Playa'];

  destinations: Destination[] = [];

  messages: ChatMessage[] = [
    {
      role: 'assistant',
      text: '¡Hola, viajero! Soy tu copiloto para descubrir Colombia 🇨🇴. Cuéntame qué te gustaría vivir y te ayudaré a encontrar el destino ideal.'
    }
  ];

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.checkHealth();
    this.loadDestinations();
    this.loadEsquema();
    this.loadHistorial();
    this.loadChunks();
  }

  get filteredDestinations(): Destination[] {
    return this.destinations;
  }

  setCategory(category: string): void {
    this.activeCategory = category;
    this.searchDestinations();
  }

  onFechaChange(): void {
    this.searchDestinations();
  }

  setLabTab(tab: 'esquema' | 'historial' | 'chunks'): void {
    this.labTab = tab;
    if (tab === 'historial') this.loadHistorial();
    if (tab === 'chunks') this.loadChunks();
    if (tab === 'esquema') this.loadEsquema();
  }

  onSearchChange(value: string): void {
    this.searchTerm = value;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.searchDestinations(), 280);
  }

  toggleSaved(id: number): void {
    const next = new Set(this.savedIds);
    next.has(id) ? next.delete(id) : next.add(id);
    this.savedIds = next;
  }

  exploreDestination(destination: Destination): void {
    this.selectedDestination = destination;
    this.chatInput = `Recomiéndame un plan para visitar ${destination.name}.`;
    document.getElementById('asistente')?.scrollIntoView({ behavior: 'smooth' });
  }

  askSuggestion(question: string): void {
    this.chatInput = question;
    this.sendMessage();
  }

  sendMessage(): void {
    const question = this.chatInput.trim();
    if (!question || this.chatLoading) return;

    this.messages = [...this.messages, { role: 'user', text: question }];
    this.chatInput = '';
    this.chatLoading = true;

    this.http.post<any>(`${environment.apiUrl}/rag`, { pregunta: question, query: question, idioma: 'es' })
      .pipe(
        timeout(12000),
        catchError(() => of(null))
      )
      .subscribe((response) => {
        this.chatLoading = false;
        if (response) {
          const answer = response.respuesta ?? response.answer ?? response.response ?? response.message;
          const sourceItems = response.fuentes ?? response.sources ?? response.documentos ?? [];
          const sources = Array.isArray(sourceItems)
            ? sourceItems.map((item: any) => typeof item === 'string' ? item : (item.titulo ?? item.title ?? item.name ?? item.nombre ?? '')).filter(Boolean)
            : [];
          this.messages = [...this.messages, {
            role: 'assistant',
            text: answer || 'La API respondió, pero no encontré un campo de respuesta reconocido.',
            sources
          }];
          this.loadHistorial();
        } else {
          this.messages = [...this.messages, {
            role: 'assistant',
            text: 'No pude contactar el backend en este momento. Verifica que la API esté en http://localhost:3000 y que MongoDB haya iniciado.'
          }];
        }
      });
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.activeCategory = 'Todos';
    this.fechaDesde = '';
    this.fechaHasta = '';
    this.searchDestinations();
  }

  scrollTo(id: string): void {
    this.mobileMenuOpen = false;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }

  trackById(_: number, destination: Destination): number {
    return destination.id;
  }

  private checkHealth(): void {
    this.http.get<any>(`${environment.apiUrl}/health`).pipe(timeout(8000), catchError(() => of(null))).subscribe((health) => {
      if (health?.ok && health.mongodb) {
        this.backendReady = true;
        this.backendNote = `MongoDB conectado · ${health.colecciones?.documentos ?? 0} documentos · Entrega 1`;
      } else {
        this.backendReady = false;
        this.backendNote = 'Backend no disponible · Inicia la API en el puerto 3000';
      }
    });
  }

  private loadDestinations(): void {
    this.http.get<any>(`${environment.apiUrl}/destinos`).pipe(timeout(8000), catchError(() => of(null))).subscribe((data) => {
      if (data?.destinos?.length) {
        this.destinations = data.destinos;
        this.backendReady = true;
      }
    });
  }

  private searchDestinations(): void {
    this.http.post<any>(`${environment.apiUrl}/search`, {
      query: this.searchTerm.trim(),
      pregunta: this.searchTerm.trim(),
      categoria: this.activeCategory,
      idioma: 'es',
      fechaDesde: this.fechaDesde || null,
      fechaHasta: this.fechaHasta || null,
      soloCatalogo: true
    }).pipe(timeout(8000), catchError(() => of(null))).subscribe((data) => {
      if (data?.resultados) {
        this.destinations = data.resultados;
        this.lastSearchOp = data.operacion || '';
        this.loadHistorial();
      }
    });
  }

  private loadEsquema(): void {
    this.http.get<any>(`${environment.apiUrl}/esquema`).pipe(timeout(8000), catchError(() => of(null))).subscribe((data) => {
      if (data?.colecciones) {
        this.schemaCollections = data.colecciones;
      }
    });
  }

  private loadHistorial(): void {
    this.http.get<any>(`${environment.apiUrl}/usuarios/${this.historyEmail}/historial`)
      .pipe(timeout(8000), catchError(() => of(null)))
      .subscribe((data) => {
        if (data?.historial_consultas) {
          this.historyUser = data.nombre;
          this.historyItems = data.historial_consultas.slice().reverse();
        }
      });
  }

  private loadChunks(): void {
    this.http.get<any>(`${environment.apiUrl}/chunks`, { params: { estrategia: this.chunkStrategy } })
      .pipe(timeout(8000), catchError(() => of(null)))
      .subscribe((data) => {
        if (typeof data?.total === 'number') {
          this.chunkCount = data.total;
        }
      });
  }
}
